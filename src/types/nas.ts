export type NavSectionId =
  | 'dashboard'
  | 'sensors'
  | 'grafana'
  | 'storage'
  | 'smartctl'
  | 'snapshots'
  | 'files'
  | 'shares'
  | 'pxe'
  | 'backups'
  | 'network'
  | 'docker'
  | 'virtualization'
  | 'operations'
  | 'security'
  | 'identity'
  | 'updates'
  | 'terminal'
  | 'isobuilder'
  | 'system';

export type FilesystemType = 'ZFS' | 'Btrfs' | 'XFS';

export interface StoragePool {
  id: string;
  name: string;
  fsType: FilesystemType;
  topology: string;
  mountpoint: string;
  status: 'ONLINE' | 'DEGRADED' | 'SCRUBBING';
  totalGb: number;
  usedGb: number;
  compression: 'lz4' | 'zstd' | 'off';
  dedup: boolean;
  atime: boolean;
  devices: string[];
  lastScrub: string;
  readIops: number;
  writeIops: number;
  arcHitRatio?: number;
  mountOptions: string;
}

export interface SmartAttribute {
  id: number;
  name: string;
  value: number;
  worst: number;
  thresh: number;
  rawValue: string;
  status: 'OK' | 'WARN' | 'CRIT';
}

export interface NvmeHealthLog {
  criticalWarning: string;
  availableSparePct: number;
  availableSpareThresholdPct: number;
  percentageUsed: number;
  dataUnitsReadTb: number;
  dataUnitsWrittenTb: number;
  powerCycles: number;
  unsafeShutdowns: number;
  mediaErrors: number;
  ratedTbwTb?: number;
  dwpdRating?: number;
  hostReadCommandsM?: number;
  hostWriteCommandsM?: number;
  controllerBusyTimeMin?: number;
  errorLogEntries?: number;
  warningCompositeTempMin?: number;
  criticalCompositeTempMin?: number;
  thermalMgmtT1Count?: number;
  thermalMgmtT2Count?: number;
  pcieLinkStatus?: string;
  nandWriteAmplification?: number;
  estimatedRemainingLifeMonths?: number;
}

export interface DiskDevice {
  id: string;
  devicePath: string;
  model: string;
  serial: string;
  firmware: string;
  interfaceType: 'NVMe PCIe 4.0 x4' | 'SATA III 6Gb/s' | 'SAS 12Gb/s';
  capacityGb: number;
  rpm: string;
  poolName: string | null;
  isBootDisk?: boolean;
  temperatureC: number;
  powerOnHours: number;
  healthStatus: 'PASSED' | 'WARNUNG' | 'FEHLER';
  lastSelfTest: string;
  selfTestRunning: 'none' | 'short' | 'long';
  smartAttributes: SmartAttribute[];
  nvmeLog?: NvmeHealthLog;
}

export interface StorageSnapshot {
  id: string;
  name: string;
  poolName: string;
  dataset: string;
  fsType: FilesystemType;
  createdAt: string;
  usedMb: number;
  referencedGb: number;
  readonly: boolean;
  origin: 'Manuell' | 'Geplant';
  scheduleId?: string;
}

export interface SnapshotSchedule {
  id: string;
  name: string;
  dataset: string;
  fsType: FilesystemType;
  engine: 'sanoid' | 'snapper' | 'lvm-thin';
  enabled: boolean;
  recursive: boolean;
  hourly: number;
  daily: number;
  weekly: number;
  monthly: number;
  nextRun: string;
  lastRun: string;
  preScript: string;
}

export interface SmbMultichannelConfig {
  enabled: boolean;
  aioReadSize: number;
  aioWriteSize: number;
  maxChannelsPerClient: number;
  minProtocol: 'SMB2_02' | 'SMB3_00' | 'SMB3_02' | 'SMB3_11';
  signing: 'mandatory' | 'desired' | 'disabled';
  interfaces: Array<{
    interfaceName: string;
    ip: string;
    speedGbps: number;
    rss: boolean;
    rdma: boolean;
    enabled: boolean;
  }>;
}

export interface SmbHealthStatus {
  smbActive: boolean;
  nmbActive: boolean;
  listening445: boolean;
  testparmOk: boolean;
  firewallBlocking445: boolean;
  smbUsers: string[];
  lastError: string;
}

export interface ShareWindowsAclPermissions {
  fullControl: boolean;
  modify: boolean;
  readExecute: boolean;
  listFolder: boolean;
  read: boolean;
  write: boolean;
  delete: boolean;
  changePermissions: boolean;
}

export interface ShareAclEntry {
  principal: string;
  kind: 'user' | 'group' | 'ad-group';
  effect: 'allow' | 'deny';
  applyTo: 'this-and-sub' | 'this-only' | 'files-only' | 'folders-only';
  inherit: boolean;
  permissions: ShareWindowsAclPermissions;
}

export interface SmbShare {
  id: string;
  name: string;
  path: string;
  comment: string;
  enabled: boolean;
  readonly: boolean;
  browseable: boolean;
  guestOk: boolean;
  encryption: 'required' | 'desired' | 'off';
  recycleBin: boolean;
  shadowCopies: boolean;
  timeMachine: boolean;
  multichannelOverride: boolean;
  validUsers: string[];
  validGroups?: string[];
  adLdapGroups?: string[];
  writeList?: string[];
  readList?: string[];
  adminUsers?: string[];
  invalidUsers?: string[];
  aclRules?: ShareAclEntry[];
  applyAclRecursive?: boolean;
  forceGroup?: string;
  createMask?: string;
  directoryMask?: string;
  activeClients: number;
}

export interface SftpsConfig {
  sftpEnabled: boolean;
  sftpPort: number;
  chrootBaseDir: string;
  authMode: 'key-only' | 'key-and-password' | 'kerberos-gssapi';
  maxAuthTries: number;
  bandwidthLimitKbps: number;
  ftpsEnabled: boolean;
  ftpsPort: number;
  tlsMinVersion: 'TLSv1.3' | 'TLSv1.2';
  passivePortRange: string;
  certPath: string;
  jailedAccounts: Array<{
    username: string;
    jailPath: string;
    readonly: boolean;
    active: boolean;
    validUsers?: string[];
    validGroups?: string[];
    adLdapGroups?: string[];
    readList?: string[];
    invalidUsers?: string[];
    aclRules?: ShareAclEntry[];
    applyAclRecursive?: boolean;
  }>;
}

export type CloudProviderType =
  | 'Backblaze B2'
  | 'AWS S3'
  | 'Hetzner Storage Box'
  | 'Wasabi S3'
  | 'Google Cloud Storage'
  | 'Nextcloud WebDAV';

export interface CloudBackupJob {
  id: string;
  name: string;
  sourceDataset: string;
  provider: CloudProviderType;
  bucketOrTarget: string;
  engine: 'restic' | 'rclone' | 'borg';
  scheduleCron: string;
  scheduleLabel: string;
  enabled: boolean;
  encrypted: boolean;
  compression: 'zstd' | 'lz4' | 'none';
  bandwidthLimitMbps: number;
  retentionDays: number;
  lastRun: string;
  lastDuration: string;
  lastStatus: 'Erfolgreich' | 'Läuft' | 'Warnung' | 'Pausiert';
  transferredGb: number;
  verifyIntegrity: boolean;
  e2eEncryption?: {
    enabled: boolean;
    cipher: 'AES-256-GCM' | 'ChaCha20-Poly1305' | 'Rclone-Crypt-NaCl';
    keyfilePath: string;
    encryptFilenames: boolean;
    keyPresent?: boolean;
  };
  bandwidthSchedule?: {
    enabled: boolean;
    dayStartHour: number;
    dayEndHour: number;
    dayLimitMbps: number;
    nightLimitMbps: number;
  };
}

export interface RestoreDrillTarget {
  id: string;
  label: string;
  sourceType: 'snapshot' | 'backup-path' | 'share';
  sourcePath: string;
  enabled: boolean;
}

export interface RestoreDrillRun {
  id: string;
  timestamp: string;
  targetLabel: string;
  sourcePath: string;
  filesChecked: number;
  bytesChecked: number;
  sampleSha256: string;
  durationMs: number;
  status: 'PASS' | 'FAIL';
  message: string;
}

export interface RestoreDrillConfig {
  enabled: boolean;
  schedule: 'daily' | 'weekly' | 'monthly';
  alertOnFailure: boolean;
  alertEmail: string;
  maxSampleFiles: number;
  verifySha256: boolean;
  targets: RestoreDrillTarget[];
  history: RestoreDrillRun[];
}

export interface WolScheduleEntry {
  id: string;
  label: string;
  mode: 'wake-peer' | 'rtcwake';
  targetMac: string;
  cronTime: string;
  weekdays: string;
  enabled: boolean;
}

export interface PowerManagementConfig {
  spindownEnabled: boolean;
  spindownTimeoutMinutes: number;
  spindownApmLevel: number;
  excludedDisks: string[];
  wolEnabled: boolean;
  wolInterface: string;
  wolSchedules: WolScheduleEntry[];
  tariffEurPerKwh: number;
  baseSystemWatts: number;
  hddActiveWatts: number;
  hddStandbyWatts: number;
  avgStandbyHoursPerDay: number;
}

export interface NetworkInterface {
  id: string;
  name: string;
  driver: string;
  hardwareModel: string;
  mac: string;
  ipv4: string;
  ipv6?: string;
  gateway: string;
  vlanId: number | null;
  mtu: number;
  speedMbps: number;
  linkUp: boolean;
  bondMode: 'None' | '802.3ad (LACP)' | 'Active-Backup';
  rssQueues: number;
  txMbps: number;
  rxMbps: number;
}

export interface NicDriverEntry {
  id: string;
  vendor:
    | 'Intel'
    | 'Mellanox / NVIDIA'
    | 'Realtek'
    | 'Broadcom'
    | 'Solarflare / AMD'
    | 'QLogic / Marvell'
    | 'Emulex / Broadcom'
    | 'Marvell / Aquantia'
    | 'Chelsio'
    | 'USB-Ethernet'
    | 'Qualcomm / Sonstige'
    | 'VirtIO / Hypervisor';
  moduleName: string;
  chipsets: string;
  archPackage: string;
  source: 'Kernel Mainline' | 'Arch DKMS / AUR';
  maxSpeed: string;
  loaded: boolean;
  autoload: boolean;
  rdmaCapable: boolean;
  sriovCapable: boolean;
}

export interface WireGuardPeer {
  id: string;
  name: string;
  publicKey: string;
  presharedKeyEnabled: boolean;
  allowedIps: string;
  endpoint: string;
  persistentKeepalive: number;
  enabled: boolean;
  lastHandshake: string;
  rxMb: number;
  txMb: number;
}

export interface WireGuardConfig {
  interfaceName: string;
  enabled: boolean;
  listenPort: number;
  addressCidr: string;
  serverPublicKey: string;
  dnsServers: string;
  mtu: number;
  natMasquerade: boolean;
  peers: WireGuardPeer[];
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  stack: string;
  status: 'running' | 'stopped' | 'restarting';
  ports: string;
  volumes: string;
  network: string;
  cpuPct: number;
  memoryMb: number;
  uptime: string;
  restartPolicy: 'unless-stopped' | 'always' | 'on-failure';
  recentLogs: string[];
}

export type HypervisorPlatform = 'ESXi 7/8+' | 'Hyper-V' | 'KVM / Proxmox';

export interface HypervisorDaemon {
  serviceName: string;
  description: string;
  enabled: boolean;
  active: boolean;
}

export interface HypervisorProfile {
  platform: HypervisorPlatform;
  archPackages: string[];
  kernelModules: string[];
  daemons: HypervisorDaemon[];
  quiesceFsFreeze: boolean;
  timeSync: boolean;
  memoryBallooning: boolean;
  pciPassthroughReady: boolean;
  lastHeartbeat: string;
  hostVersion: string;
}

export interface NasUser {
  id: string;
  username: string;
  fullName: string;
  uid: number;
  primaryGroup: string;
  groups: string[];
  source: 'Lokal' | 'Active Directory' | 'LDAP';
  smbEnabled: boolean;
  sftpChroot: boolean;
  webGuiRole: 'Administrator' | 'Operator' | 'Nur Lesen' | 'Kein Zugriff';
  sshKeyConfigured: boolean;
  active: boolean;
}

export interface AclEntry {
  id: string;
  targetPath: string;
  principalType: 'Benutzer' | 'Gruppe' | 'Spezial';
  principalName: string;
  permissionType: 'Allow' | 'Deny';
  read: boolean;
  write: boolean;
  execute: boolean;
  deleteFiles: boolean;
  modifyAcl: boolean;
  inheritFlags: 'fd' | 'f' | 'd' | 'none';
}

export interface DirectoryServicesConfig {
  adKerberos: {
    enabled: boolean;
    realm: string;
    domain: string;
    kdcServers: string;
    workgroup: string;
    idMappingBackend: 'rid' | 'ad (RFC2307)' | 'sssd-auto';
    keytabPresent: boolean;
    joinedStatus: 'Verbunden' | 'Getrennt';
    lastTicketRefresh: string;
  };
  ldap: {
    enabled: boolean;
    uri: string;
    baseDn: string;
    bindDn: string;
    useStartTls: boolean;
    verifyCert: boolean;
    schema: 'RFC2307bis' | 'RFC2307' | 'FreeIPA';
    status: 'Verbunden' | 'Getrennt';
  };
  radius: {
    enabled: boolean;
    primaryServer: string;
    secondaryServer: string;
    port: number;
    sharedSecret: string;
    timeoutSec: number;
    retries: number;
    protectWebGui: boolean;
    protectSshSftp: boolean;
    protectVpn: boolean;
    status: 'Aktiv' | 'Deaktiviert';
  };
}

export interface NfsGlobalConfig {
  enabled: boolean;
  versions: Array<'3' | '4.0' | '4.1' | '4.2'>;
  threads: number;
  kerberosSecEnabled: boolean;
  rdmaEnabled: boolean;
  graceTimeSec: number;
}

export interface NfsExport {
  id: string;
  path: string;
  comment: string;
  enabled: boolean;
  allowedClients: string;
  accessMode: 'rw' | 'ro';
  syncMode: 'sync' | 'async';
  squashMode: 'root_squash' | 'no_root_squash' | 'all_squash';
  secFlavors: Array<'sys' | 'krb5' | 'krb5i' | 'krb5p'>;
  subtreeCheck: boolean;
  hypervisorPreset: 'Standard' | 'ESXi 7/8+ Datastore' | 'Proxmox / KVM' | 'Linux Clients';
  activeMounts: number;
  validUsers?: string[];
  validGroups?: string[];
  adLdapGroups?: string[];
  readList?: string[];
  invalidUsers?: string[];
  aclRules?: ShareAclEntry[];
  applyAclRecursive?: boolean;
}

export interface PxeBootImage {
  id: string;
  name: string;
  osFamily: 'Arch Linux' | 'Proxmox VE' | 'VMware ESXi' | 'Windows PE' | 'Ubuntu / Debian' | 'Diagnose / Rescue';
  arch: 'x86_64' | 'arm64' | 'BIOS + UEFI';
  kernelPath: string;
  initrdPath: string;
  bootParams: string;
  secureBootSigned: boolean;
  signerAuthority: 'Microsoft UEFI CA (shim)' | 'Custom MOK (sbsign)' | 'Unsigniert';
  isoSourcePath: string;
  enabled: boolean;
  isDefault: boolean;
  sizeMb: number;
}

export interface PxeServerConfig {
  enabled: boolean;
  dhcpMode: 'proxy-dhcp' | 'standalone-dhcp';
  interfaceName: string;
  serverIp: string;
  dhcpRangeStart: string;
  dhcpRangeEnd: string;
  tftpRoot: string;
  httpBootBaseUrl: string;
  secureBootEnabled: boolean;
  shimBinary: string;
  grubSignedBinary: string;
  legacyBiosFallback: boolean;
  arm64UefiSupport: boolean;
  ipxeHttpBootEnabled: boolean;
  menuTimeoutSec: number;
  mokCertCn: string;
  mokCertFingerprint: string;
  mokCertExpires: string;
  mokKeyEnrolled: boolean;
  images: PxeBootImage[];
}

export interface IsoBuilderConfig {
  isoName: string;
  isoLabel: string;
  isoVersion: string;
  kernelFlavor: 'linux-lts' | 'linux' | 'linux-zen';
  rootFsType: FilesystemType;
  targetInstallDisk: string;
  unattendedInstall: boolean;
  includeSecureBootShim: boolean;
  includeAllHypervisorAgents: boolean;
  includeAllNicDkms: boolean;
  includeZfsRepo: boolean;
  includeLiveWebGui: boolean;
  locale?: string;
  keymap: string;
  timezone: string;
  squashfsCompression: 'zstd' | 'xz' | 'lz4';
  includePxeInitcpioHooks?: boolean;
  mkinitcpioAutoHeal?: boolean;
  offlineRepoEnabled?: boolean;
  includeK3sAirgap?: boolean;
  generateSha256?: boolean;
  gpgSignEnabled?: boolean;
  gpgKeyId?: string;
  gpgSignerName?: string;
  gpgSignerEmail?: string;
  gpgKeyType?: 'ed25519' | 'rsa4096';
  gpgArmorSignature?: boolean;
  autoLaunchFirstRun?: boolean;
  enableInPlaceUpgrade?: boolean;
  rescueFailbackAutodetect?: boolean;
  autoBootFailbackOnInplaceError?: boolean;
  rescueFailbackCountdownSec?: number;
  rescueFailbackBootMethod?: 'auto' | 'kexec' | 'grub';
  includeIntelChipsetDrivers?: boolean;
  includeAmdChipsetDrivers?: boolean;
  includeNforceChipsetDrivers?: boolean;
  includeAmdGpuDrivers?: boolean;
  includeIntelHdGpuDrivers?: boolean;
  includeIntelArcGpuDrivers?: boolean;
  nvidiaDriverMode?: 'nvidia-open-dkms' | 'nvidia-dkms' | 'nouveau' | 'none';
}

export interface WireGuardClientProfile {
  id: string;
  name: string;
  interfaceName: string;
  endpoint: string;
  addressCidr: string;
  serverPublicKey: string;
  allowedIps: string;
  dns: string;
  persistentKeepalive: number;
  presharedKeyEnabled: boolean;
  killSwitch: boolean;
  autostart: boolean;
  connected: boolean;
  lastHandshake: string;
  rxMb: number;
  txMb: number;
  rawConfig?: string;
}

export interface TailscaleClientConfig {
  enabled: boolean;
  connected: boolean;
  controlServerUrl: string;
  tailnetName: string;
  tailscaleIp: string;
  magicDnsName: string;
  authKey: string;
  advertiseRoutes: string;
  acceptRoutes: boolean;
  advertiseExitNode: boolean;
  useExitNodeIp: string;
  enableTailscaleSsh: boolean;
  shieldIncoming: boolean;
  connectedPeersCount: number;
}

export interface OpenVpnClientProfile {
  id: string;
  name: string;
  remoteHost: string;
  port: number;
  protocol: 'udp' | 'tcp';
  cipher: 'AES-256-GCM' | 'CHACHA20-POLY1305' | 'AES-128-GCM';
  authType: 'Zertifikat + TLS-Crypt' | 'Benutzer/Passwort + CA' | 'Inline .ovpn';
  username: string;
  routeNoPull: boolean;
  killSwitch: boolean;
  autostart: boolean;
  connected: boolean;
  assignedIp: string;
  rawOvpnSnippet?: string;
}

export interface ZfsSpecialVdev {
  id: string;
  poolName: string;
  vdevType: 'SLOG (ZIL)' | 'L2ARC (Cache)' | 'Special Metadata' | 'Hot Spare' | 'dRAID';
  devices: string[];
  status: 'ONLINE' | 'AVAIL';
  capacityGb: number;
  note: string;
}

export interface MdRaidArray {
  id: string;
  devicePath: string;
  name: string;
  level: 'RAID0' | 'RAID1' | 'RAID5' | 'RAID6' | 'RAID10';
  devices: string[];
  filesystem: 'XFS' | 'ext4' | 'Btrfs';
  mountpoint: string;
  state: 'clean' | 'resyncing' | 'degraded';
  capacityGb: number;
  chunkSizeKb: number;
}

export interface MergerFsPool {
  id: string;
  name: string;
  mountpoint: string;
  branches: string[];
  createPolicy: 'epmfs' | 'mfs' | 'lfs' | 'ff';
  minFreeSpaceGb: number;
  moveOnEnospc: boolean;
  enabled: boolean;
}

export interface SnapRaidConfig {
  enabled: boolean;
  parityDisks: string[];
  dataDisks: Array<{ name: string; mountpoint: string }>;
  contentFiles: string[];
  autoSyncCron: string;
  scrubPercent: number;
  lastSync: string;
  lastScrub: string;
  status: 'Synchron' | 'Sync läuft' | 'Scrub läuft';
}

export interface BitwardenCliConfig {
  enabled: boolean;
  providerFlavor?: 'Vaultwarden (Self-Hosted)' | 'Bitwarden Cloud (EU)' | 'Bitwarden Cloud (US)';
  serverUrl: string;
  email: string;
  authMode: 'API-Key (BW_CLIENTID/SECRET)' | 'Master-Passwort + Session';
  clientId?: string;
  clientSecretConfigured?: boolean;
  customCaCertPath?: string;
  vaultFolder?: string;
  autoUnlockZfsOnBoot?: boolean;
  sessionStatus: 'Entsperrt (BW_SESSION aktiv)' | 'Gesperrt' | 'Nicht angemeldet';
  lastSync: string;
  autoLockMinutes: number;
  pqcTlsEnforced: boolean;
}

export interface VeraCryptContainer {
  id: string;
  name: string;
  containerPath: string;
  mountpoint: string;
  slot: number;
  cipher: 'AES-Twofish-Serpent' | 'AES' | 'Serpent' | 'Camellia';
  hash: 'SHA-512' | 'Whirlpool' | 'BLAKE2s-256';
  filesystem: 'ext4' | 'XFS' | 'Btrfs' | 'exFAT';
  pim: number;
  bitwardenItemId: string;
  bitwardenItemName: string;
  useKeyfileFromBwAttachment: boolean;
  keyfileAttachmentName: string;
  mounted: boolean;
  shareAsSmb: boolean;
  smbShareName: string;
  shareAsNfs: boolean;
  readonly: boolean;
  sizeGb: number;
  lastMountedAt: string;
}

export interface S3ObjectStorageConfig {
  enabled: boolean;
  engine: 'RustFS' | 'Garage S3';
  apiPort: number;
  consolePort: number;
  tlsEnabled: boolean;
  pqcTlsHybrid: boolean;
  rootUser: string;
  region: string;
  buckets: Array<{
    id: string;
    name: string;
    path: string;
    policy: 'private' | 'public-read' | 'readonly';
    versioning: boolean;
    objectLock: boolean;
    usedGb: number;
    validUsers?: string[];
    validGroups?: string[];
    adLdapGroups?: string[];
    readList?: string[];
  }>;
  accessKeys?: Array<{
    id: string;
    accessKeyId: string;
    label: string;
    permission: 'readwrite' | 'readonly';
    createdAt: string;
    lastUsed?: string;
  }>;
  lifecycleRules?: Array<{
    id: string;
    bucketName: string;
    prefix: string;
    expireDays: number;
    enabled: boolean;
  }>;
}

export interface WebDavConfig {
  enabled: boolean;
  port: number;
  tlsEnabled: boolean;
  pqcTlsHybrid: boolean;
  authMode: 'PAM / AD' | 'htpasswd';
  shares: Array<{
    id: string;
    name: string;
    urlPath: string;
    localPath: string;
    readonly: boolean;
    enabled: boolean;
    validUsers?: string[];
    validGroups?: string[];
    adLdapGroups?: string[];
    readList?: string[];
  }>;
}

export interface TimeMachineConfig {
  enabled: boolean;
  bonjourName: string;
  advertiseAvahi: boolean;
  maxQuotaGb: number;
  targets: Array<{
    id: string;
    shareName: string;
    path: string;
    quotaGb: number;
    activeMacs: number;
    enabled: boolean;
    validUsers?: string[];
    validGroups?: string[];
    adLdapGroups?: string[];
    readList?: string[];
  }>;
}

export interface AfpConfig {
  enabled: boolean;
  netatalkVersion: string;
  uamList: string;
  zeroConf: boolean;
  volumes: Array<{
    id: string;
    name: string;
    path: string;
    timeMachineCompat: boolean;
    readonly: boolean;
    enabled: boolean;
    validUsers?: string[];
    validGroups?: string[];
    adLdapGroups?: string[];
    readList?: string[];
  }>;
}

export interface DlnaConfig {
  enabled: boolean;
  friendlyName: string;
  port: number;
  inotify: boolean;
  transcodeProfile: 'Direkt (Original)' | 'VAAPI Hardware';
  mediaDirs: Array<{
    id: string;
    path: string;
    mediaType: 'A,V,P (Alle)' | 'V (Video)' | 'A (Audio)' | 'P (Fotos)';
    enabled: boolean;
    validUsers?: string[];
    validGroups?: string[];
    adLdapGroups?: string[];
    readList?: string[];
  }>;
}

export interface ZfsReplicationJob {
  id: string;
  name: string;
  sourceDataset: string;
  targetHost: string;
  targetDataset: string;
  direction: 'Push' | 'Pull';
  transport: 'SSH (PQC ML-KEM-768)' | 'SSH (Ed25519)' | 'Netcat/mbuffer';
  compression: 'zstd' | 'lz4' | 'none';
  schedule: string;
  recursive: boolean;
  enabled: boolean;
  lastRun: string;
  lastStatus: 'Synchron' | 'Läuft' | 'Pausiert';
  transferredGb: number;
}

export interface RsyncJob {
  id: string;
  name: string;
  mode: 'SSH Push' | 'SSH Pull' | 'Rsync Daemon (Modul)';
  source: string;
  destination: string;
  archiveFlags: string;
  deleteExtra: boolean;
  bandwidthKbps: number;
  schedule: string;
  enabled: boolean;
  lastRun: string;
  status: 'OK' | 'Läuft' | 'Pausiert';
}

export interface SyncthingConfig {
  enabled: boolean;
  guiPort: number;
  deviceId: string;
  relaysEnabled: boolean;
  localDiscovery: boolean;
  folders: Array<{
    id: string;
    label: string;
    folderId: string;
    path: string;
    type: 'Send & Receive' | 'Send Only' | 'Receive Only';
    versioning: 'Staggered' | 'Trashcan' | 'Keine';
    peersCount: number;
    state: 'Aktuell' | 'Synchronisiert' | 'Pausiert';
    enabled: boolean;
  }>;
}

export interface NetworkBond {
  id: string;
  name: string;
  mode: '802.3ad (LACP)' | 'active-backup' | 'balance-alb';
  slaves: string[];
  lacpRate: 'fast' | 'slow';
  xmitHashPolicy: 'layer3+4' | 'layer2+3' | 'layer2';
  ipv4: string;
  mtu: number;
  status: 'UP' | 'DEGRADED';
}

export interface NetworkVlan {
  id: string;
  name: string;
  parentInterface: string;
  vlanId: number;
  ipv4: string;
  mtu: number;
  purpose: string;
  enabled: boolean;
}

export interface DockerStack {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  servicesCount: number;
  composeYaml: string;
  updatedAt: string;
}

export interface DockerImage {
  id: string;
  repository: string;
  tag: string;
  sizeMb: number;
  created: string;
  inUse: boolean;
}

export interface DockerVolume {
  id: string;
  name: string;
  driver: string;
  mountpoint: string;
  pool: string;
  sizeGb: number;
}

export interface DockerNetwork {
  id: string;
  name: string;
  driver: 'bridge' | 'macvlan' | 'overlay' | 'host';
  subnet: string;
  gateway: string;
  containersCount: number;
}

export interface KvmVirtualMachine {
  id: string;
  name: string;
  osType: 'Linux (Arch/Debian)' | 'Windows Server 2025' | 'Windows 11' | 'FreeBSD / OPNsense';
  status: 'running' | 'stopped' | 'paused';
  vcpus: number;
  ramGb: number;
  diskPath: string;
  diskSizeGb: number;
  bridge: string;
  vlanId: number | null;
  uefiOvmf: boolean;
  tpm2: boolean;
  autostart: boolean;
  vncPort: number;
  cpuUsagePct: number;
  ipAddress: string;
}

export interface UpsNutConfig {
  enabled: boolean;
  mode: 'netserver (Master)' | 'netclient (Slave)' | 'standalone';
  upsName: string;
  driver: string;
  port: string;
  model: string;
  status: 'OL (Netzbetrieb)' | 'OB (Batterie)' | 'LB (Kritisch)';
  batteryChargePct: number;
  runtimeMinutes: number;
  loadPct: number;
  inputVoltage: number;
  shutdownBatteryPct: number;
  shutdownTimerSec: number;
}

export interface SnmpConfig {
  enabled: boolean;
  version: 'v3 (AuthPriv)' | 'v2c + v3' | 'v2c';
  port: number;
  sysLocation: string;
  sysContact: string;
  v2Community: string;
  v3User: string;
  v3AuthProto: 'SHA-256' | 'SHA-512';
  v3PrivProto: 'AES-256' | 'AES-128';
  trapHost: string;
}

export interface IpmiConfig {
  enabled: boolean;
  bmcIp: string;
  bmcUser: string;
  firmwareVersion: string;
  powerState: 'ON' | 'OFF';
  cpuTempC: number;
  ambientTempC: number;
  psuWatts: number;
  fans: Array<{ name: string; rpm: number; status: 'OK' | 'WARN' }>;
  voltages: Array<{ rail: string; volts: number; status: 'OK' | 'WARN' }>;
}

export interface LetsEncryptConfig {
  enabled: boolean;
  client: 'certbot' | 'acme.sh';
  email: string;
  challengeType: 'DNS-01 (Cloudflare/Hetzner)' | 'HTTP-01 (Nginx)';
  dnsProvider: string;
  keyType: 'ECDSA P-384 + PQC Hybrid TLS' | 'ECDSA P-256' | 'RSA 4096';
  autoRenew: boolean;
  certificates: Array<{
    id: string;
    domain: string;
    issuer: string;
    expiresAt: string;
    services: string[];
    status: 'Gültig' | 'Erneuerung';
  }>;
}

export interface WebAuthnCredentialRecord {
  id: string;
  username: string;
  label: string;
  aaguid: string;
  deviceModel: string;
  algorithm: 'ES256' | 'RS256' | 'EdDSA';
  transports: string[];
  authenticatorAttachment: 'cross-platform' | 'platform' | 'unknown';
  residentKey: boolean;
  userVerified: boolean;
  signCount: number;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface YubiKeySmartCardDevice {
  id: string;
  vendor: string;
  model: string;
  serial: string;
  firmware: string;
  busDevice: string;
  interfaces: string[]; // e.g. ['FIDO2', 'PIV Smart-Card', 'OpenPGP', 'CCID']
  pivReady: boolean;
  fido2Ready: boolean;
  detectedVia: 'ykman' | 'pkcs11' | 'pcsc' | 'lsusb' | 'preview';
}

export interface YubiKeyPivBinding {
  id: string;
  username: string;
  label: string;
  serial: string;
  pivSlot: '9a' | '9c' | '9d' | '9e';
  subjectCn: string;
  issuerCn: string;
  fingerprintSha256: string;
  keyAlgorithm: string;
  validFrom: string;
  validTo: string;
  expired: boolean;
  boundAt: string;
  lastVerifiedAt: string | null;
}

export interface Hardware2faPolicy {
  fido2WebAuthnEnabled: boolean;
  yubikeySmartCardEnabled: boolean;
  requireHardware2faForWebUi: boolean;
  requireUserVerification: boolean;
  allowPasskeysPlatform: boolean;
  pamU2fEnabled: boolean;
  pamPkcs11Enabled: boolean;
  sshSkKeysAllowed: boolean;
  defaultPivSlot: '9a' | '9c' | '9d' | '9e';
  rpName: string;
}

export interface TwoFactorConfig {
  enabled: boolean;
  requireForAdmins: boolean;
  requireForSsh: boolean;
  totpIssuer: string;
  fido2WebAuthnEnabled: boolean;
  yubikeySmartCardEnabled?: boolean;
  requireHardware2faForWebUi?: boolean;
  requireUserVerification?: boolean;
  pamU2fEnabled?: boolean;
  pamPkcs11Enabled?: boolean;
  sshSkKeysAllowed?: boolean;
  backupCodesRemaining: number;
  enrolledUsers: Array<{
    username: string;
    totpEnabled: boolean;
    fido2Keys: number;
    smartCards?: number;
    lastVerified: string;
  }>;
  webAuthnCredentials?: WebAuthnCredentialRecord[];
  smartCardBindings?: YubiKeyPivBinding[];
}

export interface BootEnvironment {
  id: string;
  name: string;
  datasetOrSubvol: string;
  fsType: 'ZFS' | 'Btrfs';
  kernelVersion: string;
  createdAt: string;
  sizeMb: number;
  activeNow: boolean;
  activeNextBoot: boolean;
  protected: boolean;
  note: string;
}

export interface PqcSecurityConfig {
  enabled: boolean;
  kemAlgorithm: 'ML-KEM-768 + X25519 (FIPS 203)' | 'ML-KEM-1024 + X25519 (FIPS 203)';
  sigAlgorithm: 'ML-DSA-65 (FIPS 204)' | 'ML-DSA-87 (FIPS 204)';
  symmetricCipher: 'AES-256-GCM (Grover-resistent)';
  kdfAlgorithm: 'PBKDF2-HMAC-SHA-512 / Argon2id';
  sshPqcKex: boolean;
  tlsPqcHybrid: boolean;
  wireguardRosenpass: boolean;
  lastBackupAt: string;
}

export type SensorCategory = 'cpu' | 'nvme' | 'motherboard';

export interface HardwareSensorReading {
  id: string;
  chip: string;
  adapter: string;
  label: string;
  category: SensorCategory;
  deviceRef?: string;
  currentC: number;
  minC: number;
  maxC: number;
  highC: number;
  critC: number;
}

export interface FanPwmSensor {
  id: string;
  chip: string;
  label: string;
  rpm: number;
  pwmPct: number;
  minRpm: number;
  mode: 'Auto (SmartFan)' | 'Silent' | 'Performance' | 'Manuell';
  hwmonPath?: string;
}

export interface LmSensorsModule {
  name: string;
  chip: string;
  bus: string;
  loaded: boolean;
  autoload: boolean;
}

export interface LmSensorsConfig {
  enabled: boolean;
  pollingIntervalSec: 1 | 2 | 5 | 10;
  unit: 'C' | 'F';
  lastDetectRun: string;
  alertThresholds: {
    cpuWarnC: number;
    cpuCritC: number;
    nvmeWarnC: number;
    nvmeCritC: number;
    boardWarnC: number;
    boardCritC: number;
    fanMinRpm: number;
    emailAlerts: boolean;
    snmpTraps: boolean;
  };
  modules: LmSensorsModule[];
  sensors: HardwareSensorReading[];
  fans: FanPwmSensor[];
}

export type ForeignFilesystemType =
  | 'FAT32'
  | 'NTFS'
  | 'ReFS'
  | 'ext2'
  | 'ext3'
  | 'ext4'
  | 'UFS'
  | 'VMFS';

export interface ForeignMountFolder {
  name: string;
  sizeGb: number;
  files: number;
}

export interface ForeignMountDevice {
  id: string;
  devicePath: string;
  label: string;
  model: string;
  busType: 'USB 3.2 Gen 2' | 'SATA Hot-Swap' | 'eSATA / SAS' | 'USB-C NVMe Adapter';
  filesystem: ForeignFilesystemType;
  fsDriver: string;
  mountOptions: string;
  mountpoint: string;
  capacityGb: number;
  usedGb: number;
  fileCountEstimate: number;
  mounted: boolean;
  detectedAt: string;
  importStatus: 'Nicht importiert' | 'Import läuft' | 'Importiert';
  lastImportedTarget?: string;
  sampleFolders: ForeignMountFolder[];
}

export interface ForeignImportJob {
  id: string;
  sourceDeviceId: string;
  sourceLabel: string;
  sourceFs: ForeignFilesystemType;
  targetPoolName: string;
  targetPath: string;
  verifyChecksums: boolean;
  preserveTimestamps: boolean;
  createPreSnapshot: boolean;
  unmountAfterImport: boolean;
  copiedGb: number;
  totalGb: number;
  startedAt: string;
  completedAt: string;
  status: 'Abgeschlossen' | 'Fehlgeschlagen';
}

export interface LxdeContainer {
  id: string;
  name: string;
  baseDistro: 'Arch Linux + LXDE' | 'Debian 12 + LXDE' | 'Ubuntu 24.04 + LXDE';
  runtime: 'Docker (KasmVNC / noVNC)' | 'LXC / Incus System-Container';
  image: string;
  status: 'running' | 'stopped';
  webVncPort: number;
  rdpPort: number;
  resolution: '1920x1080' | '2560x1440' | '1600x900' | '1280x720';
  cpuCores: number;
  ramLimitGb: number;
  homeVolumePath: string;
  sharedNasMount: string;
  gpuVaapi: boolean;
  audioEnabled: boolean;
  clipboardSync: boolean;
  username: string;
  uptime: string;
  cpuPct: number;
  memoryMb: number;
}

export type NvmeAlertMetric =
  | 'nvme_temp_c'
  | 'hdd_temp_c'
  | 'nvme_wear_pct'
  | 'nvme_spare_pct'
  | 'nvme_media_errors'
  | 'nvme_throttling_min'
  | 'reallocated_sectors'
  | 'pending_sectors'
  | 'failure_risk_pct';

export interface NvmeAlertRule {
  id: string;
  name: string;
  metric: NvmeAlertMetric;
  operator: '>=' | '<=' | '>';
  threshold: number;
  unit: '°C' | '%' | 'Fehler' | 'min' | 'Sektoren';
  durationSec: number;
  severity: 'Warnung' | 'Kritisch';
  targetScope: string;
  channels: Array<'email' | 'webhook'>;
  cooldownMin: number;
  enabled: boolean;
  lastTriggeredAt?: string;
}

export interface NvmeWebhookEndpoint {
  id: string;
  name: string;
  provider: 'Slack' | 'Discord' | 'Gotify' | 'ntfy' | 'PagerDuty' | 'Custom JSON';
  url: string;
  authHeaderEnabled: boolean;
  enabled: boolean;
  lastStatus: 'Bereit' | 'Zugestellt' | 'Fehler';
  lastSentAt: string;
}

export interface NvmeAlertEvent {
  id: string;
  timestamp: string;
  ruleName: string;
  devicePath: string;
  metricSummary: string;
  severity: 'Warnung' | 'Kritisch' | 'Test';
  channelSummary: string;
  deliveryStatus: 'Zugestellt' | 'Test erfolgreich' | 'Fehlgeschlagen';
}

export interface SmartEmailRecipientRoute {
  email: string;
  label: string;
  minSeverity: 'Warnung' | 'Kritisch';
  includeDailyDigest: boolean;
}

export interface SmartEmailPolicy {
  subjectPrefix: string;
  replyTo: string;
  cooldownMin: number;
  dailyDigestEnabled: boolean;
  dailyDigestTime: string;
  attachSmartRawReport: boolean;
  triggers: {
    nvmeTempWarn: boolean;
    nvmeTempCrit: boolean;
    hddTempCrit: boolean;
    smartReallocatedSectors: boolean;
    smartPendingUncorrectable: boolean;
    nvmeCriticalWarningBit: boolean;
    nvmeMediaIntegrityErrors: boolean;
    nvmeLowSpare: boolean;
    predictiveFailureRisk: boolean;
  };
  recipientRoutes: SmartEmailRecipientRoute[];
}

export interface SmartEmailDispatchRecord {
  id: string;
  timestamp: string;
  category: 'SMART-Anomalie' | 'NVMe-Temperatur' | 'Prädiktiv' | 'Test' | 'Tagesbericht';
  severity: 'Kritisch' | 'Warnung' | 'Info';
  devicePath: string;
  subject: string;
  recipients: string[];
  smtpRelay: string;
  metricSummary: string;
  bodyPreview: string;
  deliveryStatus: 'Zugestellt' | 'Simuliert' | 'Fehlgeschlagen';
  latencyMs: number;
}

export interface NvmeAlertingConfig {
  enabled: boolean;
  smtp: {
    enabled: boolean;
    host: string;
    port: number;
    tlsMode: 'STARTTLS' | 'SMTPS (TLS 1.3)' | 'Keine';
    username: string;
    fromAddress: string;
    recipients: string[];
  };
  emailPolicy?: SmartEmailPolicy;
  emailDispatchLog?: SmartEmailDispatchRecord[];
  webhooks: NvmeWebhookEndpoint[];
  rules: NvmeAlertRule[];
  history: NvmeAlertEvent[];
}

export interface IscsiLunSnapshot {
  id: string;
  name: string;
  createdAt: string;
  sizeGb: number;
}

export interface IscsiLun {
  id: string;
  lunId: number;
  name: string;
  backstoreType: 'zvol' | 'block' | 'fileio';
  backingPath: string;
  sizeGb: number;
  blockSize: 512 | 4096;
  writeBack: boolean;
  readOnly: boolean;
  online: boolean;
  provisioning?: 'thin' | 'thick';
  vaaiOdx?: boolean;
  unmapTrim?: boolean;
  fua?: boolean;
  snapshots?: IscsiLunSnapshot[];
}

export interface IscsiMaskingRule {
  initiatorIqn: string;
  access: 'rw' | 'ro' | 'deny';
}

export interface IscsiTarget {
  id: string;
  iqn: string;
  alias: string;
  portalIp: string;
  portalPort: number;
  chapEnabled: boolean;
  chapUser: string;
  chapMutual: boolean;
  enabled: boolean;
  allowedInitiators: string[];
  activeSessions: number;
  luns: IscsiLun[];
  headerDigest?: boolean;
  dataDigest?: boolean;
  allowMultipleSessions?: boolean;
  defaultAccess?: 'rw' | 'ro' | 'deny';
  lunMasking?: IscsiMaskingRule[];
}

export interface QnapIscsiSettings {
  isnsEnabled: boolean;
  isnsServer: string;
  isnsPort: number;
  headerDigestDefault: boolean;
  dataDigestDefault: boolean;
  multipleSessionsDefault: boolean;
  portalPort: number;
  updatedAt?: string | null;
}

export interface LiveIscsiSession {
  targetIqn: string;
  initiatorIqn: string;
  portalIp: string;
  state: string;
}

export interface RemoteIscsiVirtualDisk {
  id: string;
  portal: string;
  targetIqn: string;
  connected: boolean;
  devicePath?: string | null;
  connectedAt?: string | null;
}

export interface QnapIscsiOverview {
  ok: boolean;
  serviceActive: boolean;
  serviceEnabled: boolean;
  hostIp: string;
  tools: {
    targetcli: boolean;
    iscsiadm: boolean;
    zfs: boolean;
    isns: boolean;
  };
  settings: QnapIscsiSettings;
  sessions: LiveIscsiSession[];
  remoteDisks: RemoteIscsiVirtualDisk[];
}

export interface VirtualDiskPartition {
  device: string;
  fstype: string;
  label: string;
  sizeBytes: number;
  mountpoint: string | null;
  mode?: 'rw' | 'ro';
}

export interface VirtualDiskMountRecord {
  id: string;
  imagePath: string;
  format: 'vhdx' | 'vmdk';
  nbdDevice: string;
  mode: 'rw' | 'ro';
  mountBase: string;
  mountedAt: string;
  sizeBytes: number;
  virtualSizeBytes: number;
  partitions: VirtualDiskPartition[];
}

export interface DiscoveredVirtualDiskImage {
  path: string;
  name: string;
  format: 'vhdx' | 'vmdk';
  sizeBytes: number;
  mtimeIso: string;
  mounted: boolean;
}

export interface VirtualDiskStatus {
  ok: boolean;
  mountRoot: string;
  tools: {
    qemuNbd: boolean;
    qemuImg: boolean;
    nbdModuleLoaded: boolean;
    ntfs3g: boolean;
  };
  mounts: VirtualDiskMountRecord[];
  discoveredImages: DiscoveredVirtualDiskImage[];
}

export type IsoMountMode = 'drive' | 'share-folder';
export type OpticalImageFormat = 'iso' | 'udf' | 'cue' | 'bin';
export type BinSectorMode = 'auto' | 'mode1_2352' | 'mode2_2352' | 'mode2_2336' | 'mode1_2048';

export interface OpticalTrackInfo {
  trackNumber: number;
  mode: string;
  modeKey: string;
  isDataTrack: boolean;
  sectorSize: number;
  dataOffset: number;
  startSector: number;
  endSector: number;
  sectorCount: number;
  sizeBytes: number;
  binPath: string | null;
}

export interface OpticalImageInspection {
  ok: boolean;
  format: OpticalImageFormat;
  sourcePath: string;
  fileName: string;
  sizeBytes: number;
  needsConversion: boolean;
  companionPath: string | null;
  detectedSectorMode: string | null;
  defaultTrackNumber: number | null;
  tracks: OpticalTrackInfo[];
}

export interface IsoMountOptions {
  fsType: 'auto' | 'iso9660' | 'udf';
  charset: 'utf8' | 'iso8859-1' | 'default';
  rockRidge: boolean;
  joliet: boolean;
  unhide: boolean;
  allowAllUsers: boolean;
  uid?: number | null;
  gid?: number | null;
  persistOnBoot: boolean;
  cueTrack?: number | null;
  binSectorMode?: BinSectorMode;
}

export interface IsoMountRecord {
  id: string;
  isoPath: string;
  backingIsoPath?: string;
  convertedCachePath?: string | null;
  sourceFormat?: OpticalImageFormat;
  companionPath?: string | null;
  cueTrackNumber?: number | null;
  sectorMode?: string | null;
  fileName: string;
  mountMode: IsoMountMode;
  mountpoint: string;
  shareName: string | null;
  sharePath: string | null;
  subfolderName: string | null;
  loopDevice: string;
  detectedFs: string;
  sizeBytes: number;
  mounted: boolean;
  mountedAt: string;
  options: IsoMountOptions;
}

export interface DiscoveredIsoImage {
  path: string;
  name: string;
  format?: OpticalImageFormat;
  companionCuePath?: string | null;
  sizeBytes: number;
  mtimeIso: string;
  mounted: boolean;
}

export interface IsoMountShareOption {
  name: string;
  path: string;
  kind: 'smb' | 'pool';
}

export interface IsoMountStatus {
  ok: boolean;
  driveMountRoot: string;
  cueBinCacheDir?: string;
  tools: {
    mount: boolean;
    losetup: boolean;
    blkid: boolean;
    cueBinNative?: boolean;
    bchunk?: boolean;
  };
  shares: IsoMountShareOption[];
  mounts: IsoMountRecord[];
  discoveredIsos: DiscoveredIsoImage[];
}

export interface ScsiPassthroughDevice {
  id: string;
  hctl: string;
  kind: 'optical' | 'tape' | 'changer';
  scsiType: string;
  vendor: string;
  model: string;
  revision: string;
  devicePath: string;
  sgDev: string;
  transport: string;
  ltoGeneration: string | null;
  mediaLoaded: boolean;
  exported: boolean;
  iqn: string;
  backstoreName: string;
  readOnly: boolean;
  portalIp: string;
  portalPort: number;
}

export interface IscsiPassthroughStatus {
  ok: boolean;
  hostIp: string;
  tools: {
    targetcli: boolean;
    lsscsi: boolean;
    mt: boolean;
    sgUtils: boolean;
    pscsiLoaded: boolean;
  };
  devices: ScsiPassthroughDevice[];
  exports: Array<{
    id: string;
    hctl: string;
    kind: 'optical' | 'tape' | 'changer';
    devicePath: string;
    sgDev: string;
    iqn: string;
    backstoreName: string;
    portalIp: string;
    portalPort: number;
    readOnly: boolean;
    allowedInitiator: string;
    exportedAt: string;
  }>;
}

export interface UsbIpDevice {
  busId: string;
  vidPid: string;
  vendor: string;
  product: string;
  serial: string;
  speedMbps: number;
  devicePath: string;
  sizeGb: number;
  removable: boolean;
  mounted: boolean;
  mountpoints: string[];
  partitions: Array<{ path: string; mountpoint: string; fstype: string }>;
  bound: boolean;
  isSystemDisk: boolean;
}

export interface UsbIpStatus {
  ok: boolean;
  hostIp: string;
  port: number;
  daemonActive: boolean;
  modules: {
    usbipCore: boolean;
    usbipHost: boolean;
  };
  tools: {
    usbipInstalled: boolean;
    usbipdInstalled: boolean;
  };
  devices: UsbIpDevice[];
}

export interface ZfsEncryptedDataset {
  id: string;
  dataset: string;
  poolName: string;
  mountpoint: string;
  cipher: 'aes-256-gcm' | 'aes-256-ccm';
  keyFormat: 'raw' | 'hex' | 'passphrase';
  keySource: 'bitwarden-cli' | 'passphrase' | 'keyfile';
  bitwardenItemId: string;
  bitwardenItemName: string;
  bitwardenField: 'password' | 'notes' | 'custom_zfs_key';
  keyStatus: 'available' | 'unavailable';
  mounted: boolean;
  autoUnlockBoot: boolean;
  lastKeyRotation: string;
  usedGb: number;
}

export interface PciPassthroughDevice {
  id: string;
  pciAddress: string;
  vendorDeviceId: string;
  deviceClass: 'GPU' | 'HBA / Storage' | 'Netzwerk (NIC)' | 'NVMe Controller' | 'USB Controller';
  name: string;
  currentDriver: string;
  vfioBound: boolean;
  assignedVmId: string | null;
  resetSupported: boolean;
}

export interface IommuGroup {
  groupId: number;
  isolationStatus: 'Sauber isoliert' | 'Geteilt (ACS empfohlen)';
  devices: PciPassthroughDevice[];
}

export interface IommuConfig {
  cpuVendor: 'intel' | 'amd';
  iommuEnabled: boolean;
  iommuPt: boolean;
  acsOverride: boolean;
  allowUnsafeInterrupts: boolean;
  vfioEarlyLoad: boolean;
}

export interface WormSnapshotLock {
  id: string;
  snapshotName: string;
  dataset: string;
  holdTag: string;
  createdAt: string;
  retainUntil: string;
  retentionDays: number;
  complianceMode: 'Governance' | 'Compliance (Unlöschbar)';
  sizeGb: number;
  immutableVerified: boolean;
}

export interface RansomwareAlertEvent {
  id: string;
  timestamp: string;
  shareName: string;
  dataset: string;
  clientIp: string;
  username: string;
  triggerReason: string;
  modifiedFilesPerMin: number;
  entropyScore: number;
  severity: 'Kritisch' | 'Warnung' | 'Info';
  autoActionTaken: string;
  resolved: boolean;
}

export interface RansomwareGuardConfig {
  enabled: boolean;
  autoWormSnapshotOnAlert: boolean;
  autoFreezeSmbOnAlert: boolean;
  maxModifiedFilesPerMin: number;
  entropyThreshold: number;
  honeypotEnabled: boolean;
  honeypotPath: string;
  suspiciousExtensions: string[];
  quarantinedShares: string[];
  alerts: RansomwareAlertEvent[];
}

export interface K3sNode {
  id: string;
  name: string;
  role: 'control-plane,master' | 'control-plane,etcd,master' | 'worker';
  ipAddress: string;
  status: 'Ready' | 'SchedulingDisabled' | 'NotReady';
  k3sVersion: string;
  osImage: string;
  cpuCores: number;
  ramGb: number;
  podsRunning: number;
  podsCapacity: number;
  uptime: string;
}

export interface K3sWorkload {
  id: string;
  name: string;
  namespace: string;
  kind: 'Deployment' | 'StatefulSet' | 'DaemonSet';
  image: string;
  replicas: number;
  readyReplicas: number;
  ports: string;
  ingressHost?: string;
  storageClass?: string;
  pvcSizeGb?: number;
  cpuMillicores: number;
  memoryMb: number;
  status: 'Running' | 'Scaling' | 'Stopped';
  age: string;
}

export interface K3sStorageClass {
  id: string;
  name: string;
  provisioner: string;
  reclaimPolicy: 'Delete' | 'Retain';
  volumeBindingMode: 'WaitForFirstConsumer' | 'Immediate';
  backingPool: string;
  isDefault: boolean;
  pvcCount: number;
}

export interface K3sHelmChart {
  id: string;
  name: string;
  repo: string;
  namespace: string;
  version: string;
  description: string;
  installed: boolean;
}

export interface K3sClusterConfig {
  enabled: boolean;
  autoInstallOnFirstBoot: boolean;
  role: 'server' | 'ha-embedded-etcd' | 'agent';
  k3sVersion: string;
  clusterCidr: string;
  serviceCidr: string;
  clusterDomain: string;
  nodeIp: string;
  apiPort: number;
  tlsSan: string[];
  flannelBackend: 'vxlan' | 'wireguard-native' | 'host-gw' | 'none';
  traefikEnabled: boolean;
  servicelbEnabled: boolean;
  localPathProvisioner: boolean;
  localPathBaseDir: string;
  zfsCsiEnabled: boolean;
  writeKubeconfigMode: '0640' | '0600' | '0644';
  joinToken: string;
  nodes: K3sNode[];
  workloads: K3sWorkload[];
  storageClasses: K3sStorageClass[];
  helmCharts: K3sHelmChart[];
}

// Feature 1: Zentraler Audit-Log & Forensik-Viewer
export interface AuditLogConfig {
  smbFullAuditEnabled: boolean;
  smbAuditSuccessOps: string[];
  smbAuditFailureOps: string[];
  remoteSyslogEnabled: boolean;
  remoteSyslogHost: string;
  remoteSyslogPort: number;
  remoteSyslogProtocol: 'udp' | 'tcp';
  retentionDays: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  category: 'admin' | 'smb' | 'ssh' | 'firewall';
  severity: 'INFO' | 'WARN' | 'CRIT';
  user: string;
  sourceIp: string;
  action: string;
  target: string;
  detail: string;
}

// Feature 2: Speicher-Quotas & Speicherplatz-Analyser
export interface StorageQuotaEntry {
  datasetOrPath: string;
  fsType: 'ZFS' | 'Btrfs';
  usedBytes: number;
  quotaBytes: number | null;
  refQuotaBytes: number | null;
  availableBytes: number;
  usedPct: number;
}

export interface StorageAnalyzerDirEntry {
  path: string;
  sizeBytes: number;
  fileCount: number;
}

export interface StorageAnalyzerFileEntry {
  path: string;
  sizeBytes: number;
  mtimeIso: string;
  ageDays: number;
}

export interface StorageDuplicateGroup {
  sha256: string;
  sizeBytes: number;
  reclaimableBytes: number;
  files: string[];
}

export interface StorageScanResult {
  rootPath: string;
  scannedAt: string;
  durationMs: number;
  totalFilesScanned: number;
  totalBytesScanned: number;
  truncated: boolean;
  topDirectories: StorageAnalyzerDirEntry[];
  largestFiles: StorageAnalyzerFileEntry[];
  oldestFiles: StorageAnalyzerFileEntry[];
  duplicateGroups: StorageDuplicateGroup[];
  totalDuplicateBytes: number;
}

// Feature 4: Automatisierter Scrub- & SMART-Test-Kalender
export interface MaintenanceScheduleJob {
  id: string;
  label: string;
  kind: 'zfs-scrub' | 'btrfs-scrub' | 'smart-short' | 'smart-long';
  target: string; // pool name, mountpoint, or /dev/disk or 'ALL_DISKS'
  cadence: 'weekly' | 'biweekly' | 'monthly';
  weekday: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  time: string; // HH:MM
  staggerMinutes: number;
  alertOnError: boolean;
  enabled: boolean;
  lastRunAt?: string;
  lastResult?: 'OK' | 'WARN' | 'ERROR' | 'Ausstehend';
  lastDetail?: string;
}

export interface MaintenanceCalendarConfig {
  enabled: boolean;
  avoidBackupWindows: boolean;
  alertEmail: string;
  jobs: MaintenanceScheduleJob[];
}

// Feature 5: Brute-Force- & Intrusion-Schutz + Live Firewall Service-Port Audit
export interface BannedIpEntry {
  ip: string;
  source: 'nftables-ips' | 'fail2ban' | 'manual' | 'webui-bruteforce';
  reason: string;
  bannedAt: string;
  expiresAt?: string;
}

export interface IntrusionPreventionConfig {
  enabled: boolean;
  protectWebUi: boolean;
  protectSsh: boolean;
  protectSmb: boolean;
  maxRetries: number;
  findTimeMinutes: number;
  banTimeMinutes: number;
  whitelistCidrs: string[];
  autoSyncFirewallForActiveServices: boolean;
}

export interface FirewallServicePortStatus {
  service: string;
  unit: string;
  port: number;
  protocol: 'tcp' | 'udp';
  activeOnHost: boolean;
  listening: boolean;
  firewallStatus: 'OPEN' | 'BLOCKED' | 'NOT_RUNNING' | 'NO_FIREWALL';
  detail: string;
}

// v2.58.0 Feature 1: 1-Klick App-Store (Synology Paket-Zentrum)
export interface InstalledAppEntry {
  id: string;
  name: string;
  category: 'Fotos & Medien' | 'Cloud & Dateien' | 'Dokumente & Passwörter' | 'Netzwerk & Schutz';
  port: number;
  dataDir: string;
  composePath: string;
  status: 'running' | 'stopped' | 'error';
  installedAt: string;
  autoOpenFirewall: boolean;
}

export interface AppStoreConfig {
  installedApps: InstalledAppEntry[];
}

// v2.58.0 Feature 3: Automatische USB- & SD-Karten-Sofortkopie
export interface UsbCopyRule {
  id: string;
  label: string;
  deviceMatch: string; // 'ANY_USB' | UUID | Label
  targetDir: string;
  sortByYearMonth: boolean;
  fileFilter: 'all' | 'photos-videos' | 'documents';
  verifySha256: boolean;
  autoEject: boolean;
  enabled: boolean;
}

export interface UsbCopyRunLog {
  id: string;
  timestamp: string;
  deviceLabel: string;
  devicePath: string;
  targetDir: string;
  copiedFiles: number;
  copiedBytes: number;
  verified: boolean;
  status: 'OK' | 'WARN' | 'ERROR';
  message: string;
}

export interface UsbCopyConfig {
  enabled: boolean;
  autoStartOnPlug: boolean;
  autoEjectAfterCopy: boolean;
  rules: UsbCopyRule[];
  history: UsbCopyRunLog[];
}

// v2.58.0 Feature 5: Push-Benachrichtigungen aufs Handy (Telegram, Discord, ntfy, Pushover)
export type PushProviderType = 'telegram' | 'discord' | 'ntfy' | 'pushover';

export interface PushChannelConfig {
  id: string;
  provider: PushProviderType;
  label: string;
  enabled: boolean;
  telegramBotToken?: string;
  telegramChatId?: string;
  discordWebhookUrl?: string;
  ntfyServerUrl?: string;
  ntfyTopic?: string;
  ntfyToken?: string;
  pushoverAppToken?: string;
  pushoverUserKey?: string;
  lastTestAt?: string;
  lastTestStatus?: 'OK' | 'ERROR' | 'Ungetestet';
  lastTestDetail?: string;
}

export interface PushNotificationsConfig {
  enabled: boolean;
  events: {
    diskWarning: boolean;
    backupFailed: boolean;
    adminLogin: boolean;
    ipsBan: boolean;
    usbCopyDone: boolean;
  };
  channels: PushChannelConfig[];
}

// v2.58.0 Feature 6: Energie- & Ruhezeitplan (rtcwake + Backup-/Scrub-/SMB-Schutz)
export interface PowerScheduleRule {
  id: string;
  label: string;
  action: 'shutdown-and-wake' | 'shutdown-only' | 'wake-only';
  weekdays: string; // e.g. 'Mon..Sun', 'Mon..Fri', 'Sat,Sun'
  shutdownTime: string; // HH:MM
  wakeTime: string; // HH:MM
  enabled: boolean;
}

export interface PowerScheduleConfig {
  enabled: boolean;
  guardActiveBackups: boolean;
  guardActiveScrubs: boolean;
  guardActiveSmb: boolean;
  maxDeferMinutes: number;
  rules: PowerScheduleRule[];
}

export interface NasState {
  arctisVersion?: string;
  hostname: string;
  archKernel: string;
  uptimeText: string;
  pools: StoragePool[];
  zfsSpecialVdevs: ZfsSpecialVdev[];
  mdRaidArrays: MdRaidArray[];
  mergerFsPools: MergerFsPool[];
  snapRaid: SnapRaidConfig;
  iscsiTargets: IscsiTarget[];
  zfsEncryptedDatasets: ZfsEncryptedDataset[];
  bitwardenCli: BitwardenCliConfig;
  veraCryptContainers: VeraCryptContainer[];
  foreignMounts: ForeignMountDevice[];
  foreignImportJobs: ForeignImportJob[];
  disks: DiskDevice[];
  snapshots: StorageSnapshot[];
  snapshotSchedules: SnapshotSchedule[];
  bootEnvironments: BootEnvironment[];
  wormLocks: WormSnapshotLock[];
  ransomwareGuard: RansomwareGuardConfig;
  smbMultichannel: SmbMultichannelConfig;
  smbHealth?: SmbHealthStatus;
  smbShares: SmbShare[];
  nfsGlobal: NfsGlobalConfig;
  nfsExports: NfsExport[];
  sftps: SftpsConfig;
  s3Storage: S3ObjectStorageConfig;
  webDav: WebDavConfig;
  timeMachine: TimeMachineConfig;
  afp: AfpConfig;
  dlna: DlnaConfig;
  pxe: PxeServerConfig;
  cloudBackups: CloudBackupJob[];
  zfsReplications: ZfsReplicationJob[];
  rsyncJobs: RsyncJob[];
  syncthing: SyncthingConfig;
  networkInterfaces: NetworkInterface[];
  networkBonds: NetworkBond[];
  networkVlans: NetworkVlan[];
  nicDrivers: NicDriverEntry[];
  wireguard: WireGuardConfig;
  wireguardClients: WireGuardClientProfile[];
  tailscale: TailscaleClientConfig;
  openVpnClients: OpenVpnClientProfile[];
  dockerContainers: DockerContainer[];
  dockerStacks: DockerStack[];
  dockerImages: DockerImage[];
  dockerVolumes: DockerVolume[];
  dockerNetworks: DockerNetwork[];
  k3s: K3sClusterConfig;
  lxdeContainers: LxdeContainer[];
  kvmVms: KvmVirtualMachine[];
  iommuConfig: IommuConfig;
  iommuGroups: IommuGroup[];
  activeHypervisor: HypervisorPlatform;
  hypervisorProfiles: Record<HypervisorPlatform, HypervisorProfile>;
  lmSensors: LmSensorsConfig;
  nvmeAlerting: NvmeAlertingConfig;
  upsNut: UpsNutConfig;
  snmp: SnmpConfig;
  ipmi: IpmiConfig;
  letsEncrypt: LetsEncryptConfig;
  twoFactor: TwoFactorConfig;
  pqcSecurity: PqcSecurityConfig;
  users: NasUser[];
  aclEntries: AclEntry[];
  directoryServices: DirectoryServicesConfig;
  isoConfig: IsoBuilderConfig;
  restoreDrills?: RestoreDrillConfig;
  powerManagement?: PowerManagementConfig;
  auditConfig?: AuditLogConfig;
  maintenanceCalendar?: MaintenanceCalendarConfig;
  intrusionPrevention?: IntrusionPreventionConfig;
  appStore?: AppStoreConfig;
  usbCopy?: UsbCopyConfig;
  pushNotifications?: PushNotificationsConfig;
  powerSchedule?: PowerScheduleConfig;
  liveTelemetry?: {
    cpuUsagePct: number;
    memoryUsedPct: number;
    netMbps: number;
    readMBs: number;
    writeMBs: number;
    collectedAt: string;
  } | null;
}

// ==============================================================================
// v2.71+ Enterprise Modules (Peer DR, SSD Cache/Qtier, LTO/LTFS, Veeam/PBS, CMS, LED/Redfish, V2V)
// ==============================================================================

export interface PeerReplicationTask {
  id: string;
  name: string;
  engine: 'zfs' | 'btrfs';
  sourceDataset: string;
  targetHost: string;
  targetPort: number;
  targetUser: string;
  targetDataset: string;
  transport: 'ssh' | 'wireguard-ssh' | 'local';
  rawEncrypted: boolean;
  incremental: boolean;
  compression: 'zstd' | 'lz4' | 'none';
  bandwidthLimitMbps: number;
  schedule: string;
  retentionSnapshots: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: 'idle' | 'ok' | 'running' | 'error' | 'promoted';
  lastTransferredMb: number;
  lastMessage?: string;
}

export interface PeerReplicationStatus {
  ok: boolean;
  tasks: PeerReplicationTask[];
  datasets: Array<{ name: string; engine: 'zfs' | 'btrfs'; mountpoint: string; usedGb?: number }>;
  tools: { zfs: boolean; btrfs: boolean; ssh: boolean; syncoid: boolean; mbuffer: boolean };
}

export type SsdTierMode = 'zfs-l2arc' | 'zfs-slog' | 'zfs-special' | 'lvmcache-rw' | 'bcache' | 'qtier-auto';

export interface SsdCacheProfile {
  id: string;
  name: string;
  poolName: string;
  mode: SsdTierMode;
  cacheDevices: string[];
  writePolicy: 'read-only' | 'write-through' | 'write-back';
  wearProtectThresholdPct: number;
  qtierSchedule?: string;
  hitRatePct: number;
  dirtyRatioPct: number;
  ssdWearPct: number;
  status: 'active' | 'bypassed-wear' | 'flushing' | 'detached';
  createdAt: string;
}

export interface SsdCacheStatus {
  ok: boolean;
  profiles: SsdCacheProfile[];
  candidateSsds: Array<{ devicePath: string; model: string; sizeGb: number; wearPct: number; transport: string }>;
  tools: { zpool: boolean; lvm: boolean; bcache: boolean; smartctl: boolean };
}

export interface LtoTapeDrive {
  id: string;
  devicePath: string;
  genericScsiPath: string;
  vendor: string;
  model: string;
  generation: string;
  loaded: boolean;
  barcode: string | null;
  wormProtected: boolean;
  ltfsMounted: boolean;
  mountpoint: string | null;
}

export interface LtoCartridgeRecord {
  id: string;
  barcode: string;
  label: string;
  generation: 'LTO-5' | 'LTO-6' | 'LTO-7' | 'LTO-8' | 'LTO-9';
  worm: boolean;
  capacityTb: number;
  usedGb: number;
  location: 'drive' | 'vault-offline' | 'offsite';
  lastArchiveAt: string | null;
  lastSourcePath?: string;
  sha256ManifestCount: number;
}

export interface LtoLtfsStatus {
  ok: boolean;
  drives: LtoTapeDrive[];
  cartridges: LtoCartridgeRecord[];
  mountRoot: string;
  tools: { ltfs: boolean; mkltfs: boolean; mt: boolean; lsscsi: boolean; mtx: boolean };
}

export interface VeeamHardenedRepo {
  id: string;
  name: string;
  mountPath: string;
  repoUser: string;
  retentionDays: number;
  xfsReflinkVerified: boolean;
  sshSingleUseLocked: boolean;
  allowedVeeamIps: string[];
  immutableFilesCount: number;
  usedGb: number;
  status: 'hardened' | 'setup-open' | 'warning';
  createdAt: string;
}

export interface PbsDatastoreRecord {
  id: string;
  name: string;
  path: string;
  pbsPort: number;
  fingerprint: string;
  gcSchedule: string;
  verifySchedule: string;
  keepDaily: number;
  keepWeekly: number;
  keepMonthly: number;
  encryptionEnabled: boolean;
  lastGcAt: string | null;
  lastVerifyAt: string | null;
  status: 'online' | 'verifying' | 'gc-running' | 'standby';
}

export interface EnterpriseBackupTargetsStatus {
  ok: boolean;
  veeamRepos: VeeamHardenedRepo[];
  pbsDatastores: PbsDatastoreRecord[];
  tools: { xfsInfo: boolean; chattr: boolean; lsattr: boolean; pbsManager: boolean; pbsClient: boolean };
}

export interface CmsManagedNode {
  id: string;
  name: string;
  url: string;
  site: string;
  group: string;
  version: string;
  status: 'online' | 'warning' | 'offline' | 'unreachable';
  cpuPct: number;
  ramPct: number;
  storageUsedTb: number;
  storageTotalTb: number;
  smartWarnings: number;
  pendingUpdates: number;
  lastHeartbeatAt: string | null;
  hasToken: boolean;
  policyApplied: boolean;
}

export interface CmsFleetPolicy {
  ntpServer: string;
  syslogTarget: string;
  smartTempWarnC: number;
  enforce2fa: boolean;
  autoSecurityUpdates: boolean;
}

export interface MultiNasCmsStatus {
  ok: boolean;
  localHostname: string;
  localVersion: string;
  nodes: CmsManagedNode[];
  policy: CmsFleetPolicy;
}

export interface EnclosureBaySlot {
  slot: number;
  enclosureId: string;
  devicePath: string | null;
  model: string;
  serial: string;
  sizeGb: number;
  tempC: number;
  smartHealth: 'PASSED' | 'WARN' | 'FAILED' | 'EMPTY';
  ledState: 'normal' | 'locate' | 'fault' | 'rebuild';
}

export interface RedfishBmcConfig {
  enabled: boolean;
  endpointUrl: string;
  username: string;
  hasPassword: boolean;
  verifyTls: boolean;
  lastPowerState: 'On' | 'Off' | 'Unknown';
  chassisIdentifyLed: 'Off' | 'Lit' | 'Blinking';
  bmcFirmware: string;
  systemModel: string;
  selEntries: Array<{ id: string; timestamp: string; severity: 'OK' | 'Warning' | 'Critical'; message: string }>;
}

export interface EnclosureBmcStatus {
  ok: boolean;
  bays: EnclosureBaySlot[];
  enclosures: Array<{ id: string; sgDevice: string; model: string; psuStatus: string; fanRpm: number; tempC: number }>;
  bmc: RedfishBmcConfig;
  tools: { ledctl: boolean; sgSes: boolean; ipmitool: boolean };
}

export type V2vDiskFormat = 'qcow2' | 'raw' | 'vmdk' | 'vhdx';

export interface V2vMigrationJob {
  id: string;
  sourcePath: string;
  sourceFormat: string;
  targetPath: string;
  targetFormat: V2vDiskFormat;
  compression: boolean;
  preallocation: 'off' | 'metadata' | 'falloc';
  importToKvm: boolean;
  vmName?: string;
  vcpus?: number;
  ramMb?: number;
  firmware?: 'uefi' | 'bios';
  status: 'queued' | 'running' | 'completed' | 'error';
  sizeGb: number;
  commandPreview: string;
  createdAt: string;
  completedAt?: string | null;
  message?: string;
}

export interface V2vMigrationStatus {
  ok: boolean;
  jobs: V2vMigrationJob[];
  discoveredDisks: Array<{ path: string; name: string; format: string; sizeGb: number }>;
  tools: { qemuImg: boolean; virsh: boolean; virtV2v: boolean };
}

// ==============================================================================
// v2.71.2 Modules (Paperless Doc Archive, ZeroTier, Cold-Data ILM, IO Profiler, Automation Studio)
// ==============================================================================

export interface ArchivedDocumentRecord {
  id: string;
  fileName: string;
  fullPath: string;
  title: string;
  correspondent: string;
  documentType: 'Rechnung' | 'Vertrag' | 'Steuer' | 'Versicherung' | 'Behörde' | 'Kontoauszug' | 'Sonstiges';
  tags: string[];
  documentDate: string;
  sizeKb: number;
  ocrIndexed: boolean;
  excerpt: string;
}

export interface DocumentArchiveStatus {
  ok: boolean;
  archiveRoot: string;
  documents: ArchivedDocumentRecord[];
  correspondents: string[];
  allTags: string[];
  tools: { pdftotext: boolean; tesseract: boolean; ocrmypdf: boolean };
}

export interface ZeroTierNetworkRecord {
  nwid: string;
  name: string;
  status: 'OK' | 'REQUESTING_CONFIGURATION' | 'ACCESS_DENIED' | 'NOT_FOUND' | 'PORT_ERROR' | 'PENDING';
  type: 'PRIVATE' | 'PUBLIC';
  assignedAddresses: string[];
  portDeviceName: string;
  allowManaged: boolean;
  allowGlobal: boolean;
  allowDefault: boolean;
  allowDNS: boolean;
}

export interface ZeroTierStatus {
  ok: boolean;
  installed: boolean;
  serviceActive: boolean;
  nodeId: string | null;
  version: string | null;
  online: boolean;
  networks: ZeroTierNetworkRecord[];
  peersCount: number;
}

export interface IlmPolicyRecord {
  id: string;
  name: string;
  sourcePath: string;
  targetType: 'cold-pool' | 's3-glacier' | 'lto-ltfs';
  targetPath: string;
  inactiveDays: number;
  minSizeMb: number;
  extensions: string[];
  createStubLink: boolean;
  verifySha256: boolean;
  schedule: string;
  enabled: boolean;
  lastScanAt: string | null;
  lastCandidateFiles: number;
  lastCandidateMb: number;
  lastMovedFiles: number;
  lastMessage?: string;
}

export interface IlmMoverStatus {
  ok: boolean;
  policies: IlmPolicyRecord[];
  totalReclaimableMb: number;
  tools: { rsync: boolean; rclone: boolean; ltfs: boolean };
}

export interface DiskIoMetric {
  device: string;
  model?: string;
  readIops: number;
  writeIops: number;
  readMbSec: number;
  writeMbSec: number;
  awaitMs: number;
  queueDepth: number;
  utilPct: number;
  heatLevel: 'cool' | 'warm' | 'hot' | 'critical';
}

export interface TopIoProcess {
  pid: number;
  comm: string;
  user: string;
  readMb: number;
  writeMb: number;
}

export interface IoLatencyProfilerStatus {
  ok: boolean;
  sampledAt: string;
  disks: DiskIoMetric[];
  topProcesses: TopIoProcess[];
  poolSummary: {
    totalReadMbSec: number;
    totalWriteMbSec: number;
    totalIops: number;
    maxAwaitMs: number;
  };
  tools: { iostat: boolean; iotop: boolean; procDiskstats: boolean };
}

export type AutomationTriggerType =
  | 'smart_warn'
  | 'disk_temp_high'
  | 'pool_fill_high'
  | 'usb_vault_done'
  | 'backup_failed'
  | 'unknown_device'
  | 'schedule_cron';

export type AutomationActionType =
  | 'drive_led_locate'
  | 'trigger_dr_replication'
  | 'send_push'
  | 'power_profile_eco'
  | 'run_ilm_mover'
  | 'webhook_notify';

export interface AutomationRuleRecord {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTriggerType;
  triggerThreshold?: string;
  actions: Array<{ type: AutomationActionType; target?: string }>;
  cooldownMinutes: number;
  lastTriggeredAt: string | null;
  runCount: number;
  lastResult?: string;
}

export interface AutomationExecutionLog {
  id: string;
  ruleId: string;
  ruleName: string;
  triggeredAt: string;
  mode: 'live' | 'test';
  summary: string;
  status: 'ok' | 'error';
}

export interface AutomationStudioStatus {
  ok: boolean;
  rules: AutomationRuleRecord[];
  logs: AutomationExecutionLog[];
}

// ==============================================================================
// v2.72.0 Modules (NUT UPS Center, WORM GoBD Vault, Hybrid Cloud Mount, LAN Jump)
// ==============================================================================

export type UpsNutDriver =
  | 'usbhid-ups'
  | 'nutdrv_qx'
  | 'snmp-ups'
  | 'apcsmart'
  | 'blazer_usb'
  | 'riello_usb'
  | 'dummy-ups';

export interface UpsNutSlaveClient {
  id: string;
  name: string;
  ip: string;
  role: 'proxmox' | 'esxi' | 'linux' | 'nas' | 'windows';
  username: string;
  shutdownOrder: number;
  lastSeenAt?: string | null;
}

export interface UpsNutEventLog {
  id: string;
  timestamp: string;
  event: 'ONLINE' | 'ONBATT' | 'LOWBATT' | 'FSD' | 'TEST' | 'CONFIG';
  message: string;
}

export interface UpsNutCenterStatus {
  ok: boolean;
  tools: {
    upsc: boolean;
    upsmon: boolean;
    upsd: boolean;
    nutScanner: boolean;
  };
  serviceActive: boolean;
  config: {
    enabled: boolean;
    upsName: string;
    driver: UpsNutDriver;
    port: string;
    mode: 'standalone' | 'netserver' | 'netclient';
    listenPort: number;
    lowBatteryPct: number;
    onBatteryDelaySec: number;
    syncPoolsBeforeShutdown: boolean;
    stopVmsBeforeShutdown: boolean;
    stopDockerBeforeShutdown: boolean;
    notifyPush: boolean;
  };
  telemetry: {
    status: 'OL' | 'OB' | 'LB' | 'OFFLINE';
    statusLabel: string;
    model: string;
    manufacturer: string;
    batteryChargePct: number;
    loadPct: number;
    loadWatts: number;
    runtimeSec: number;
    inputVoltage: number;
    batteryVoltage: number;
    source: 'live-upsc' | 'standby';
  };
  clients: UpsNutSlaveClient[];
  events: UpsNutEventLog[];
}

export type WormVaultMode = 'governance' | 'compliance';
export type WormVaultBackend = 'fs-immutable' | 'btrfs-ro-snapshot' | 's3-object-lock';

export interface WormVaultRecord {
  id: string;
  name: string;
  path: string;
  backend: WormVaultBackend;
  mode: WormVaultMode;
  preset: 'gobd-6y' | 'gobd-10y' | 'custom';
  retentionDays: number;
  retainUntil: string;
  createdAt: string;
  lockedFilesCount: number;
  lockedBytes: number;
  lastVerifiedAt: string | null;
  integrityStatus: 'intact' | 'unverified' | 'tamper-alert';
  manifestSha256?: string;
}

export interface WormComplianceStatus {
  ok: boolean;
  tools: {
    chattr: boolean;
    lsattr: boolean;
    btrfs: boolean;
    rustfs: boolean;
  };
  vaults: WormVaultRecord[];
  totalLockedFiles: number;
  totalLockedBytes: number;
  auditEvents: Array<{
    id: string;
    timestamp: string;
    vaultName: string;
    action: string;
    result: 'ok' | 'blocked' | 'error';
    detail: string;
  }>;
}

export type HybridCloudProvider =
  | 's3'
  | 'hetzner-storagebox'
  | 'sftp'
  | 'webdav'
  | 'backblaze-b2'
  | 'smb';

export interface HybridCloudMountRecord {
  id: string;
  slug: string;
  name: string;
  provider: HybridCloudProvider;
  remoteSpec: string;
  mountPoint: string;
  cacheDir: string;
  cacheMode: 'writes' | 'full' | 'minimal';
  cacheMaxSizeGb: number;
  cacheMaxAgeHours: number;
  exportSmb: boolean;
  exportNfs: boolean;
  readOnly: boolean;
  mounted: boolean;
  cacheUsedMb: number;
  lastSyncedAt: string | null;
  unitName: string;
}

export interface HybridCloudMountStatus {
  ok: boolean;
  tools: {
    rclone: boolean;
    fusermount3: boolean;
    smbd: boolean;
    exportfs: boolean;
  };
  rcloneRemotes: string[];
  mountBaseDir: string;
  mounts: HybridCloudMountRecord[];
}

export type JumpConsoleProtocol = 'ssh' | 'vnc' | 'rdp' | 'serial';

export interface JumpConsoleTarget {
  id: string;
  name: string;
  protocol: JumpConsoleProtocol;
  host: string;
  port: number;
  username?: string;
  serialDevice?: string;
  baudRate?: number;
  require2fa: boolean;
  tags: string[];
  lastConnectedAt: string | null;
  lastProbeMs: number | null;
  reachable: boolean | null;
}

export interface JumpConsoleSessionLog {
  id: string;
  targetId: string;
  targetName: string;
  protocol: JumpConsoleProtocol;
  endpoint: string;
  startedAt: string;
  endedAt: string | null;
  status: 'active' | 'closed' | 'blocked';
  banner?: string;
}

export interface JumpConsoleStatus {
  ok: boolean;
  tools: {
    ssh: boolean;
    websockify: boolean;
    novnc: boolean;
    guacd: boolean;
    picocom: boolean;
  };
  serialDevices: string[];
  targets: JumpConsoleTarget[];
  sessions: JumpConsoleSessionLog[];
}

// ==============================================================================
// v2.73.0 Modules (GPU Center, Storage Forecast, Git/Registry Hub, NAS Migration, Syslog)
// ==============================================================================

export interface GpuDeviceRecord {
  pciSlot: string;
  vendor: 'intel' | 'amd' | 'nvidia' | 'other';
  model: string;
  driver: string;
  renderNode: string | null;
  vramTotalMb: number;
  vramUsedMb: number;
  gpuUtilPct: number;
  tempC: number | null;
  vfioBound: boolean;
  codecs: string[];
  assignedMode: 'host-transcode' | 'docker-shared' | 'vfio-vm';
}

export interface GpuTranscodeProfile {
  id: string;
  appName: string;
  pciSlot: string;
  hwAccel: 'qsv' | 'vaapi' | 'nvenc' | 'none';
  maxSessions: number;
  toneMapping: boolean;
  composeSnippet: string;
}

export interface GpuCenterStatus {
  ok: boolean;
  tools: {
    lspci: boolean;
    vainfo: boolean;
    nvidiaSmi: boolean;
    ffmpeg: boolean;
  };
  renderNodes: string[];
  iommuEnabled: boolean;
  gpus: GpuDeviceRecord[];
  profiles: GpuTranscodeProfile[];
}

export interface PoolForecastRecord {
  poolName: string;
  mountpoint: string;
  totalGb: number;
  usedGb: number;
  freeGb: number;
  usedPct: number;
  avgDailyGrowthGb: number;
  daysTo85Pct: number | null;
  daysTo95Pct: number | null;
  status: 'healthy' | 'watch' | 'critical';
}

export interface SsdWearRecord {
  device: string;
  model: string;
  iface: 'NVMe' | 'SATA';
  wearUsedPct: number;
  remainingLifePct: number;
  tbwWrittenTb: number;
  tempC: number | null;
  powerOnHours: number;
  estimatedRemainingDays: number | null;
  status: 'healthy' | 'warn' | 'replace';
}

export interface StorageForecastStatus {
  ok: boolean;
  warnThresholdPct: number;
  criticalThresholdPct: number;
  sampleCount: number;
  lastSampleAt: string | null;
  pools: PoolForecastRecord[];
  ssds: SsdWearRecord[];
}

export interface GitRegistryConfig {
  forgejoEnabled: boolean;
  forgejoPort: number;
  forgejoSshPort: number;
  forgejoDataDir: string;
  registryEnabled: boolean;
  registryPort: number;
  registryDataDir: string;
  pullThroughCacheEnabled: boolean;
  pullThroughUpstream: string;
  gcSchedule: 'weekly' | 'monthly' | 'manual';
}

export interface GitRegistryStatus {
  ok: boolean;
  tools: {
    docker: boolean;
    git: boolean;
  };
  forgejoRunning: boolean;
  registryRunning: boolean;
  config: GitRegistryConfig;
  composeFilePath: string;
  composePreview: string;
  lastGcAt: string | null;
  cachedManifestCount: number;
}

export type MigrationSourcePlatform = 'synology' | 'qnap' | 'truenas' | 'windows' | 'linux';
export type MigrationProtocol = 'rsync-ssh' | 'smb' | 'nfs';

export interface NasMigrationJob {
  id: string;
  name: string;
  sourcePlatform: MigrationSourcePlatform;
  protocol: MigrationProtocol;
  sourceHost: string;
  sourcePort: number;
  sourcePath: string;
  sourceUser: string;
  targetPath: string;
  preserveAcl: boolean;
  verifyChecksum: boolean;
  dryRun: boolean;
  status: 'planned' | 'dry-run-ok' | 'running' | 'completed' | 'error';
  lastRunAt: string | null;
  transferredSummary: string;
  checklist: {
    sharesMapped: boolean;
    usersMigrated: boolean;
    aclVerified: boolean;
    cutoverDone: boolean;
  };
}

export interface NasMigrationStatus {
  ok: boolean;
  tools: {
    rsync: boolean;
    mountCifs: boolean;
    mountNfs: boolean;
    ssh: boolean;
  };
  jobs: NasMigrationJob[];
}

export type SyslogSeverity = 'emerg' | 'alert' | 'crit' | 'err' | 'warn' | 'notice' | 'info' | 'debug';

export interface SyslogServerConfig {
  enabled: boolean;
  udpPort: number;
  tcpPort: number;
  tlsEnabled: boolean;
  archiveDir: string;
  retentionDays: number;
  wormArchiveEnabled: boolean;
  alertKeywords: string[];
}

export interface SyslogEntryRecord {
  id: string;
  receivedAt: string;
  sourceIp: string;
  hostname: string;
  facility: string;
  severity: SyslogSeverity;
  program: string;
  message: string;
  keywordMatch?: string;
}

export interface SyslogServerStatus {
  ok: boolean;
  tools: {
    rsyslogd: boolean;
    journalctl: boolean;
  };
  serviceActive: boolean;
  config: SyslogServerConfig;
  entries: SyslogEntryRecord[];
  archivedFiles: Array<{ name: string; sizeBytes: number; createdAt: string }>;
  alertHitsCount: number;
}

