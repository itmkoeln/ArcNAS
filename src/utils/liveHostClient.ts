import {
  DiskDevice,
  DockerContainer,
  DockerImage,
  DockerNetwork,
  DockerStack,
  DockerVolume,
  FanPwmSensor,
  ForeignMountDevice,
  Hardware2faPolicy,
  HardwareSensorReading,
  HypervisorPlatform,
  IommuGroup,
  IscsiTarget,
  K3sHelmChart,
  K3sNode,
  K3sStorageClass,
  K3sWorkload,
  KvmVirtualMachine,
  LxdeContainer,
  MdRaidArray,
  NasState,
  NasUser,
  NetworkInterface,
  NfsExport,
  SmbShare,
  StoragePool,
  StorageSnapshot,
  WebAuthnCredentialRecord,
  YubiKeyPivBinding,
  YubiKeySmartCardDevice,
  ZfsEncryptedDataset,
  ZfsSpecialVdev,
} from '../types/nas';

export type LiveConnectionMode = 'live-host' | 'legacy-host' | 'preview';

export interface LiveHostCpuInfo {
  model: string;
  cores: number;
  usagePct: number;
  loadAvg: number[];
}

export interface LiveHostMemoryInfo {
  totalGb: number;
  usedGb: number;
  freeGb: number;
  availableGb: number;
  cachedGb: number;
  usedPct: number;
  swapTotalGb: number;
  swapUsedGb: number;
  zfsArc: {
    sizeGb: number;
    cMaxGb: number;
    hitRatioPct: number;
    l2SizeGb: number;
  } | null;
}

export interface LiveHostInventory {
  mode: 'live-host' | 'legacy-host';
  apiVersion: string;
  collectedAt: string;
  hostname: string;
  archKernel: string;
  arch: string;
  uptimeSeconds: number;
  uptimeText: string;
  activeHypervisor: HypervisorPlatform;
  bootSplashEnabled?: boolean;
  cpu: LiveHostCpuInfo;
  memory: LiveHostMemoryInfo;
  services: Record<string, string>;
  loadedModules: string[];
  disks: DiskDevice[];
  pools: StoragePool[];
  snapshots: StorageSnapshot[];
  mdRaidArrays?: MdRaidArray[];
  foreignMounts?: ForeignMountDevice[];
  zfsEncryptedDatasets?: ZfsEncryptedDataset[];
  zfsSpecialVdevs?: ZfsSpecialVdev[];
  iscsiTargets?: IscsiTarget[];
  networkInterfaces: NetworkInterface[];
  sensors: HardwareSensorReading[];
  fans: FanPwmSensor[];
  docker: {
    containers: DockerContainer[];
    images: DockerImage[];
    volumes: DockerVolume[];
    networks: DockerNetwork[];
    stacks?: DockerStack[];
    lxdeContainers?: LxdeContainer[];
  };
  k3s: {
    active: boolean;
    k3sVersion?: string;
    hasJoinToken?: boolean;
    nodes: K3sNode[];
    workloads: K3sWorkload[];
    storageClasses?: K3sStorageClass[];
    helmReleases?: K3sHelmChart[];
  };
  kvmVms?: KvmVirtualMachine[];
  iommuGroups?: IommuGroup[];
  smbShares: SmbShare[];
  nfsExports: NfsExport[];
  users: NasUser[];
  snapshotSchedules?: Array<Record<string, unknown>>;
  bootEnvironments?: Array<Record<string, unknown>>;
  mergerFsPools?: Array<Record<string, unknown>>;
  veraCryptContainers?: Array<Record<string, unknown>>;
  networkBonds?: Array<Record<string, unknown>>;
  networkVlans?: Array<Record<string, unknown>>;
  wireguard?: Record<string, unknown>;
  tailscale?: Record<string, unknown>;
  openVpnClients?: Array<Record<string, unknown>>;
  subsystems?: Record<string, any>;
}

export interface LiveZfsArcSample {
  arcHitPct: number;
  demandHitPct: number;
  l2arcHitPct: number;
  arcUsedGb: number;
  arcMaxGb: number;
  l2SizeGb: number;
}

export interface LiveTelemetryPoint {
  ts: number;
  label: string;
  readMBs: number;
  writeMBs: number;
  readIops?: number;
  writeIops?: number;
  netMbps: number;
  cpuUsagePct: number;
  zfsArc?: LiveZfsArcSample | null;
  nvmeTemps?: Record<string, number>;
}

export interface LiveSystemMetricsPayload {
  ok: boolean;
  collectedAt: string;
  current: LiveTelemetryPoint;
  memoryUsedPct: number;
  history: LiveTelemetryPoint[];
}

export interface LiveAuthStatus {
  mode: 'env' | 'claimed' | 'unclaimed';
  configured: boolean;
  authenticated: boolean;
  webUser?: string | null;
  hasSudoPassword?: boolean;
  sessionUser?: string | null;
  rootContext?: boolean;
  elevatedAt?: string | null;
  apiVersion: string;
}

export interface AuthSessionResult {
  token: string;
  webUser?: string | null;
  hasSudoPassword?: boolean;
  sessionUser?: string | null;
  rootContext?: boolean;
  requiresTwoFactor?: boolean;
  requiresTotp?: boolean;
  requiresHardware2fa?: boolean;
  pending2faToken?: string;
  webAuthnOptions?: WebAuthnRequestOptionsJson | null;
  smartCardBindings?: YubiKeyPivBinding[];
  allowedMethods?: Array<'totp' | 'webauthn' | 'smartcard' | 'recovery'>;
  verifiedBy?: string;
}

export interface LiveJournalEntry {
  id: string;
  ts: string;
  unit: string;
  level: 'INFO' | 'WARN' | 'ERR';
  message: string;
}

function parseHumanGb(raw: string): number {
  const m = String(raw || '').trim().match(/^([\d.,]+)\s*([KMGTP]?)/i);
  if (!m) return 1;
  const val = Number(m[1].replace(',', '.'));
  const unit = m[2].toUpperCase();
  if (unit === 'T') return Math.max(1, Math.round(val * 1024));
  if (unit === 'P') return Math.max(1, Math.round(val * 1024 * 1024));
  if (unit === 'G') return Math.max(1, Math.round(val));
  if (unit === 'M') return Number((val / 1024).toFixed(2));
  return Math.max(1, Math.round(val));
}

function parseLegacyLiveStatus(raw: Record<string, unknown>): LiveHostInventory {
  const hostname = String(raw.hostname || 'arctis-nas');
  const archKernel = String(raw.kernel || '6.18-lts');
  const uptimeHours = Number(raw.uptimeHours || 0);
  const totalSec = Math.round(uptimeHours * 3600);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const uptimeText =
    days > 0
      ? `${days} ${days === 1 ? 'Tag' : 'Tage'}, ${String(hrs).padStart(2, '0')} Std. ${String(mins).padStart(2, '0')} Min.`
      : `${hrs} Std. ${String(mins).padStart(2, '0')} Min.`;

  const memObj = (raw.memory as Record<string, string>) || {};
  const totalGb = Number(memObj.totalGb || 4);
  const usedGb = Number(memObj.usedGb || 1);
  const freeGb = Number(memObj.freeGb || Math.max(0, totalGb - usedGb));

  const disks: DiskDevice[] = [];
  const lsblkLines = String(raw.disks || '')
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lsblkLines) {
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const name = parts[0];
    if (/^(loop|sr|ram|zram)/.test(name)) continue;
    const sizeGb = parseHumanGb(parts[1]);
    const tran = parts.length >= 4 ? parts[parts.length - 1].toLowerCase() : '';
    const model = parts.length >= 3 ? parts.slice(2, parts.length >= 4 ? -1 : undefined).join(' ') : 'Block Disk';
    const isNvme = name.startsWith('nvme') || tran === 'nvme';
    disks.push({
      id: `legacy-disk-${name}`,
      devicePath: `/dev/${name}`,
      model: model || 'Linux Disk',
      serial: `HOST-${name.toUpperCase()}`,
      firmware: 'Live',
      interfaceType: isNvme ? 'NVMe PCIe 4.0 x4' : 'SATA III 6Gb/s',
      capacityGb: sizeGb,
      rpm: isNvme ? 'NVMe Solid State' : 'Block Device',
      poolName: null,
      temperatureC: 0,
      powerOnHours: 0,
      healthStatus: 'PASSED',
      lastSelfTest: 'Live (Legacy Server — Server-Update empfohlen)',
      selfTestRunning: 'none',
      smartAttributes: [],
    });
  }

  const pools: StoragePool[] = [];
  const dfLines = String(raw.mounts || '')
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of dfLines) {
    const parts = line.split(/\s+/);
    if (parts.length < 7) continue;
    const [src, fsTypeRaw, sizeStr, usedStr, , , target] = parts;
    if (!src.startsWith('/dev/') || target.startsWith('/boot')) continue;
    const lowerFs = fsTypeRaw.toLowerCase();
    const fsType = lowerFs === 'zfs' ? 'ZFS' : lowerFs === 'btrfs' ? 'Btrfs' : 'XFS';
    pools.push({
      id: `legacy-pool-${target}`,
      name: target === '/' ? `root-${lowerFs}` : target.replace(/^\//, '').replace(/\//g, '-'),
      fsType,
      topology: `${fsTypeRaw.toUpperCase()} (${src})`,
      mountpoint: target,
      status: 'ONLINE',
      totalGb: parseHumanGb(sizeStr),
      usedGb: parseHumanGb(usedStr),
      compression: lowerFs === 'btrfs' ? 'zstd' : 'off',
      dedup: false,
      atime: false,
      devices: [src.replace(/p?\d+$/, '')],
      lastScrub: 'Live Mount erkannt',
      readIops: 0,
      writeIops: 0,
      mountOptions: 'live',
    });
  }

  const ipv4Arr = Array.isArray(raw.ipv4) ? (raw.ipv4 as Array<{ iface: string; address: string }>) : [];
  const networkInterfaces: NetworkInterface[] = ipv4Arr.map((n) => ({
    id: `legacy-nic-${n.iface}`,
    name: n.iface,
    driver: 'linux',
    hardwareModel: n.iface,
    mac: '-',
    ipv4: `${n.address}/24`,
    gateway: '-',
    vlanId: null,
    mtu: 1500,
    speedMbps: 1000,
    linkUp: true,
    bondMode: 'None',
    rssQueues: 2,
    txMbps: 0,
    rxMbps: 0,
  }));

  return {
    mode: 'legacy-host',
    apiVersion: String(raw.apiVersion || '2.21-legacy'),
    collectedAt: String(raw.timestamp || new Date().toISOString()),
    hostname,
    archKernel,
    arch: String(raw.arch || 'x64'),
    uptimeSeconds: totalSec,
    uptimeText,
    activeHypervisor: 'ESXi 7/8+',
    cpu: {
      model: 'Arch Linux Host CPU',
      cores: 2,
      usagePct: Math.min(100, Math.round((Number((raw.loadAvg as number[])?.[0] || 0.2) / 2) * 100)),
      loadAvg: Array.isArray(raw.loadAvg) ? (raw.loadAvg as number[]) : [0, 0, 0],
    },
    memory: {
      totalGb,
      usedGb,
      freeGb,
      availableGb: freeGb,
      cachedGb: 0,
      usedPct: totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0,
      swapTotalGb: 0,
      swapUsedGb: 0,
      zfsArc: null,
    },
    services: (raw.services as Record<string, string>) || {},
    loadedModules: [],
    disks,
    pools,
    snapshots: [],
    networkInterfaces,
    sensors: [],
    fans: [],
    docker: { containers: [], images: [], volumes: [], networks: [] },
    k3s: { active: (raw.services as Record<string, string>)?.k3s === 'active', nodes: [], workloads: [] },
    smbShares: [],
    nfsExports: [],
    users: [],
  };
}

export async function probeLiveHost(
  fresh = false
): Promise<{ connectionMode: LiveConnectionMode; inventory: LiveHostInventory | null }> {
  // 1. Try full v2.23+ Live Hardware & Management API (with 10s AbortController timeout)
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    let res: Response;
    try {
      res = await fetch(`/api/system/inventory${fresh ? '?fresh=1' : ''}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as LiveHostInventory;
      if (data && data.mode === 'live-host' && data.hostname) {
        return { connectionMode: 'live-host', inventory: data };
      }
    }
  } catch {
    // Fallback below
  }

  // 2. Fallback: detect older ArctisOS server.mjs (/api/live-status)
  try {
    const res = await fetch('/api/live-status', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as Record<string, unknown>;
      if (data && typeof data.hostname === 'string' && typeof data.kernel === 'string') {
        return { connectionMode: 'legacy-host', inventory: parseLegacyLiveStatus(data) };
      }
    }
  } catch {
    // Running in browser preview without Arch Linux backend
  }

  return { connectionMode: 'preview', inventory: null };
}

export function applyLiveInventoryToState(base: NasState, inv: LiveHostInventory): NasState {
  const primaryIp =
    inv.networkInterfaces.find((n) => n.linkUp && n.ipv4 && n.ipv4 !== 'Kein IPv4')?.ipv4.split('/')[0] ||
    '';

  const loadedSet = new Set(inv.loadedModules);
  const safeHypervisor: HypervisorPlatform =
    inv.activeHypervisor in base.hypervisorProfiles ? inv.activeHypervisor : base.activeHypervisor;
  const sub = inv.subsystems || {};
  const svcs = inv.services || {};

  // Map real mergerfs pools from host
  const realMergerFsPools = Array.isArray(inv.mergerFsPools)
    ? inv.mergerFsPools.map((m, idx) => ({
        id: String(m.id || `mfs-${idx}`),
        name: String(m.name || 'mergerfs'),
        mountpoint: String(m.mountpoint || '/mnt/mergerfs'),
        branches: Array.isArray(m.branches) ? m.branches.map(String) : [],
        createPolicy: (['epmfs', 'mfs', 'lfs', 'ff'].includes(String(m.createPolicy))
          ? String(m.createPolicy)
          : 'epmfs') as 'epmfs' | 'mfs' | 'lfs' | 'ff',
        minFreeSpaceGb: Number(m.minFreeSpaceGb) || 20,
        moveOnEnospc: true,
        enabled: true,
      }))
    : [];

  // Map real VeraCrypt mounts from host
  const realVeraCrypt = Array.isArray(inv.veraCryptContainers)
    ? inv.veraCryptContainers.map((v, idx) => ({
        id: String(v.id || `vc-${idx}`),
        name: String(v.name || 'veracrypt'),
        containerPath: String(v.containerPath || ''),
        mountpoint: String(v.mountpoint || ''),
        slot: idx + 1,
        cipher: 'AES' as const,
        hash: 'SHA-512' as const,
        filesystem: 'ext4' as const,
        pim: Number(v.pimValue) || 485,
        bitwardenItemId: '',
        bitwardenItemName: '',
        useKeyfileFromBwAttachment: false,
        keyfileAttachmentName: '',
        mounted: true,
        shareAsSmb: false,
        smbShareName: '',
        shareAsNfs: false,
        readonly: false,
        sizeGb: Number(v.sizeGb) || 0,
        lastMountedAt: String(v.lastMounted || 'Live aktiv'),
      }))
    : [];

  // Map real Boot Environments from host
  const realBootEnvs = Array.isArray(inv.bootEnvironments) && inv.bootEnvironments.length > 0
    ? inv.bootEnvironments.map((be, idx) => ({
        id: String(be.id || `be-${idx}`),
        name: String(be.name || `System ${idx + 1}`),
        datasetOrSubvol: String(be.snapshotRef || 'LIVE'),
        fsType: (be.fsType === 'ZFS' ? 'ZFS' : 'Btrfs') as 'ZFS' | 'Btrfs',
        kernelVersion: String(be.kernelVersion || inv.archKernel),
        createdAt: String(be.createdAt || ''),
        sizeMb: Math.round((Number(be.sizeGb) || 0) * 1024),
        activeNow: Boolean(be.active),
        activeNextBoot: Boolean(be.nextBoot),
        protected: Boolean(be.active),
        note: Boolean(be.active) ? 'Aktuell gestartetes Arch Linux System' : 'Host-Snapshot',
      }))
    : [
        {
          id: 'be-live-current',
          name: `Aktives System (${inv.archKernel})`,
          datasetOrSubvol: 'LIVE',
          fsType: 'Btrfs' as const,
          kernelVersion: inv.archKernel,
          createdAt: 'Aktuell gebootet',
          sizeMb: 0,
          activeNow: true,
          activeNextBoot: true,
          protected: true,
          note: 'Aktuell gestartetes Arch Linux System',
        },
      ];

  // Map real Snapshot Schedules from host
  const realSchedules = Array.isArray(inv.snapshotSchedules)
    ? inv.snapshotSchedules.map((s, idx) => ({
        id: String(s.id || `sched-${idx}`),
        name: String(s.name || 'Zeitplan'),
        dataset: String(s.dataset || '/'),
        fsType: (String(s.fsType || '').toUpperCase() === 'BTRFS' || s.engine === 'snapper'
          ? 'Btrfs'
          : 'ZFS') as 'ZFS' | 'Btrfs',
        engine: (s.engine === 'snapper' ? 'snapper' : 'sanoid') as 'sanoid' | 'snapper',
        hourly: Number(s.hourly) || 0,
        daily: Number(s.daily) || 0,
        weekly: Number(s.weekly) || 0,
        monthly: Number(s.monthly) || 0,
        recursive: s.recursive !== false,
        enabled: Boolean(s.enabled),
        lastRun: String(s.lastRun || 'systemd Timer'),
        nextRun: String(s.nextRun || (s.enabled ? 'Automatisch (systemd)' : 'Pausiert')),
        preScript: String(s.preScript || ''),
      }))
    : [];

  // Map real WireGuard state from host
  const wg = inv.wireguard || {};
  const realWireGuard = {
    interfaceName: String(wg.interfaceName || 'wg0'),
    enabled: Boolean(wg.enabled),
    listenPort: Number(wg.listenPort) || 51820,
    addressCidr: String(wg.addressCidr || '10.66.66.1/24'),
    serverPublicKey: String(wg.publicKey || '(noch nicht generiert)'),
    dnsServers: String(wg.dnsServer || '1.1.1.1'),
    mtu: Number(wg.mtu) || 1420,
    natMasquerade: true,
    peers: Array.isArray(wg.peers)
      ? (wg.peers as Array<Record<string, unknown>>).map((p, idx) => ({
          id: String(p.id || `wg-p-${idx}`),
          name: String(p.name || `Peer ${idx + 1}`),
          publicKey: String(p.publicKey || ''),
          presharedKeyEnabled: false,
          allowedIps: String(p.allowedIps || '10.66.66.2/32'),
          endpoint: String(p.endpoint || 'Dynamisch'),
          persistentKeepalive: 25,
          enabled: Boolean(p.enabled ?? true),
          lastHandshake: String(p.lastHandshake || 'Nie'),
          rxMb: Number(p.rxMb) || 0,
          txMb: Number(p.txMb) || 0,
        }))
      : [],
  };

  // Map real Tailscale state from host
  const ts = inv.tailscale || {};
  const realTailscale = {
    enabled: Boolean(ts.enabled),
    connected: ts.status === 'Connected',
    controlServerUrl: 'https://controlplane.tailscale.com',
    tailnetName: String(ts.tailnetName || ''),
    tailscaleIp: String(ts.tailscaleIp || ''),
    magicDnsName: ts.tailnetName ? `${inv.hostname}.${String(ts.tailnetName)}` : '',
    authKey: '',
    advertiseRoutes: String(ts.advertiseRoutes || ''),
    acceptRoutes: Boolean(ts.acceptRoutes ?? true),
    advertiseExitNode: Boolean(ts.advertiseExitNode),
    useExitNodeIp: '',
    enableTailscaleSsh: Boolean(ts.sshEnabled),
    shieldIncoming: false,
    connectedPeersCount: Number(ts.peersOnline) || 0,
  };

  // Map real OpenVPN clients from host
  const realOpenVpn = Array.isArray(inv.openVpnClients)
    ? inv.openVpnClients.map((c, idx) => ({
        id: String(c.id || `ovpn-${idx}`),
        name: String(c.name || `Client ${idx + 1}`),
        remoteHost: String(c.remoteHost || ''),
        port: Number(c.remotePort) || 1194,
        protocol: (String(c.protocol).toLowerCase() === 'tcp' ? 'tcp' : 'udp') as 'udp' | 'tcp',
        cipher: 'AES-256-GCM' as const,
        authType: 'Zertifikat + TLS-Crypt' as const,
        username: '',
        routeNoPull: true,
        killSwitch: false,
        autostart: Boolean(c.autoStart),
        connected: Boolean(c.connected),
        assignedIp: String(c.assignedIp || '—'),
      }))
    : [];

  // Map real Network Bonds & VLANs from host
  const realBonds = Array.isArray(inv.networkBonds)
    ? inv.networkBonds.map((b, idx) => ({
        id: String(b.id || `bond-${idx}`),
        name: String(b.name || `bond${idx}`),
        mode: (String(b.mode).includes('backup')
          ? 'active-backup'
          : String(b.mode).includes('alb')
          ? 'balance-alb'
          : '802.3ad (LACP)') as '802.3ad (LACP)' | 'active-backup' | 'balance-alb',
        slaves: Array.isArray(b.slaves) ? b.slaves.map(String) : [],
        lacpRate: (String(b.lacpRate) === 'slow' ? 'slow' : 'fast') as 'fast' | 'slow',
        xmitHashPolicy: 'layer3+4' as const,
        ipv4: String(b.ipv4 || '—'),
        mtu: Number(b.mtu) || 1500,
        status: (b.linkUp ? 'UP' : 'DEGRADED') as 'UP' | 'DEGRADED',
      }))
    : [];

  const realVlans = Array.isArray(inv.networkVlans)
    ? inv.networkVlans.map((v, idx) => ({
        id: String(v.id || `vlan-${idx}`),
        name: String(v.name || `vlan${idx}`),
        parentInterface: String(v.parentInterface || 'eth0'),
        vlanId: Number(v.vlanId) || 1,
        ipv4: String(v.ipv4 || '—'),
        mtu: Number(v.mtu) || 1500,
        purpose: String(v.purpose || 'Host VLAN'),
        enabled: Boolean(v.enabled),
      }))
    : [];

  const autoloadSet = new Set<string>(
    Array.isArray(sub.autoloadModules) ? sub.autoloadModules.map(String) : []
  );
  const hostHardwareLabel = String(sub.hostHardware?.label || inv.archKernel || 'Arch Linux Host');

  // Update hypervisor profiles with real daemon status and real host DMI/virt info
  const liveHypervisorProfiles: NasState['hypervisorProfiles'] = {
    'KVM / Proxmox': {
      ...base.hypervisorProfiles['KVM / Proxmox'],
      hostVersion: hostHardwareLabel,
      daemons: base.hypervisorProfiles['KVM / Proxmox'].daemons.map((d) => {
        const unit = d.serviceName.replace(/\.service$/, '');
        const active = svcs[unit] === 'active';
        return { ...d, enabled: active, active };
      }),
      lastHeartbeat: svcs['qemu-guest-agent'] === 'active' ? 'Aktiv (qemu-guest-agent läuft)' : 'Dienst nicht aktiv',
    },
    'ESXi 7/8+': {
      ...base.hypervisorProfiles['ESXi 7/8+'],
      hostVersion: hostHardwareLabel,
      daemons: base.hypervisorProfiles['ESXi 7/8+'].daemons.map((d) => {
        const unit = d.serviceName.replace(/\.service$/, '');
        const active = svcs[unit] === 'active';
        return { ...d, enabled: active, active };
      }),
      lastHeartbeat: svcs.vmtoolsd === 'active' ? 'Aktiv (vmtoolsd läuft)' : 'Dienst nicht aktiv',
    },
    'Hyper-V': {
      ...base.hypervisorProfiles['Hyper-V'],
      hostVersion: hostHardwareLabel,
      daemons: base.hypervisorProfiles['Hyper-V'].daemons.map((d) => {
        const unit = d.serviceName.replace(/\.service$/, '');
        const active = svcs[unit] === 'active';
        return { ...d, enabled: active, active };
      }),
      lastHeartbeat: svcs.hv_kvp_daemon === 'active' ? 'Aktiv (hv_kvp_daemon läuft)' : 'Dienst nicht aktiv',
    },
  };

  const savedDir = sub.directoryServices?.saved || {};
  const liveSmbMinProto = String(sub.smbMultichannel?.minProtocol || 'SMB2_02').toUpperCase();
  const safeSmbMinProto: NasState['smbMultichannel']['minProtocol'] =
    liveSmbMinProto === 'SMB2_02' ||
    liveSmbMinProto === 'SMB3_00' ||
    liveSmbMinProto === 'SMB3_02' ||
    liveSmbMinProto === 'SMB3_11'
      ? liveSmbMinProto
      : 'SMB2_02';
  const liveSmbSigning = String(sub.smbMultichannel?.signingMode || 'auto').toLowerCase();
  const safeSmbSigning: NasState['smbMultichannel']['signing'] =
    liveSmbSigning === 'mandatory' || liveSmbSigning === 'disabled' ? liveSmbSigning : 'desired';
  const liveSmbHealth: NasState['smbHealth'] = sub.smbHealth
    ? {
        smbActive: Boolean(sub.smbHealth.smbActive),
        nmbActive: Boolean(sub.smbHealth.nmbActive),
        listening445: Boolean(sub.smbHealth.listening445),
        testparmOk: sub.smbHealth.testparmOk !== false,
        firewallBlocking445: Boolean(sub.smbHealth.firewallBlocking445),
        smbUsers: Array.isArray(sub.smbHealth.smbUsers) ? sub.smbHealth.smbUsers.map(String) : [],
        lastError: String(sub.smbHealth.lastError || ''),
      }
    : {
        smbActive: svcs.smb === 'active',
        nmbActive: svcs.nmb === 'active',
        listening445: svcs.smb === 'active',
        testparmOk: true,
        firewallBlocking445: false,
        smbUsers: [],
        lastError: svcs.smb === 'active' ? '' : 'smb.service ist nicht aktiv',
      };

  return {
    ...base,
    smbHealth: liveSmbHealth,
    hostname: inv.hostname,
    archKernel: inv.archKernel,
    uptimeText: inv.uptimeText,
    activeHypervisor: safeHypervisor,
    hypervisorProfiles: liveHypervisorProfiles,
    disks: inv.disks,
    pools: inv.pools,
    snapshots: inv.snapshots,
    snapshotSchedules: realSchedules,
    bootEnvironments: realBootEnvs,
    wormLocks: Array.isArray(sub.wormLocks) ? sub.wormLocks : [],
    ransomwareGuard: {
      enabled: Boolean(sub.ransomwareGuard?.enabled),
      autoWormSnapshotOnAlert: sub.ransomwareGuard?.autoWormSnapshotOnAlert !== false,
      autoFreezeSmbOnAlert: sub.ransomwareGuard?.autoFreezeSmbOnAlert !== false,
      maxModifiedFilesPerMin: Number(sub.ransomwareGuard?.maxModifiedFilesPerMin) || 120,
      entropyThreshold: Number(sub.ransomwareGuard?.entropyThreshold) || 7.65,
      honeypotEnabled: Boolean(sub.ransomwareGuard?.honeypotEnabled),
      honeypotPath: String(sub.ransomwareGuard?.honeypotPath || ''),
      suspiciousExtensions: Array.isArray(sub.ransomwareGuard?.suspiciousExtensions)
        ? sub.ransomwareGuard.suspiciousExtensions.map(String)
        : ['.locked', '.enc', '.crypt', '.ryuk', '.lockbit'],
      quarantinedShares: Array.isArray(sub.ransomwareGuard?.quarantinedShares)
        ? sub.ransomwareGuard.quarantinedShares.map(String)
        : [],
      alerts: Array.isArray(sub.ransomwareGuard?.alerts) ? sub.ransomwareGuard.alerts : [],
    },
    networkInterfaces: inv.networkInterfaces,
    networkBonds: realBonds,
    networkVlans: realVlans,
    nicDrivers: base.nicDrivers.map((d) => ({
      ...d,
      loaded: loadedSet.size > 0 ? loadedSet.has(d.moduleName) : false,
      autoload: autoloadSet.has(d.moduleName),
    })),
    wireguard: realWireGuard,
    wireguardClients: Array.isArray(sub.wireguardClients) ? sub.wireguardClients : [],
    tailscale: realTailscale,
    openVpnClients: realOpenVpn,
    zfsSpecialVdevs: Array.isArray(inv.zfsSpecialVdevs) ? inv.zfsSpecialVdevs : [],
    mdRaidArrays: Array.isArray(inv.mdRaidArrays) ? inv.mdRaidArrays : [],
    mergerFsPools: realMergerFsPools,
    snapRaid: {
      enabled: Boolean(sub.snapRaid?.enabled),
      parityDisks: Array.isArray(sub.snapRaid?.parityDisks) ? sub.snapRaid.parityDisks : [],
      dataDisks: Array.isArray(sub.snapRaid?.dataDisks)
        ? sub.snapRaid.dataDisks.map((d: string, i: number) => ({ name: `d${i + 1}`, mountpoint: String(d) }))
        : [],
      contentFiles: Array.isArray(sub.snapRaid?.contentFiles) ? sub.snapRaid.contentFiles : [],
      autoSyncCron: String(sub.snapRaid?.autoSyncCron || '0 4 * * *'),
      scrubPercent: Number(sub.snapRaid?.scrubPercent) || 8,
      lastSync: String(sub.snapRaid?.lastSync || 'Noch kein Sync'),
      lastScrub: String(sub.snapRaid?.lastScrub || 'Noch kein Scrub'),
      status: (sub.snapRaid?.status === 'Sync empfohlen' || sub.snapRaid?.status === 'Scrub läuft'
        ? sub.snapRaid.status
        : 'Synchron') as NasState['snapRaid']['status'],
    },
    bitwardenCli: {
      enabled: Boolean(sub.bitwardenCli?.enabled),
      providerFlavor: (sub.bitwardenCli?.providerFlavor === 'Bitwarden Cloud (US/EU)' ||
      sub.bitwardenCli?.providerFlavor === 'Bitwarden Self-Hosted'
        ? sub.bitwardenCli.providerFlavor
        : 'Vaultwarden (Self-Hosted)') as NasState['bitwardenCli']['providerFlavor'],
      serverUrl: String(sub.bitwardenCli?.serverUrl || 'https://vault.bitwarden.com'),
      email: String(sub.bitwardenCli?.email || ''),
      authMode: (sub.bitwardenCli?.authMode === 'Master-Passwort + 2FA'
        ? 'Master-Passwort + 2FA'
        : 'API-Key (BW_CLIENTID/SECRET)') as NasState['bitwardenCli']['authMode'],
      clientId: String(sub.bitwardenCli?.clientId || ''),
      clientSecretConfigured: Boolean(sub.bitwardenCli?.clientId),
      vaultFolder: String(sub.bitwardenCli?.vaultFolder || 'ArctisOS-NAS-Keys'),
      autoUnlockZfsOnBoot: Boolean(sub.bitwardenCli?.autoUnlockOnBoot),
      sessionStatus: sub.bitwardenCli?.unlocked ? 'Entsperrt (BW_SESSION aktiv)' : 'Nicht angemeldet',
      lastSync: String(sub.bitwardenCli?.lastSync || 'Noch nicht synchronisiert'),
      autoLockMinutes: Number(sub.bitwardenCli?.autoLockMinutes) || 30,
      pqcTlsEnforced: true,
    },
    iscsiTargets: Array.isArray(inv.iscsiTargets) ? inv.iscsiTargets : [],
    zfsEncryptedDatasets: Array.isArray(inv.zfsEncryptedDatasets) ? inv.zfsEncryptedDatasets : [],
    veraCryptContainers: realVeraCrypt,
    foreignMounts: Array.isArray(inv.foreignMounts) ? inv.foreignMounts : [],
    foreignImportJobs: [],
    lxdeContainers: Array.isArray(inv.docker?.lxdeContainers) ? inv.docker.lxdeContainers : [],
    kvmVms: Array.isArray(inv.kvmVms) ? inv.kvmVms : [],
    iommuConfig: {
      cpuVendor: sub.iommuConfig?.cpuVendor === 'AMD' ? 'amd' : 'intel',
      iommuEnabled: Boolean(sub.iommuConfig?.enabled),
      iommuPt: Boolean(sub.iommuConfig?.passthroughMode),
      acsOverride: Boolean(sub.iommuConfig?.acsOverride),
      allowUnsafeInterrupts: false,
      vfioEarlyLoad: Boolean(sub.iommuConfig?.vfioModulesLoaded),
    },
    iommuGroups: Array.isArray(inv.iommuGroups) ? inv.iommuGroups : [],
    dockerContainers: inv.docker.containers,
    dockerImages: inv.docker.images,
    dockerVolumes: inv.docker.volumes,
    dockerNetworks: inv.docker.networks,
    dockerStacks: Array.isArray(inv.docker?.stacks) ? inv.docker.stacks : [],
    smbMultichannel: {
      enabled: Boolean(sub.smbMultichannel?.enabled),
      aioReadSize: Number(sub.smbMultichannel?.aioReadSizeKb) || 1,
      aioWriteSize: Number(sub.smbMultichannel?.aioWriteSizeKb) || 1,
      maxChannelsPerClient: Number(sub.smbMultichannel?.maxChannelsPerInterface) || 4,
      minProtocol: safeSmbMinProto,
      signing: safeSmbSigning,
      interfaces: (inv.networkInterfaces || [])
        .filter((n) => n.name && n.name !== 'lo' && !/^(docker\d*|br-|veth|cni|flannel|cali|kube-ipvs|virbr|wg|tailscale)/.test(n.name))
        .map((n) => ({
          interfaceName: n.name,
          ip: (n.ipv4 || '').split('/')[0] || 'Kein IPv4',
          speedGbps: Math.max(0.1, Number(((n.speedMbps || 1000) / 1000).toFixed(1))),
          rss: (n.rssQueues || 1) > 1,
          rdma: false,
          enabled: Boolean(n.linkUp && n.ipv4 && n.ipv4 !== 'Kein IPv4'),
        })),
    },
    smbShares: inv.smbShares,
    nfsGlobal: {
      enabled: Boolean(sub.nfsGlobal?.enabled),
      versions: ['4.2', '4.1'],
      threads: Number(sub.nfsGlobal?.threads) || 16,
      kerberosSecEnabled: Boolean(sub.nfsGlobal?.kerberosSec),
      rdmaEnabled: Boolean(sub.nfsGlobal?.rdmaEnabled),
      graceTimeSec: 90,
    },
    nfsExports: (inv.nfsExports || []).map((exp) => {
      const legacy = exp as unknown as { rootSquash?: string; securityFlavor?: string };
      const squashMode =
        exp.squashMode ||
        (legacy.rootSquash === 'no_root_squash' || legacy.rootSquash === 'all_squash'
          ? legacy.rootSquash
          : 'root_squash');
      const secFlavors: Array<'sys' | 'krb5' | 'krb5i' | 'krb5p'> =
        Array.isArray(exp.secFlavors) && exp.secFlavors.length > 0
          ? exp.secFlavors
          : [
              legacy.securityFlavor === 'krb5p' ||
              legacy.securityFlavor === 'krb5i' ||
              legacy.securityFlavor === 'krb5'
                ? legacy.securityFlavor
                : 'sys',
            ];
      return {
        ...exp,
        squashMode,
        secFlavors,
        hypervisorPreset: exp.hypervisorPreset || 'Standard',
      };
    }),
    sftps: {
      sftpEnabled: Boolean(sub.sftps?.sftpEnabled ?? svcs.sshd === 'active'),
      sftpPort: Number(sub.sftps?.sftpPort) || 22,
      chrootBaseDir: String(sub.sftps?.chrootBaseDir || '/srv/sftp'),
      authMode: (['key-only', 'key-and-password', 'kerberos-gssapi'].includes(String(sub.sftps?.authMode))
        ? String(sub.sftps?.authMode)
        : 'key-and-password') as 'key-only' | 'key-and-password' | 'kerberos-gssapi',
      maxAuthTries: Number(sub.sftps?.maxAuthTries) || 4,
      bandwidthLimitKbps: Number(sub.sftps?.bandwidthLimitKbps) || 0,
      ftpsEnabled: Boolean(sub.sftps?.ftpsEnabled ?? svcs.vsftpd === 'active'),
      ftpsPort: Number(sub.sftps?.ftpsPort) || 990,
      tlsMinVersion: (sub.sftps?.tlsMinVersion === 'TLSv1.2' ? 'TLSv1.2' : 'TLSv1.3') as 'TLSv1.3' | 'TLSv1.2',
      passivePortRange: String(sub.sftps?.passivePortRange || '50000-50100'),
      certPath: String(sub.sftps?.certPath || '/etc/ssl/certs/arctisos-ftps.pem'),
      jailedAccounts: Array.isArray(sub.sftps?.jailedAccounts) ? sub.sftps.jailedAccounts : [],
    },
    s3Storage: {
      enabled: Boolean(sub.s3Storage?.enabled ?? svcs.rustfs === 'active'),
      engine: sub.s3Storage?.engine === 'Garage S3' || sub.s3Storage?.engine === 'Garage' ? 'Garage S3' : 'RustFS',
      apiPort: Number(sub.s3Storage?.apiPort) || 9000,
      consolePort: Number(sub.s3Storage?.consolePort) || 9001,
      tlsEnabled: Boolean(sub.s3Storage?.tlsEnabled),
      pqcTlsHybrid: Boolean(sub.s3Storage?.pqcTlsHybrid),
      rootUser: String(sub.s3Storage?.rootUser || 'arctis-s3-admin'),
      region: String(sub.s3Storage?.region || 'eu-central-1'),
      buckets: Array.isArray(sub.s3Storage?.buckets) ? sub.s3Storage.buckets : [],
      accessKeys: Array.isArray(sub.s3Storage?.accessKeys) ? sub.s3Storage.accessKeys : [],
      lifecycleRules: Array.isArray(sub.s3Storage?.lifecycleRules) ? sub.s3Storage.lifecycleRules : [],
    },
    webDav: {
      enabled: Boolean(sub.webDav?.enabled),
      port: Number(sub.webDav?.port) || 8443,
      tlsEnabled: sub.webDav?.tlsEnabled !== false,
      pqcTlsHybrid: Boolean(sub.webDav?.pqcTlsHybrid),
      authMode: sub.webDav?.authMode || 'PAM / AD',
      shares: Array.isArray(sub.webDav?.shares) ? sub.webDav.shares : [],
    },
    timeMachine: {
      enabled: Boolean(sub.timeMachine?.enabled),
      bonjourName: String(sub.timeMachine?.bonjourName || `${inv.hostname} Time Machine`),
      advertiseAvahi: sub.timeMachine?.advertiseAvahi ?? svcs['avahi-daemon'] === 'active',
      maxQuotaGb: Number(sub.timeMachine?.maxQuotaGb) || 1000,
      targets: Array.isArray(sub.timeMachine?.targets) ? sub.timeMachine.targets : [],
    },
    afp: {
      enabled: Boolean(sub.afp?.enabled ?? svcs.netatalk === 'active'),
      netatalkVersion: String(sub.afp?.netatalkVersion || 'Netatalk 3.x'),
      uamList: String(sub.afp?.uamList || 'uams_dhx2.so'),
      zeroConf: sub.afp?.zeroConf ?? svcs['avahi-daemon'] === 'active',
      volumes: Array.isArray(sub.afp?.volumes) ? sub.afp.volumes : [],
    },
    dlna: {
      enabled: Boolean(sub.dlna?.enabled ?? svcs.minidlna === 'active'),
      friendlyName: String(sub.dlna?.friendlyName || `${inv.hostname} Media`),
      port: Number(sub.dlna?.port) || 8200,
      inotify: sub.dlna?.inotify !== false,
      transcodeProfile: sub.dlna?.transcodeProfile || 'Direkt (Original)',
      mediaDirs: Array.isArray(sub.dlna?.mediaDirs) ? sub.dlna.mediaDirs : [],
    },
    pxe: {
      enabled: Boolean(sub.pxe?.enabled),
      dhcpMode: sub.pxe?.dhcpMode === 'standalone-dhcp' ? 'standalone-dhcp' : 'proxy-dhcp',
      interfaceName: String(sub.pxe?.interfaceName || inv.networkInterfaces[0]?.name || 'eth0'),
      serverIp: String(sub.pxe?.serverIp || primaryIp || '0.0.0.0'),
      dhcpRangeStart: String(sub.pxe?.dhcpRangeStart || ''),
      dhcpRangeEnd: String(sub.pxe?.dhcpRangeEnd || ''),
      tftpRoot: String(sub.pxe?.tftpRoot || '/srv/tftp'),
      httpBootBaseUrl: String(sub.pxe?.httpBootBaseUrl || (primaryIp ? `http://${primaryIp}:8081/pxe` : '')),
      secureBootEnabled: Boolean(sub.pxe?.secureBootEnabled),
      shimBinary: String(sub.pxe?.shimBinary || 'efi64/shimx64.efi'),
      grubSignedBinary: String(sub.pxe?.grubSignedBinary || 'efi64/grubx64.efi'),
      mokCertCn: String(sub.pxe?.mokCertCn || `CN=${inv.hostname} Secure Boot MOK`),
      mokCertFingerprint: String(sub.pxe?.mokCertFingerprint || 'Noch kein MOK-Schlüssel erzeugt'),
      mokCertExpires: String(sub.pxe?.mokCertExpires || '—'),
      mokKeyEnrolled: Boolean(sub.pxe?.mokKeyEnrolled),
      legacyBiosFallback: Boolean(sub.pxe?.legacyBiosFallback),
      arm64UefiSupport: Boolean(sub.pxe?.arm64UefiSupport),
      ipxeHttpBootEnabled: sub.pxe?.ipxeHttpBootEnabled !== false,
      menuTimeoutSec: Number(sub.pxe?.menuTimeoutSec) || 10,
      images: Array.isArray(sub.pxe?.images)
        ? sub.pxe.images
        : Array.isArray(sub.pxe?.bootEntries)
        ? sub.pxe.bootEntries
        : [],
    },
    cloudBackups: Array.isArray(sub.cloudBackups) ? sub.cloudBackups : [],
    zfsReplications: Array.isArray(sub.zfsReplications) ? sub.zfsReplications : [],
    rsyncJobs: Array.isArray(sub.rsyncJobs) ? sub.rsyncJobs : [],
    syncthing: {
      enabled: Boolean(sub.syncthing?.enabled ?? svcs.syncthing === 'active'),
      guiPort: Number(sub.syncthing?.guiPort) || 8384,
      deviceId: String(sub.syncthing?.deviceId || ''),
      relaysEnabled: sub.syncthing?.relaysEnabled !== false,
      localDiscovery: sub.syncthing?.localDiscovery !== false,
      folders: Array.isArray(sub.syncthing?.folders) ? sub.syncthing.folders : [],
    },
    upsNut: {
      enabled: Boolean(sub.upsNut?.enabled ?? svcs['nut-server'] === 'active'),
      mode: (['standalone', 'netserver', 'netclient'].includes(String(sub.upsNut?.mode))
        ? String(sub.upsNut?.mode)
        : 'standalone') as NasState['upsNut']['mode'],
      upsName: String(sub.upsNut?.upsName || 'ups'),
      driver: String(sub.upsNut?.driver || 'usbhid-ups'),
      port: String(sub.upsNut?.port || 'auto'),
      model: String(sub.upsNut?.model || (svcs['nut-server'] === 'active' ? 'NUT Live USV' : 'Keine USV erkannt')),
      status: (sub.upsNut?.status === 'OB (Batterie)' || sub.upsNut?.status === 'LB (Kritisch)'
        ? sub.upsNut.status
        : 'OL (Netzbetrieb)') as NasState['upsNut']['status'],
      batteryChargePct: Number(sub.upsNut?.batteryChargePct) || 0,
      runtimeMinutes: Number(sub.upsNut?.runtimeMinutes) || 0,
      loadPct: Number(sub.upsNut?.loadPct) || 0,
      inputVoltage: Number(sub.upsNut?.inputVoltage) || 0,
      shutdownBatteryPct: Number(sub.upsNut?.shutdownBatteryPct) || 20,
      shutdownTimerSec: Number(sub.upsNut?.shutdownTimerSec) || 60,
    },
    snmp: {
      enabled: Boolean(sub.snmp?.enabled ?? svcs.snmpd === 'active'),
      version: (['v3 (AuthPriv)', 'v2c + v3', 'v2c'].includes(String(sub.snmp?.version))
        ? String(sub.snmp?.version)
        : 'v3 (AuthPriv)') as NasState['snmp']['version'],
      port: Number(sub.snmp?.port) || 161,
      sysLocation: String(sub.snmp?.sysLocation || ''),
      sysContact: String(sub.snmp?.sysContact || ''),
      v2Community: String(sub.snmp?.v2Community || ''),
      v3User: String(sub.snmp?.v3User || 'arctis-snmp'),
      v3AuthProto: (sub.snmp?.v3AuthProto === 'SHA-512' ? 'SHA-512' : 'SHA-256') as NasState['snmp']['v3AuthProto'],
      v3PrivProto: (sub.snmp?.v3PrivProto === 'AES-256' ? 'AES-256' : 'AES-128') as NasState['snmp']['v3PrivProto'],
      trapHost: String(sub.snmp?.trapHost || ''),
    },
    ipmi: {
      enabled: Boolean(sub.ipmi?.enabled),
      bmcIp: String(sub.ipmi?.bmcIp || ''),
      bmcUser: String(sub.ipmi?.bmcUser || 'ADMIN'),
      firmwareVersion: String(
        sub.ipmi?.firmwareVersion || (sub.ipmi?.enabled ? 'IPMI erkannt' : 'Kein BMC /dev/ipmi0')
      ),
      powerState: sub.ipmi?.powerState === 'OFF' ? 'OFF' : 'ON',
      cpuTempC: Number(sub.ipmi?.cpuTempC) || 0,
      ambientTempC: Number(sub.ipmi?.ambientTempC) || 0,
      psuWatts: Number(sub.ipmi?.psuWatts) || 0,
      fans: Array.isArray(sub.ipmi?.fans) ? sub.ipmi.fans : [],
      voltages: Array.isArray(sub.ipmi?.voltages) ? sub.ipmi.voltages : [],
    },
    letsEncrypt: {
      enabled: Boolean(sub.letsEncrypt?.enabled),
      client: sub.letsEncrypt?.client === 'acme.sh' ? 'acme.sh' : 'certbot',
      email: String(sub.letsEncrypt?.email || ''),
      challengeType: (sub.letsEncrypt?.challengeType === 'DNS-01 (Cloudflare/Hetzner)'
        ? 'DNS-01 (Cloudflare/Hetzner)'
        : 'HTTP-01 (Nginx)') as NasState['letsEncrypt']['challengeType'],
      dnsProvider: String(sub.letsEncrypt?.dnsProvider || sub.letsEncrypt?.dnsPlugin || 'cloudflare'),
      keyType: (['ECDSA P-384 + PQC Hybrid TLS', 'ECDSA P-256', 'RSA 4096'].includes(String(sub.letsEncrypt?.keyType))
        ? String(sub.letsEncrypt?.keyType)
        : 'ECDSA P-384 + PQC Hybrid TLS') as NasState['letsEncrypt']['keyType'],
      autoRenew: Boolean(sub.letsEncrypt?.autoRenew),
      certificates: Array.isArray(sub.letsEncrypt?.certificates) ? sub.letsEncrypt.certificates : [],
    },
    twoFactor: {
      enabled: Boolean(sub.twoFactor?.enabled),
      requireForAdmins: Boolean(sub.twoFactor?.enforceAdmin),
      requireForSsh: Boolean(sub.twoFactor?.pamSshdEnabled),
      totpIssuer: String(sub.twoFactor?.issuer || 'ArctisOS NAS'),
      fido2WebAuthnEnabled: sub.twoFactor?.fido2WebAuthnEnabled !== false,
      yubikeySmartCardEnabled: sub.twoFactor?.yubikeySmartCardEnabled !== false,
      requireHardware2faForWebUi: Boolean(sub.twoFactor?.requireHardware2faForWebUi),
      requireUserVerification: Boolean(sub.twoFactor?.requireUserVerification),
      pamU2fEnabled: Boolean(sub.twoFactor?.pamU2fEnabled),
      pamPkcs11Enabled: Boolean(sub.twoFactor?.pamPkcs11Enabled),
      sshSkKeysAllowed: sub.twoFactor?.sshSkKeysAllowed !== false,
      backupCodesRemaining: Number(sub.twoFactor?.backupCodesRemaining) || 0,
      enrolledUsers: Array.isArray(sub.twoFactor?.enrolledUsers) ? sub.twoFactor.enrolledUsers : [],
      webAuthnCredentials: Array.isArray(sub.twoFactor?.webAuthnCredentials)
        ? sub.twoFactor.webAuthnCredentials
        : [],
      smartCardBindings: Array.isArray(sub.twoFactor?.smartCardBindings)
        ? sub.twoFactor.smartCardBindings
        : [],
    },
    pqcSecurity: {
      enabled: Boolean(sub.pqcSecurity?.sshHybridKexEnabled || sub.pqcSecurity?.tlsHybridKemEnabled),
      kemAlgorithm: (sub.pqcSecurity?.kemAlgorithm === 'ML-KEM-1024 + X25519 (FIPS 203)'
        ? 'ML-KEM-1024 + X25519 (FIPS 203)'
        : 'ML-KEM-768 + X25519 (FIPS 203)') as NasState['pqcSecurity']['kemAlgorithm'],
      sigAlgorithm: (sub.pqcSecurity?.sigAlgorithm === 'ML-DSA-87 (FIPS 204)'
        ? 'ML-DSA-87 (FIPS 204)'
        : 'ML-DSA-65 (FIPS 204)') as NasState['pqcSecurity']['sigAlgorithm'],
      symmetricCipher: 'AES-256-GCM (Grover-resistent)',
      kdfAlgorithm: 'PBKDF2-HMAC-SHA-512 / Argon2id',
      sshPqcKex: Boolean(sub.pqcSecurity?.sshHybridKexEnabled),
      tlsPqcHybrid: Boolean(sub.pqcSecurity?.tlsHybridKemEnabled),
      wireguardRosenpass: Boolean(sub.pqcSecurity?.wireguardPskEnabled),
      lastBackupAt: String(sub.pqcSecurity?.lastBackupAt || '—'),
    },
    directoryServices: {
      adKerberos: {
        enabled: sub.directoryServices?.mode === 'Active Directory' || Boolean(savedDir?.adKerberos?.enabled),
        realm: String(sub.directoryServices?.realm || savedDir?.adKerberos?.realm || ''),
        domain: String(sub.directoryServices?.domain || savedDir?.adKerberos?.domain || ''),
        kdcServers: String(savedDir?.adKerberos?.kdcServers || ''),
        workgroup: String(savedDir?.adKerberos?.workgroup || ''),
        idMappingBackend: (savedDir?.adKerberos?.idMappingBackend === 'ad' || savedDir?.adKerberos?.idMappingBackend === 'autorid'
          ? savedDir.adKerberos.idMappingBackend
          : 'rid') as NasState['directoryServices']['adKerberos']['idMappingBackend'],
        keytabPresent: Boolean(sub.directoryServices?.joined),
        joinedStatus: sub.directoryServices?.joined ? 'Verbunden' : 'Getrennt',
        lastTicketRefresh: sub.directoryServices?.joined ? 'Live aktiv' : '—',
      },
      ldap: {
        enabled: sub.directoryServices?.mode === 'LDAP' || Boolean(savedDir?.ldap?.enabled),
        uri: String(savedDir?.ldap?.uri || ''),
        baseDn: String(savedDir?.ldap?.baseDn || ''),
        bindDn: String(savedDir?.ldap?.bindDn || ''),
        useStartTls: savedDir?.ldap?.useStartTls !== false,
        verifyCert: savedDir?.ldap?.verifyCert !== false,
        schema: (savedDir?.ldap?.schema === 'RFC2307' || savedDir?.ldap?.schema === 'Active Directory'
          ? savedDir.ldap.schema
          : 'RFC2307bis') as NasState['directoryServices']['ldap']['schema'],
        status: sub.directoryServices?.mode === 'LDAP' && sub.directoryServices?.joined ? 'Verbunden' : 'Getrennt',
      },
      radius: {
        enabled: Boolean(savedDir?.radius?.enabled),
        primaryServer: String(savedDir?.radius?.primaryServer || ''),
        secondaryServer: String(savedDir?.radius?.secondaryServer || ''),
        port: Number(savedDir?.radius?.port) || 1812,
        sharedSecret: String(savedDir?.radius?.sharedSecret || ''),
        timeoutSec: Number(savedDir?.radius?.timeoutSec) || 5,
        retries: Number(savedDir?.radius?.retries) || 3,
        protectWebGui: Boolean(savedDir?.radius?.protectWebGui),
        protectSshSftp: Boolean(savedDir?.radius?.protectSshSftp),
        protectVpn: Boolean(savedDir?.radius?.protectVpn),
        status: savedDir?.radius?.enabled ? 'Aktiv' : 'Deaktiviert',
      },
    },
    aclEntries: Array.isArray(sub.aclEntries) ? sub.aclEntries : [],
    users: inv.users,
    lmSensors: {
      ...base.lmSensors,
      enabled: inv.sensors.length > 0,
      lastDetectRun: new Date(inv.collectedAt).toLocaleTimeString('de-DE'),
      modules: base.lmSensors.modules.map((m) => ({
        ...m,
        loaded: loadedSet.size > 0 ? loadedSet.has(m.name) : false,
        autoload: autoloadSet.has(m.name),
      })),
      sensors: inv.sensors,
      fans: inv.fans,
    },
    nvmeAlerting: {
      enabled: Boolean(sub.nvmeAlerting?.enabled),
      smtp: {
        enabled: Boolean(sub.nvmeAlerting?.smtp?.enabled),
        host: String(sub.nvmeAlerting?.smtp?.host || ''),
        port: Number(sub.nvmeAlerting?.smtp?.port) || 587,
        tlsMode: (['STARTTLS', 'SMTPS (TLS 1.3)', 'Keine'].includes(String(sub.nvmeAlerting?.smtp?.tlsMode))
          ? String(sub.nvmeAlerting?.smtp?.tlsMode)
          : 'STARTTLS') as NasState['nvmeAlerting']['smtp']['tlsMode'],
        username: String(sub.nvmeAlerting?.smtp?.username || ''),
        fromAddress: String(sub.nvmeAlerting?.smtp?.fromAddress || `nas-alerts@${inv.hostname}`),
        recipients: Array.isArray(sub.nvmeAlerting?.smtp?.recipients)
          ? sub.nvmeAlerting.smtp.recipients.map(String)
          : [],
      },
      emailPolicy: sub.nvmeAlerting?.emailPolicy,
      emailDispatchLog: Array.isArray(sub.nvmeAlerting?.emailDispatchLog) ? sub.nvmeAlerting.emailDispatchLog : [],
      webhooks: Array.isArray(sub.nvmeAlerting?.webhooks) ? sub.nvmeAlerting.webhooks : [],
      rules: Array.isArray(sub.nvmeAlerting?.rules) ? sub.nvmeAlerting.rules : [],
      history: Array.isArray(sub.nvmeAlerting?.history) ? sub.nvmeAlerting.history : [],
    },
    isoConfig:
      sub.isoConfig && typeof sub.isoConfig === 'object'
        ? { ...base.isoConfig, ...(sub.isoConfig as Partial<NasState['isoConfig']>) }
        : base.isoConfig,
    k3s: {
      enabled: Boolean(inv.k3s?.active),
      autoInstallOnFirstBoot: false,
      role: 'server',
      k3sVersion: String(inv.k3s?.k3sVersion || (inv.k3s?.active ? 'Live aktiv' : 'Nicht installiert / inaktiv')),
      clusterCidr: '10.42.0.0/16',
      serviceCidr: '10.43.0.0/16',
      clusterDomain: 'cluster.local',
      nodeIp: primaryIp,
      apiPort: 6443,
      tlsSan: Array.from(new Set([inv.hostname, primaryIp].filter(Boolean))),
      flannelBackend: 'vxlan',
      traefikEnabled: false,
      servicelbEnabled: false,
      localPathProvisioner: true,
      localPathBaseDir: '/var/lib/rancher/k3s/storage',
      zfsCsiEnabled: false,
      writeKubeconfigMode: '0640',
      joinToken: inv.k3s?.hasJoinToken
        ? 'Host-Token geschützt (/var/lib/rancher/k3s/server/node-token) — zum Erzeugen „Token rotieren“'
        : '',
      nodes: Array.isArray(inv.k3s?.nodes) ? inv.k3s.nodes : [],
      workloads: Array.isArray(inv.k3s?.workloads) ? inv.k3s.workloads : [],
      storageClasses: Array.isArray(inv.k3s?.storageClasses) ? inv.k3s.storageClasses : [],
      helmCharts: Array.isArray(inv.k3s?.helmReleases) ? inv.k3s.helmReleases : [],
    },
    restoreDrills:
      sub.restoreDrills && typeof sub.restoreDrills === 'object'
        ? {
            enabled: Boolean(sub.restoreDrills.enabled),
            schedule: ['daily', 'weekly', 'monthly'].includes(String(sub.restoreDrills.schedule))
              ? (sub.restoreDrills.schedule as 'daily' | 'weekly' | 'monthly')
              : 'weekly',
            alertOnFailure: sub.restoreDrills.alertOnFailure !== false,
            alertEmail: String(sub.restoreDrills.alertEmail || ''),
            maxSampleFiles: Number(sub.restoreDrills.maxSampleFiles) || 10,
            verifySha256: sub.restoreDrills.verifySha256 !== false,
            targets: Array.isArray(sub.restoreDrills.targets) ? sub.restoreDrills.targets : [],
            history: Array.isArray(sub.restoreDrills.history) ? sub.restoreDrills.history : [],
          }
        : {
            enabled: false,
            schedule: 'weekly',
            alertOnFailure: true,
            alertEmail: '',
            maxSampleFiles: 10,
            verifySha256: true,
            targets: [],
            history: [],
          },
    powerManagement:
      sub.powerManagement && typeof sub.powerManagement === 'object'
        ? {
            spindownEnabled: Boolean(sub.powerManagement.spindownEnabled),
            spindownTimeoutMinutes: Number(sub.powerManagement.spindownTimeoutMinutes) || 30,
            spindownApmLevel: Number(sub.powerManagement.spindownApmLevel) || 127,
            excludedDisks: Array.isArray(sub.powerManagement.excludedDisks)
              ? sub.powerManagement.excludedDisks.map(String)
              : [],
            wolEnabled: Boolean(sub.powerManagement.wolEnabled),
            wolInterface: String(
              sub.powerManagement.wolInterface || inv.networkInterfaces[0]?.name || 'eth0'
            ),
            wolSchedules: Array.isArray(sub.powerManagement.wolSchedules)
              ? sub.powerManagement.wolSchedules
              : [],
            tariffEurPerKwh: Number(sub.powerManagement.tariffEurPerKwh) || 0.34,
            baseSystemWatts: Number(sub.powerManagement.baseSystemWatts) || 38,
            hddActiveWatts: Number(sub.powerManagement.hddActiveWatts) || 6.5,
            hddStandbyWatts: Number(sub.powerManagement.hddStandbyWatts) || 0.8,
            avgStandbyHoursPerDay: Number(sub.powerManagement.avgStandbyHoursPerDay) || 14,
          }
        : {
            spindownEnabled: false,
            spindownTimeoutMinutes: 30,
            spindownApmLevel: 127,
            excludedDisks: [],
            wolEnabled: false,
            wolInterface: inv.networkInterfaces[0]?.name || 'eth0',
            wolSchedules: [],
            tariffEurPerKwh: 0.34,
            baseSystemWatts: 38,
            hddActiveWatts: 6.5,
            hddStandbyWatts: 0.8,
            avgStandbyHoursPerDay: 14,
          },
    auditConfig:
      sub.auditConfig && typeof sub.auditConfig === 'object'
        ? {
            smbFullAuditEnabled: Boolean(sub.auditConfig.smbFullAuditEnabled),
            smbAuditSuccessOps: Array.isArray(sub.auditConfig.smbAuditSuccessOps)
              ? sub.auditConfig.smbAuditSuccessOps.map(String)
              : ['mkdirat', 'renameat', 'unlinkat', 'pwrite'],
            smbAuditFailureOps: Array.isArray(sub.auditConfig.smbAuditFailureOps)
              ? sub.auditConfig.smbAuditFailureOps.map(String)
              : ['connect', 'openat'],
            remoteSyslogEnabled: Boolean(sub.auditConfig.remoteSyslogEnabled),
            remoteSyslogHost: String(sub.auditConfig.remoteSyslogHost || ''),
            remoteSyslogPort: Number(sub.auditConfig.remoteSyslogPort) || 514,
            remoteSyslogProtocol: sub.auditConfig.remoteSyslogProtocol === 'tcp' ? 'tcp' : 'udp',
            retentionDays: Number(sub.auditConfig.retentionDays) || 90,
          }
        : {
            smbFullAuditEnabled: false,
            smbAuditSuccessOps: ['mkdirat', 'renameat', 'unlinkat', 'pwrite'],
            smbAuditFailureOps: ['connect', 'openat'],
            remoteSyslogEnabled: false,
            remoteSyslogHost: '',
            remoteSyslogPort: 514,
            remoteSyslogProtocol: 'udp',
            retentionDays: 90,
          },
    maintenanceCalendar:
      sub.maintenanceCalendar && typeof sub.maintenanceCalendar === 'object'
        ? {
            enabled: Boolean(sub.maintenanceCalendar.enabled),
            avoidBackupWindows: sub.maintenanceCalendar.avoidBackupWindows !== false,
            alertEmail: String(sub.maintenanceCalendar.alertEmail || ''),
            jobs: Array.isArray(sub.maintenanceCalendar.jobs) ? sub.maintenanceCalendar.jobs : [],
          }
        : {
            enabled: false,
            avoidBackupWindows: true,
            alertEmail: '',
            jobs: [],
          },
    intrusionPrevention:
      sub.intrusionPrevention && typeof sub.intrusionPrevention === 'object'
        ? {
            enabled: Boolean(sub.intrusionPrevention.enabled),
            protectWebUi: sub.intrusionPrevention.protectWebUi !== false,
            protectSsh: sub.intrusionPrevention.protectSsh !== false,
            protectSmb: Boolean(sub.intrusionPrevention.protectSmb),
            maxRetries: Number(sub.intrusionPrevention.maxRetries) || 5,
            findTimeMinutes: Number(sub.intrusionPrevention.findTimeMinutes) || 15,
            banTimeMinutes: Number(sub.intrusionPrevention.banTimeMinutes) || 60,
            whitelistCidrs: Array.isArray(sub.intrusionPrevention.whitelistCidrs)
              ? sub.intrusionPrevention.whitelistCidrs.map(String)
              : ['127.0.0.1/8', '10.0.0.0/8', '192.168.0.0/16', '172.16.0.0/12'],
            autoSyncFirewallForActiveServices:
              sub.intrusionPrevention.autoSyncFirewallForActiveServices !== false,
          }
        : {
            enabled: false,
            protectWebUi: true,
            protectSsh: true,
            protectSmb: false,
            maxRetries: 5,
            findTimeMinutes: 15,
            banTimeMinutes: 60,
            whitelistCidrs: ['127.0.0.1/8', '10.0.0.0/8', '192.168.0.0/16', '172.16.0.0/12'],
            autoSyncFirewallForActiveServices: true,
          },
    appStore:
      sub.appStore && typeof sub.appStore === 'object'
        ? {
            installedApps: Array.isArray(sub.appStore.installedApps) ? sub.appStore.installedApps : [],
          }
        : { installedApps: [] },
    usbCopy:
      sub.usbCopy && typeof sub.usbCopy === 'object'
        ? {
            enabled: Boolean(sub.usbCopy.enabled),
            autoStartOnPlug: sub.usbCopy.autoStartOnPlug !== false,
            autoEjectAfterCopy: sub.usbCopy.autoEjectAfterCopy !== false,
            rules: Array.isArray(sub.usbCopy.rules) ? sub.usbCopy.rules : [],
            history: Array.isArray(sub.usbCopy.history) ? sub.usbCopy.history : [],
          }
        : {
            enabled: false,
            autoStartOnPlug: true,
            autoEjectAfterCopy: true,
            rules: [],
            history: [],
          },
    pushNotifications:
      sub.pushNotifications && typeof sub.pushNotifications === 'object'
        ? {
            enabled: Boolean(sub.pushNotifications.enabled),
            events: {
              diskWarning: sub.pushNotifications.events?.diskWarning !== false,
              backupFailed: sub.pushNotifications.events?.backupFailed !== false,
              adminLogin: Boolean(sub.pushNotifications.events?.adminLogin),
              ipsBan: sub.pushNotifications.events?.ipsBan !== false,
              usbCopyDone: sub.pushNotifications.events?.usbCopyDone !== false,
            },
            channels: Array.isArray(sub.pushNotifications.channels) ? sub.pushNotifications.channels : [],
          }
        : {
            enabled: false,
            events: {
              diskWarning: true,
              backupFailed: true,
              adminLogin: false,
              ipsBan: true,
              usbCopyDone: true,
            },
            channels: [],
          },
    powerSchedule:
      sub.powerSchedule && typeof sub.powerSchedule === 'object'
        ? {
            enabled: Boolean(sub.powerSchedule.enabled),
            guardActiveBackups: sub.powerSchedule.guardActiveBackups !== false,
            guardActiveScrubs: sub.powerSchedule.guardActiveScrubs !== false,
            guardActiveSmb: sub.powerSchedule.guardActiveSmb !== false,
            maxDeferMinutes: Number(sub.powerSchedule.maxDeferMinutes) || 60,
            rules: Array.isArray(sub.powerSchedule.rules) ? sub.powerSchedule.rules : [],
          }
        : {
            enabled: false,
            guardActiveBackups: true,
            guardActiveScrubs: true,
            guardActiveSmb: true,
            maxDeferMinutes: 60,
            rules: [],
          },
  };
}

export async function fetchLiveSystemMetrics(): Promise<LiveSystemMetricsPayload | null> {
  try {
    const res = await fetch('/api/system/metrics', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LiveSystemMetricsPayload;
    return data && data.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchAuthStatus(token: string | null): Promise<LiveAuthStatus | null> {
  try {
    const res = await fetch('/api/auth/status', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as LiveAuthStatus;
  } catch {
    return null;
  }
}

export async function setupAdminPassword(
  passcodeOrPayload:
    | string
    | {
        username: string;
        passcode: string;
        sudoPassword?: string;
        rootContext?: boolean;
      }
): Promise<AuthSessionResult> {
  const payload =
    typeof passcodeOrPayload === 'string'
      ? { passcode: passcodeOrPayload, rootContext: true }
      : {
          ...passcodeOrPayload,
          sudoPassword: passcodeOrPayload.sudoPassword || passcodeOrPayload.passcode,
          rootContext: passcodeOrPayload.rootContext ?? true,
        };
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Admin-Einrichtung fehlgeschlagen.');
  return {
    token: data.token,
    webUser: data.webUser ?? null,
    hasSudoPassword: Boolean(data.hasSudoPassword),
    sessionUser: data.sessionUser ?? data.webUser ?? 'admin',
    rootContext: Boolean(data.rootContext),
  };
}

export async function loginAdmin(
  passcodeOrPayload:
    | string
    | {
        username?: string;
        passcode: string;
        rootContext?: boolean;
        sudoPassword?: string;
      }
): Promise<AuthSessionResult> {
  const payload =
    typeof passcodeOrPayload === 'string'
      ? { passcode: passcodeOrPayload, rootContext: true }
      : {
          ...passcodeOrPayload,
          rootContext: passcodeOrPayload.rootContext ?? true,
          sudoPassword:
            passcodeOrPayload.rootContext === false
              ? undefined
              : passcodeOrPayload.sudoPassword || passcodeOrPayload.passcode,
        };
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Anmeldung fehlgeschlagen.');
  if (data.requiresHardware2fa) {
    return {
      token: '',
      requiresHardware2fa: true,
      pending2faToken: String(data.pending2faToken || ''),
      sessionUser: data.sessionUser ?? 'admin',
      webAuthnOptions: data.webAuthnOptions ?? null,
      smartCardBindings: Array.isArray(data.smartCardBindings) ? data.smartCardBindings : [],
      allowedMethods: Array.isArray(data.allowedMethods) ? data.allowedMethods : ['webauthn', 'recovery'],
    };
  }
  return {
    token: data.token,
    webUser: data.webUser ?? null,
    hasSudoPassword: Boolean(data.hasSudoPassword),
    sessionUser: data.sessionUser ?? data.webUser ?? 'admin',
    rootContext: Boolean(data.rootContext),
  };
}

export async function elevateSession(
  token: string | null,
  rootContext: boolean,
  sudoPassword?: string
): Promise<{ ok: boolean; rootContext: boolean; sessionUser?: string; message: string }> {
  const res = await fetch('/api/auth/elevate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ rootContext, sudoPassword }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Kontextwechsel fehlgeschlagen.');
  return data;
}

export async function configureWebUser(
  token: string | null,
  payload: { username: string; currentPasscode: string; sudoPassword?: string }
): Promise<{
  ok: boolean;
  webUser: string;
  hasSudoPassword: boolean;
  sessionUser: string;
  rootContext: boolean;
  message: string;
}> {
  const res = await fetch('/api/auth/configure-webuser', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('ROOT_CONTEXT_REQUIRED');
  }
  if (!res.ok) throw new Error(data.error || 'Web-Benutzer konnte nicht eingerichtet werden.');
  return data;
}

export async function logoutAdmin(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Ignore
  }
}

export interface LiveBtrfsDiagnosticCheck {
  id: string;
  category: string;
  title: string;
  status: 'OK' | 'WARNING' | 'CRITICAL';
  finding: string;
  recommendation: string;
  command: string;
}

export interface LiveBtrfsDiagnosticsResult {
  mountpoint: string;
  checkedAt: string;
  totalIoErrors: number;
  checks: LiveBtrfsDiagnosticCheck[];
  raw: {
    deviceStats: string;
    filesystemDf: string;
    scrubStatus: string;
    filesystemUsage: string;
  };
}

export interface IsoGpgKeyInfo {
  fingerprint: string;
  keyId: string;
  uid: string;
  algorithm: string;
  createdAt: string;
  expiresAt: string;
  keyring: 'arctisos' | 'system';
}

export interface IsoHostArtifact {
  path: string;
  name: string;
  sizeBytes: number;
  mtime: string;
  hasSha256: boolean;
  sha256: string | null;
  hasGpgAsc: boolean;
  hasGpgSig: boolean;
}

export async function executeHostAction(
  token: string | null,
  action: string,
  params: Record<string, unknown> = {}
): Promise<{
  ok: boolean;
  message: string;
  output?: string;
  packages?: string[];
  diagnostics?: LiveBtrfsDiagnosticsResult;
  gpgAvailable?: boolean;
  gpgVersion?: string | null;
  gnupgHome?: string;
  isoDirectory?: string;
  keys?: IsoGpgKeyInfo[];
  artifacts?: IsoHostArtifact[];
  generatedKey?: IsoGpgKeyInfo;
  publicKeyArmored?: string;
  fingerprint?: string | null;
  sha256?: string;
  sha256File?: string;
  sigFile?: string | null;
  sigArmoredPreview?: string;
  signedManifest?: string;
  verified?: boolean;
  verifyOutput?: string;
  computedSha256?: string;
  expectedSha256?: string | null;
  sha256Match?: boolean | null;
  gpgVerified?: boolean;
  data?: Record<string, any>;
}> {
  const res = await fetch('/api/system/action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ action, params }),
  });
  const data = await res.json();
  if (res.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('ROOT_CONTEXT_REQUIRED');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || data.message || 'Aktion auf dem Arch-Host fehlgeschlagen.');
  }
  return data;
}

export const executeLiveAction = executeHostAction;

export async function executeHostTerminal(
  token: string | null,
  command: string
): Promise<string> {
  const res = await fetch('/api/system/terminal', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ command }),
  });
  const data = await res.json();
  if (res.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Befehl fehlgeschlagen.');
  }
  return String(data.output ?? '');
}

export async function fetchHostLogs(unit = '', lines = 60): Promise<LiveJournalEntry[]> {
  try {
    const qs = new URLSearchParams({ lines: String(lines) });
    if (unit) qs.set('unit', unit);
    const res = await fetch(`/api/system/logs?${qs.toString()}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

// ==============================================================================
// v2.24.0: Live Pacman 1-Click Upgrade, Pre-Snapshots & Rollback Client
// ==============================================================================
export interface LivePacmanPackage {
  name: string;
  currentVersion: string;
  newVersion: string;
  requiresReboot: boolean;
}

export interface LivePrePacmanSnapshot {
  id: string;
  name: string;
  fsType: 'btrfs' | 'zfs';
  target: string;
  createdAt: string;
  usedMb: number;
}

export interface LiveBootFailbackStatus {
  supported: boolean;
  grubAvailable: boolean;
  rootFsType: string;
  guardInstalled: boolean;
  grubEntryExists: boolean;
  confirmServiceEnabled: boolean;
  status: 'idle' | 'armed' | 'confirmed' | 'failback_active';
  armed: boolean;
  bootAttempts: number;
  failbackTriggered: boolean;
  bootedIntoFailback: boolean;
  bootedFailbackSnapshot: string | null;
  snapshotName: string | null;
  grubEntryTitle: string | null;
  cloneTarget: string | null;
  armedAt: string | null;
  confirmedAt: string | null;
  failbackTriggeredAt: string | null;
  note: string | null;
  kernelBackup: {
    snapshotName: string | null;
    kernelFile: string;
    initrdFiles: string[];
    kernelRelease: string | null;
    createdAt: string | null;
  } | null;
}

export interface LiveUpgradeJob {
  running: boolean;
  phase: 'idle' | 'snapshot' | 'upgrading' | 'completed' | 'failed';
  preSnapshotName: string | null;
  preSnapshotFs: 'btrfs' | 'zfs' | null;
  preSnapshotPath: string | null;
  bootFailbackArmed?: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  exitCode: number | null;
  rebootRequired: boolean;
  logs: string[];
}

export interface LivePacmanStatus {
  ok: boolean;
  checkedAt: string;
  runningKernel: string;
  installedKernels: string[];
  rebootRequired: boolean;
  rootFs: {
    fsType: string;
    source: string;
    supported: boolean;
    zfsDataset: string | null;
  };
  pendingPackages: LivePacmanPackage[];
  preSnapshots: LivePrePacmanSnapshot[];
  bootFailback?: LiveBootFailbackStatus;
  upgradeJob: LiveUpgradeJob;
  totalInstalledCount?: number;
  keyPackages?: Array<{ name: string; version: string }>;
  pacmanLogTail?: string[];
  activeMirrors?: string[];
}

export async function fetchLivePacmanStatus(): Promise<LivePacmanStatus> {
  const res = await fetch('/api/system/pacman', {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Pacman-Status konnte nicht vom Host gelesen werden.');
  }
  return data as LivePacmanStatus;
}

export async function fetchLiveUpgradeStatus(): Promise<LiveUpgradeJob> {
  const res = await fetch('/api/system/upgrade-status', {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Upgrade-Status konnte nicht gelesen werden.');
  }
  return data as LiveUpgradeJob;
}

export async function startLivePacmanUpgrade(
  token: string | null,
  createPreSnapshot = true,
  autoBootFailback = true,
  autoHealSafe = true,
  forceBypassPreFlight = false
): Promise<LiveUpgradeJob> {
  const res = await fetch('/api/system/upgrade', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      createPreSnapshot,
      autoBootFailback,
      autoHealSafe,
      forceBypassPreFlight,
    }),
  });
  const data = await res.json();
  if (res.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('ROOT_CONTEXT_REQUIRED');
  }
  if (res.status === 409 && data?.error === 'PREFLIGHT_BLOCKED') {
    throw new Error(data.message || 'System-Update durch Pre-Flight-Gate blockiert.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.message || data.error || '1-Klick-Update konnte nicht gestartet werden.');
  }
  return data as LiveUpgradeJob;
}

// ==============================================================================
// v2.24.0: Live SMB/NFS Connections, Samba Users & .recycle Bin Client
// ==============================================================================
export interface LiveSmbSession {
  pid: number;
  username: string;
  group: string;
  remoteIp: string;
  hostname: string;
  protocol: string;
  encryption: string;
  signing: string;
  shares: string[];
  connectedAt: string;
  openFilesCount: number;
}

export interface LiveSmbOpenFile {
  pid: number;
  sharePath: string;
  filePath: string;
  accessMode: string;
  oplock: string;
}

export interface LiveNfsClient {
  clientIp: string;
  exportPath: string;
  version: string;
  state: string;
}

export interface LiveRecycleItem {
  relPath: string;
  sizeKb: number;
  modifiedAt: string;
}

export interface LiveRecycleBin {
  shareName: string;
  sharePath: string;
  recyclePath: string;
  exists: boolean;
  fileCount: number;
  totalMb: number;
  items: LiveRecycleItem[];
}

export interface LiveFileSessionsPayload {
  ok: boolean;
  collectedAt: string;
  smbSessions: LiveSmbSession[];
  smbOpenFiles: LiveSmbOpenFile[];
  nfsClients: LiveNfsClient[];
  sambaUsers: string[];
  recycleBins: LiveRecycleBin[];
}

export async function fetchLiveFileSessions(): Promise<LiveFileSessionsPayload> {
  const res = await fetch('/api/system/file-sessions', {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'SMB/NFS Live-Sitzungen konnten nicht geladen werden.');
  }
  return data as LiveFileSessionsPayload;
}

// ==============================================================================
// v2.25.0: Live Network/VPN, Operations, Docker Logs, Host Backup & Grafana
// ==============================================================================
export interface LiveNetworkVpnStatus {
  ok: boolean;
  collectedAt: string;
  wireguardActive: boolean;
  wireguardRaw: string;
  tailscale: {
    backendState: string;
    selfIp: string;
    hostname: string;
    peerCount: number;
  };
  networkctlRaw: string;
}

export interface LiveOperationsStatus {
  ok: boolean;
  collectedAt: string;
  upsNames: string[];
  upsMetrics: string;
  ipmiSensorsRaw: string;
  certbotRaw: string;
  services: Record<string, string>;
}

export interface LiveHostConfigBackup {
  ok: boolean;
  format?: string;
  hostname: string;
  apiVersion: string;
  codename?: string;
  exportedAt: string;
  nasConfig?: Record<string, unknown>;
  files: Record<string, string>;
}

export interface LiveIntegrationAuditCheck {
  id: string;
  category: string;
  name: string;
  status: 'PASS' | 'WARN' | 'FAIL' | 'SKIP';
  summary: string;
  detail: string;
  durationMs: number;
}

export interface LiveIntegrationAuditReport {
  ok: boolean;
  hostname: string;
  apiVersion: string;
  codename: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  logFilePath: string;
  totals: {
    total: number;
    pass: number;
    warn: number;
    fail: number;
    skip: number;
  };
  checks: LiveIntegrationAuditCheck[];
  logText: string;
}

export async function fetchLiveNetworkVpn(): Promise<LiveNetworkVpnStatus> {
  const res = await fetch('/api/system/network-vpn', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'Netzwerk/VPN Live-Status nicht erreichbar.');
  return data as LiveNetworkVpnStatus;
}

export async function fetchLiveOperations(): Promise<LiveOperationsStatus> {
  const res = await fetch('/api/system/operations-live', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'Operations Live-Status nicht erreichbar.');
  return data as LiveOperationsStatus;
}

export async function fetchLiveDockerLogs(
  token: string | null,
  containerId: string,
  lines = 120
): Promise<string> {
  const qs = new URLSearchParams({ id: containerId, lines: String(lines) });
  const res = await fetch(`/api/system/docker-logs?${qs.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Container-Logs nicht verfügbar.');
  return String(data.logs || '');
}

export async function fetchLiveHostBackup(token: string | null): Promise<LiveHostConfigBackup> {
  const res = await fetch('/api/system/host-backup', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Host-Konfigurationsbackup fehlgeschlagen.');
  return data as LiveHostConfigBackup;
}

export async function queryLiveGrafanaTelemetry(
  token: string | null,
  engine: 'prometheus' | 'loki',
  query: string
): Promise<{ statusCode: number; data: unknown }> {
  const res = await fetch('/api/system/grafana-proxy', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ engine, query }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Lokale Telemetrie-Abfrage fehlgeschlagen.');
  return { statusCode: Number(data.statusCode || 200), data: data.data };
}

// ==============================================================================
// v2.26.0: First-Run Onboarding Status & Completion Persistence
// ==============================================================================
export interface ExistingPoolCandidate {
  id: string;
  name: string;
  fsType: 'Btrfs' | 'ZFS' | 'XFS' | 'ext4' | 'MD-RAID';
  status: 'mounted' | 'unmounted';
  mountpoint: string | null;
  uuid: string;
  devices: string[];
  totalGb: number;
  detail: string;
}

export interface LiveFirstRunStatus {
  ok: boolean;
  completed: boolean;
  completedAt: string | null;
  freshInstallPending?: boolean;
  autoLaunchFirstRun?: boolean;
  installMode?: 'fresh' | 'inplace-upgrade' | 'unknown';
  installedVersion?: string;
  baseVersion?: string;
  upgradedFromVersion?: string | null;
  upgradedAt?: string | null;
  authConfigured: boolean;
  authMode: 'env' | 'claimed' | 'unclaimed';
  apiVersion: string;
  hostname: string;
  locale?: string;
  timezone: string;
  keymap: string;
  disksCount: number;
  freeDisks: string[];
  protectedDisks: string[];
  existingPools?: ExistingPoolCandidate[];
  primaryIface: string;
  primaryIp: string;
  primaryIpv6?: string;
}

export interface InPlaceUpgradeCheckResult {
  ok: boolean;
  eligible: boolean;
  installedVersion: string;
  installedBaseVersion: string;
  targetIsoVersion: string;
  targetBaseVersion: string;
  relation: 'same-base' | 'newer-base' | 'downgrade-blocked' | 'invalid';
  reason: string;
  detectedFailbackBe?: {
    detected: boolean;
    source: string;
    snapshotName: string | null;
    cloneTarget: string | null;
    status: string;
    armed: boolean;
  };
  preflight?: PreFlightCheckReport['summary'];
}

export async function checkLiveInPlaceUpgradeEligibility(
  token: string | null,
  targetIsoVersion: string
): Promise<InPlaceUpgradeCheckResult> {
  return apiJsonRequest<InPlaceUpgradeCheckResult>('/api/system/inplace-upgrade/check', token, {
    method: 'POST',
    body: { targetIsoVersion },
    errorFallback: 'In-Place-Upgrade-Prüfung fehlgeschlagen.',
  });
}

export async function fetchFirstRunStatus(): Promise<LiveFirstRunStatus | null> {
  try {
    const res = await fetch('/api/system/first-run', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok) return null;
    return data as LiveFirstRunStatus;
  } catch {
    return null;
  }
}

export async function completeHostFirstRun(
  token: string | null,
  summary: {
    hostname: string;
    locale?: string;
    timezone: string;
    keymap: string;
    createdPool?: string | null;
    createdShare?: string | null;
  }
): Promise<void> {
  const res = await fetch('/api/system/first-run/complete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(summary),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'First-Run Abschluss fehlgeschlagen.');
}

// ==============================================================================
// v2.27.0: Real Web File Manager & Share Browser Client API
// ==============================================================================
export interface LiveFileRoot {
  id: string;
  label: string;
  path: string;
  kind: 'share' | 'pool' | 'mount';
  subtitle: string;
  totalBytes: number;
  freeBytes: number;
}

export interface LiveFileEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  sizeBytes: number;
  mtimeIso: string;
  modeOctal: string;
  ext: string;
  previewKind: 'dir' | 'text' | 'image' | 'binary';
}

export interface LiveFileListPayload {
  ok: boolean;
  path: string;
  parentPath: string | null;
  totalBytes: number;
  freeBytes: number;
  entries: LiveFileEntry[];
}

export interface LiveFilePreviewPayload {
  ok: boolean;
  path: string;
  name: string;
  kind: 'text' | 'image' | 'binary';
  sizeBytes: number;
  mtimeIso: string;
  modeOctal: string;
  content: string | null;
  truncatedReason?: string;
}

function authHeaders(token: string | null, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchLiveFileRoots(token: string | null): Promise<LiveFileRoot[]> {
  const res = await fetch('/api/files/roots', { headers: authHeaders(token), cache: 'no-store' });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Freigabe-Wurzeln konnten nicht geladen werden.');
  return Array.isArray(data.roots) ? (data.roots as LiveFileRoot[]) : [];
}

export async function fetchLiveFileList(token: string | null, dirPath: string): Promise<LiveFileListPayload> {
  const qs = new URLSearchParams({ path: dirPath });
  const res = await fetch(`/api/files/list?${qs.toString()}`, { headers: authHeaders(token), cache: 'no-store' });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Verzeichnis konnte nicht gelesen werden.');
  return data as LiveFileListPayload;
}

export async function fetchLiveFilePreview(token: string | null, filePath: string): Promise<LiveFilePreviewPayload> {
  const qs = new URLSearchParams({ path: filePath });
  const res = await fetch(`/api/files/preview?${qs.toString()}`, { headers: authHeaders(token), cache: 'no-store' });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Dateivorschau fehlgeschlagen.');
  return data as LiveFilePreviewPayload;
}

export async function fetchLiveFileBlob(
  token: string | null,
  filePath: string,
  inline = false
): Promise<Blob> {
  const qs = new URLSearchParams({ path: filePath, ...(inline ? { inline: '1' } : {}) });
  const res = await fetch(`/api/files/download?${qs.toString()}`, {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || 'Datei-Download fehlgeschlagen.');
  }
  return await res.blob();
}

export async function uploadLiveFile(
  token: string | null,
  dirPath: string,
  file: File
): Promise<{ path: string; name: string; sizeBytes: number }> {
  const qs = new URLSearchParams({ dir: dirPath, name: file.name });
  const res = await fetch(`/api/files/upload?${qs.toString()}`, {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/octet-stream' }),
    body: file,
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Datei-Upload fehlgeschlagen.');
  return { path: String(data.path), name: String(data.name), sizeBytes: Number(data.sizeBytes) };
}

export async function createLiveFolder(token: string | null, dir: string, name: string): Promise<string> {
  const res = await fetch('/api/files/mkdir', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ dir, name }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Ordner konnte nicht erstellt werden.');
  return String(data.message || 'Ordner erstellt.');
}

export async function renameLiveFile(token: string | null, fromPath: string, toPath: string): Promise<string> {
  const res = await fetch('/api/files/rename', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ fromPath, toPath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Umbenennen fehlgeschlagen.');
  return String(data.message || 'Umbenannt.');
}

export async function deleteLiveFile(token: string | null, targetPath: string): Promise<string> {
  const res = await fetch('/api/files/delete', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ targetPath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Löschen fehlgeschlagen.');
  return String(data.message || 'Gelöscht.');
}

export async function saveLiveTextFile(token: string | null, filePath: string, content: string): Promise<string> {
  const res = await fetch('/api/files/write-text', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ path: filePath, content }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Datei konnte nicht gespeichert werden.');
  return String(data.message || 'Gespeichert.');
}

// ==============================================================================
// v2.32.0: Real Background Rsync Import, fs.watch Ransomware Guard & SMTP Dispatch
// ==============================================================================
export interface LiveForeignImportJob {
  running: boolean;
  id: string | null;
  sourcePath: string;
  targetPath: string;
  devicePath: string;
  progressPct: number;
  speedText: string;
  copiedBytesText: string;
  phase: 'idle' | 'running' | 'completed' | 'failed';
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  logs: string[];
}

export async function startLiveForeignImport(
  token: string | null,
  payload: {
    sourcePath: string;
    targetPath: string;
    devicePath?: string;
    verifyChecksums?: boolean;
    unmountAfter?: boolean;
  }
): Promise<LiveForeignImportJob> {
  const res = await fetch('/api/system/import/start', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Datenimport konnte nicht gestartet werden.');
  return data.job as LiveForeignImportJob;
}

export async function fetchLiveForeignImportStatus(): Promise<LiveForeignImportJob | null> {
  try {
    const res = await fetch('/api/system/import/status', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok && data.job ? (data.job as LiveForeignImportJob) : null;
  } catch {
    return null;
  }
}

export interface LiveRansomwareAlert {
  id: string;
  timestamp: string;
  shareName: string;
  dataset: string;
  clientIp: string;
  username: string;
  triggerReason: string;
  modifiedFilesPerMin: number;
  entropyScore: number;
  severity: 'Kritisch' | 'Warnung';
  autoActionTaken: string;
  resolved: boolean;
}

export interface LiveRansomwareStatus {
  ok: boolean;
  enabled: boolean;
  watchedPaths: string[];
  maxFilesPerMin: number;
  alerts: LiveRansomwareAlert[];
}

export async function fetchLiveRansomwareStatus(): Promise<LiveRansomwareStatus | null> {
  try {
    const res = await fetch('/api/system/ransomware', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok ? (data as LiveRansomwareStatus) : null;
  } catch {
    return null;
  }
}

export async function sendLiveAlertEmail(
  token: string | null,
  payload: {
    host: string;
    port: number;
    tlsMode: string;
    username?: string;
    password?: string;
    from: string;
    to: string | string[];
    subject: string;
    body: string;
  }
): Promise<{ latencyMs: number; serverBanner: string; message: string }> {
  const res = await fetch('/api/system/email/send', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'SMTP-Versand fehlgeschlagen.');
  return {
    latencyMs: Number(data.latencyMs || 0),
    serverBanner: String(data.serverBanner || ''),
    message: String(data.message || 'E-Mail zugestellt.'),
  };
}

export async function sendLiveAlertWebhook(
  token: string | null,
  payload: {
    url: string;
    title?: string;
    message?: string;
    payload?: Record<string, unknown>;
  }
): Promise<{ statusCode: number; latencyMs: number; message: string; responseBody: string }> {
  const res = await fetch('/api/system/webhook/send', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Webhook-Versand fehlgeschlagen.');
  return {
    statusCode: Number(data.statusCode || 200),
    latencyMs: Number(data.latencyMs || 0),
    message: String(data.message || 'Webhook zugestellt.'),
    responseBody: String(data.responseBody || ''),
  };
}

export async function runLiveIntegrationAudit(
  token: string | null
): Promise<LiveIntegrationAuditReport> {
  const res = await fetch('/api/system/integration-audit', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Live-Integrations-Audit fehlgeschlagen.');
  }
  return data as LiveIntegrationAuditReport;
}

export async function fetchLatestIntegrationAudit(
  token: string | null
): Promise<{ ok: boolean; exists: boolean; logFilePath: string; logText: string }> {
  const res = await fetch('/api/system/integration-audit/latest', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Letztes Audit-Logfile konnte nicht geladen werden.');
  }
  return data as { ok: boolean; exists: boolean; logFilePath: string; logText: string };
}

// ==============================================================================
// v2.46.0: Real File-Level POSIX & ACL Permissions Client (/api/files/permissions)
// ==============================================================================
export interface FileAclEntry {
  type: 'user' | 'group' | 'mask' | 'other';
  qualifier: string;
  perms: string;
  isDefault: boolean;
}

export interface FilePermissionsInfo {
  ok: boolean;
  path: string;
  isDir: boolean;
  owner: string;
  group: string;
  uid: number;
  gid: number;
  modeOctal: string;
  aclEntries: FileAclEntry[];
  availableUsers: string[];
  availableGroups: string[];
  adLdapUsers: string[];
  adLdapGroups: string[];
  adDomain: string;
  hasSetfacl: boolean;
}

export async function fetchFilePermissions(
  token: string | null,
  targetPath: string
): Promise<FilePermissionsInfo> {
  const qs = new URLSearchParams({ path: targetPath });
  const res = await fetch(`/api/files/permissions?${qs.toString()}`, {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Dateiberechtigungen konnten nicht geladen werden.');
  }
  return {
    ...data,
    availableUsers: Array.isArray(data.availableUsers)
      ? data.availableUsers
      : Array.isArray(data.systemUsers)
      ? data.systemUsers
      : [],
    availableGroups: Array.isArray(data.availableGroups)
      ? data.availableGroups
      : Array.isArray(data.systemGroups)
      ? data.systemGroups
      : [],
    adLdapUsers: Array.isArray(data.adLdapUsers) ? data.adLdapUsers : [],
    adLdapGroups: Array.isArray(data.adLdapGroups) ? data.adLdapGroups : [],
    adDomain: String(data.adDomain || ''),
    hasSetfacl: Boolean(data.hasSetfacl ?? data.aclSupported),
  } as FilePermissionsInfo;
}

export async function applyFilePermissions(
  token: string | null,
  payload: {
    path: string;
    owner?: string;
    group?: string;
    modeOctal?: string;
    recursive?: boolean;
    aclEntries?: FileAclEntry[];
    replaceAcl?: boolean;
  }
): Promise<{ ok: boolean; message: string; permissions?: FilePermissionsInfo }> {
  const res = await fetch('/api/files/permissions', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('ROOT_CONTEXT_REQUIRED');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Dateiberechtigungen konnten nicht gespeichert werden.');
  }
  return data;
}

// ==============================================================================
// v2.59.0: Live Security Advisor Client (/api/security/advisor & security_advisor_fix)
// ==============================================================================
export interface SecurityAdvisorCheck {
  id: string;
  category: string;
  title: string;
  status: 'ok' | 'warn' | 'critical';
  weight: number;
  currentValue: string;
  summary: string;
  recommendation: string;
  fixId: string | null;
  fixLabel: string | null;
  navigateTarget?: string | null;
}

export interface SecurityAdvisorReport {
  ok: boolean;
  scannedAt: string;
  hostname: string;
  score: number;
  grade: string;
  counts: {
    ok: number;
    warn: number;
    critical: number;
  };
  checks: SecurityAdvisorCheck[];
}

export async function fetchSecurityAdvisor(
  token: string | null
): Promise<SecurityAdvisorReport> {
  const res = await fetch('/api/security/advisor', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Sicherheitsberater-Prüfung fehlgeschlagen.');
  }
  return data as SecurityAdvisorReport;
}

export async function runSecurityAdvisorFix(
  token: string | null,
  fixId: string
): Promise<{ ok: boolean; message: string; report?: SecurityAdvisorReport }> {
  const res = await executeHostAction(token, 'security_advisor_fix', { fixId });
  return {
    ok: Boolean(res.ok),
    message: res.message || 'Sicherheitsmaßnahme erfolgreich angewendet.',
    report: res.data && typeof res.data === 'object' && Array.isArray(res.data.checks)
      ? (res.data as SecurityAdvisorReport)
      : undefined,
  };
}

// ==============================================================================
// v2.59.0: Built-in Photo & Media Gallery Client (/api/media/scan & /api/media/stream-ticket)
// ==============================================================================
export interface MediaGalleryItem {
  id: string;
  name: string;
  path: string;
  relativePath: string;
  folder: string;
  kind: 'photo' | 'video' | 'audio';
  ext: string;
  mime: string;
  sizeBytes: number;
  mtimeIso: string;
  takenAtIso: string;
  width: number | null;
  height: number | null;
  camera: string | null;
  exposure: string | null;
  aperture: string | null;
  iso: number | null;
  focalLength: string | null;
  streamUrl: string;
}

export interface MediaScanResponse {
  ok: boolean;
  rootPath: string;
  scannedAt: string;
  truncated: boolean;
  counts: {
    total: number;
    photo: number;
    video: number;
    audio: number;
  };
  totalBytes: number;
  items: MediaGalleryItem[];
}

export async function fetchMediaScan(
  token: string | null,
  dirPath: string,
  recursive = true,
  limit = 400
): Promise<MediaScanResponse> {
  const qs = new URLSearchParams({
    path: dirPath,
    recursive: recursive ? '1' : '0',
    limit: String(limit),
  });
  const res = await fetch(`/api/media/scan?${qs.toString()}`, {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Medienordner konnte nicht gescannt werden.');
  }
  return data as MediaScanResponse;
}

export async function fetchMediaStreamTicket(
  token: string | null,
  filePath: string
): Promise<{ ok: boolean; url: string; exp: number }> {
  const res = await fetch('/api/media/stream-ticket', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ path: filePath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Medien-Stream-Link konnte nicht erstellt werden.');
  }
  return data as { ok: boolean; url: string; exp: number };
}

// ==============================================================================
// v2.60.0 Feature 1: 1-Klick NAS- & Netzwerk-Speedtest Client
// ==============================================================================
export interface DiskSpeedtestResult {
  id: string;
  testedAt: string;
  targetPath: string;
  sizeMb: number;
  writeMbPerSec: number;
  readMbPerSec: number;
  randomReadIops: number;
  randomReadMbPerSec: number;
  writeMs: number;
  readMs: number;
}

export interface LanSpeedtestResult {
  pingMs: number;
  downloadMbPerSec: number;
  downloadMbitPerSec: number;
  uploadMbPerSec: number;
  uploadMbitPerSec: number;
  testedAt: string;
}

export async function runLiveLanSpeedtest(
  token: string | null,
  sizeMb = 24,
  onPhase?: (phase: 'ping' | 'download' | 'upload') => void
): Promise<LanSpeedtestResult> {
  // 1. Latency (5 pings, median)
  onPhase?.('ping');
  const pings: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const t0 = performance.now();
    const res = await fetch(`/api/speedtest/ping?i=${i}&t=${Date.now()}`, {
      headers: authHeaders(token),
      cache: 'no-store',
    });
    if (res.status === 401) throw new Error('AUTH_REQUIRED');
    if (!res.ok) throw new Error('Latenz-Test fehlgeschlagen.');
    await res.json();
    pings.push(performance.now() - t0);
  }
  pings.sort((a, b) => a - b);
  const pingMs = Number(pings[Math.floor(pings.length / 2)].toFixed(1));

  // 2. LAN Download (NAS -> Browser)
  onPhase?.('download');
  const dlStart = performance.now();
  const dlRes = await fetch(`/api/speedtest/lan-download?mb=${sizeMb}&t=${Date.now()}`, {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  if (dlRes.status === 401) throw new Error('AUTH_REQUIRED');
  if (!dlRes.ok) throw new Error('LAN-Download-Speedtest fehlgeschlagen.');
  const dlBuf = await dlRes.arrayBuffer();
  const dlSec = Math.max(0.005, (performance.now() - dlStart) / 1000);
  const downloadMbPerSec = Number((dlBuf.byteLength / (1024 * 1024) / dlSec).toFixed(1));
  const downloadMbitPerSec = Number(((dlBuf.byteLength * 8) / 1e6 / dlSec).toFixed(1));

  // 3. LAN Upload (Browser -> NAS)
  onPhase?.('upload');
  const uploadBytes = Math.min(sizeMb, 24) * 1024 * 1024;
  const payload = new Uint8Array(uploadBytes);
  payload.fill(0x41);
  const ulStart = performance.now();
  const ulRes = await fetch('/api/speedtest/lan-upload', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/octet-stream' }),
    body: payload,
  });
  if (ulRes.status === 401) throw new Error('AUTH_REQUIRED');
  const ulData = await ulRes.json();
  if (!ulRes.ok || !ulData.ok) {
    throw new Error(ulData.error || 'LAN-Upload-Speedtest fehlgeschlagen.');
  }
  const ulSec = Math.max(0.005, (performance.now() - ulStart) / 1000);
  const uploadMbPerSec = Number((uploadBytes / (1024 * 1024) / ulSec).toFixed(1));
  const uploadMbitPerSec = Number(((uploadBytes * 8) / 1e6 / ulSec).toFixed(1));

  return {
    pingMs,
    downloadMbPerSec,
    downloadMbitPerSec,
    uploadMbPerSec,
    uploadMbitPerSec,
    testedAt: new Date().toISOString(),
  };
}

export async function runLiveDiskSpeedtest(
  token: string | null,
  targetPath: string,
  sizeMb = 128
): Promise<DiskSpeedtestResult> {
  const res = await fetch('/api/speedtest/disk', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ path: targetPath, sizeMb }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Speicher-Speedtest fehlgeschlagen.');
  }
  return data.result as DiskSpeedtestResult;
}

export async function fetchSpeedtestHistory(
  token: string | null
): Promise<DiskSpeedtestResult[]> {
  const res = await fetch('/api/speedtest/history', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) return [];
  return Array.isArray(data.history) ? (data.history as DiskSpeedtestResult[]) : [];
}

// ==============================================================================
// v2.60.0 Feature 2: Download-Station Client
// ==============================================================================
export interface DownloadStationJob {
  id: string;
  url: string;
  kind: 'http' | 'magnet';
  fileName: string;
  destDir: string;
  targetPath: string;
  status: 'queued' | 'scheduled' | 'downloading' | 'paused' | 'completed' | 'failed' | 'cancelled';
  downloadedBytes: number;
  totalBytes: number;
  progressPct: number;
  speedBytesPerSec: number;
  nightOnly: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  error: string | null;
}

export interface DownloadStationResponse {
  ok: boolean;
  aria2Installed: boolean;
  defaultDestDir: string;
  maxSpeedMbps: number;
  nightScheduleOnly: boolean;
  nightStartHour: number;
  nightEndHour: number;
  jobs: DownloadStationJob[];
}

export async function fetchDownloadStation(
  token: string | null
): Promise<DownloadStationResponse> {
  const res = await fetch('/api/downloads/list', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Download-Station konnte nicht geladen werden.');
  }
  return data as DownloadStationResponse;
}

export async function addDownloadJob(
  token: string | null,
  payload: { url: string; destDir: string; fileName?: string; nightOnly?: boolean }
): Promise<{ ok: boolean; job: DownloadStationJob; message: string }> {
  const res = await fetch('/api/downloads/add', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Download konnte nicht gestartet werden.');
  }
  return data;
}

export async function runDownloadJobAction(
  token: string | null,
  op: 'start' | 'pause' | 'cancel' | 'retry' | 'remove' | 'install_aria2',
  id?: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/downloads/action', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ op, id }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Download-Aktion fehlgeschlagen.');
  }
  return data;
}

export async function saveDownloadSettings(
  token: string | null,
  payload: {
    defaultDestDir?: string;
    maxSpeedMbps?: number;
    nightScheduleOnly?: boolean;
    nightStartHour?: number;
    nightEndHour?: number;
  }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/downloads/settings', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Download-Einstellungen konnten nicht gespeichert werden.');
  }
  return data;
}

// ==============================================================================
// v2.60.0 Feature 3: Zentraler Papierkorb & Snapshot-Zeitreise Client
// ==============================================================================
export interface CentralRecycleBinSummary {
  shareName: string;
  sharePath: string;
  recycleDir: string;
  exists: boolean;
  fileCount: number;
  totalBytes: number;
}

export interface CentralRecycleItem {
  id: string;
  shareName: string;
  sharePath: string;
  recyclePath: string;
  relativePath: string;
  fileName: string;
  originalPath: string;
  sizeBytes: number;
  deletedAtIso: string;
}

export interface CentralRecycleOverview {
  ok: boolean;
  scannedAt: string;
  policy: {
    autoCleanupEnabled: boolean;
    retentionDays: number;
    lastCleanupAt: string | null;
  };
  totalFiles: number;
  totalBytes: number;
  bins: CentralRecycleBinSummary[];
  items: CentralRecycleItem[];
}

export interface RecoverySnapshotInfo {
  id: string;
  fsType: 'ZFS' | 'Btrfs';
  rootLabel: string;
  liveRootPath: string;
  snapshotName: string;
  snapshotPath: string;
  createdAtIso: string;
}

export interface RecoverySnapshotFile {
  name: string;
  relativePath: string;
  snapshotFilePath: string;
  sizeBytes: number;
  mtimeIso: string;
}

export async function fetchCentralRecycleOverview(
  token: string | null
): Promise<CentralRecycleOverview> {
  const res = await fetch('/api/recycle/overview', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Papierkorb-Übersicht konnte nicht geladen werden.');
  }
  return data as CentralRecycleOverview;
}

export async function restoreRecycleFile(
  token: string | null,
  recyclePath: string
): Promise<{ ok: boolean; restoredPath: string; message: string }> {
  const res = await fetch('/api/recycle/restore', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ recyclePath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Wiederherstellung fehlgeschlagen.');
  return data;
}

export async function deleteRecycleFile(
  token: string | null,
  recyclePath: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/recycle/delete', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ recyclePath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Löschen fehlgeschlagen.');
  return data;
}

export async function emptyRecycleBin(
  token: string | null,
  sharePath: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/recycle/empty', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ sharePath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Leeren des Papierkorbs fehlgeschlagen.');
  return data;
}

export async function updateRecycleCleanupPolicy(
  token: string | null,
  autoCleanupEnabled: boolean,
  retentionDays: number
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/recycle/cleanup-policy', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ autoCleanupEnabled, retentionDays }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Papierkorb-Richtlinie konnte nicht gespeichert werden.');
  return data;
}

export async function fetchRecoverySnapshots(
  token: string | null
): Promise<RecoverySnapshotInfo[]> {
  const res = await fetch('/api/recycle/snapshots', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) return [];
  return Array.isArray(data.snapshots) ? (data.snapshots as RecoverySnapshotInfo[]) : [];
}

export async function fetchRecoverySnapshotFiles(
  token: string | null,
  snapshotPath: string,
  query = ''
): Promise<RecoverySnapshotFile[]> {
  const qs = new URLSearchParams({ path: snapshotPath, q: query });
  const res = await fetch(`/api/recycle/snapshot-files?${qs.toString()}`, {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Snapshot-Dateien konnten nicht gelesen werden.');
  }
  return Array.isArray(data.files) ? (data.files as RecoverySnapshotFile[]) : [];
}

export async function restoreSnapshotFile(
  token: string | null,
  snapshotFilePath: string,
  liveRootPath: string
): Promise<{ ok: boolean; restoredPath: string; message: string }> {
  const res = await fetch('/api/recycle/snapshot-restore', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ snapshotFilePath, liveRootPath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) throw new Error(data.error || 'Snapshot-Wiederherstellung fehlgeschlagen.');
  return data;
}

// ==============================================================================
// v2.60.0 Feature 4: Benutzer-Speicherübersicht & Familien-Kontingente Client
// ==============================================================================
export interface UserStorageQuotaItem {
  username: string;
  fullName: string;
  uid: number;
  primaryGroup: string;
  homePath: string;
  hasPrivateHome: boolean;
  usedBytes: number;
  limitGb: number;
  warnPercent: number;
  usedPercent: number;
  status: 'unlimited' | 'ok' | 'warning' | 'exceeded';
  zfsEnforced: boolean;
}

export interface UserStorageQuotaOverview {
  ok: boolean;
  scannedAt: string;
  homesBase: string;
  zfsDataset: string | null;
  totalUsers: number;
  totalUsedBytes: number;
  totalAllocatedGb: number;
  users: UserStorageQuotaItem[];
}

export async function fetchUserStorageQuotas(
  token: string | null
): Promise<UserStorageQuotaOverview> {
  const res = await fetch('/api/quotas/users/overview', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Benutzer-Speicherübersicht konnte nicht geladen werden.');
  }
  return data as UserStorageQuotaOverview;
}

export async function saveUserStorageQuota(
  token: string | null,
  payload: { username: string; limitGb: number; warnPercent: number }
): Promise<{ ok: boolean; overview: UserStorageQuotaOverview; message: string }> {
  const res = await fetch('/api/quotas/users/set', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Speicherlimit konnte nicht gespeichert werden.');
  }
  return data;
}

export async function createUserPrivateHome(
  token: string | null,
  username: string
): Promise<{ ok: boolean; homePath: string; overview: UserStorageQuotaOverview; message: string }> {
  const res = await fetch('/api/quotas/users/create-home', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ username }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Privater Home-Ordner konnte nicht angelegt werden.');
  }
  return data;
}

// ==============================================================================
// v2.61.0 Feature 1: Universal Search (Zentrale Volltext-Dateisuche)
// ==============================================================================
export type UniversalSearchKind = 'all' | 'documents' | 'pdf' | 'images' | 'videos' | 'code';

export interface UniversalSearchHit {
  path: string;
  dir: string;
  name: string;
  ext: string;
  kind: UniversalSearchKind | 'other';
  sizeBytes: number;
  mtimeIso: string;
  matchType: 'both' | 'filename' | 'content';
  matchLine: number | null;
  snippet: string | null;
}

export interface UniversalSearchResponse {
  ok: boolean;
  query: string;
  kind: UniversalSearchKind;
  searchedRoots: string[];
  scannedFiles: number;
  truncated: boolean;
  durationMs: number;
  pdfSearchAvailable: boolean;
  results: UniversalSearchHit[];
}

export async function runLiveUniversalSearch(
  token: string | null,
  params: {
    query: string;
    rootPath?: string;
    kind?: UniversalSearchKind;
    modifiedDays?: number;
    minSizeKb?: number;
    searchContent?: boolean;
    limit?: number;
  }
): Promise<UniversalSearchResponse> {
  const res = await fetch('/api/search/universal', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Volltext-Suche konnte nicht ausgeführt werden.');
  }
  return data as UniversalSearchResponse;
}

// ==============================================================================
// v2.61.0 Feature 2: Lüfter-, Geräusch- & Energieprofil-Assistent
// ==============================================================================
export type EnergyProfileId = 'quiet' | 'balanced' | 'cooling';

export interface EnergyProfileDefinition {
  id: EnergyProfileId;
  label: string;
  description: string;
  preferredGovernors: string[];
  preferredEpp: string;
  targetPwmPercent: number;
  autoPwmMode: boolean;
}

export interface EnergyHardwareTelemetry {
  cpuFreqSupported: boolean;
  cpuFreqCores: number;
  availableGovernors: string[];
  activeGovernor: string | null;
  activeEpp: string | null;
  fans: Array<{ id: string; chip: string; label: string; rpm: number }>;
  pwmControls: Array<{
    id: string;
    chip: string;
    pwmPath: string;
    enablePath: string | null;
    dutyPercent: number;
    mode: 'manual' | 'auto' | 'firmware';
  }>;
  temperatures: Array<{ id: string; chip: string; label: string; tempC: number }>;
  maxTempC: number | null;
}

export interface EnergyProfileStatus {
  ok: boolean;
  activeProfile: EnergyProfileId;
  thermalFloorC: number;
  updatedAt: string | null;
  lastAppliedSummary: string | null;
  thermalSafetyEngaged: boolean;
  hardware: EnergyHardwareTelemetry;
  profiles: EnergyProfileDefinition[];
}

export async function fetchLiveEnergyProfile(
  token: string | null
): Promise<EnergyProfileStatus> {
  const res = await fetch('/api/energy/profile', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Energieprofil konnte nicht vom Host geladen werden.');
  }
  return data as EnergyProfileStatus;
}

export async function applyLiveEnergyProfile(
  token: string | null,
  payload: { profile: EnergyProfileId; thermalFloorC?: number }
): Promise<{
  ok: boolean;
  status: EnergyProfileStatus;
  governorsApplied: number;
  pwmApplied: number;
  thermalSafetyEngaged: boolean;
  message: string;
}> {
  const res = await fetch('/api/energy/profile', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Energieprofil konnte nicht angewendet werden.');
  }
  return data;
}

// ==============================================================================
// v2.61.0 Feature 3: Automatischer NAS-Gesundheitsbericht (Healthstatus)
// ==============================================================================
export interface HealthReportSection {
  id: string;
  title: string;
  status: 'OK' | 'HINWEIS' | 'KRITISCH';
  headline: string;
  details: string[];
}

export interface LiveHealthReport {
  generatedAt: string;
  hostname: string;
  osVersion: string;
  overallStatus: 'GESUND' | 'HINWEIS' | 'KRITISCH';
  overallScore: number;
  sections: HealthReportSection[];
  plainTextSummary: string;
}

export interface HealthReportConfig {
  frequency: 'disabled' | 'weekly' | 'monthly';
  dayOfWeek: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  hour: number;
  deliverEmail: boolean;
  emailTo: string;
  deliverPush: boolean;
}

export interface HealthReportStatus {
  ok: boolean;
  config: HealthReportConfig;
  timerActive: boolean;
  msmtpConfigured: boolean;
  pushChannelsActive: number;
  lastGeneratedAt: string | null;
  lastSentAt: string | null;
  lastDeliverySummary: string | null;
  lastReport: LiveHealthReport | null;
}

export async function fetchLiveHealthReportStatus(
  token: string | null
): Promise<HealthReportStatus> {
  const res = await fetch('/api/reports/health/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gesundheitsbericht-Status konnte nicht geladen werden.');
  }
  return data as HealthReportStatus;
}

export async function generateLiveHealthReportNow(
  token: string | null
): Promise<{ ok: boolean; report: LiveHealthReport; status: HealthReportStatus }> {
  const res = await fetch('/api/reports/health/generate', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gesundheitsbericht konnte nicht erstellt werden.');
  }
  return data;
}

export async function saveLiveHealthReportSchedule(
  token: string | null,
  config: HealthReportConfig
): Promise<{ ok: boolean; timerInstalled: boolean; status: HealthReportStatus; message: string }> {
  const res = await fetch('/api/reports/health/schedule', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(config),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Berichts-Zeitplan konnte nicht gespeichert werden.');
  }
  return data;
}

export async function sendLiveHealthReportNow(
  token: string | null,
  overrides: Partial<Pick<HealthReportConfig, 'deliverEmail' | 'emailTo' | 'deliverPush'>> = {}
): Promise<{
  ok: boolean;
  deliveredCount: number;
  deliverySummary: string;
  report: LiveHealthReport;
  status: HealthReportStatus;
  message: string;
}> {
  const res = await fetch('/api/reports/health/send-now', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(overrides),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gesundheitsbericht konnte nicht versendet werden.');
  }
  return data;
}

// ==============================================================================
// v2.61.0 Feature 4: Handy-Foto-Backup-Assistent per QR-Code
// ==============================================================================
export type MobileBackupProtocol = 'webdav' | 'smb' | 'syncthing';

export interface MobilePhotoBackupRecentItem {
  path: string;
  name: string;
  kind: 'image' | 'video' | 'audio';
  sizeBytes: number;
  mtimeIso: string;
  takenAtIso: string;
  cameraModel: string | null;
  streamTicket: string | null;
}

export interface MobilePhotoBackupStatus {
  ok: boolean;
  config: {
    enabled: boolean;
    protocol: MobileBackupProtocol;
    targetDir: string;
    yearMonthFolders: boolean;
    wifiOnlyRecommended: boolean;
    accountHint: string;
    updatedAt: string | null;
  };
  lanIp: string;
  hostname: string;
  folderExists: boolean;
  matchingSmbShare: string | null;
  activeQrUrl: string;
  connectionUrls: Record<MobileBackupProtocol, string>;
  totalPhotoCount: number;
  totalPhotoBytes: number;
  recentPhotos: MobilePhotoBackupRecentItem[];
  availableRoots: string[];
}

export async function fetchLiveMobilePhotoBackup(
  token: string | null
): Promise<MobilePhotoBackupStatus> {
  const res = await fetch('/api/mobile-backup/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Handy-Foto-Backup-Status konnte nicht geladen werden.');
  }
  return data as MobilePhotoBackupStatus;
}

export async function setupLiveMobilePhotoBackup(
  token: string | null,
  payload: {
    protocol: MobileBackupProtocol;
    targetDir: string;
    yearMonthFolders: boolean;
    wifiOnlyRecommended: boolean;
    accountHint?: string;
  }
): Promise<{ ok: boolean; status: MobilePhotoBackupStatus; message: string }> {
  const res = await fetch('/api/mobile-backup/setup', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Handy-Foto-Backup konnte nicht eingerichtet werden.');
  }
  return data;
}

// ==============================================================================
// v2.62.0 Feature 1: Duplikate- & Speicherfresser-Finder („Speicher-Analysator“)
// ==============================================================================
export interface StorageAnalyzerDuplicateFile {
  path: string;
  dir: string;
  name: string;
  sizeBytes: number;
  mtimeIso: string;
  keepRecommended: boolean;
}

export interface StorageAnalyzerDuplicateGroup {
  sha256: string;
  shortHash: string;
  sizeBytes: number;
  reclaimableBytes: number;
  files: StorageAnalyzerDuplicateFile[];
}

export interface StorageAnalyzerFolderStat {
  path: string;
  bytes: number;
  fileCount: number;
  percent: number;
}

export interface StorageAnalyzerLargeFile {
  path: string;
  dir: string;
  name: string;
  ext: string;
  category: string;
  sizeBytes: number;
  mtimeIso: string;
}

export interface StorageAnalyzerScanResult {
  ok: boolean;
  scannedAt: string;
  durationMs: number;
  searchedRoots: string[];
  scannedFiles: number;
  hashedFiles: number;
  totalBytes: number;
  totalReclaimableBytes: number;
  truncated: boolean;
  categories: Array<{
    id: string;
    label: string;
    bytes: number;
    count: number;
    percent: number;
  }>;
  topFolders: StorageAnalyzerFolderStat[];
  largestFiles: StorageAnalyzerLargeFile[];
  duplicateGroups: StorageAnalyzerDuplicateGroup[];
}

export async function runLiveStorageAnalyzerScan(
  token: string | null,
  params: { rootPath?: string; minDuplicateKb?: number; minLargeFileMb?: number } = {}
): Promise<StorageAnalyzerScanResult> {
  const res = await fetch('/api/storage/analyzer/scan', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Speicher-Analyse konnte nicht durchgeführt werden.');
  }
  return data as StorageAnalyzerScanResult;
}

export async function trashLiveAnalyzerDuplicates(
  token: string | null,
  paths: string[]
): Promise<{
  ok: boolean;
  movedCount: number;
  reclaimedBytes: number;
  message: string;
}> {
  const res = await fetch('/api/storage/analyzer/trash-duplicates', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ paths }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Dateien konnten nicht in den Papierkorb verschoben werden.');
  }
  return data;
}

// ==============================================================================
// v2.62.0 Feature 2: Automatischer Offline-USB-Festplatten-Tresor
// ==============================================================================
export interface OfflineVaultProfile {
  id: string;
  name: string;
  diskUuid: string;
  diskLabel: string;
  sourceDirs: string[];
  engine: 'rsync' | 'restic';
  targetSubdir: string;
  verifyAfterBackup: boolean;
  autoRunOnPlug: boolean;
  autoEject: boolean;
  enabled: boolean;
  keyfilePath: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
}

export interface OfflineVaultRunRecord {
  id: string;
  profileId: string;
  profileName: string;
  diskLabel: string;
  diskUuid: string;
  engine: 'rsync' | 'restic';
  status: 'OK' | 'FEHLER';
  ejected: boolean;
  durationSec: number;
  finishedAt: string;
  message: string;
}

export interface OfflineVaultConnectedDrive {
  devicePath: string;
  name: string;
  label: string;
  uuid: string;
  model: string;
  bus: string;
  fsType: string;
  sizeBytes: number;
  sizeGb: number;
  mountpoint: string | null;
  registeredProfileId: string | null;
  registeredProfileName: string | null;
}

export interface OfflineBackupVaultStatus {
  ok: boolean;
  config: {
    enabled: boolean;
    notifyPushOnComplete: boolean;
    profiles: OfflineVaultProfile[];
    history: OfflineVaultRunRecord[];
  };
  connectedDrives: OfflineVaultConnectedDrive[];
  udevRuleInstalled: boolean;
  runnerInstalled: boolean;
  rsyncAvailable: boolean;
  resticAvailable: boolean;
  udisksctlAvailable: boolean;
  availableSources: Array<{ path: string; label: string }>;
}

export async function fetchLiveOfflineVaultStatus(
  token: string | null
): Promise<OfflineBackupVaultStatus> {
  const res = await fetch('/api/offline-vault/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Offline-Backup-Tresor konnte nicht geladen werden.');
  }
  return data as OfflineBackupVaultStatus;
}

export async function saveLiveOfflineVaultProfile(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: OfflineBackupVaultStatus; message: string }> {
  const res = await fetch('/api/offline-vault/profile', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Offline-Backup-Profil konnte nicht gespeichert werden.');
  }
  return data;
}

export async function runLiveOfflineVaultBackup(
  token: string | null,
  payload: { profileId?: string; devicePath?: string }
): Promise<{ ok: boolean; run: OfflineVaultRunRecord; status: OfflineBackupVaultStatus; message: string }> {
  const res = await fetch('/api/offline-vault/run', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Offline-Backup konnte nicht gestartet werden.');
  }
  return data;
}

export async function ejectLiveOfflineVaultDrive(
  token: string | null,
  devicePath: string
): Promise<{ ok: boolean; poweredOff: boolean; message: string }> {
  const res = await fetch('/api/offline-vault/eject', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ devicePath }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Festplatte konnte nicht ausgeworfen werden.');
  }
  return data;
}

// ==============================================================================
// v2.63.0 Feature 1: Papierloses Büro / Auto-OCR-Posteingang („Belege-Sortierer“)
// ==============================================================================
export interface OcrInboxRule {
  id: string;
  name: string;
  keywords: string[];
  targetSubdir: string;
  enabled: boolean;
}

export interface OcrInboxHistoryItem {
  id: string;
  sourceName: string;
  destPath: string;
  matchedCategory: string;
  detectedYear: string;
  engine: string;
  status: 'OK' | 'FEHLER';
  durationMs: number;
  snippet: string;
  processedAt: string;
}

export interface OcrInboxPendingFile {
  name: string;
  path: string;
  ext: string;
  sizeBytes: number;
  mtimeIso: string;
}

export interface OcrInboxStatus {
  ok: boolean;
  config: {
    enabled: boolean;
    inboxDir: string;
    archiveDir: string;
    languages: string;
    autoSortByRules: boolean;
    groupByYear: boolean;
    keepOriginals: boolean;
    scheduleMinutes: number;
    notifyPush: boolean;
    rules: OcrInboxRule[];
    history: OcrInboxHistoryItem[];
    lastRunAt: string | null;
  };
  inboxExists: boolean;
  archiveExists: boolean;
  pendingFiles: OcrInboxPendingFile[];
  tools: {
    ocrmypdf: boolean;
    tesseract: boolean;
    pdftotext: boolean;
  };
  timerInstalled: boolean;
  timerActive: boolean;
  availableRoots: Array<{ path: string; label: string }>;
}

export async function fetchLiveOcrInboxStatus(token: string | null): Promise<OcrInboxStatus> {
  const res = await fetch('/api/ocr-inbox/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Belege-Sortierer konnte nicht geladen werden.');
  }
  return data as OcrInboxStatus;
}

export async function saveLiveOcrInboxConfig(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: OcrInboxStatus; message: string }> {
  const res = await fetch('/api/ocr-inbox/config', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Belege-Sortierer-Konfiguration konnte nicht gespeichert werden.');
  }
  return data;
}

export async function runLiveOcrInboxNow(
  token: string | null
): Promise<{
  ok: boolean;
  processedCount: number;
  results: OcrInboxHistoryItem[];
  status: OcrInboxStatus;
  message: string;
}> {
  const res = await fetch('/api/ocr-inbox/run', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'OCR-Verarbeitung fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.63.0 Feature 2: Laufwerks-Doktor & geführter Festplatten-Tausch-Assistent
// ==============================================================================
export interface DiskDoctorDisk {
  id: string;
  devicePath: string;
  model: string;
  serial: string;
  capacityGb: number;
  interfaceType: string;
  poolName: string | null;
  isBootDisk: boolean;
  temperatureC: number;
  powerOnHours: number;
  healthStatus: string;
  diagnosisLevel: 'ok' | 'warn' | 'critical';
  diagnosisSummary: string;
  recommendation: string;
  lastSelfTestStatus: string;
  selfTestInProgress: boolean;
  eligibleSpare: boolean;
}

export interface DiskDoctorPool {
  type: 'zfs' | 'mdadm';
  name: string;
  state: string;
  scanSummary: string;
  resilverActive: boolean;
  resilverPercent: number | null;
  members: Array<{
    device: string;
    state: string;
    readErrors: number;
    writeErrors: number;
    checksumErrors: number;
  }>;
}

export interface DiskDoctorHistoryItem {
  id: string;
  action: string;
  devicePath: string;
  detail: string;
  status: string;
  createdAt: string;
}

export interface DiskDoctorStatus {
  ok: boolean;
  config: {
    shortTestEnabled: boolean;
    shortTestCadence: 'daily' | 'weekly' | 'biweekly';
    longTestEnabled: boolean;
    longTestCadence: 'monthly' | 'quarterly';
    pushOnWarning: boolean;
    history: DiskDoctorHistoryItem[];
  };
  disks: DiskDoctorDisk[];
  pools: DiskDoctorPool[];
  spareCandidates: DiskDoctorDisk[];
  smartctlAvailable: boolean;
  zpoolAvailable: boolean;
  mdadmAvailable: boolean;
  timerInstalled: boolean;
  timerActive: boolean;
}

export async function fetchLiveDiskDoctorStatus(token: string | null): Promise<DiskDoctorStatus> {
  const res = await fetch('/api/disk-doctor/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Laufwerks-Doktor konnte nicht geladen werden.');
  }
  return data as DiskDoctorStatus;
}

export async function startLiveDiskDoctorSmartTest(
  token: string | null,
  devicePath: string,
  testType: 'short' | 'long'
): Promise<{ ok: boolean; status: DiskDoctorStatus; message: string }> {
  const res = await fetch('/api/disk-doctor/smart-test', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ devicePath, testType }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'S.M.A.R.T.-Test konnte nicht gestartet werden.');
  }
  return data;
}

export async function saveLiveDiskDoctorSchedule(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: DiskDoctorStatus; message: string }> {
  const res = await fetch('/api/disk-doctor/schedule', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Zeitplan konnte nicht gespeichert werden.');
  }
  return data;
}

export async function executeLiveDiskReplacement(
  token: string | null,
  payload: {
    poolType: 'zfs' | 'mdadm';
    poolName: string;
    oldDevice: string;
    newDevice: string;
    confirmPhrase: string;
  }
): Promise<{ ok: boolean; status: DiskDoctorStatus; message: string }> {
  const res = await fetch('/api/disk-doctor/replace', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Festplattentausch konnte nicht gestartet werden.');
  }
  return data;
}

// ==============================================================================
// v2.63.0 Feature 3: Wake-on-LAN Schaltzentrale fürs Heimnetz
// ==============================================================================
export interface WolDevice {
  id: string;
  name: string;
  mac: string;
  ip: string;
  broadcast: string;
  port: number;
  deviceType: 'pc' | 'server' | 'tv' | 'mac';
  scheduleEnabled: boolean;
  scheduleTime: string;
  scheduleDays: string[];
  lastWakeAt: string | null;
  online: boolean | null;
  latencyMs: number | null;
}

export interface WolHistoryItem {
  id: string;
  deviceName: string;
  mac: string;
  broadcast: string;
  port: number;
  sentAt: string;
  trigger: string;
}

export interface WolNeighbor {
  ip: string;
  mac: string;
  iface: string;
  state: string;
}

export interface WolStatus {
  ok: boolean;
  devices: WolDevice[];
  history: WolHistoryItem[];
  discoveredNeighbors: WolNeighbor[];
  timerInstalled: boolean;
  timerActive: boolean;
}

export async function fetchLiveWolStatus(token: string | null, ping = false): Promise<WolStatus> {
  const res = await fetch(`/api/wol/status${ping ? '?ping=1' : ''}`, {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Wake-on-LAN Status konnte nicht geladen werden.');
  }
  return data as WolStatus;
}

export async function saveLiveWolDevice(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: WolStatus; message: string }> {
  const res = await fetch('/api/wol/device', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Wake-on-LAN Gerät konnte nicht gespeichert werden.');
  }
  return data;
}

export async function wakeLiveWolDevice(
  token: string | null,
  payload: { id?: string; mac?: string; name?: string; broadcast?: string; port?: number }
): Promise<{ ok: boolean; status: WolStatus; message: string }> {
  const res = await fetch('/api/wol/wake', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Magic Packet konnte nicht gesendet werden.');
  }
  return data;
}

// ==============================================================================
// v2.63.0 Feature 4: Netzwerk- & Geräte-Wächter („Wer greift gerade aufs NAS zu?“)
// ==============================================================================
export interface NetworkGuardActiveDevice {
  key: string;
  ip: string;
  mac: string | null;
  hostname: string;
  trusted: boolean;
  protocols: string[];
  users: string[];
  shares: string[];
  openFiles: Array<{ path: string; mode: string; pid: number }>;
  disconnectTargets: Array<{ protocol: 'smb' | 'ssh'; pid: number; label: string }>;
}

export interface NetworkGuardEvent {
  id: string;
  kind: string;
  ip: string;
  mac: string | null;
  message: string;
  createdAt: string;
}

export interface NetworkGuardStatus {
  ok: boolean;
  collectedAt: string;
  config: {
    notifyOnUnknownDevice: boolean;
    trustedDevices: Array<{ key: string; ip: string; mac: string | null; label: string; trustedAt: string }>;
    events: NetworkGuardEvent[];
  };
  activeDevices: NetworkGuardActiveDevice[];
  activeWebSessionsCount: number;
  counts: {
    totalDevices: number;
    trustedDevices: number;
    unknownDevices: number;
    openFiles: number;
  };
}

export async function fetchLiveNetworkGuardStatus(token: string | null): Promise<NetworkGuardStatus> {
  const res = await fetch('/api/network-guard/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Netzwerk- & Geräte-Wächter konnte nicht geladen werden.');
  }
  return data as NetworkGuardStatus;
}

export async function saveLiveNetworkGuardTrust(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/network-guard/trust', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Vertrauensstatus konnte nicht gespeichert werden.');
  }
  return data;
}

export async function disconnectLiveNetworkGuardSession(
  token: string | null,
  payload: { protocol: 'smb' | 'ssh'; pid: number; ip?: string }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/network-guard/disconnect', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Sitzung konnte nicht getrennt werden.');
  }
  return data;
}

// ==============================================================================
// v2.64.0 Feature 1: 1-Klick App-Portal & Reverse-Proxy mit Auto-SSL (Nginx)
// ==============================================================================
export interface AppProxyRouteItem {
  id: string;
  name: string;
  domain: string;
  upstreamHost: string;
  upstreamPort: number;
  sslMode: 'selfsigned' | 'letsencrypt' | 'none';
  websockets: boolean;
  enabled: boolean;
  updatedAt: string;
  hasHttps: boolean;
  activeSsl: 'letsencrypt' | 'selfsigned' | 'none';
  portalUrl: string;
}

export interface AppProxyDetectedApp {
  name: string;
  image: string;
  upstreamHost: string;
  upstreamPort: number;
}

export interface AppProxyStatus {
  ok: boolean;
  routes: AppProxyRouteItem[];
  defaultEmail: string;
  detectedApps: AppProxyDetectedApp[];
  tools: {
    nginx: boolean;
    nginxActive: boolean;
    certbot: boolean;
    openssl: boolean;
  };
  configPath: string;
}

export async function fetchLiveAppProxyStatus(token: string | null): Promise<AppProxyStatus> {
  const res = await fetch('/api/app-proxy/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'App-Portal & Reverse-Proxy Status konnte nicht geladen werden.');
  }
  return data as AppProxyStatus;
}

export async function saveLiveAppProxyRoute(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: AppProxyStatus; message: string }> {
  const res = await fetch('/api/app-proxy/route', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'App-Route konnte nicht gespeichert werden.');
  }
  return data;
}

export async function issueLiveAppProxySsl(
  token: string | null,
  payload: { routeId: string; sslMode: 'selfsigned' | 'letsencrypt'; email?: string }
): Promise<{ ok: boolean; status: AppProxyStatus; message: string }> {
  const res = await fetch('/api/app-proxy/issue-ssl', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'SSL-Zertifikat konnte nicht ausgestellt werden.');
  }
  return data;
}

// ==============================================================================
// v2.64.0 Feature 2: Zwei-Wege-Cloud-Sync (Nextcloud, OneDrive, Google Drive, Dropbox)
// ==============================================================================
export type CloudSyncProvider = 'Nextcloud' | 'OneDrive' | 'Google Drive' | 'Dropbox' | 'WebDAV' | 'S3';
export type CloudSyncDirection = 'bidirectional' | 'upload-only' | 'download-only';

export interface CloudTwoWaySyncJob {
  id: string;
  name: string;
  provider: CloudSyncProvider;
  remoteName: string;
  remotePath: string;
  localPath: string;
  direction: CloudSyncDirection;
  schedule: 'hourly' | 'daily' | 'manual';
  bandwidthLimitMbps: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
}

export interface CloudTwoWaySyncHistoryEntry {
  id: string;
  jobId: string;
  jobName: string;
  provider: string;
  direction: string;
  status: string;
  durationSec: number;
  finishedAt: string;
  message: string;
}

export interface CloudTwoWaySyncStatus {
  ok: boolean;
  jobs: CloudTwoWaySyncJob[];
  history: CloudTwoWaySyncHistoryEntry[];
  rcloneAvailable: boolean;
  configuredRemotes: string[];
  timerInstalled: boolean;
  timerActive: boolean;
  availableRoots: Array<{ path: string; label: string }>;
}

export async function fetchLiveCloudTwoWaySyncStatus(
  token: string | null
): Promise<CloudTwoWaySyncStatus> {
  const res = await fetch('/api/cloud-sync/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Zwei-Wege-Cloud-Sync Status konnte nicht geladen werden.');
  }
  return data as CloudTwoWaySyncStatus;
}

export async function saveLiveCloudTwoWaySyncJob(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: CloudTwoWaySyncStatus; message: string }> {
  const res = await fetch('/api/cloud-sync/job', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Cloud-Sync-Auftrag konnte nicht gespeichert werden.');
  }
  return data;
}

export async function runLiveCloudTwoWaySyncJob(
  token: string | null,
  jobId?: string
): Promise<{ ok: boolean; status: CloudTwoWaySyncStatus; message: string }> {
  const res = await fetch('/api/cloud-sync/run', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(jobId ? { jobId } : {}),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok) {
    throw new Error(data.error || data.message || 'Cloud-Sync-Lauf fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.64.0 Feature 3: E-Mail-Tresor (IMAP-Postfach-Archiv)
// ==============================================================================
export interface MailVaultAccountItem {
  id: string;
  label: string;
  email: string;
  imapHost: string;
  imapPort: number;
  mailbox: string;
  enabled: boolean;
  archivedCount: number;
  lastUid: number;
  lastSyncAt: string | null;
  lastStatus: string | null;
  hasPassword: boolean;
}

export interface MailVaultHistoryEntry {
  id: string;
  accountLabel: string;
  email: string;
  fetchedCount: number;
  status: string;
  finishedAt: string;
  message: string;
}

export interface MailVaultStatus {
  ok: boolean;
  archiveDir: string;
  autoScheduleDaily: boolean;
  accounts: MailVaultAccountItem[];
  history: MailVaultHistoryEntry[];
  timerInstalled: boolean;
  timerActive: boolean;
  totalArchivedEmails: number;
}

export async function fetchLiveMailVaultStatus(token: string | null): Promise<MailVaultStatus> {
  const res = await fetch('/api/mail-vault/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'E-Mail-Tresor Status konnte nicht geladen werden.');
  }
  return data as MailVaultStatus;
}

export async function saveLiveMailVaultAccount(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: MailVaultStatus; message: string }> {
  const res = await fetch('/api/mail-vault/account', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Postfach konnte nicht gespeichert werden.');
  }
  return data;
}

export async function syncLiveMailVault(
  token: string | null,
  accountId?: string
): Promise<{ ok: boolean; status: MailVaultStatus; message: string }> {
  const res = await fetch('/api/mail-vault/sync', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(accountId ? { accountId } : {}),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok) {
    throw new Error(data.error || data.message || 'E-Mail-Archivierung fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.64.0 Feature 4: Privater Familien-Kalender & Adressbuch-Server (CalDAV/CardDAV)
// ==============================================================================
export interface CalDavUserItem {
  username: string;
  displayName: string;
  createdAt: string;
}

export interface CalDavServerStatus {
  ok: boolean;
  config: {
    enabled: boolean;
    port: number;
    storageDir: string;
    allowSharedFamilyCalendar: boolean;
    users: CalDavUserItem[];
  };
  radicaleInstalled: boolean;
  serviceActive: boolean;
  lanIp: string;
  baseUrl: string;
  appleCaldavUrl: string;
  davx5Url: string;
}

export async function fetchLiveCalDavStatus(token: string | null): Promise<CalDavServerStatus> {
  const res = await fetch('/api/caldav/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'CalDAV/CardDAV Status konnte nicht geladen werden.');
  }
  return data as CalDavServerStatus;
}

export async function saveLiveCalDavConfig(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: CalDavServerStatus; message: string }> {
  const res = await fetch('/api/caldav/config', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'CalDAV/CardDAV-Konfiguration konnte nicht gespeichert werden.');
  }
  return data;
}

export async function manageLiveCalDavUser(
  token: string | null,
  payload: { username: string; displayName?: string; password?: string; delete?: boolean }
): Promise<{ ok: boolean; status: CalDavServerStatus; message: string }> {
  const res = await fetch('/api/caldav/user', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Familien-Konto konnte nicht aktualisiert werden.');
  }
  return data;
}

// ==============================================================================
// v2.64.0 Feature 5: Notfall-Wiederherstellungs-Assistent („NAS-Umzug & Notfall-Pass“)
// ==============================================================================
export interface EmergencyRecoveryStatus {
  ok: boolean;
  hostname: string;
  apiVersion: string;
  codename: string;
  lanIp: string;
  meta: {
    lastExportAt: string | null;
    lastExportSha256: string | null;
    lastRestoreAt: string | null;
    notes: string;
  };
  readiness: {
    configSectionsCount: number;
    totalSectionsCount: number;
    etcFilesCount: number;
    etcFiles: string[];
    disksCount: number;
    poolsCount: number;
    poolsSummary: string[];
  };
  checklist: Array<{ id: string; label: string; ready: boolean }>;
}

export interface EmergencyRecoveryVerifyResult {
  ok: boolean;
  verified: boolean;
  sourceHostname: string;
  sourceVersion: string;
  exportedAt: string | null;
  notes: string;
  configSectionsCount: number;
  etcFilesCount: number;
  etcFiles: string[];
  message: string;
}

export async function fetchLiveEmergencyRecoveryStatus(
  token: string | null
): Promise<EmergencyRecoveryStatus> {
  const res = await fetch('/api/emergency-recovery/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Notfall-Wiederherstellungs-Status konnte nicht geladen werden.');
  }
  return data as EmergencyRecoveryStatus;
}

export async function exportLiveEmergencyRecoveryVault(
  token: string | null,
  payload: { passphrase: string; notes?: string }
): Promise<{
  ok: boolean;
  filename: string;
  vault: Record<string, unknown>;
  status: EmergencyRecoveryStatus;
  message: string;
}> {
  const res = await fetch('/api/emergency-recovery/export', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Notfall-Tresor konnte nicht erstellt werden.');
  }
  return data;
}

export async function verifyLiveEmergencyRecoveryVault(
  token: string | null,
  payload: { vault: Record<string, unknown>; passphrase: string }
): Promise<EmergencyRecoveryVerifyResult> {
  const res = await fetch('/api/emergency-recovery/verify', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Notfall-Tresor konnte nicht verifiziert werden.');
  }
  return data as EmergencyRecoveryVerifyResult;
}

export async function restoreLiveEmergencyRecoveryVault(
  token: string | null,
  payload: { vault: Record<string, unknown>; passphrase: string; confirmPhrase: string }
): Promise<{
  ok: boolean;
  restoredSections: number;
  restoredEtc: number;
  status: EmergencyRecoveryStatus;
  message: string;
}> {
  const res = await fetch('/api/emergency-recovery/restore', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Wiederherstellung fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.65.0 Feature 1: Wartungsfenster & Sicherheits-Lotse (Auto-Update mit Rettungsnetz)
// ==============================================================================
export interface MaintenancePilotHistoryEntry {
  id: string;
  finishedAt: string;
  durationSec: number;
  status: string;
  snapshot: string | null;
  packagesChecked: number;
  summary: string;
}

export interface MaintenancePilotNicValidationModule {
  moduleName: string;
  vendor: string;
  speed: string;
  label: string;
  dkms: boolean;
  activeOnHost: boolean;
  interfaces: string[];
  autoloadConfigured: boolean;
  presentInTargetKernel: boolean;
  dkmsStatus: string;
  firmwareMissingCount: number;
  status: 'OK' | 'WARNUNG' | 'FEHLER' | 'OPTIONAL' | 'BEREIT';
  detail: string;
}

export interface MaintenancePilotNicValidationReport {
  checkedAt: string;
  runningKernel: string;
  targetKernel: string;
  installedKernels: string[];
  rebootPending: boolean;
  hasModulesTree: boolean;
  dkmsAvailable: boolean;
  rebootSafe: boolean;
  counts: {
    total: number;
    ok: number;
    warn: number;
    error: number;
    activeOnHost: number;
  };
  missingActiveModules: string[];
  blockingReasons: string[];
  summary: string;
  modules: MaintenancePilotNicValidationModule[];
}

export interface MaintenancePilotStatus {
  ok: boolean;
  runningKernel?: string;
  targetKernel?: string;
  installedKernels?: string[];
  rebootPending?: boolean;
  nicValidation?: MaintenancePilotNicValidationReport;
  config: {
    autoInstallEnabled: boolean;
    dayOfWeek: string;
    windowTime: string;
    autoSnapshotBeforeUpdate: boolean;
    autoSnapshotBeforeKernelUpdate: boolean;
    requirePreKernelSnapshotBeforeApply: boolean;
    snapshotBackend: 'auto' | 'zfs' | 'btrfs' | 'snapper';
    snapshotRetentionCount: number;
    notifyBeforeKernelUpdate: boolean;
    holdKernelUntilNotified: boolean;
    kernelPreNotifyLeadHours: number;
    notifyEmail: string;
    notifyChannels: {
      push: boolean;
      email: boolean;
      wall: boolean;
    };
    validateNicModulesBeforeReboot: boolean;
    blockRebootOnNicFailure: boolean;
    autoRebuildDkmsOnFailure: boolean;
    includeArchPackages: boolean;
    includeDockerImages: boolean;
    targetZfsDataset: string;
    lastCheckedAt: string | null;
    lastRunAt: string | null;
    lastKernelAlertAt: string | null;
    lastKernelAlertSignature: string;
    lastKernelAlertSummary: string;
    lastNicValidationAt?: string | null;
    lastNicValidationSummary?: string;
    history: MaintenancePilotHistoryEntry[];
  };
  pendingPackages: Array<{ pkg: string; current: string; next: string; isKernelPackage?: boolean }>;
  pendingCount: number;
  kernelUpdates: Array<{ pkg: string; current: string; next: string; isKernelPackage?: boolean }>;
  hasKernelUpdate: boolean;
  activePushChannels: string[];
  dockerImages: Array<{ container: string; image: string }>;
  safetySnapshots: Array<{ name: string; creation: string; used: string; kind?: 'prekernel' | 'preupdate'; backend?: string }>;
  zfsDatasets: string[];
  tools: {
    pacman: boolean;
    checkupdates: boolean;
    zfs: boolean;
    btrfs: boolean;
    snapper: boolean;
    docker: boolean;
    msmtp?: boolean;
    dkms?: boolean;
    modinfo?: boolean;
  };
  timerInstalled: boolean;
  timerActive: boolean;
  precheckTimerActive?: boolean;
}

export async function fetchLiveMaintenancePilotStatus(
  token: string | null
): Promise<MaintenancePilotStatus> {
  const res = await fetch('/api/maintenance-pilot/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Wartungs-Lotse konnte nicht geladen werden.');
  }
  return data as MaintenancePilotStatus;
}

export interface PacmanUpdateRiskItem {
  pkg: string;
  current: string;
  next: string;
  isKernelPackage: boolean;
  risk: 'critical' | 'high' | 'low';
  needsReboot: boolean;
  serviceHint: string;
  reason: string;
}

export interface PacmanUpdateRiskResponse {
  ok: boolean;
  checkedAt: string;
  runningKernel: string;
  pacmanAvailable: boolean;
  counts: {
    total: number;
    critical: number;
    high: number;
    low: number;
  };
  riskLevel: 'critical' | 'high' | 'low' | 'none';
  riskScore: number;
  rebootRequired: boolean;
  preSnapshotRecommended: boolean;
  summary: string;
  packages: PacmanUpdateRiskItem[];
}

export async function fetchLiveMaintenanceRiskCheck(
  token: string | null
): Promise<PacmanUpdateRiskResponse> {
  const res = await fetch('/api/maintenance-pilot/risk-check', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Paket-Risikocheck konnte nicht ausgeführt werden.');
  }
  return data as PacmanUpdateRiskResponse;
}

export async function saveLiveMaintenancePilotConfig(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: MaintenancePilotStatus; message: string }> {
  const res = await fetch('/api/maintenance-pilot/config', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Wartungsfenster konnte nicht gespeichert werden.');
  }
  return data;
}

export async function runLiveMaintenancePilot(
  token: string | null,
  payload: { applyNow?: boolean; dryRun?: boolean; forceNotify?: boolean }
): Promise<{ ok: boolean; status: MaintenancePilotStatus; message: string }> {
  const res = await fetch('/api/maintenance-pilot/run', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok) {
    throw new Error(data.error || data.message || 'Update-Lauf fehlgeschlagen.');
  }
  return data;
}

export async function createLiveMaintenancePilotSnapshot(
  token: string | null,
  payload: { kind?: 'prekernel' | 'preupdate' } = {}
): Promise<{ ok: boolean; snapshot: string; status: MaintenancePilotStatus; message: string }> {
  const res = await fetch('/api/maintenance-pilot/snapshot', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Vorab-Snapshot konnte nicht erstellt werden.');
  }
  return data;
}

export async function notifyLiveMaintenancePilotKernel(
  token: string | null,
  payload: { test?: boolean; createPreSnapshot?: boolean } = {}
): Promise<{ ok: boolean; delivered: string[]; errors: string[]; status: MaintenancePilotStatus; message: string }> {
  const res = await fetch('/api/maintenance-pilot/notify-kernel', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Kernel-Benachrichtigung fehlgeschlagen.');
  }
  return data;
}

export async function validateLiveMaintenancePilotNics(
  token: string | null,
  payload: { targetKernel?: string; attemptDkmsRebuild?: boolean; notifyOnFailure?: boolean } = {}
): Promise<{
  ok: boolean;
  rebuiltDkms: boolean;
  validation: MaintenancePilotNicValidationReport;
  status: MaintenancePilotStatus;
  message: string;
}> {
  const res = await fetch('/api/maintenance-pilot/validate-nics', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok) {
    throw new Error(data.error || 'NIC-Modul-Validierung fehlgeschlagen.');
  }
  return data;
}

export async function rollbackLiveMaintenancePilot(
  token: string | null,
  payload: { snapshot: string; confirmPhrase: string }
): Promise<{ ok: boolean; status: MaintenancePilotStatus; message: string }> {
  const res = await fetch('/api/maintenance-pilot/rollback', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Rollback fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.65.0 Feature 2: Familien-Speicherlimits & Kontingente (Speicher-Budget)
// ==============================================================================
export interface FamilyBudgetEntry {
  id: string;
  memberName: string;
  label: string;
  targetPath: string;
  zfsDataset: string;
  limitGb: number;
  warnPercent: number;
  hardEnforce: boolean;
  updatedAt: string;
  usedGb: number;
  effectiveQuotaGb: number;
  percentUsed: number;
  level: 'OK' | 'WARNUNG' | 'KRITISCH';
  enforcement: string;
}

export interface FamilyBudgetStatus {
  ok: boolean;
  entries: FamilyBudgetEntry[];
  counts: {
    total: number;
    warning: number;
    critical: number;
    totalBudgetGb: number;
    totalUsedGb: number;
  };
  zfsDatasets: Array<{ name: string; mountpoint: string; usedGb: number; quotaGb: number }>;
  availableRoots: Array<{ path: string; label: string }>;
  tools: { zfs: boolean; btrfs: boolean };
}

export async function fetchLiveFamilyBudgetStatus(
  token: string | null
): Promise<FamilyBudgetStatus> {
  const res = await fetch('/api/family-budget/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Speicher-Budget konnte nicht geladen werden.');
  }
  return data as FamilyBudgetStatus;
}

export async function saveLiveFamilyBudgetEntry(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: FamilyBudgetStatus; message: string }> {
  const res = await fetch('/api/family-budget/entry', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403) throw new Error(data.error || 'Root-Kontext (sudo -i) erforderlich.');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Speicher-Budget konnte nicht gespeichert werden.');
  }
  return data;
}

// ==============================================================================
// v2.65.0 Feature 3: Internet-Ausfall-Wächter & Heimnetz-Speedtest (Leitungs-Protokoll)
// ==============================================================================
export interface LineMonitorStatus {
  ok: boolean;
  config: {
    enabled: boolean;
    checkIntervalMin: number;
    targets: string[];
    iperf3Port: number;
  };
  lanIp: string;
  onlineNow: boolean;
  activeOutageStartedAt: string | null;
  uptimePercent: number;
  avgLatencyMs: number | null;
  samples: Array<{
    id: string;
    checkedAt: string;
    online: boolean;
    avgLatencyMs: number | null;
    packetLossPct: number;
    targets: Array<{ target: string; reachable: boolean; latencyMs: number | null; lossPct: number }>;
  }>;
  outages: Array<{
    id: string;
    startedAt: string;
    endedAt: string | null;
    durationSec: number;
    status: string;
    note: string;
  }>;
  tools: {
    ping: boolean;
    iperf3: boolean;
    iperf3Running: boolean;
    curl: boolean;
  };
  timerInstalled: boolean;
  timerActive: boolean;
}

export async function fetchLiveLineMonitorStatus(
  token: string | null
): Promise<LineMonitorStatus> {
  const res = await fetch('/api/line-monitor/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Leitungs-Protokoll konnte nicht geladen werden.');
  }
  return data as LineMonitorStatus;
}

export async function saveLiveLineMonitorConfig(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: LineMonitorStatus; message: string }> {
  const res = await fetch('/api/line-monitor/config', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Leitungs-Konfiguration konnte nicht gespeichert werden.');
  }
  return data;
}

export async function probeLiveLineMonitor(
  token: string | null,
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; status: LineMonitorStatus; message: string }> {
  const res = await fetch('/api/line-monitor/probe', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Leitungsmessung fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.65.0 Feature 4: Ransomware-Schutzschild & Intelligenter Papierkorb (Datei-Wächter)
// ==============================================================================
export interface FileShieldStatus {
  ok: boolean;
  config: {
    enabled: boolean;
    autoEmergencySnapshot: boolean;
    autoFreezeSmb: boolean;
    recycleMaxAgeDays: number;
  };
  protectedDirs: Array<{
    id: string;
    label: string;
    path: string;
    expectedSha256: string;
    deployedAt: string;
    canaryStatus: string;
    recycleFiles: number;
    recycleSizeMb: number;
  }>;
  events: Array<{
    id: string;
    kind: string;
    createdAt: string;
    message: string;
  }>;
  counts: {
    totalDirs: number;
    intactCanaries: number;
    alarmCanaries: number;
    totalRecycleFiles: number;
    totalRecycleMb: number;
  };
  availableRoots: Array<{ path: string; label: string }>;
  timerInstalled: boolean;
  timerActive: boolean;
}

export async function fetchLiveFileShieldStatus(token: string | null): Promise<FileShieldStatus> {
  const res = await fetch('/api/file-shield/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Datei-Wächter konnte nicht geladen werden.');
  }
  return data as FileShieldStatus;
}

export async function saveLiveFileShieldConfig(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: FileShieldStatus; message: string }> {
  const res = await fetch('/api/file-shield/config', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Datei-Wächter-Regeln konnten nicht gespeichert werden.');
  }
  return data;
}

export async function scanLiveFileShield(
  token: string | null
): Promise<{ ok: boolean; alarmsCount: number; status: FileShieldStatus; message: string }> {
  const res = await fetch('/api/file-shield/scan', {
    method: 'POST',
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok) {
    throw new Error(data.error || data.message || 'Canary-Prüfung fehlgeschlagen.');
  }
  return data;
}

export async function purgeLiveFileShieldRecycle(
  token: string | null
): Promise<{ ok: boolean; removedFiles: number; freedMb: number; status: FileShieldStatus; message: string }> {
  const res = await fetch('/api/file-shield/purge-recycle', {
    method: 'POST',
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Papierkorb-Bereinigung fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.66.0 Feature 1: Drucker- & Scanner-Brücke fürs Heimnetz („AirPrint & Scan-Hub“)
// ==============================================================================
export interface PrintScanHubPrinter {
  name: string;
  state: 'idle' | 'printing' | 'disabled' | string;
  uri: string;
  airprintUrl: string;
  detail: string;
}

export interface PrintScanHubScanner {
  device: string;
  model: string;
  type: string;
}

export interface PrintScanHubScanEntry {
  id: string;
  filename: string;
  targetPath: string;
  device: string;
  dpi: number;
  colorMode: string;
  sizeKb: number;
  ocrTriggered: boolean;
  scannedAt: string;
}

export interface PrintScanHubStatus {
  ok: boolean;
  config: {
    airprintEnabled: boolean;
    sendToOcrInbox: boolean;
    scanTargetDir: string;
    defaultDpi: 150 | 300 | 600;
    defaultColorMode: 'Color' | 'Gray' | 'Lineart';
    defaultFormat: 'pdf' | 'png' | 'jpeg';
  };
  ocrInboxDir: string | null;
  lanIp: string;
  cupsWebUrl: string;
  printers: PrintScanHubPrinter[];
  discoveredPrinters: Array<{ kind: string; uri: string }>;
  scanners: PrintScanHubScanner[];
  scanHistory: PrintScanHubScanEntry[];
  tools: {
    cups: boolean;
    cupsActive: boolean;
    avahi: boolean;
    avahiActive: boolean;
    sane: boolean;
    img2pdf: boolean;
  };
  availableRoots: Array<{ path: string; label: string }>;
}

export async function fetchLivePrintScanStatus(token: string | null): Promise<PrintScanHubStatus> {
  const res = await fetch('/api/print-scan/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Drucker- & Scanner-Status konnte nicht geladen werden.');
  }
  return data as PrintScanHubStatus;
}

export async function saveLivePrintScanConfig(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: PrintScanHubStatus; message: string }> {
  const res = await fetch('/api/print-scan/config', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'AirPrint- & Scan-Einstellungen konnten nicht gespeichert werden.');
  }
  return data;
}

export async function manageLivePrintScanPrinter(
  token: string | null,
  payload: { action: 'add' | 'delete' | 'testpage'; name: string; uri?: string }
): Promise<{ ok: boolean; status: PrintScanHubStatus; message: string }> {
  const res = await fetch('/api/print-scan/printer', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Drucker-Aktion fehlgeschlagen.');
  }
  return data;
}

export async function runLivePrintScan(
  token: string | null,
  payload: {
    device: string;
    dpi?: 150 | 300 | 600;
    colorMode?: 'Color' | 'Gray' | 'Lineart';
    format?: 'pdf' | 'png' | 'jpeg';
    sendToOcrInbox?: boolean;
  }
): Promise<{ ok: boolean; entry: PrintScanHubScanEntry; status: PrintScanHubStatus; message: string }> {
  const res = await fetch('/api/print-scan/scan', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Scanvorgang fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.66.0 Feature 2: Geheimer Datei-Tresor mit Auto-Verriegelung („Privat-Safe“)
// ==============================================================================
export type PrivateSafeEngine = 'gocryptfs' | 'veracrypt';

export interface PrivateSafeEntry {
  id: string;
  name: string;
  engine: PrivateSafeEngine;
  cipherPath: string;
  mountPath: string;
  containerSizeMb: number;
  filesystem: string;
  autoLockMinutes: number;
  createdAt: string;
  unlockedAt: string | null;
  autoLockAt: string | null;
  lastLockedAt: string | null;
  isUnlocked: boolean;
  remainingMinutes: number | null;
}

export interface PrivateSafeStatus {
  ok: boolean;
  safes: PrivateSafeEntry[];
  events: Array<{
    id: string;
    kind: string;
    createdAt: string;
    message: string;
  }>;
  counts: {
    total: number;
    unlocked: number;
    locked: number;
    gocryptfsCount: number;
    veracryptCount: number;
  };
  tools: {
    gocryptfs: boolean;
    veracrypt: boolean;
    fusermount: boolean;
  };
  availableRoots: Array<{ path: string; label: string }>;
  timerActive: boolean;
}

export async function fetchLivePrivateSafeStatus(token: string | null): Promise<PrivateSafeStatus> {
  const res = await fetch('/api/private-safe/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Privat-Safe Status konnte nicht geladen werden.');
  }
  return data as PrivateSafeStatus;
}

export async function createLivePrivateSafe(
  token: string | null,
  payload:
    | { deleteId: string }
    | {
        name: string;
        engine: PrivateSafeEngine;
        cipherPath: string;
        mountPath: string;
        autoLockMinutes: number;
        containerSizeMb?: number;
        filesystem?: 'ext4' | 'exfat';
        useExisting?: boolean;
        passphrase?: string;
      }
): Promise<{ ok: boolean; safe?: PrivateSafeEntry; status: PrivateSafeStatus; message: string }> {
  const res = await fetch('/api/private-safe/create', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Privat-Safe Aktion fehlgeschlagen.');
  }
  return data;
}

export async function unlockLivePrivateSafe(
  token: string | null,
  payload: { id: string; passphrase: string }
): Promise<{ ok: boolean; status: PrivateSafeStatus; message: string }> {
  const res = await fetch('/api/private-safe/unlock', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Entsperren fehlgeschlagen (Passwort prüfen).');
  }
  return data;
}

export async function lockLivePrivateSafe(
  token: string | null,
  payload: { id?: string; lockAll?: boolean }
): Promise<{ ok: boolean; status: PrivateSafeStatus; message: string }> {
  const res = await fetch('/api/private-safe/lock', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Verriegeln fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.67.0 Feature 1: Ordner-Autopilot („Wenn-Dann-Regeln für Dateien“)
// ==============================================================================
export type FolderAutopilotAction =
  | 'sort-by-date'
  | 'extract-archives'
  | 'archive-old'
  | 'move-by-ext'
  | 'clean-filenames';

export interface FolderAutopilotRule {
  id: string;
  name: string;
  enabled: boolean;
  action: FolderAutopilotAction;
  sourceDir: string;
  targetDir: string;
  extensions: string[];
  minAgeDays: number;
  keepArchiveCopy: boolean;
  createdAt: string;
  lastRunAt: string | null;
  lastMatchedCount: number;
  totalProcessed: number;
}

export interface FolderAutopilotStatus {
  ok: boolean;
  schedule: 'off' | '15min' | 'hourly' | 'daily';
  rules: FolderAutopilotRule[];
  runs: Array<{
    id: string;
    ranAt: string;
    rulesExecuted: number;
    filesProcessed: number;
    summary: string;
  }>;
  counts: {
    totalRules: number;
    enabledRules: number;
    totalProcessed: number;
  };
  tools: {
    bsdtar: boolean;
    unzip: boolean;
    exiftool: boolean;
  };
  availableRoots: Array<{ path: string; label: string }>;
  timerActive: boolean;
}

export async function fetchLiveFolderAutopilotStatus(
  token: string | null
): Promise<FolderAutopilotStatus> {
  const res = await fetch('/api/folder-autopilot/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Ordner-Autopilot Status konnte nicht geladen werden.');
  }
  return data as FolderAutopilotStatus;
}

export async function saveLiveFolderAutopilotRule(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: FolderAutopilotStatus; message: string }> {
  const res = await fetch('/api/folder-autopilot/rule', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Autopilot-Regel konnte nicht gespeichert werden.');
  }
  return data;
}

export async function runLiveFolderAutopilot(
  token: string | null,
  payload: { ruleId?: string; dryRun?: boolean }
): Promise<{
  ok: boolean;
  dryRun: boolean;
  affected: number;
  previewActions: Array<{ ruleName: string; action: string; from: string; to: string }>;
  status: FolderAutopilotStatus;
  message: string;
}> {
  const res = await fetch('/api/folder-autopilot/run', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Ordner-Autopilot Ausführung fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// v2.67.0 Feature 2: Bit-Rot-Wächter & Selbstheilung („Archiv-Prüfer“)
// ==============================================================================
export interface BitrotVaultEntry {
  id: string;
  label: string;
  path: string;
  enablePar2: boolean;
  redundancyPct: number;
  health: 'unsealed' | 'ok' | 'corrupt';
  fileCount: number;
  totalSizeMb: number;
  corruptFiles: string[];
  missingFiles: string[];
  newFilesCount: number;
  par2Ready: boolean;
  lastSealedAt: string | null;
  lastVerifiedAt: string | null;
}

export interface BitrotGuardStatus {
  ok: boolean;
  schedule: 'off' | 'weekly' | 'monthly';
  vaults: BitrotVaultEntry[];
  events: Array<{
    id: string;
    kind: string;
    createdAt: string;
    message: string;
  }>;
  counts: {
    totalVaults: number;
    healthyVaults: number;
    corruptVaults: number;
    sealedFiles: number;
  };
  tools: {
    sha256: boolean;
    par2: boolean;
  };
  availableRoots: Array<{ path: string; label: string }>;
  timerActive: boolean;
}

export async function fetchLiveBitrotGuardStatus(token: string | null): Promise<BitrotGuardStatus> {
  const res = await fetch('/api/bitrot-guard/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Bit-Rot-Wächter Status konnte nicht geladen werden.');
  }
  return data as BitrotGuardStatus;
}

export async function saveLiveBitrotVault(
  token: string | null,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: BitrotGuardStatus; message: string }> {
  const res = await fetch('/api/bitrot-guard/vault', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Archiv-Einstellung konnte nicht gespeichert werden.');
  }
  return data;
}

export interface BitrotIntegrityReport {
  reportId: string;
  generatedAt: string;
  version: string;
  codename: string;
  hostname: string;
  schedule: 'off' | 'weekly' | 'monthly';
  timerActive: boolean;
  counts: BitrotGuardStatus['counts'];
  vaultsSummary: Array<{
    id: string;
    label: string;
    path: string;
    health: string;
    fileCount: number;
    corruptCount: number;
    missingCount: number;
    par2Ready: boolean;
    redundancyPct: number;
    lastVerifiedAt: string | null;
  }>;
  reportText: string;
  sha256: string;
}

export async function runLiveBitrotAction(
  token: string | null,
  payload: { vaultId?: string; action: 'seal' | 'verify' | 'repair' | 'integrity_report' }
): Promise<{
  ok: boolean;
  corruptVaults: number;
  status: BitrotGuardStatus;
  integrityReport?: BitrotIntegrityReport;
  message: string;
}> {
  const res = await fetch('/api/bitrot-guard/scan', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Bit-Rot-Aktion fehlgeschlagen.');
  }
  return data;
}

// ==============================================================================
// Hardware-2FA Client API: FIDO2 / WebAuthn (CTAP2) & YubiKey Smart-Card (PIV)
// ==============================================================================
export interface WebAuthnCreationOptionsJson {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  timeout: number;
  attestation: AttestationConveyancePreference;
  excludeCredentials?: Array<{ id: string; type: 'public-key'; transports?: AuthenticatorTransport[] }>;
  authenticatorSelection?: AuthenticatorSelectionCriteria;
}

export interface WebAuthnRequestOptionsJson {
  challenge: string;
  timeout: number;
  rpId: string;
  userVerification: UserVerificationRequirement;
  allowCredentials: Array<{ id: string; type: 'public-key'; transports?: AuthenticatorTransport[] }>;
}

export interface Hardware2faHostTools {
  ykmanInstalled: boolean;
  pkcs11Installed: boolean;
  openscInstalled: boolean;
  fido2ToolsInstalled: boolean;
  pamu2fInstalled: boolean;
  pamPkcs11Installed: boolean;
  pcscdActive: boolean;
  pamU2fConfigured: boolean;
  pamPkcs11Configured: boolean;
  sshSkConfigured: boolean;
}

export interface LiveHardware2faStatus {
  ok: boolean;
  policy: Hardware2faPolicy;
  webAuthnCredentials: WebAuthnCredentialRecord[];
  smartCardBindings: YubiKeyPivBinding[];
  detectedDevices: YubiKeySmartCardDevice[];
  hostTools: Hardware2faHostTools;
  checkedAt: string;
}

export function isBrowserWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.credentials !== 'undefined' &&
    typeof navigator.credentials.create === 'function' &&
    typeof navigator.credentials.get === 'function'
  );
}

function base64UrlToUint8Array(b64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = window.atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function fetchLiveHardware2faStatus(token: string | null): Promise<LiveHardware2faStatus> {
  const res = await fetch('/api/hardware-2fa/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Hardware-2FA Status konnte nicht geladen werden.');
  }
  return data as LiveHardware2faStatus;
}

export async function updateLiveHardware2faPolicy(
  token: string | null,
  patch: Partial<Hardware2faPolicy>
): Promise<{ ok: boolean; policy: Hardware2faPolicy; status: LiveHardware2faStatus; message: string }> {
  const res = await fetch('/api/hardware-2fa/policy', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um Hardware-2FA-Richtlinien zu ändern.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Hardware-2FA-Richtlinie konnte nicht gespeichert werden.');
  }
  return data;
}

export async function registerLiveWebAuthnKey(
  token: string | null,
  params: { username: string; label: string; authenticatorAttachment?: 'cross-platform' | 'platform' | 'any' }
): Promise<{ ok: boolean; credential: WebAuthnCredentialRecord; status: LiveHardware2faStatus; message: string }> {
  if (!isBrowserWebAuthnSupported()) {
    throw new Error('Dieser Browser unterstützt keine WebAuthn/FIDO2-API oder läuft nicht über HTTPS / localhost.');
  }
  const optRes = await fetch('/api/hardware-2fa/webauthn/register/options', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      username: params.username,
      authenticatorAttachment: params.authenticatorAttachment || 'cross-platform',
    }),
  });
  const optData = await optRes.json();
  if (optRes.status === 401) throw new Error('AUTH_REQUIRED');
  if (!optRes.ok || !optData.ok || !optData.options) {
    throw new Error(optData.error || 'WebAuthn-Registrierungs-Challenge konnte nicht erzeugt werden.');
  }
  const opts = optData.options as WebAuthnCreationOptionsJson;
  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToUint8Array(opts.challenge),
    rp: opts.rp,
    user: {
      id: base64UrlToUint8Array(opts.user.id),
      name: opts.user.name,
      displayName: opts.user.displayName,
    },
    pubKeyCredParams: opts.pubKeyCredParams,
    timeout: opts.timeout,
    attestation: opts.attestation,
    authenticatorSelection: opts.authenticatorSelection,
    excludeCredentials: (opts.excludeCredentials || []).map((c) => ({
      id: base64UrlToUint8Array(c.id),
      type: 'public-key',
      transports: c.transports,
    })),
  };

  const created = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!created) {
    throw new Error('FIDO2/WebAuthn-Registrierung wurde vom Benutzer oder Browser abgebrochen.');
  }
  const response = created.response as AuthenticatorAttestationResponse;
  const transports =
    typeof response.getTransports === 'function' ? response.getTransports() : ['usb'];

  const verifyRes = await fetch('/api/hardware-2fa/webauthn/register/verify', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      username: params.username,
      label: params.label,
      credential: {
        id: created.id,
        rawId: arrayBufferToBase64Url(created.rawId),
        type: created.type,
        authenticatorAttachment:
          (created as unknown as { authenticatorAttachment?: string }).authenticatorAttachment || 'cross-platform',
        response: {
          clientDataJSON: arrayBufferToBase64Url(response.clientDataJSON),
          attestationObject: arrayBufferToBase64Url(response.attestationObject),
          transports,
        },
      },
    }),
  });
  const verifyData = await verifyRes.json();
  if (verifyRes.status === 401) throw new Error('AUTH_REQUIRED');
  if (!verifyRes.ok || !verifyData.ok) {
    throw new Error(verifyData.error || 'WebAuthn-Verifizierung fehlgeschlagen.');
  }
  return verifyData;
}

export async function verifyLiveWebAuthnKey(
  token: string | null,
  params: {
    username?: string;
    pending2faToken?: string;
    preloadedOptions?: WebAuthnRequestOptionsJson | null;
  }
): Promise<{
  ok: boolean;
  verified: boolean;
  credential?: WebAuthnCredentialRecord;
  session?: AuthSessionResult | null;
  status?: LiveHardware2faStatus;
  message: string;
}> {
  if (!isBrowserWebAuthnSupported()) {
    throw new Error('Dieser Browser unterstützt keine WebAuthn/FIDO2-API oder läuft nicht über HTTPS / localhost.');
  }
  let opts = params.preloadedOptions || null;
  if (!opts) {
    const optRes = await fetch('/api/hardware-2fa/webauthn/auth/options', {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        username: params.username,
        pending2faToken: params.pending2faToken,
      }),
    });
    const optData = await optRes.json();
    if (optRes.status === 401) throw new Error('AUTH_REQUIRED');
    if (!optRes.ok || !optData.ok || !optData.options) {
      throw new Error(optData.error || 'WebAuthn-Anmelde-Challenge konnte nicht erzeugt werden.');
    }
    opts = optData.options as WebAuthnRequestOptionsJson;
  }

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToUint8Array(opts.challenge),
    timeout: opts.timeout,
    rpId: opts.rpId,
    userVerification: opts.userVerification,
    allowCredentials: (opts.allowCredentials || []).map((c) => ({
      id: base64UrlToUint8Array(c.id),
      type: 'public-key',
      transports: c.transports,
    })),
  };

  const assertion = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!assertion) {
    throw new Error('FIDO2/WebAuthn-Verifizierung wurde abgebrochen.');
  }
  const response = assertion.response as AuthenticatorAssertionResponse;

  const verifyRes = await fetch('/api/hardware-2fa/webauthn/auth/verify', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      pending2faToken: params.pending2faToken,
      credential: {
        id: assertion.id,
        rawId: arrayBufferToBase64Url(assertion.rawId),
        type: assertion.type,
        response: {
          clientDataJSON: arrayBufferToBase64Url(response.clientDataJSON),
          authenticatorData: arrayBufferToBase64Url(response.authenticatorData),
          signature: arrayBufferToBase64Url(response.signature),
          userHandle: response.userHandle ? arrayBufferToBase64Url(response.userHandle) : null,
        },
      },
    }),
  });
  const verifyData = await verifyRes.json();
  if (verifyRes.status === 401) throw new Error('AUTH_REQUIRED');
  if (!verifyRes.ok || !verifyData.ok) {
    throw new Error(verifyData.error || 'FIDO2/WebAuthn-Signaturprüfung fehlgeschlagen.');
  }
  return verifyData;
}

export async function deleteLiveWebAuthnCredential(
  token: string | null,
  credentialId: string
): Promise<{ ok: boolean; status: LiveHardware2faStatus; message: string }> {
  const res = await fetch(`/api/hardware-2fa/webauthn/credentials/${encodeURIComponent(credentialId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'FIDO2-Schlüssel konnte nicht gelöscht werden.');
  }
  return data;
}

export async function scanLiveYubiKeySmartCards(token: string | null): Promise<LiveHardware2faStatus> {
  const res = await fetch('/api/hardware-2fa/smartcard/scan', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: '{}',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Smart-Card Hardware-Scan fehlgeschlagen.');
  }
  return data as LiveHardware2faStatus;
}

export async function bindLiveYubiKeyPiv(
  token: string | null,
  payload: { username: string; label: string; pivSlot: '9a' | '9c' | '9d' | '9e'; serial?: string; certPem?: string }
): Promise<{ ok: boolean; binding: YubiKeyPivBinding; status: LiveHardware2faStatus; message: string }> {
  const res = await fetch('/api/hardware-2fa/smartcard/bind-piv', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'YubiKey Smart-Card PIV-Bindung fehlgeschlagen.');
  }
  return data;
}

export async function verifyLiveYubiKeyPiv(
  token: string | null,
  payload: { bindingId: string; pending2faToken?: string }
): Promise<{
  ok: boolean;
  verified: boolean;
  binding?: YubiKeyPivBinding;
  session?: AuthSessionResult | null;
  status?: LiveHardware2faStatus;
  message: string;
}> {
  const res = await fetch('/api/hardware-2fa/smartcard/verify-piv', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'YubiKey Smart-Card Verifizierung fehlgeschlagen.');
  }
  return data;
}

export async function deleteLiveYubiKeyPivBinding(
  token: string | null,
  bindingId: string
): Promise<{ ok: boolean; status: LiveHardware2faStatus; message: string }> {
  const res = await fetch(`/api/hardware-2fa/smartcard/bindings/${encodeURIComponent(bindingId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'YubiKey Smart-Card-Bindung konnte nicht gelöscht werden.');
  }
  return data;
}

export async function applyLiveHardware2faPam(
  token: string | null
): Promise<{ ok: boolean; actions: string[]; warnings: string[]; status: LiveHardware2faStatus; message: string }> {
  const res = await fetch('/api/hardware-2fa/pam/apply', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: '{}',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'PAM/OpenSSH Hardware-2FA-Konfiguration fehlgeschlagen.');
  }
  return data;
}

export async function verifyLiveRecoveryCode2fa(
  pending2faToken: string,
  recoveryCode: string
): Promise<AuthSessionResult> {
  const res = await fetch('/api/hardware-2fa/recovery/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pending2faToken, recoveryCode }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Notfall-Recovery-Code ungültig.');
  }
  return {
    token: data.token,
    webUser: data.webUser ?? null,
    hasSudoPassword: Boolean(data.hasSudoPassword),
    sessionUser: data.sessionUser ?? data.webUser ?? 'admin',
    rootContext: Boolean(data.rootContext),
  };
}

export interface ZeroTrustSessionItem {
  id: string;
  username: string;
  rootContext: boolean;
  createdAt: string;
  elevatedAt: string | null;
  expiresAt: string;
  isCurrent: boolean;
}

export interface ZeroTrustSessionsResponse {
  ok: boolean;
  checkedAt: string;
  currentSessionId: string | null;
  sessions: ZeroTrustSessionItem[];
}

export async function fetchLiveZeroTrustSessions(
  token: string | null
): Promise<ZeroTrustSessionsResponse> {
  const res = await fetch('/api/hardware-2fa/sessions', {
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Aktive Sitzungen konnten nicht geladen werden.');
  }
  return data as ZeroTrustSessionsResponse;
}

export async function revokeOtherLiveZeroTrustSessions(
  token: string | null
): Promise<{
  ok: boolean;
  revokedCount: number;
  remainingCount: number;
  sessions: ZeroTrustSessionItem[];
  message: string;
}> {
  const res = await fetch('/api/hardware-2fa/sessions/revoke-others', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: '{}',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.message || data.error || 'Sitzungen konnten nicht widerrufen werden.');
  }
  return data;
}

// ============================================================================
// v2.68.0: Optical Drives & SAS-LTO Tape iSCSI PSCSI Targets
// ============================================================================
export async function fetchLiveIscsiPassthroughStatus(
  token: string | null
): Promise<import('../types/nas').IscsiPassthroughStatus> {
  const res = await fetch('/api/iscsi/passthrough/status', {
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'iSCSI PSCSI-Gerätestatus konnte nicht geladen werden.');
  }
  return data;
}

export async function exportLiveScsiPassthrough(
  token: string | null,
  params: {
    devicePath: string;
    sgDev?: string;
    hctl?: string;
    kind: 'optical' | 'tape' | 'changer';
    alias?: string;
    iqn?: string;
    portalIp?: string;
    portalPort?: number;
    readOnly?: boolean;
    allowedInitiator?: string;
  }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/iscsi/passthrough/export', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um ein iSCSI PSCSI-Target anzulegen.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'iSCSI PSCSI-Freigabe fehlgeschlagen.');
  }
  return data;
}

export async function unexportLiveScsiPassthrough(
  token: string | null,
  params: { iqn: string; backstoreName?: string }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/iscsi/passthrough/unexport', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um ein iSCSI PSCSI-Target zu entfernen.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'iSCSI PSCSI-Target konnte nicht getrennt werden.');
  }
  return data;
}

// ============================================================================
// v2.68.0: USB-over-IP (usbip / usbipd) for USB Sticks & Removable Drives
// ============================================================================
export async function fetchLiveUsbIpStatus(
  token: string | null
): Promise<import('../types/nas').UsbIpStatus> {
  const res = await fetch('/api/usbip/status', {
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'USB-over-IP Status konnte nicht geladen werden.');
  }
  return data;
}

export async function toggleLiveUsbIpDaemon(
  token: string | null,
  enable: boolean
): Promise<{ ok: boolean; daemonActive: boolean; message: string }> {
  const res = await fetch('/api/usbip/daemon', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ enable }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um usbipd zu steuern.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'USB/IP-Daemon konnte nicht umgeschaltet werden.');
  }
  return data;
}

export async function bindLiveUsbIpDevice(
  token: string | null,
  busId: string,
  unmountFirst = true
): Promise<{ ok: boolean; busId: string; message: string }> {
  const res = await fetch('/api/usbip/bind', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ busId, unmountFirst }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich für USB/IP-Freigabe.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'USB-Gerät konnte nicht per USB/IP freigegeben werden.');
  }
  return data;
}

export async function unbindLiveUsbIpDevice(
  token: string | null,
  busId: string
): Promise<{ ok: boolean; busId: string; message: string }> {
  const res = await fetch('/api/usbip/unbind', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ busId }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich zum Trennen eines USB/IP-Geräts.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'USB-Gerät konnte nicht aus USB/IP getrennt werden.');
  }
  return data;
}

// ============================================================================
// v2.68.0: VHDX & VMDK Read-Write Mount (qemu-nbd + Linux nbd)
// ============================================================================
export async function fetchLiveVirtualDiskStatus(
  token: string | null
): Promise<import('../types/nas').VirtualDiskStatus> {
  const res = await fetch('/api/virtual-disks/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'VHDX/VMDK-Status konnte nicht geladen werden.');
  }
  return data;
}

export async function mountLiveVirtualDisk(
  token: string | null,
  params: { imagePath: string; readOnly?: boolean; partition?: string }
): Promise<{ ok: boolean; mount: import('../types/nas').VirtualDiskMountRecord; message: string }> {
  const res = await fetch('/api/virtual-disks/mount', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um VHDX/VMDK-Images einzuhängen.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'VHDX/VMDK-Image konnte nicht eingehängt werden.');
  }
  return data;
}

export async function unmountLiveVirtualDisk(
  token: string | null,
  params: { nbdDevice?: string; imagePath?: string; id?: string }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/virtual-disks/unmount', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um VHDX/VMDK-Images auszuhängen.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'VHDX/VMDK-Image konnte nicht ausgehängt werden.');
  }
  return data;
}

// ============================================================================
// v2.68.0: QNAP-Style iSCSI Manager (Service, Expand, Snapshot, iSNS, Initiator)
// ============================================================================
export async function fetchLiveQnapIscsiStatus(
  token: string | null
): Promise<import('../types/nas').QnapIscsiOverview> {
  const res = await fetch('/api/iscsi/qnap/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'QNAP iSCSI-Status konnte nicht geladen werden.');
  }
  return data;
}

export async function toggleLiveIscsiService(
  token: string | null,
  enable: boolean
): Promise<{ ok: boolean; serviceActive: boolean; message: string }> {
  const res = await fetch('/api/iscsi/qnap/service', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ enable }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um den iSCSI-Dienst zu schalten.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'iSCSI-Dienst konnte nicht umgeschaltet werden.');
  }
  return data;
}

export async function expandLiveIscsiLun(
  token: string | null,
  params: { backingPath: string; backstoreType: 'zvol' | 'block' | 'fileio'; newSizeGb: number }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/iscsi/qnap/lun/expand', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um eine LUN online zu erweitern.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'LUN-Erweiterung fehlgeschlagen.');
  }
  return data;
}

export async function snapshotLiveIscsiLun(
  token: string | null,
  params: { backingPath: string; snapshotName?: string; cloneName?: string }
): Promise<{ ok: boolean; snapshot: string; clone?: string | null; message: string }> {
  const res = await fetch('/api/iscsi/qnap/lun/snapshot', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um einen LUN-Snapshot anzulegen.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'LUN-Snapshot konnte nicht erstellt werden.');
  }
  return data;
}

export async function saveLiveQnapIscsiSettings(
  token: string | null,
  settings: Partial<import('../types/nas').QnapIscsiSettings>
): Promise<{ ok: boolean; settings: import('../types/nas').QnapIscsiSettings; message: string }> {
  const res = await fetch('/api/iscsi/qnap/settings', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(settings),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um iSCSI-Einstellungen zu speichern.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'iSCSI-Einstellungen konnten nicht gespeichert werden.');
  }
  return data;
}

export async function discoverLiveRemoteIscsiTargets(
  token: string | null,
  portalIp: string,
  portalPort = 3260
): Promise<{ ok: boolean; targets: Array<{ portal: string; targetIqn: string }>; message: string }> {
  const res = await fetch('/api/iscsi/qnap/initiator/discover', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ portalIp, portalPort }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich für iSCSI-Discovery.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'iSCSI-Zielsuche (Discovery) fehlgeschlagen.');
  }
  return data;
}

export async function connectLiveRemoteIscsiTarget(
  token: string | null,
  params: { portal: string; targetIqn: string; chapUser?: string; chapPassword?: string }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/iscsi/qnap/initiator/connect', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich für iSCSI-Initiator-Login.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Verbindung zum Remote-iSCSI-Target fehlgeschlagen.');
  }
  return data;
}

export async function disconnectLiveRemoteIscsiTarget(
  token: string | null,
  params: { portal: string; targetIqn: string }
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/iscsi/qnap/initiator/disconnect', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich zum Trennen eines Remote-iSCSI-Targets.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Remote-iSCSI-Target konnte nicht getrennt werden.');
  }
  return data;
}

// ============================================================================
// v2.70.0: ISO / UDF / CUE / BIN Mounts als Virtuelles Laufwerk oder Share-Ordner
// ============================================================================
export async function fetchLiveIsoMountsStatus(
  token: string | null
): Promise<import('../types/nas').IsoMountStatus> {
  const res = await fetch('/api/iso-mounts/status', {
    headers: authHeaders(token),
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'ISO/CUE/BIN-Mount-Status konnte nicht geladen werden.');
  }
  return data;
}

export async function inspectLiveIsoImage(
  token: string | null,
  params: { isoPath: string; binSectorMode?: import('../types/nas').BinSectorMode }
): Promise<import('../types/nas').OpticalImageInspection> {
  const res = await fetch('/api/iso-mounts/inspect', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'CUE/BIN-Track-Analyse fehlgeschlagen.');
  }
  return data;
}

export async function mountLiveIsoImage(
  token: string | null,
  params: {
    isoPath: string;
    mountMode: 'drive' | 'share-folder';
    driveName?: string;
    shareName?: string;
    sharePath?: string;
    subfolderName?: string;
    fsType?: 'auto' | 'iso9660' | 'udf';
    charset?: 'utf8' | 'iso8859-1' | 'default';
    rockRidge?: boolean;
    joliet?: boolean;
    unhide?: boolean;
    allowAllUsers?: boolean;
    uid?: number | null;
    gid?: number | null;
    persistOnBoot?: boolean;
    cueTrack?: number | null;
    binSectorMode?: import('../types/nas').BinSectorMode;
  }
): Promise<{ ok: boolean; mount: import('../types/nas').IsoMountRecord; message: string }> {
  const res = await fetch('/api/iso-mounts/mount', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um Abbilder einzuhängen.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Abbild konnte nicht eingehängt werden.');
  }
  return data;
}

export async function unmountLiveIsoImage(
  token: string | null,
  params: { mountpoint: string; removeFolder?: boolean; keepCache?: boolean }
): Promise<{ ok: boolean; mountpoint: string; message: string }> {
  const res = await fetch('/api/iso-mounts/unmount', {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich, um Abbilder auszuhängen.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Abbild konnte nicht ausgehängt werden.');
  }
  return data;
}

// ==============================================================================
// v2.71+ Enterprise Modules Client APIs
// ==============================================================================

async function apiJsonRequest<T>(
  url: string,
  token: string | null,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown; errorFallback?: string } = {}
): Promise<T> {
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: authHeaders(
      token,
      options.body !== undefined ? { 'Content-Type': 'application/json' } : {}
    ),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('AUTH_REQUIRED');
  if (res.status === 403 && data?.error === 'ROOT_CONTEXT_REQUIRED') {
    throw new Error('Root-Kontext (sudo -i) erforderlich für diese Systemaktion.');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || data.message || options.errorFallback || 'Anfrage fehlgeschlagen.');
  }
  return data as T;
}

// 1. ZFS & Btrfs Peer-to-Peer DR Replication
export const fetchLivePeerReplicationStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').PeerReplicationStatus>('/api/replication/status', token, {
    errorFallback: 'Replikations-Status konnte nicht geladen werden.',
  });

export const saveLivePeerReplicationTask = (
  token: string | null,
  task: Partial<import('../types/nas').PeerReplicationTask>
) =>
  apiJsonRequest<{ ok: boolean; task: import('../types/nas').PeerReplicationTask; message: string }>(
    '/api/replication/tasks/save',
    token,
    { method: 'POST', body: task, errorFallback: 'Replikationsauftrag konnte nicht gespeichert werden.' }
  );

export const deleteLivePeerReplicationTask = (token: string | null, id: string) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/replication/tasks/delete', token, {
    method: 'POST',
    body: { id },
    errorFallback: 'Replikationsauftrag konnte nicht gelöscht werden.',
  });

export const runLivePeerReplicationAction = (
  token: string | null,
  params: { id: string; action: 'dry-run' | 'sync' | 'promote' }
) =>
  apiJsonRequest<{ ok: boolean; task: import('../types/nas').PeerReplicationTask; message: string }>(
    '/api/replication/tasks/run',
    token,
    { method: 'POST', body: params, errorFallback: 'Replikations-Aktion fehlgeschlagen.' }
  );

// 2. SSD Cache & Auto-Tiering (Qtier / Synology SSD Cache)
export const fetchLiveSsdCacheStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').SsdCacheStatus>('/api/ssd-tiering/status', token, {
    errorFallback: 'SSD-Cache-Status konnte nicht geladen werden.',
  });

export const createLiveSsdCacheProfile = (
  token: string | null,
  payload: Partial<import('../types/nas').SsdCacheProfile>
) =>
  apiJsonRequest<{ ok: boolean; profile: import('../types/nas').SsdCacheProfile; message: string }>(
    '/api/ssd-tiering/create',
    token,
    { method: 'POST', body: payload, errorFallback: 'SSD-Cache konnte nicht erstellt werden.' }
  );

export const runLiveSsdCacheAction = (
  token: string | null,
  params: { id: string; action: 'flush' | 'detach' | 'rebalance' }
) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/ssd-tiering/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'SSD-Cache-Aktion fehlgeschlagen.',
  });

// 3. LTO Tape & LTFS Archive Manager
export const fetchLiveLtoLtfsStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').LtoLtfsStatus>('/api/lto-ltfs/status', token, {
    errorFallback: 'LTO/LTFS-Status konnte nicht geladen werden.',
  });

export const runLiveLtoLtfsAction = (
  token: string | null,
  params: {
    action: 'mount-ltfs' | 'unmount-ltfs' | 'format-ltfs' | 'rewind' | 'eject' | 'register-cartridge' | 'archive-job' | 'delete-cartridge';
    devicePath?: string;
    barcode?: string;
    label?: string;
    generation?: string;
    worm?: boolean;
    sourcePath?: string;
    id?: string;
  }
) =>
  apiJsonRequest<{ ok: boolean; message: string; mountpoint?: string }>('/api/lto-ltfs/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'LTO/LTFS-Aktion fehlgeschlagen.',
  });

// 4. Veeam Hardened Repository & Proxmox Backup Server (PBS)
export const fetchLiveEnterpriseBackupStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').EnterpriseBackupTargetsStatus>('/api/enterprise-backup/status', token, {
    errorFallback: 'Veeam/PBS-Status konnte nicht geladen werden.',
  });

export const runLiveEnterpriseBackupAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/enterprise-backup/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'Enterprise-Backup-Aktion fehlgeschlagen.',
  });

// 5. Multi-NAS Central Management System (CMS)
export const fetchLiveCmsStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').MultiNasCmsStatus>('/api/cms/status', token, {
    errorFallback: 'Multi-NAS CMS-Status konnte nicht geladen werden.',
  });

export const runLiveCmsAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; node?: import('../types/nas').CmsManagedNode }>(
    '/api/cms/action',
    token,
    { method: 'POST', body: params, errorFallback: 'CMS-Aktion fehlgeschlagen.' }
  );

// 6. Drive LED Locator, SES Enclosure & Redfish BMC
export const fetchLiveEnclosureBmcStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').EnclosureBmcStatus>('/api/enclosure-bmc/status', token, {
    errorFallback: 'Enclosure/Redfish-Status konnte nicht geladen werden.',
  });

export const setLiveDriveLed = (
  token: string | null,
  params: { devicePath: string; slot?: number; ledState: 'normal' | 'locate' | 'fault' | 'rebuild' }
) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/enclosure-bmc/led', token, {
    method: 'POST',
    body: params,
    errorFallback: 'Laufwerks-LED konnte nicht umgeschaltet werden.',
  });

export const runLiveRedfishAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; bmc?: import('../types/nas').RedfishBmcConfig }>(
    '/api/enclosure-bmc/redfish',
    token,
    { method: 'POST', body: params, errorFallback: 'Redfish/BMC-Aktion fehlgeschlagen.' }
  );

// 7. VM Migration & V2V Disk Converter
export const fetchLiveV2vStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').V2vMigrationStatus>('/api/v2v/status', token, {
    errorFallback: 'V2V-Migrationsstatus konnte nicht geladen werden.',
  });

export const inspectLiveV2vDisk = (token: string | null, sourcePath: string) =>
  apiJsonRequest<{ ok: boolean; format: string; virtualSizeGb: number; actualSizeGb: number; backingFile?: string }>(
    '/api/v2v/inspect',
    token,
    { method: 'POST', body: { sourcePath }, errorFallback: 'Disk-Inspektion fehlgeschlagen.' }
  );

export const startLiveV2vJob = (
  token: string | null,
  params: {
    sourcePath: string;
    targetDir: string;
    targetFilename: string;
    targetFormat: import('../types/nas').V2vDiskFormat;
    compression?: boolean;
    preallocation?: 'off' | 'metadata' | 'falloc';
    importToKvm?: boolean;
    vmName?: string;
    vcpus?: number;
    ramMb?: number;
    firmware?: 'uefi' | 'bios';
  }
) =>
  apiJsonRequest<{ ok: boolean; job: import('../types/nas').V2vMigrationJob; message: string }>(
    '/api/v2v/convert',
    token,
    { method: 'POST', body: params, errorFallback: 'V2V-Konvertierung fehlgeschlagen.' }
  );

// ==============================================================================
// v2.71.2 Client APIs (Doc Archive, ZeroTier, Cold-Data ILM, IO Profiler, Automation)
// ==============================================================================

export const fetchLiveDocArchiveStatus = (token: string | null, archiveRoot?: string) =>
  apiJsonRequest<import('../types/nas').DocumentArchiveStatus>(
    archiveRoot ? `/api/doc-archive/status?root=${encodeURIComponent(archiveRoot)}` : '/api/doc-archive/status',
    token,
    { errorFallback: 'Dokumenten-Archiv konnte nicht geladen werden.' }
  );

export const updateLiveDocArchiveMeta = (
  token: string | null,
  params: {
    action: 'set-root' | 'tag-document' | 'reindex';
    archiveRoot?: string;
    docId?: string;
    title?: string;
    correspondent?: string;
    documentType?: import('../types/nas').ArchivedDocumentRecord['documentType'];
    tags?: string[];
  }
) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/doc-archive/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'Dokumenten-Archiv-Aktion fehlgeschlagen.',
  });

export const fetchLiveZeroTierStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').ZeroTierStatus>('/api/zerotier/status', token, {
    errorFallback: 'ZeroTier-Status konnte nicht geladen werden.',
  });

export const runLiveZeroTierAction = (
  token: string | null,
  params: {
    action: 'join' | 'leave' | 'set-flags' | 'toggle-service';
    nwid?: string;
    name?: string;
    allowManaged?: boolean;
    allowGlobal?: boolean;
    allowDefault?: boolean;
    allowDNS?: boolean;
    enable?: boolean;
  }
) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/zerotier/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'ZeroTier-Aktion fehlgeschlagen.',
  });

export const fetchLiveIlmStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').IlmMoverStatus>('/api/ilm/status', token, {
    errorFallback: 'Cold-Data-ILM-Status konnte nicht geladen werden.',
  });

export const runLiveIlmAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; policy?: import('../types/nas').IlmPolicyRecord }>(
    '/api/ilm/action',
    token,
    { method: 'POST', body: params, errorFallback: 'Cold-Data-ILM-Aktion fehlgeschlagen.' }
  );

export const fetchLiveIoProfilerStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').IoLatencyProfilerStatus>('/api/io-profiler/status', token, {
    errorFallback: 'Echtzeit-I/O-Profiler konnte nicht abgefragt werden.',
  });

export const fetchLiveAutomationStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').AutomationStudioStatus>('/api/automation/status', token, {
    errorFallback: 'Automations-Studio konnte nicht geladen werden.',
  });

export const runLiveAutomationAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; rule?: import('../types/nas').AutomationRuleRecord }>(
    '/api/automation/action',
    token,
    { method: 'POST', body: params, errorFallback: 'Automations-Aktion fehlgeschlagen.' }
  );

// ==============================================================================
// v2.72.0 Client APIs (NUT UPS Center, WORM GoBD Vault, Hybrid Mount, Jump Console)
// ==============================================================================

export const fetchLiveUpsNutStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').UpsNutCenterStatus>('/api/ups-nut/status', token, {
    errorFallback: 'USV/NUT-Status konnte nicht geladen werden.',
  });

export const runLiveUpsNutAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; status?: import('../types/nas').UpsNutCenterStatus }>(
    '/api/ups-nut/action',
    token,
    { method: 'POST', body: params, errorFallback: 'USV/NUT-Aktion fehlgeschlagen.' }
  );

export const fetchLiveWormVaultStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').WormComplianceStatus>('/api/worm-vault/status', token, {
    errorFallback: 'WORM-/GoBD-Tresor-Status konnte nicht geladen werden.',
  });

export const runLiveWormVaultAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; vault?: import('../types/nas').WormVaultRecord }>(
    '/api/worm-vault/action',
    token,
    { method: 'POST', body: params, errorFallback: 'WORM-/GoBD-Aktion fehlgeschlagen.' }
  );

export const fetchLiveHybridMountStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').HybridCloudMountStatus>('/api/hybrid-mount/status', token, {
    errorFallback: 'Hybrid-Cloud-Mount-Status konnte nicht geladen werden.',
  });

export const runLiveHybridMountAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; mount?: import('../types/nas').HybridCloudMountRecord }>(
    '/api/hybrid-mount/action',
    token,
    { method: 'POST', body: params, errorFallback: 'Hybrid-Cloud-Mount-Aktion fehlgeschlagen.' }
  );

export const fetchLiveJumpConsoleStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').JumpConsoleStatus>('/api/jump-console/status', token, {
    errorFallback: 'LAN-Sprungbrett-Status konnte nicht geladen werden.',
  });

export const runLiveJumpConsoleAction = (
  token: string | null,
  params: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    probeMs?: number;
    reachable?: boolean;
    banner?: string;
    session?: import('../types/nas').JumpConsoleSessionLog;
    ticket?: string;
  }>('/api/jump-console/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'LAN-Sprungbrett-Aktion fehlgeschlagen.',
  });

// ==============================================================================
// v2.73.0 Client APIs (GPU Center, Storage Forecast, Git/Registry, Migration, Syslog)
// ==============================================================================

export const fetchLiveGpuCenterStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').GpuCenterStatus>('/api/gpu-center/status', token, {
    errorFallback: 'GPU- & Transcoding-Center konnte nicht geladen werden.',
  });

export const runLiveGpuCenterAction = (token: string | null, params: Record<string, unknown>) =>
  apiJsonRequest<{ ok: boolean; message: string; status?: import('../types/nas').GpuCenterStatus }>(
    '/api/gpu-center/action',
    token,
    { method: 'POST', body: params, errorFallback: 'GPU-Aktion fehlgeschlagen.' }
  );

export const fetchLiveStorageForecastStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').StorageForecastStatus>('/api/storage-forecast/status', token, {
    errorFallback: 'Kapazitäts- & SSD-Prognose konnte nicht geladen werden.',
  });

export const runLiveStorageForecastAction = (token: string | null, params: Record<string, unknown>) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    status?: import('../types/nas').StorageForecastStatus;
    raidPlan?: {
      diskCount: number;
      diskSizeTb: number;
      raidLevel: string;
      rawTb: number;
      usableTb: number;
      parityOverheadTb: number;
      faultTolerance: string;
    };
  }>('/api/storage-forecast/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'Prognose-Aktion fehlgeschlagen.',
  });

export const fetchLiveGitRegistryStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').GitRegistryStatus>('/api/git-registry/status', token, {
    errorFallback: 'Git- & Registry-Hub-Status konnte nicht geladen werden.',
  });

export const runLiveGitRegistryAction = (token: string | null, params: Record<string, unknown>) =>
  apiJsonRequest<{ ok: boolean; message: string; status?: import('../types/nas').GitRegistryStatus }>(
    '/api/git-registry/action',
    token,
    { method: 'POST', body: params, errorFallback: 'Git-/Registry-Aktion fehlgeschlagen.' }
  );

export const fetchLiveNasMigrationStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').NasMigrationStatus>('/api/nas-migration/status', token, {
    errorFallback: 'NAS-Migrations-Status konnte nicht geladen werden.',
  });

export const runLiveNasMigrationAction = (token: string | null, params: Record<string, unknown>) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    reachable?: boolean;
    probeMs?: number;
    status?: import('../types/nas').NasMigrationStatus;
  }>('/api/nas-migration/action', token, {
    method: 'POST',
    body: params,
    errorFallback: 'NAS-Migrations-Aktion fehlgeschlagen.',
  });

export const fetchLiveSyslogServerStatus = (token: string | null) =>
  apiJsonRequest<import('../types/nas').SyslogServerStatus>('/api/syslog-server/status', token, {
    errorFallback: 'Syslog-Server-Status konnte nicht geladen werden.',
  });

export const runLiveSyslogServerAction = (token: string | null, params: Record<string, unknown>) =>
  apiJsonRequest<{ ok: boolean; message: string; status?: import('../types/nas').SyslogServerStatus }>(
    '/api/syslog-server/action',
    token,
    { method: 'POST', body: params, errorFallback: 'Syslog-Server-Aktion fehlgeschlagen.' }
  );

// ==============================================================================
// v2.73.5 Client APIs (Pre-Flight-Checks & 1-Klick Selbstheilung)
// ==============================================================================

export type PreFlightScope = 'all' | 'update_boot' | 'storage' | 'virtualization';

export interface PreFlightCheckItem {
  id: string;
  category: 'update_boot' | 'storage' | 'virtualization';
  title: string;
  status: 'ok' | 'warn' | 'crit';
  detail: string;
  autoFixId: string | null;
  autoFixLabel?: string;
  safeAutoFix: boolean;
}

export interface PreFlightCheckReport {
  ok: boolean;
  scope: PreFlightScope;
  checkedAt: string;
  hostname: string;
  summary: {
    total: number;
    ok: number;
    warn: number;
    crit: number;
    safeFixable: number;
  };
  checks: PreFlightCheckItem[];
}

export interface PreFlightHealResult {
  ok: boolean;
  message: string;
  appliedFixes: Array<{ fixId: string; detail: string }>;
  report: PreFlightCheckReport;
}

export const fetchLivePreFlightReport = (
  token: string | null,
  scope: PreFlightScope = 'all'
) =>
  apiJsonRequest<PreFlightCheckReport>(
    `/api/preflight/status?scope=${encodeURIComponent(scope)}`,
    token,
    { errorFallback: 'Pre-Flight-Prüfung konnte nicht geladen werden.' }
  );

export const runLivePreFlightSelfHeal = (
  token: string | null,
  fixId: string,
  scope: PreFlightScope = 'all'
) =>
  apiJsonRequest<PreFlightHealResult>('/api/preflight/heal', token, {
    method: 'POST',
    body: { fixId, scope },
    errorFallback: 'Selbstheilungs-Aktion fehlgeschlagen.',
  });

// ==============================================================================
// v2.73.7: Host-Persistenz für UI-Einstellungen (Favoriten, Pro-Modus, Ansicht)
// ==============================================================================
export type WorkspaceProfileId = 'all' | 'consolidated' | 'daily' | 'storage' | 'virtualization' | 'maintenance';
export type ExperienceMode = 'daily' | 'expert';

export interface UiPreferencesRecord {
  ok?: boolean;
  user?: string;
  updatedAt?: string | null;
  pinnedFavorites: string[];
  compactMode: boolean;
  viewRole: 'admin' | 'standard';
  experienceMode?: ExperienceMode;
  workspaceProfile?: WorkspaceProfileId;
  hiddenSections?: string[];
  recentSections?: string[];
}

export const fetchLiveUiPreferences = (token: string | null) =>
  apiJsonRequest<UiPreferencesRecord>('/api/ui/preferences', token, {
    errorFallback: 'UI-Einstellungen konnten nicht vom Host geladen werden.',
  });

export const saveLiveUiPreferences = (
  token: string | null,
  prefs: Pick<
    UiPreferencesRecord,
    'pinnedFavorites' | 'compactMode' | 'viewRole' | 'experienceMode' | 'workspaceProfile' | 'hiddenSections' | 'recentSections'
  >
) =>
  apiJsonRequest<UiPreferencesRecord>('/api/ui/preferences', token, {
    method: 'POST',
    body: prefs,
    errorFallback: 'UI-Einstellungen konnten nicht auf dem Host gespeichert werden.',
  });

// ==============================================================================
// v2.73.8 BIG FEATURE 1: Live Boot-Environments & Failback Recovery Dry-Run
// ==============================================================================
export interface BootLifecycleDryRunStep {
  id: string;
  title: string;
  status: 'ok' | 'warn' | 'fail';
  detail: string;
}

export interface BootLifecycleEnvironment {
  id: string;
  name: string;
  target: string;
  fsType: string;
  kernelVersion: string;
  createdAt: string;
  activeNow: boolean;
  armedForFailback: boolean;
  deletable: boolean;
  kind: 'active' | 'pre-update' | 'manual-be';
}

export interface BootLifecycleStatus {
  ok: boolean;
  checkedAt: string;
  hostname: string;
  runningKernel: string;
  rootFs: {
    supported: boolean;
    fsType: string;
    source?: string;
    zfsDataset?: string | null;
  };
  failbackState: {
    status: string;
    armed: boolean;
    snapshotName: string | null;
    cloneTarget: string | null;
    bootAttempts: number;
    failbackTriggered: boolean;
    kernelFile: string | null;
    initrdCount: number;
  };
  environments: BootLifecycleEnvironment[];
  dryRun: {
    checkedAt: string;
    targetSnapshot: string | null;
    ready: boolean;
    okCount: number;
    failCount: number;
    total: number;
    steps: BootLifecycleDryRunStep[];
  };
}

export const fetchLiveBootLifecycleStatus = (token: string | null) =>
  apiJsonRequest<BootLifecycleStatus>('/api/boot-lifecycle/status', token, {
    errorFallback: 'Boot-Environments konnten nicht vom Host geladen werden.',
  });

export const runLiveBootLifecycleAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; status: BootLifecycleStatus }>(
    '/api/boot-lifecycle/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Boot-Lifecycle-Aktion fehlgeschlagen.',
    }
  );

// ==============================================================================
// v2.73.8 BIG FEATURE 2: Live IOMMU / VFIO Hardware-Passthrough Orchestrator
// ==============================================================================
export interface PassthroughPciDevice {
  pciSlot: string;
  vendorDeviceId: string;
  name: string;
  deviceClass: string;
  currentDriver: string;
  vfioBound: boolean;
  configuredInModprobe: boolean;
  hostProtected: boolean;
}

export interface PassthroughIommuGroup {
  groupId: number;
  isolationStatus: 'Sauber isoliert' | 'Geteilte Gruppe' | 'Host-geschützt';
  devices: PassthroughPciDevice[];
}

export interface PassthroughGpuConflict {
  node: string;
  path: string;
  pid: number;
  command: string;
  container: string | null;
}

export interface PassthroughOrchestratorStatus {
  ok: boolean;
  checkedAt: string;
  cpuVendor: 'intel' | 'amd';
  hasKvm: boolean;
  iommuKernelEnabled: boolean;
  iommuPtEnabled: boolean;
  acsOverrideEnabled: boolean;
  vfioPciLoaded: boolean;
  vfioIommuLoaded: boolean;
  configuredVfioIds: string[];
  totalGroups: number;
  groups: PassthroughIommuGroup[];
  kvmVms: string[];
  gpuConflicts?: PassthroughGpuConflict[];
}

export const fetchLivePassthroughStatus = (token: string | null) =>
  apiJsonRequest<PassthroughOrchestratorStatus>('/api/passthrough/status', token, {
    errorFallback: 'IOMMU-/VFIO-Gruppen konnten nicht vom Host geladen werden.',
  });

export const runLivePassthroughAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    blocked?: boolean;
    reason?: string;
    conflicts?: PassthroughGpuConflict[];
    message: string;
    status: PassthroughOrchestratorStatus;
  }>('/api/passthrough/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Passthrough-Aktion fehlgeschlagen.',
  });

// ==============================================================================
// v2.73.8 BIG FEATURE 3: Live ZFS / Btrfs / mdadm Storage Operations Cockpit
// ==============================================================================
export interface StorageLiveZfsVdev {
  device: string;
  state: string;
  readErr: number;
  writeErr: number;
  cksumErr: number;
}

export interface StorageLiveZfsPool {
  name: string;
  size: string;
  alloc: string;
  free: string;
  frag: string;
  cap: string;
  health: string;
  scanSummary: string;
  vdevs?: StorageLiveZfsVdev[];
}

export interface StorageLiveBtrfsMount {
  mountpoint: string;
  device: string;
  usedPct: number;
  availMb: number;
  deviceErrors: number;
  scrubSummary: string;
}

export interface StorageLiveMdArray {
  name: string;
  devicePath: string;
  state: string;
  level: string;
  degraded: boolean;
  syncProgress: string;
  members: string[];
}

export interface StorageLiveOpsStatus {
  ok: boolean;
  checkedAt: string;
  zfsArcUsedMb: number;
  zfsArcMaxMb: number;
  zfsPools: StorageLiveZfsPool[];
  btrfsMounts: StorageLiveBtrfsMount[];
  mdArrays: StorageLiveMdArray[];
  spareCandidates?: Array<{ path: string; name: string; size: string; model: string }>;
  fstrimTimer: {
    enabled: boolean;
    active: boolean;
  };
}

export const fetchLiveStorageOpsStatus = (token: string | null) =>
  apiJsonRequest<StorageLiveOpsStatus>('/api/storage-ops/status', token, {
    errorFallback: 'Live-Speicherstatus konnte nicht vom Host geladen werden.',
  });

export const runLiveStorageOpsAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; status: StorageLiveOpsStatus }>(
    '/api/storage-ops/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Speicher-Wartungsaktion fehlgeschlagen.',
    }
  );

// ==============================================================================
// v2.74.0 (Glacia Gulo): Storage Maintenance Timers, ISO-Lifecycle & Virt-Ops
// ==============================================================================
export interface StorageMaintenanceTimerItem {
  unit: string;
  label: string;
  schedule: string;
  category: string;
  builtin: boolean;
  installed: boolean;
  enabled: boolean;
  active: boolean;
  nextElapse: string | null;
}

export interface StorageMaintenanceTimersStatus {
  ok: boolean;
  checkedAt: string;
  timers: StorageMaintenanceTimerItem[];
}

export const fetchLiveStorageTimers = (token: string | null) =>
  apiJsonRequest<StorageMaintenanceTimersStatus>('/api/storage-ops/timers', token, {
    errorFallback: 'Wartungs-Timer konnten nicht vom Host geladen werden.',
  });

export const runLiveStorageTimerAction = (
  token: string | null,
  unit: string,
  mode: 'enable' | 'disable'
) =>
  apiJsonRequest<{ ok: boolean; message: string; status: StorageMaintenanceTimersStatus }>(
    '/api/storage-ops/timers/action',
    token,
    {
      method: 'POST',
      body: { unit, mode },
      errorFallback: 'Timer-Umschaltung fehlgeschlagen.',
    }
  );

export interface IsoLifecycleArtifact {
  dir: string;
  name: string;
  sizeMb: number;
  modifiedAt: string;
  hasSha256Sidecar: boolean;
  expectedSha256: string | null;
}

export interface IsoLifecycleStatus {
  ok: boolean;
  checkedAt: string;
  apiVersion: string;
  codename: string;
  freeSpaceGb: {
    varLib: number | null;
    tmp: number | null;
  };
  tools: Array<{ pkg: string; installed: boolean; version: string | null }>;
  allPrereqsReady: boolean;
  rootFs: { supported: boolean; fsType: string; source?: string };
  latestStableFailbackBe: string | null;
  failbackArmed: boolean;
  stagedManifest: {
    generatedAt?: string;
    arctisVersion?: string;
    codename?: string;
    runningKernel?: string;
    rootFsType?: string;
    rootUuid?: string | null;
    latestStableFailbackBe?: string | null;
    grubSlot42Armed?: boolean;
  } | null;
  staleWorkDirs: string[];
  staleWorkMb: number;
  artifacts: IsoLifecycleArtifact[];
}

export const fetchLiveIsoLifecycleStatus = (token: string | null) =>
  apiJsonRequest<IsoLifecycleStatus>('/api/iso-lifecycle/status', token, {
    errorFallback: 'ISO-Lifecycle-Status konnte nicht vom Host geladen werden.',
  });

export interface IsoBackgroundJobStatus {
  ok: boolean;
  running: boolean;
  kind: 'build_iso' | 'flash_usb' | null;
  target: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  exitCode: number | null;
  message: string;
  logLines: string[];
}

export const fetchLiveIsoJobStatus = (token: string | null) =>
  apiJsonRequest<IsoBackgroundJobStatus>('/api/iso-lifecycle/job-status', token, {
    errorFallback: 'ISO-Build-/USB-Job-Status konnte nicht geladen werden.',
  });

export const runLiveIsoLifecycleAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    verification?: {
      filename: string;
      computedSha256: string;
      expectedSha256: string | null;
      matched: boolean;
      sidecarCreated?: boolean;
    } | null;
    job?: IsoBackgroundJobStatus;
    status: IsoLifecycleStatus;
  }>('/api/iso-lifecycle/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'ISO-Lifecycle-Aktion fehlgeschlagen.',
  });

export interface VirtualizationServiceStatus {
  active: boolean;
  enabled: boolean;
  state: string;
}

export interface VirtualizationOpsStatus {
  ok: boolean;
  checkedAt: string;
  hasKvmDev: boolean;
  docker: {
    service: VirtualizationServiceStatus;
    runningCount: number;
    unhealthyCount: number;
    containers: Array<{
      name: string;
      image: string;
      state: string;
      statusText: string;
      unhealthy: boolean;
    }>;
    diskUsage: Array<{ type: string; size: string; reclaimable: string }>;
  };
  k3s: {
    service: VirtualizationServiceStatus;
    nodes: Array<{ name: string; status: string; roles: string; version: string }>;
    problemPods: Array<{
      namespace: string;
      name: string;
      ready: string;
      status: string;
      restarts: string;
    }>;
  };
  kvm: {
    service: VirtualizationServiceStatus;
    defaultNetActive: boolean | null;
    runningCount: number;
    vms: Array<{ id: number | null; name: string; state: string }>;
  };
}

export const fetchLiveVirtualizationOpsStatus = (token: string | null) =>
  apiJsonRequest<VirtualizationOpsStatus>('/api/virtualization-ops/status', token, {
    errorFallback: 'Virtualisierungs-Status konnte nicht vom Host geladen werden.',
  });

export const runLiveVirtualizationOpsAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; status: VirtualizationOpsStatus }>(
    '/api/virtualization-ops/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Virtualisierungs-Aktion fehlgeschlagen.',
    }
  );

// ==============================================================================
// v2.74.1 (Glacia Gulo): Pre-Flight History & Action Gate
// ==============================================================================
export interface PreFlightHistoryEntry {
  id: string;
  timestamp: string;
  kind: 'heal' | 'check';
  scope: string;
  fixId: string;
  appliedCount: number;
  summary: {
    total: number;
    ok: number;
    warn: number;
    crit: number;
    safeFixable: number;
  };
  message: string;
}

export const fetchLivePreFlightHistory = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; entries: PreFlightHistoryEntry[] }>(
    '/api/preflight/history',
    token,
    {
      errorFallback: 'Pre-Flight-Historie konnte nicht geladen werden.',
    }
  );

export const runLivePreFlightGate = (
  token: string | null,
  scope: PreFlightScope,
  autoHealSafe = true
) =>
  apiJsonRequest<{
    ok: boolean;
    ready: boolean;
    blocked: boolean;
    appliedFixes: Array<{ fixId: string; detail: string }>;
    report: PreFlightCheckReport;
  }>('/api/preflight/gate', token, {
    method: 'POST',
    body: { scope, autoHealSafe },
    errorFallback: 'Pre-Flight-Gate-Prüfung fehlgeschlagen.',
  });

// ==============================================================================
// v2.75.0 (Norda Fulmaro) BIG RELEASE: Bootloader/Kernel Audit, ISO-Drift,
// Live ZFS/Btrfs Datasets & SMART Health, Deep Docker/K3s/KVM Orchestration
// ==============================================================================
export interface BootloaderEntryItem {
  id: string;
  title: string;
  linux: string;
  initrd: string;
  optionsPreview: string;
  isDefault: boolean;
}

export interface BootloaderAuditStatus {
  ok: boolean;
  checkedAt: string;
  runningKernel: string;
  bootloader: 'systemd-boot' | 'grub' | 'unknown';
  defaultEntry: string | null;
  timeoutSec: number | null;
  espFreeMb: number | null;
  espUsedPct: number | null;
  efiBootCurrent: string | null;
  entries: BootloaderEntryItem[];
  kernels: Array<{ name: string; kind: 'kernel' | 'initramfs'; sizeMb: number; modifiedAt: string }>;
  mkinitcpioHooks: string[];
  mkinitcpioModules: string[];
  pendingUpdatesCount: number;
  criticalUpdatesCount: number;
  pendingPackages: Array<{ name: string; current: string; target: string; critical: boolean }>;
}

export const fetchLiveBootloaderAudit = (token: string | null) =>
  apiJsonRequest<BootloaderAuditStatus>('/api/boot-lifecycle/bootloader-audit', token, {
    errorFallback: 'Bootloader- & Kernel-Audit konnte nicht geladen werden.',
  });

export const runLiveBootloaderAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    blocked?: boolean;
    message: string;
    output?: string;
    audit?: BootloaderAuditStatus;
    bootStatus?: BootLifecycleStatus;
  }>('/api/boot-lifecycle/bootloader-action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Bootloader-Aktion fehlgeschlagen.',
  });

export interface IsoDriftAndUsbStatus {
  ok: boolean;
  checkedAt: string;
  hostVersion: string;
  hostKernel: string;
  zfsVersion: string | null;
  manifestVersion: string | null;
  manifestKernel: string | null;
  manifestGeneratedAt: string | null;
  drifted: boolean;
  reasons: string[];
  usbTargets: Array<{
    device: string;
    name: string;
    model: string;
    size: string;
    transport: string;
    mountedAt: string | null;
  }>;
}

export const fetchLiveIsoDriftAndUsb = (token: string | null) =>
  apiJsonRequest<IsoDriftAndUsbStatus>('/api/iso-lifecycle/drift', token, {
    errorFallback: 'ISO-Drift & USB-Ziele konnten nicht geprüft werden.',
  });

export interface LiveZfsDatasetRow {
  name: string;
  used: string;
  avail: string;
  refer: string;
  mountpoint: string;
  compression: string;
  quota: string;
  recordsize: string;
  atime: string;
}

export interface LiveZfsSnapshotRow {
  name: string;
  dataset: string;
  label: string;
  used: string;
  refer: string;
  creation: string;
}

export interface LiveBtrfsSubvolRow {
  mountpoint: string;
  id: number;
  gen: number;
  parentId: number;
  path: string;
}

export interface StorageDatasetsSnapshotData {
  ok: boolean;
  checkedAt: string;
  zfsAvailable: boolean;
  btrfsAvailable: boolean;
  zfsDatasets: LiveZfsDatasetRow[];
  zfsSnapshots: LiveZfsSnapshotRow[];
  btrfsSubvolumes: LiveBtrfsSubvolRow[];
}

export const fetchLiveStorageDatasets = (token: string | null) =>
  apiJsonRequest<StorageDatasetsSnapshotData>('/api/storage-ops/datasets', token, {
    errorFallback: 'Live-Datasets & Snapshots konnten nicht geladen werden.',
  });

export const runLiveStorageDatasetAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; data: StorageDatasetsSnapshotData }>(
    '/api/storage-ops/dataset-action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Dataset-/Snapshot-Aktion fehlgeschlagen.',
    }
  );

export interface StorageDiskHealthItem {
  name: string;
  device: string;
  model: string;
  serial: string;
  size: string;
  kind: 'NVMe' | 'SSD' | 'HDD';
  transport: string;
  smartPassed: boolean | null;
  tempC: number | null;
  powerOnHours: number | null;
  wearPct: number | null;
  reallocatedSectors: number | null;
}

export interface StorageDiskHealthStatus {
  ok: boolean;
  checkedAt: string;
  smartctlAvailable: boolean;
  disks: StorageDiskHealthItem[];
}

export const fetchLiveStorageDiskHealth = (token: string | null) =>
  apiJsonRequest<StorageDiskHealthStatus>('/api/storage-ops/disk-health', token, {
    errorFallback: 'SMART-Laufwerksstatus konnte nicht geladen werden.',
  });

export const runLiveStorageSmartSelfTest = (
  token: string | null,
  diskName: string,
  mode: 'short' | 'long' = 'short'
) =>
  apiJsonRequest<{ ok: boolean; message: string; health: StorageDiskHealthStatus }>(
    '/api/storage-ops/smart-selftest',
    token,
    {
      method: 'POST',
      body: { diskName, mode },
      errorFallback: 'SMART-Selbsttest konnte nicht gestartet werden.',
    }
  );

export interface VirtualizationDeepStatus {
  ok: boolean;
  checkedAt: string;
  containerStats: Array<{
    name: string;
    cpuPerc: string;
    memUsage: string;
    memPerc: string;
    netIo: string;
    blockIo: string;
  }>;
  composeProjects: Array<{
    name: string;
    status: string;
    configFiles: string;
  }>;
  k3sPods: Array<{
    namespace: string;
    name: string;
    phase: string;
    restarts: number;
    node: string;
    readyCount: number;
    totalContainers: number;
  }>;
  k3sDeployments?: Array<{
    namespace: string;
    name: string;
    replicas: number;
    readyReplicas: number;
    availableReplicas: number;
  }>;
  kvmDetails: Array<{
    name: string;
    state: string;
    vncDisplay: string | null;
    snapshots: string[];
  }>;
  gpuDevices: Array<{
    node: string;
    path: string;
    busy: boolean;
    holderPids: string[];
    holders?: PassthroughGpuConflict[];
  }>;
}

export const fetchLiveVirtualizationDeepStatus = (token: string | null) =>
  apiJsonRequest<VirtualizationDeepStatus>('/api/virtualization-ops/deep-status', token, {
    errorFallback: 'Detail-Telemetrie für Docker/K3s/KVM konnte nicht geladen werden.',
  });

export const runLiveVirtualizationDeepAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    logs?: string | null;
    deep?: VirtualizationDeepStatus;
  }>('/api/virtualization-ops/deep-action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Virtualisierungs-Detailaktion fehlgeschlagen.',
  });

// ==============================================================================
// v2.76.0 (Polusa Albatroso): Boot Watchdog, Pre-Flight Alerts & Host Auto-Filter
// ==============================================================================
export interface BootWatchdogStatus {
  ok: boolean;
  checkedAt: string;
  enabled: boolean;
  graceSec: number;
  checkWebUi: boolean;
  checkNetwork: boolean;
  checkStorage: boolean;
  autoRebootOnFail: boolean;
  lastRunAt: string | null;
  lastResult: string | null;
  unitInstalled: boolean;
  unitEnabled: boolean;
  recentLog: string[];
}

export const fetchLiveBootWatchdog = (token: string | null) =>
  apiJsonRequest<BootWatchdogStatus>('/api/boot-lifecycle/watchdog', token, {
    errorFallback: 'Post-Reboot Boot-Watchdog-Status konnte nicht geladen werden.',
  });

export const runLiveBootWatchdogAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; watchdog: BootWatchdogStatus }>(
    '/api/boot-lifecycle/watchdog',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Boot-Watchdog-Aktion fehlgeschlagen.',
    }
  );

export interface PreFlightAlertConfig {
  enabled: boolean;
  notifyOnWarn: boolean;
  notifyOnCrit: boolean;
  webhookUrl: string;
  emailRecipient: string;
  lastAlertAt: string | null;
  lastAlertStatus: string | null;
}

export const fetchLivePreFlightAlertConfig = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; config: PreFlightAlertConfig }>('/api/preflight/alert-config', token, {
    errorFallback: 'Pre-Flight-Alarmkonfiguration konnte nicht geladen werden.',
  });

export const saveLivePreFlightAlertConfig = (
  token: string | null,
  payload: Partial<PreFlightAlertConfig>
) =>
  apiJsonRequest<{ ok: boolean; message: string; config: PreFlightAlertConfig }>(
    '/api/preflight/alert-config',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Pre-Flight-Alarmkonfiguration konnte nicht gespeichert werden.',
    }
  );

export const triggerLivePreFlightAlertTest = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; message: string; config: PreFlightAlertConfig }>(
    '/api/preflight/alert-test',
    token,
    {
      method: 'POST',
      body: {},
      errorFallback: 'Pre-Flight-Testalarm fehlgeschlagen.',
    }
  );

export interface AutoFilterRecommendationItem {
  sectionId: string;
  label: string;
  detected: boolean;
  reason: string;
}

export interface AutoFilterRecommendationsResponse {
  ok: boolean;
  checkedAt: string;
  checks: AutoFilterRecommendationItem[];
  recommendedHide: string[];
}

export const fetchLiveAutoFilterRecommendations = (token: string | null) =>
  apiJsonRequest<AutoFilterRecommendationsResponse>('/api/ui/auto-filter-recommendations', token, {
    errorFallback: 'Host-Auto-Filter-Empfehlungen konnten nicht geladen werden.',
  });

// ==============================================================================
// v2.77.0 „Glacia Falko“:
// Live SSE Incident Timeline, Multi-NAS Fleet Hub, nftables/WireGuard Manager,
// Automated Backup Restore-Drills & Visual SMB/NFS/ACL Debugger
// ==============================================================================

export interface LiveIncidentEvent {
  id: string;
  timestamp: string;
  severity: 'info' | 'warn' | 'crit';
  source: string;
  title: string;
  detail: string;
  target: string;
  acknowledged: boolean;
  ephemeral?: boolean;
}

export interface LiveIncidentTimelineResponse {
  ok: boolean;
  checkedAt: string;
  hostname: string;
  apiVersion: string;
  codename: string;
  summary: {
    total: number;
    unacknowledged: number;
    crit: number;
    warn: number;
  };
  events: LiveIncidentEvent[];
  activeJob?: IsoBackgroundJobStatus | null;
}

export interface LiveStreamTick {
  ts: string;
  hostname: string;
  uptimeSec: number;
  cpuPct: number;
  memUsedPct: number;
  load1: number;
  activeJob?: IsoBackgroundJobStatus | null;
}

export const fetchLiveIncidentTimeline = (token: string | null) =>
  apiJsonRequest<LiveIncidentTimelineResponse>('/api/events/timeline', token, {
    errorFallback: 'Incident-Timeline konnte nicht geladen werden.',
  });

export const acknowledgeLiveIncidents = (
  token: string | null,
  payload: { id?: string; all?: boolean }
) =>
  apiJsonRequest<{ ok: boolean; updatedCount: number; message: string }>('/api/events/ack', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Incident-Bestätigung fehlgeschlagen.',
  });

export function subscribeLiveEventStream(
  token: string | null,
  handlers: {
    onSnapshot?: (snapshot: LiveIncidentTimelineResponse) => void;
    onTick?: (tick: LiveStreamTick) => void;
    onIncident?: (inc: LiveIncidentEvent) => void;
    onStateChange?: (connected: boolean) => void;
  }
): () => void {
  const controller = new AbortController();
  let stopped = false;

  const connect = async () => {
    try {
      const resp = await fetch('/api/events/stream', {
        method: 'GET',
        headers: authHeaders(token, { Accept: 'text/event-stream' }),
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!resp.ok || !resp.body) {
        handlers.onStateChange?.(false);
        return;
      }
      handlers.onStateChange?.(true);
      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = 'message';

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line) {
            currentEvent = 'message';
            continue;
          }
          if (line.startsWith(':')) continue;
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const rawJson = line.slice(5).trim();
            try {
              const parsed = JSON.parse(rawJson);
              if (currentEvent === 'snapshot') handlers.onSnapshot?.(parsed);
              else if (currentEvent === 'tick') handlers.onTick?.(parsed);
              else if (currentEvent === 'incident') handlers.onIncident?.(parsed);
            } catch {
              // Ignore malformed frames
            }
          }
        }
      }
      handlers.onStateChange?.(false);
    } catch {
      if (!stopped) handlers.onStateChange?.(false);
    }
  };

  void connect();
  return () => {
    stopped = true;
    controller.abort();
  };
}

export interface FleetNodeTelemetry {
  hostname: string;
  version: string;
  codename: string;
  uptimeSec: number | null;
  cpuPct: number | null;
  memUsedPct: number | null;
  poolCount: number;
  degradedPools: number;
  pools: Array<{ name: string; health: string; cap: string }>;
}

export interface FleetNodeRecord {
  id: string;
  name: string;
  baseUrl: string;
  role: 'primary' | 'member' | 'backup' | 'replica' | 'edge' | string;
  location: string;
  hasToken: boolean;
  isLocal?: boolean;
  lastCheckedAt: string | null;
  lastStatus: 'online' | 'degraded' | 'offline' | 'unknown';
  lastLatencyMs: number | null;
  lastTelemetry: FleetNodeTelemetry | null;
  lastError: string | null;
}

export interface FleetStatusResponse {
  ok: boolean;
  checkedAt: string;
  summary: {
    total: number;
    online: number;
    degraded: number;
    offline: number;
  };
  nodes: FleetNodeRecord[];
}

export const fetchLiveFleetStatus = (token: string | null) =>
  apiJsonRequest<FleetStatusResponse>('/api/fleet/status', token, {
    errorFallback: 'Flotten-Status konnte nicht geladen werden.',
  });

export const mutateLiveFleetNode = (
  token: string | null,
  payload: {
    action: 'add' | 'update' | 'delete' | 'probe' | 'probe_all';
    id?: string;
    name?: string;
    baseUrl?: string;
    role?: string;
    location?: string;
    token?: string;
  }
) =>
  apiJsonRequest<{ ok: boolean; message: string; status: FleetStatusResponse }>(
    '/api/fleet/nodes',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Flotten-Aktion fehlgeschlagen.',
    }
  );

export const probeLiveFleetAll = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; message: string; status: FleetStatusResponse }>(
    '/api/fleet/probe-all',
    token,
    {
      method: 'POST',
      body: {},
      errorFallback: 'Flotten-Prüfung fehlgeschlagen.',
    }
  );

export type FleetRemoteActionType =
  | 'probe_telemetry'
  | 'preflight_scan'
  | 'pacman_check'
  | 'zfs_scrub';

export interface FleetRemoteActionResponse {
  ok: boolean;
  nodeId: string;
  nodeName: string;
  action: FleetRemoteActionType;
  latencyMs: number | null;
  message: string;
  detail?: string;
  jobId?: string | null;
  status: FleetStatusResponse;
}

export const runLiveFleetNodeAction = (
  token: string | null,
  payload: { nodeId: string; action: FleetRemoteActionType; target?: string }
) =>
  apiJsonRequest<FleetRemoteActionResponse>('/api/fleet/node-action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Remote-Flottenaktion fehlgeschlagen.',
  });

export interface NftLiveRule {
  family: string;
  table: string;
  chain: string;
  handle: number;
  proto: string;
  dport: string;
  saddr: string;
  verdict: 'accept' | 'drop' | 'reject' | string;
  packets: number;
  bytes: number;
  comment: string;
  managedByArctis: boolean;
}

export interface WgLivePeer {
  name: string;
  publicKey: string;
  hasPsk: boolean;
  endpoint: string;
  allowedIps: string;
  latestHandshakeSec: number;
  rxBytes: number;
  txBytes: number;
  keepalive: number;
}

export interface WgLiveInterface {
  name: string;
  active: boolean;
  address: string;
  listenPort: number;
  publicKey: string;
  peers: WgLivePeer[];
}

export interface FirewallVpnLiveStatus {
  ok: boolean;
  checkedAt: string;
  nftAvailable: boolean;
  nftActive: boolean;
  nftRules: NftLiveRule[];
  wgAvailable: boolean;
  wgInterfaces: WgLiveInterface[];
}

export const fetchLiveFirewallVpnStatus = (token: string | null) =>
  apiJsonRequest<FirewallVpnLiveStatus>('/api/firewall-vpn/status', token, {
    errorFallback: 'Firewall- & WireGuard-Status konnte nicht geladen werden.',
  });

export const runLiveFirewallVpnAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    clientConfig?: string;
    peer?: { name: string; publicKey: string; allowedIps: string };
    status: FirewallVpnLiveStatus;
  }>('/api/firewall-vpn/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Firewall-/WireGuard-Aktion fehlgeschlagen.',
  });

export interface RestoreDrillRunRecord {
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

export interface RestoreDrillTargetRecord {
  id: string;
  label: string;
  sourcePath: string;
  enabled: boolean;
}

export interface RestoreDrillSourceCandidate {
  kind: 'zfs-snapshot' | 'zfs-dataset' | 'btrfs-snapshot' | string;
  label: string;
  sourcePath: string;
}

export interface RestoreDrillsStatusResponse {
  ok: boolean;
  checkedAt: string;
  schedule: {
    enabled: boolean;
    timerActive: boolean;
    cadence: 'daily' | 'weekly' | 'monthly' | string;
    maxSampleFiles: number;
    alertOnFailure: boolean;
    alertEmail: string;
  };
  targets: RestoreDrillTargetRecord[];
  discoveredSources: RestoreDrillSourceCandidate[];
  history: RestoreDrillRunRecord[];
  summary: {
    totalRuns: number;
    passCount: number;
    failCount: number;
    passRatePct: number | null;
    lastRunAt: string | null;
    lastStatus: 'PASS' | 'FAIL' | null;
  };
}

export const fetchLiveRestoreDrillsStatus = (token: string | null) =>
  apiJsonRequest<RestoreDrillsStatusResponse>('/api/restore-drills/status', token, {
    errorFallback: 'Restore-Drill-Status konnte nicht geladen werden.',
  });

export const runLiveRestoreDrillAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    result?: RestoreDrillRunRecord;
    status: RestoreDrillsStatusResponse;
  }>('/api/restore-drills/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Restore-Drill-Aktion fehlgeschlagen.',
  });

export interface ShareDebuggerStatusResponse {
  ok: boolean;
  checkedAt: string;
  services: {
    smbActive: boolean;
    nfsActive: boolean;
  };
  smbShares: Array<{
    name: string;
    path: string;
    validUsers: string;
    readOnly: boolean;
    writeList: string;
  }>;
  nfsExports: Array<{
    path: string;
    rules: string;
  }>;
  users: Array<{
    username: string;
    uid: number;
    hasSmbAccount: boolean;
  }>;
}

export interface ShareDebuggerStep {
  layer: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface ShareDebuggerFixSuggestion {
  id: string;
  label: string;
  action: string;
}

export interface ShareDebuggerDiagnoseResponse {
  ok: boolean;
  checkedAt: string;
  protocol: 'smb' | 'nfs';
  targetPath: string;
  username: string;
  clientIp: string;
  verdict: 'ALLOW' | 'PARTIAL' | 'BLOCKED';
  steps: ShareDebuggerStep[];
  aclPreview: string;
  fixes: ShareDebuggerFixSuggestion[];
}

export const fetchLiveShareDebuggerStatus = (token: string | null) =>
  apiJsonRequest<ShareDebuggerStatusResponse>('/api/share-debugger/status', token, {
    errorFallback: 'Freigabe-Debugger-Status konnte nicht geladen werden.',
  });

export const runLiveShareDebuggerDiagnose = (
  token: string | null,
  payload: { protocol: 'smb' | 'nfs'; targetPath: string; username?: string; clientIp?: string }
) =>
  apiJsonRequest<ShareDebuggerDiagnoseResponse>('/api/share-debugger/diagnose', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Freigabe-Diagnose fehlgeschlagen.',
  });

export const runLiveShareDebuggerFix = (
  token: string | null,
  payload: { action: string; targetPath?: string; username?: string }
) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/share-debugger/fix', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Freigabe-Reparatur fehlgeschlagen.',
  });

// ==============================================================================
// v2.78.0 „Polusa Sulo“: Job-Queue, PWA Web-Push, Aktive Flotte, I/O-Profiler,
// SMB/NFS-Clients, Drive-Bay LED-Ortung & 1-Klick-Stacks/Container-Backups
// ==============================================================================

export interface TrackedHostJob {
  id: string;
  type: string;
  title: string;
  target: string;
  status: 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress: number;
  startedAt: string;
  finishedAt: string | null;
  cancellable: boolean;
  error: string | null;
  logLines: string[];
}

export interface LiveJobQueueResponse {
  ok: boolean;
  checkedAt: string;
  runningCount: number;
  failedCount: number;
  jobs: TrackedHostJob[];
}

export const fetchLiveJobQueue = (token: string | null) =>
  apiJsonRequest<LiveJobQueueResponse>('/api/jobs/list', token, {
    errorFallback: 'Job-Queue konnte nicht geladen werden.',
  });

export const runLiveJobAction = (
  token: string | null,
  payload: { action: 'cancel' | 'clear_finished' | 'quick_job'; id?: string; kind?: string; poolName?: string }
) =>
  apiJsonRequest<{ ok: boolean; message: string; job?: TrackedHostJob }>('/api/jobs/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Job-Aktion fehlgeschlagen.',
  });

// ==============================================================================
// v2.91.0 „Polusa Emberizo“: Native SSE-Stream-Tickets, 1s Telemetrie & Job-Konsole
// ==============================================================================
export interface LiveStreamTicketResponse {
  ok: boolean;
  ticket: string;
  stream: 'system' | 'jobs' | 'any';
  ttlSec: number;
  expiresAt: string;
  streams: string[];
}

export interface LiveSystemTelemetryStreamEvent {
  collectedAt: string;
  current: LiveSystemMetricsPayload['current'];
  memoryUsedPct: number;
  loadAvg?: number[];
  uptimeSec?: number;
  activeJobs?: number;
  failedJobs?: number;
  history?: LiveSystemMetricsPayload['history'];
}

export interface LiveJobLogStreamEvent {
  jobId: string;
  seq: number;
  stream: 'stdout' | 'stderr';
  timestamp: string;
  line: string;
  progress: number;
}

export const requestLiveStreamTicket = (
  token: string | null,
  stream: 'system' | 'jobs' | 'any' = 'any'
) =>
  apiJsonRequest<LiveStreamTicketResponse>('/api/stream/ticket', token, {
    method: 'POST',
    body: { stream },
    errorFallback: 'Einmal-Stream-Ticket konnte nicht angefordert werden.',
  });

export function subscribeSystemTelemetryStream(
  token: string | null,
  handlers: {
    onReady?: (meta: { version: string; codename: string; intervalMs: number }) => void;
    onTelemetry?: (payload: LiveSystemTelemetryStreamEvent) => void;
    onStateChange?: (state: 'connecting' | 'live' | 'fallback' | 'offline') => void;
  }
): () => void {
  if (!token || typeof window === 'undefined' || typeof EventSource === 'undefined') {
    handlers.onStateChange?.('fallback');
    return () => {};
  }
  let stopped = false;
  let es: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let failures = 0;

  const cleanupEs = () => {
    if (es) {
      try {
        es.close();
      } catch {
        // ignore
      }
      es = null;
    }
  };

  const scheduleReconnect = () => {
    if (stopped) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      handlers.onStateChange?.('offline');
      return;
    }
    failures += 1;
    if (failures >= 3) {
      handlers.onStateChange?.('fallback');
    }
    const delayMs = Math.min(15000, 1500 * Math.pow(1.6, Math.min(failures, 5)));
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delayMs);
  };

  const connect = async () => {
    if (stopped) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      handlers.onStateChange?.('offline');
      return;
    }
    cleanupEs();
    handlers.onStateChange?.('connecting');
    try {
      const ticketRes = await requestLiveStreamTicket(token, 'system');
      if (stopped || !ticketRes?.ticket) return;
      const url = `/api/system/stream?ticket=${encodeURIComponent(ticketRes.ticket)}`;
      const source = new EventSource(url);
      es = source;
      source.addEventListener('ready', (ev) => {
        failures = 0;
        handlers.onStateChange?.('live');
        try {
          handlers.onReady?.(JSON.parse((ev as MessageEvent).data));
        } catch {
          // ignore
        }
      });
      source.addEventListener('telemetry', (ev) => {
        failures = 0;
        handlers.onStateChange?.('live');
        try {
          handlers.onTelemetry?.(JSON.parse((ev as MessageEvent).data));
        } catch {
          // ignore
        }
      });
      source.onerror = () => {
        cleanupEs();
        scheduleReconnect();
      };
    } catch {
      scheduleReconnect();
    }
  };

  const handleOnline = () => {
    if (stopped) return;
    failures = 0;
    void connect();
  };
  const handleOffline = () => {
    if (stopped) return;
    cleanupEs();
    handlers.onStateChange?.('offline');
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  void connect();

  return () => {
    stopped = true;
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    cleanupEs();
  };
}

export function subscribeJobQueueStream(
  token: string | null,
  handlers: {
    onSnapshot?: (snapshot: LiveJobQueueResponse) => void;
    onJobUpdate?: (job: TrackedHostJob) => void;
    onJobLog?: (entry: LiveJobLogStreamEvent) => void;
    onStateChange?: (state: 'connecting' | 'live' | 'fallback' | 'offline') => void;
  }
): () => void {
  if (!token || typeof window === 'undefined' || typeof EventSource === 'undefined') {
    handlers.onStateChange?.('fallback');
    return () => {};
  }
  let stopped = false;
  let es: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let failures = 0;

  const cleanupEs = () => {
    if (es) {
      try {
        es.close();
      } catch {
        // ignore
      }
      es = null;
    }
  };

  const scheduleReconnect = () => {
    if (stopped) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      handlers.onStateChange?.('offline');
      return;
    }
    failures += 1;
    if (failures >= 3) {
      handlers.onStateChange?.('fallback');
    }
    const delayMs = Math.min(15000, 1500 * Math.pow(1.6, Math.min(failures, 5)));
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delayMs);
  };

  const connect = async () => {
    if (stopped) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      handlers.onStateChange?.('offline');
      return;
    }
    cleanupEs();
    handlers.onStateChange?.('connecting');
    try {
      const ticketRes = await requestLiveStreamTicket(token, 'jobs');
      if (stopped || !ticketRes?.ticket) return;
      const url = `/api/jobs/stream?ticket=${encodeURIComponent(ticketRes.ticket)}`;
      const source = new EventSource(url);
      es = source;
      source.addEventListener('ready', () => {
        failures = 0;
        handlers.onStateChange?.('live');
      });
      source.addEventListener('snapshot', (ev) => {
        failures = 0;
        handlers.onStateChange?.('live');
        try {
          handlers.onSnapshot?.(JSON.parse((ev as MessageEvent).data));
        } catch {
          // ignore
        }
      });
      source.addEventListener('job_update', (ev) => {
        try {
          handlers.onJobUpdate?.(JSON.parse((ev as MessageEvent).data));
        } catch {
          // ignore
        }
      });
      source.addEventListener('job_log', (ev) => {
        try {
          handlers.onJobLog?.(JSON.parse((ev as MessageEvent).data));
        } catch {
          // ignore
        }
      });
      source.onerror = () => {
        cleanupEs();
        scheduleReconnect();
      };
    } catch {
      scheduleReconnect();
    }
  };

  const handleOnline = () => {
    if (stopped) return;
    failures = 0;
    void connect();
  };
  const handleOffline = () => {
    if (stopped) return;
    cleanupEs();
    handlers.onStateChange?.('offline');
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  void connect();

  return () => {
    stopped = true;
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    cleanupEs();
  };
}

export interface WebPushTriggers {
  poolDegraded: boolean;
  smartWarning: boolean;
  jobFailed: boolean;
  fleetOffline: boolean;
}

export interface WebPushSubscriptionSummary {
  id: string;
  deviceLabel: string;
  endpointHost: string;
  createdAt: string;
}

export interface LiveWebPushStatusResponse {
  ok: boolean;
  vapidPublicKey: string;
  subject: string;
  triggers: WebPushTriggers;
  lastDeliveryAt: string | null;
  lastDeliveryStatus: string | null;
  subscriptions: WebPushSubscriptionSummary[];
}

export const fetchLiveWebPushStatus = (token: string | null) =>
  apiJsonRequest<LiveWebPushStatusResponse>('/api/webpush/status', token, {
    errorFallback: 'Web-Push-Status konnte nicht geladen werden.',
  });

export const subscribeLiveWebPush = (
  token: string | null,
  subscription: PushSubscriptionJSON,
  deviceLabel: string
) =>
  apiJsonRequest<{ ok: boolean; message: string; status: LiveWebPushStatusResponse }>(
    '/api/webpush/subscribe',
    token,
    {
      method: 'POST',
      body: { subscription, deviceLabel },
      errorFallback: 'Push-Registrierung fehlgeschlagen.',
    }
  );

export const unsubscribeLiveWebPush = (token: string | null, id: string) =>
  apiJsonRequest<{ ok: boolean; message: string; status: LiveWebPushStatusResponse }>(
    '/api/webpush/unsubscribe',
    token,
    {
      method: 'POST',
      body: { id },
      errorFallback: 'Push-Gerät konnte nicht entfernt werden.',
    }
  );

export const updateLiveWebPushSettings = (token: string | null, triggers: WebPushTriggers) =>
  apiJsonRequest<{ ok: boolean; message: string; status: LiveWebPushStatusResponse }>(
    '/api/webpush/settings',
    token,
    {
      method: 'POST',
      body: { triggers },
      errorFallback: 'Web-Push-Auslöser konnten nicht gespeichert werden.',
    }
  );

export const sendLiveWebPushTest = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; sent: number; failed: number; message: string; status: LiveWebPushStatusResponse }>(
    '/api/webpush/test',
    token,
    {
      method: 'POST',
      body: {},
      errorFallback: 'Test-Push fehlgeschlagen.',
    }
  );

export interface FleetReplicationPlan {
  id: string;
  sourceDataset: string;
  targetNodeId: string;
  targetNodeName: string;
  targetHost: string;
  targetPool: string;
  sshUser: string;
  schedule: 'manual' | 'hourly' | 'daily' | 'weekly';
  compressed: boolean;
  lastSnapshot: string | null;
  lastRunAt: string | null;
  lastStatus: string;
  lastMessage: string;
}

export interface FleetReplicationStatusResponse {
  ok: boolean;
  zfsAvailable: boolean;
  sshAvailable: boolean;
  localDatasets: string[];
  plans: FleetReplicationPlan[];
}

export const runLiveFleetRemoteAction = (
  token: string | null,
  payload: {
    nodeId: string;
    remoteAction: 'update_check' | 'safe_rolling_update' | 'scrub_pool' | 'service_restart';
    poolName?: string;
    serviceName?: string;
  }
) =>
  apiJsonRequest<{ ok: boolean; message: string; job?: TrackedHostJob }>(
    '/api/fleet/remote-action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Remote-Flotten-Aktion fehlgeschlagen.',
    }
  );

export const fetchLiveFleetReplicationStatus = (token: string | null) =>
  apiJsonRequest<FleetReplicationStatusResponse>('/api/fleet/replication/status', token, {
    errorFallback: 'Flotten-Replikationsstatus konnte nicht geladen werden.',
  });

export const runLiveFleetReplicationAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; plans?: FleetReplicationPlan[]; job?: TrackedHostJob }>(
    '/api/fleet/replication/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Flotten-Replikationsaktion fehlgeschlagen.',
    }
  );

export interface ZfsArcStatsSummary {
  sizeBytes: number;
  targetBytes: number;
  maxBytes: number;
  minBytes: number;
  mfuBytes: number;
  mruBytes: number;
  hitRatioPct: number;
  l2SizeBytes: number;
  l2HitRatioPct: number;
}

export interface PoolIoRow {
  name: string;
  poolName: string;
  isPool: boolean;
  allocBytes: number;
  freeBytes: number;
  readOps: number;
  writeOps: number;
  readBytesPerSec: number;
  writeBytesPerSec: number;
}

export interface LiveStoragePerfResponse {
  ok: boolean;
  checkedAt: string;
  totalRamMb: number;
  recommendedMinArcMb: number;
  recommendedMaxArcMb: number;
  zfsAvailable: boolean;
  arc: ZfsArcStatsSummary | null;
  poolIo: PoolIoRow[];
}

export const fetchLiveStoragePerfStatus = (token: string | null) =>
  apiJsonRequest<LiveStoragePerfResponse>('/api/storage-perf/status', token, {
    errorFallback: 'Speicher-Performance-Daten konnten nicht geladen werden.',
  });

export const tuneLiveZfsArcMax = (token: string | null, arcMaxMb: number, persist = true) =>
  apiJsonRequest<{ ok: boolean; message: string; status: LiveStoragePerfResponse }>(
    '/api/storage-perf/arc-tune',
    token,
    {
      method: 'POST',
      body: { arcMaxMb, persist },
      errorFallback: 'ZFS-ARC-Tuning fehlgeschlagen.',
    }
  );

export interface LiveShareClientSession {
  id: string;
  protocol: string;
  username: string;
  group: string;
  clientIp: string;
  pid: number | null;
  share: string;
  encryption: string;
  connectedSince: string;
  canDisconnect: boolean;
}

export interface LiveShareOpenLock {
  path: string;
  sharePath: string;
  pid: number | null;
  accessMode: string;
  oplock: string;
}

export interface LiveShareClientsResponse {
  ok: boolean;
  checkedAt: string;
  smbAvailable: boolean;
  sessions: LiveShareClientSession[];
  locks: LiveShareOpenLock[];
}

export const fetchLiveShareClients = (token: string | null) =>
  apiJsonRequest<LiveShareClientsResponse>('/api/shares/live-clients', token, {
    errorFallback: 'Aktive Freigabe-Clients konnten nicht geladen werden.',
  });

export const disconnectLiveShareClient = (token: string | null, pid: number) =>
  apiJsonRequest<{ ok: boolean; message: string }>('/api/shares/live-clients/disconnect', token, {
    method: 'POST',
    body: { pid },
    errorFallback: 'Client-Sitzung konnte nicht getrennt werden.',
  });

export interface DriveBayDiskInfo {
  devicePath: string;
  model: string;
  serial: string;
  capacityGb: number;
  interfaceType: string;
  temperatureC: number;
  healthStatus: string;
  poolName: string | null;
  isBootDisk: boolean;
}

export interface DriveBaySlot {
  slot: number;
  serial: string | null;
  disk: DriveBayDiskInfo | null;
  ledLocateActive: boolean;
}

export interface LiveDriveBayTopologyResponse {
  ok: boolean;
  checkedAt: string;
  ledctlAvailable: boolean;
  enclosureCount: number;
  bayCount: number;
  chassisName: string;
  bays: DriveBaySlot[];
  unassignedDisks: DriveBayDiskInfo[];
}

export const fetchLiveDriveBayTopology = (token: string | null) =>
  apiJsonRequest<LiveDriveBayTopologyResponse>('/api/storage/drive-bays', token, {
    errorFallback: 'Drive-Bay-Topologie konnte nicht geladen werden.',
  });

export interface DriveBaySmartCheckResult {
  devicePath: string;
  checkedAt: string;
  smartctlAvailable: boolean;
  healthPassed: boolean | null;
  temperatureC: number | null;
  powerOnHours: number | null;
  reallocatedSectors: number | null;
  pendingSectors: number | null;
  nvmePercentUsed: number | null;
  shortTestStarted: boolean;
  summary: string;
}

export const runLiveDriveBayAction = (token: string | null, payload: Record<string, unknown>) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    topology: LiveDriveBayTopologyResponse;
    smartCheck?: DriveBaySmartCheckResult;
  }>(
    '/api/storage/drive-bays/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Drive-Bay-Aktion fehlgeschlagen.',
    }
  );

export interface CuratedStackTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  defaultPort: number;
  supportsHwAccel: boolean;
  image: string;
  needsDbSecret: boolean;
  portInUse: boolean;
}

export interface DeployedStackSummary {
  name: string;
  path: string;
  updatedAt: string;
}

export interface LiveDockerStacksCatalogResponse {
  ok: boolean;
  dockerAvailable: boolean;
  templates: CuratedStackTemplate[];
  deployedStacks: DeployedStackSummary[];
}

export interface ContainerBackupArchive {
  id: string;
  stackName: string;
  archiveName: string;
  sizeBytes: number;
  createdAt: string;
  paused: boolean;
}

export interface LiveContainerBackupsStatusResponse {
  ok: boolean;
  checkedAt: string;
  dockerAvailable: boolean;
  tarAvailable: boolean;
  stacks: DeployedStackSummary[];
  schedule: 'disabled' | 'daily' | 'weekly';
  retentionCount: number;
  pauseContainers: boolean;
  archives: ContainerBackupArchive[];
}

export const fetchLiveDockerStacksCatalog = (token: string | null) =>
  apiJsonRequest<LiveDockerStacksCatalogResponse>('/api/docker-stacks/catalog', token, {
    errorFallback: 'Stack-Katalog konnte nicht geladen werden.',
  });

export const deployLiveDockerStack = (
  token: string | null,
  payload: { templateId: string; stackName: string; port: number; zfsPool?: string; hwAccel?: boolean }
) =>
  apiJsonRequest<{ ok: boolean; stackName: string; port: number; message: string; job?: TrackedHostJob }>(
    '/api/docker-stacks/deploy',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Stack-Deployment fehlgeschlagen.',
    }
  );

export const fetchLiveDockerBackupsStatus = (token: string | null) =>
  apiJsonRequest<LiveContainerBackupsStatusResponse>('/api/docker-backups/status', token, {
    errorFallback: 'Container-Backup-Status konnte nicht geladen werden.',
  });

export const runLiveDockerBackupAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; job?: TrackedHostJob; status?: LiveContainerBackupsStatusResponse }>(
    '/api/docker-backups/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Container-Backup-Aktion fehlgeschlagen.',
    }
  );

// ============================================================================
// v2.79.0 "Norda Urio" — Security Defense, Config Bundles, Traffic, KVM & WoL
// ============================================================================

export interface Unified2faStatusResponse {
  ok: boolean;
  totpEnabled: boolean;
  requireTotpForWebUi: boolean;
  issuer: string;
  accountName: string;
  enrolledAt: string | null;
  hasPendingEnrollment: boolean;
  remainingRecoveryCodes: number;
  totalRecoveryCodes: number;
  passkeyCount: number;
  smartCardCount: number;
  requireHardware2faForWebUi: boolean;
  passkeys: Array<{
    id: string;
    label: string;
    username: string;
    createdAt: string;
    lastUsedAt: string | null;
  }>;
}

export interface TotpEnrollStartResponse {
  ok: boolean;
  secretFormatted: string;
  secretBase32: string;
  otpauthUri: string;
  issuer: string;
  accountName: string;
  expiresInSec: number;
  message: string;
}

export const fetchLiveUnified2faStatus = (token: string | null) =>
  apiJsonRequest<Unified2faStatusResponse>('/api/security/2fa/status', token, {
    errorFallback: '2FA-Status konnte nicht geladen werden.',
  });

export const startLiveTotpEnroll = (token: string | null) =>
  apiJsonRequest<TotpEnrollStartResponse>('/api/security/2fa/enroll', token, {
    method: 'POST',
    body: {},
    errorFallback: 'TOTP-Einrichtung konnte nicht gestartet werden.',
  });

export const verifyLiveTotpEnroll = (token: string | null, code: string) =>
  apiJsonRequest<{ ok: boolean; recoveryCodes: string[]; status: Unified2faStatusResponse; message: string }>(
    '/api/security/2fa/verify-enroll',
    token,
    {
      method: 'POST',
      body: { code },
      errorFallback: 'TOTP-Verifizierung fehlgeschlagen.',
    }
  );

export const disableLiveTotp2fa = (token: string | null, code: string) =>
  apiJsonRequest<{ ok: boolean; status: Unified2faStatusResponse; message: string }>(
    '/api/security/2fa/disable',
    token,
    {
      method: 'POST',
      body: { code },
      errorFallback: 'TOTP-2FA konnte nicht deaktiviert werden.',
    }
  );

export const regenerateLiveTotpRecoveryCodes = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; recoveryCodes: string[]; status: Unified2faStatusResponse; message: string }>(
    '/api/security/2fa/regenerate-recovery',
    token,
    {
      method: 'POST',
      body: {},
      errorFallback: 'Recovery-Codes konnten nicht neu erstellt werden.',
    }
  );

export const verifyLiveLoginTotp = (pending2faToken: string, code: string) =>
  apiJsonRequest<AuthSessionResult>('/api/auth/login/verify-totp', null, {
    method: 'POST',
    body: { pending2faToken, code },
    errorFallback: 'TOTP-Anmeldecode ungültig.',
  });

// --- Ransomware Canary Honeypot ---
export interface RansomwareCanaryTarget {
  id: string;
  path: string;
  armed: boolean;
  status: 'healthy' | 'triggered';
  files: Array<{ filename: string; path: string; sha256: string; sizeBytes: number }>;
  createdAt: string;
  lastCheckedAt: string;
}

export interface RansomwareCanaryIncident {
  id: string;
  detectedAt: string;
  targetPath: string;
  canaryFile: string;
  reason: string;
  isSimulation: boolean;
  status: 'active' | 'resolved' | 'simulated';
  snapshotCreated: string | null;
  actionsTaken: string[];
  resolvedAt: string | null;
}

export interface RansomwareCanaryStatusResponse {
  ok: boolean;
  enabled: boolean;
  autoLockSmb: boolean;
  autoZfsSnapshot: boolean;
  autoWebPush: boolean;
  smbLockedByGuard: boolean;
  smbServiceActive: boolean;
  activeWatchersCount: number;
  watchedTargets: RansomwareCanaryTarget[];
  incidents: RansomwareCanaryIncident[];
  lastVerifiedAt: string | null;
}

export const fetchLiveRansomwareCanaryStatus = (token: string | null) =>
  apiJsonRequest<RansomwareCanaryStatusResponse>('/api/security/ransomware/status', token, {
    errorFallback: 'Ransomware-Wächter-Status konnte nicht geladen werden.',
  });

export const runLiveRansomwareCanaryAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; message: string; status: RansomwareCanaryStatusResponse; incident?: RansomwareCanaryIncident }>(
    '/api/security/ransomware/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Ransomware-Wächter-Aktion fehlgeschlagen.',
    }
  );

// --- Encrypted Config Bundles, Diff & Rollback ---
export interface ConfigBundleRecord {
  id: string;
  label: string;
  hostname: string;
  apiVersion: string;
  createdAt: string;
  sizeBytes: number;
  sectionsCount: number;
  sectionsList: string[];
  plainSha256: string;
}

export interface ConfigBundleDiffSection {
  section: string;
  label: string;
  status: 'unchanged' | 'added' | 'removed' | 'modified';
  changedKeys: string[];
  summary: string;
}

export interface ConfigBundleDiffResponse {
  ok: boolean;
  bundleMeta: { hostname: string; apiVersion: string; codename?: string; createdAt: string };
  label: string;
  diffs: ConfigBundleDiffSection[];
  changedCount: number;
}

export const fetchLiveConfigBundlesStatus = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; bundles: ConfigBundleRecord[] }>('/api/config-bundles/status', token, {
    errorFallback: 'Config-Bundles konnten nicht geladen werden.',
  });

export const createLiveConfigBundle = (
  token: string | null,
  payload: { passphrase: string; label?: string }
) =>
  apiJsonRequest<{ ok: boolean; id: string; envelope?: Record<string, unknown>; bundles: ConfigBundleRecord[]; message: string }>(
    '/api/config-bundles/create',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Config-Bundle konnte nicht erstellt werden.',
    }
  );

export const diffLiveConfigBundle = (
  token: string | null,
  payload: { bundleId?: string; uploadedEnvelope?: Record<string, unknown>; passphrase: string }
) =>
  apiJsonRequest<ConfigBundleDiffResponse>('/api/config-bundles/diff', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Config-Diff fehlgeschlagen.',
  });

export const rollbackLiveConfigBundle = (
  token: string | null,
  payload: { bundleId?: string; uploadedEnvelope?: Record<string, unknown>; passphrase: string; selectedSections: string[] }
) =>
  apiJsonRequest<{ ok: boolean; appliedSections: string[]; preRollbackBundleId: string; bundles: ConfigBundleRecord[]; message: string }>(
    '/api/config-bundles/rollback',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Config-Rollback fehlgeschlagen.',
    }
  );

export const deleteLiveConfigBundle = (token: string | null, bundleId: string) =>
  apiJsonRequest<{ ok: boolean; bundles: ConfigBundleRecord[]; message: string }>(
    '/api/config-bundles/delete',
    token,
    {
      method: 'POST',
      body: { bundleId },
      errorFallback: 'Config-Bundle konnte nicht gelöscht werden.',
    }
  );

// --- Live Network Traffic Topology ---
export interface TrafficClientNode {
  clientIp: string;
  connections: number;
  bytesSent: number;
  bytesReceived: number;
  totalBytes: number;
  avgRttMs: number | null;
  protocols: string[];
  services: Array<{ port: number; name: string; count: number }>;
}

export interface TrafficPortSummary {
  port: number;
  service: string;
  connections: number;
  uniqueClients: number;
  bytesTotal: number;
}

export interface LiveTrafficTopologyResponse {
  ok: boolean;
  checkedAt: string;
  ssAvailable: boolean;
  totalConnections: number;
  uniqueClients: number;
  clients: TrafficClientNode[];
  portBreakdown: TrafficPortSummary[];
}

export const fetchLiveTrafficTopology = (token: string | null) =>
  apiJsonRequest<LiveTrafficTopologyResponse>('/api/network/traffic-topology', token, {
    errorFallback: 'Live-Traffic-Topologie konnte nicht geladen werden.',
  });

export const blockLiveTrafficClientIp = (token: string | null, ip: string, comment?: string) =>
  apiJsonRequest<{ ok: boolean; ip: string; message: string }>(
    '/api/network/traffic-topology/block-ip',
    token,
    {
      method: 'POST',
      body: { ip, comment },
      errorFallback: 'Client-IP konnte nicht gesperrt werden.',
    }
  );

// --- KVM Cloud-Init & VM Snapshot Backups ---
export interface KvmCloudInitTemplate {
  id: string;
  name: string;
  distro: string;
  defaultUser: string;
  imageUrlHint: string;
  packages: string[];
}

export interface KvmDeepVmRecord {
  name: string;
  state: string;
  vcpus: number;
  memoryMb: number;
  snapshots: string[];
}

export interface KvmCloudInitSeedRecord {
  id: string;
  templateId: string;
  distro: string;
  hostname: string;
  username: string;
  ipMode: 'dhcp' | 'static';
  staticIpCidr: string;
  isoPath: string;
  isoBuilt: boolean;
  createdAt: string;
}

export interface KvmVmBackupRecord {
  id: string;
  vmName: string;
  filePath: string;
  sizeBytes: number;
  createdAt: string;
}

export interface LiveKvmDeepStatusResponse {
  ok: boolean;
  virshAvailable: boolean;
  isoToolName: string | null;
  templates: KvmCloudInitTemplate[];
  vms: KvmDeepVmRecord[];
  schedule: 'daily' | 'weekly' | 'monthly' | 'manual';
  retentionCount: number;
  targetDir: string;
  cloudInitSeeds: KvmCloudInitSeedRecord[];
  backups: KvmVmBackupRecord[];
}

export const fetchLiveKvmDeepStatus = (token: string | null) =>
  apiJsonRequest<LiveKvmDeepStatusResponse>('/api/kvm/deep-status', token, {
    errorFallback: 'KVM-Status konnte nicht geladen werden.',
  });

export const createLiveKvmCloudInit = (
  token: string | null,
  payload: {
    templateId: string;
    hostname: string;
    username: string;
    sshPublicKey: string;
    ipMode: 'dhcp' | 'static';
    staticIpCidr?: string;
    gateway?: string;
  }
) =>
  apiJsonRequest<{ ok: boolean; seed: KvmCloudInitSeedRecord; status: LiveKvmDeepStatusResponse; message: string }>(
    '/api/kvm/cloud-init/create',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Cloud-Init-Seed konnte nicht erstellt werden.',
    }
  );

export const runLiveKvmSnapshotAction = (
  token: string | null,
  payload: { action: 'create' | 'revert' | 'delete'; vmName: string; snapshotName?: string }
) =>
  apiJsonRequest<{ ok: boolean; status: LiveKvmDeepStatusResponse; message: string }>(
    '/api/kvm/snapshots/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'KVM-Snapshot-Aktion fehlgeschlagen.',
    }
  );

export const runLiveKvmBackupAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; jobId?: string; status: LiveKvmDeepStatusResponse; message: string }>(
    '/api/kvm/backups/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'KVM-Backup-Aktion fehlgeschlagen.',
    }
  );

// --- Smart Energy Automation & WoL Orchestration ---
export interface EnergyWolProfile {
  id: string;
  name: string;
  mac: string;
  host: string;
  broadcastIp: string;
  checkPort: number;
  waitTimeoutSec: number;
  replicationPlanId: string;
  autoSleepAfterSync: boolean;
  updatedAt: string;
}

export interface EnergyIdlePolicy {
  enabled: boolean;
  idleMinutesThreshold: number;
  maxCpuLoad1m: number;
  requireZeroShareClients: boolean;
  requireZeroActiveJobs: boolean;
  suspendMode: 'mem' | 'freeze' | 'disk';
  quietHoursStart: string;
  quietHoursEnd: string;
}

export interface EnergyIdleEvaluation {
  canSuspend: boolean;
  cpuLoad1m: number;
  activeClients: number;
  runningJobs: number;
  uptimeMinutes: number;
  blockers: string[];
  checkedAt: string;
}

export interface LiveEnergyWolStatusResponse {
  ok: boolean;
  profiles: EnergyWolProfile[];
  idlePolicy: EnergyIdlePolicy;
  idleEvaluation: EnergyIdleEvaluation;
  replicationPlans: Array<{ id: string; label: string }>;
  lastOrchestrationRuns: Array<{
    id: string;
    profileName: string;
    host: string;
    status: string;
    finishedAt: string;
  }>;
}

export const fetchLiveEnergyWolStatus = (token: string | null) =>
  apiJsonRequest<LiveEnergyWolStatusResponse>('/api/energy-wol/status', token, {
    errorFallback: 'Smart-Energie- & WoL-Status konnte nicht geladen werden.',
  });

export interface UpsDryRunStep {
  id: string;
  step: number;
  title: string;
  status: 'ok' | 'warn' | 'error';
  durationEstimateSec: number;
  detail: string;
}

export interface UpsDryRunReport {
  executedAt: string;
  dryRunOnly: boolean;
  actuallyPoweredOff: boolean;
  overallReady: boolean;
  batteryThresholdPct: number;
  graceSeconds: number;
  estimatedTotalSeconds: number;
  steps: UpsDryRunStep[];
}

export const runLiveEnergyWolAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    jobId?: string;
    status: LiveEnergyWolStatusResponse;
    dryRunReport?: UpsDryRunReport;
    message: string;
  }>(
    '/api/energy-wol/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Energie-/WoL-Aktion fehlgeschlagen.',
    }
  );

// ============================================================================
// v2.80.0 "Klara Cigno" — Treemap/Duplicates, ZFS Crypt/TPM2, Systemd,
// Hardware/ECC Audit, File Share Links, User Quotas & Dashboard Layout
// ============================================================================

export interface StorageTreemapItem {
  name: string;
  path: string;
  type: 'dir' | 'file';
  sizeBytes: number;
  sharePct: number;
  modifiedAt: string;
}

export interface StorageTreemapResponse {
  ok: boolean;
  checkedAt: string;
  path: string;
  availableRoots: string[];
  totalBytes: number;
  fileCount: number;
  dirCount: number;
  truncated: boolean;
  items: StorageTreemapItem[];
}

export interface StorageDuplicateGroup {
  sha256: string;
  sizeBytes: number;
  reclaimableBytes: number;
  files: Array<{ path: string; modifiedAt: string }>;
}

export interface StorageDuplicatesResponse {
  ok: boolean;
  checkedAt: string;
  basePath: string;
  scannedFiles: number;
  duplicateGroupsCount: number;
  totalReclaimableBytes: number;
  groups: StorageDuplicateGroup[];
}

export const fetchLiveStorageTreemap = (token: string | null, dirPath?: string) =>
  apiJsonRequest<StorageTreemapResponse>(
    dirPath
      ? `/api/storage-analyze/treemap?path=${encodeURIComponent(dirPath)}`
      : '/api/storage-analyze/treemap',
    token,
    { errorFallback: 'Speicher-Treemap konnte nicht gescannt werden.' }
  );

export const scanLiveStorageDuplicates = (
  token: string | null,
  payload: { path: string; minSizeBytes?: number; maxFiles?: number }
) =>
  apiJsonRequest<StorageDuplicatesResponse>('/api/storage-analyze/duplicates', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Duplikat-Scan fehlgeschlagen.',
  });

export const cleanLiveStorageDuplicates = (
  token: string | null,
  payload: { files: string[]; mode: 'quarantine' | 'delete' }
) =>
  apiJsonRequest<{ ok: boolean; processedCount: number; freedBytes: number; mode: string; message: string }>(
    '/api/storage-analyze/duplicates/clean',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Duplikat-Bereinigung fehlgeschlagen.',
    }
  );

// --- ZFS Native Encryption & TPM2 ---
export interface ZfsCryptDatasetItem {
  name: string;
  encrypted: boolean;
  encryption: string;
  keystatus: string;
  keylocation: string;
  keyformat: string;
  mounted: boolean;
  mountpoint: string;
  used: string;
  tpm2Bound: boolean;
  tpm2Pcrs: string | null;
}

export interface ZfsCryptStatusResponse {
  ok: boolean;
  checkedAt: string;
  zfsAvailable: boolean;
  tpm2DevicePresent: boolean;
  cryptEnrollAvailable: boolean;
  clevisAvailable: boolean;
  datasets: ZfsCryptDatasetItem[];
}

export const fetchLiveZfsCryptStatus = (token: string | null) =>
  apiJsonRequest<ZfsCryptStatusResponse>('/api/zfs-crypt/status', token, {
    errorFallback: 'ZFS-Verschlüsselungsstatus konnte nicht geladen werden.',
  });

export const runLiveZfsCryptAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: ZfsCryptStatusResponse; message: string }>(
    '/api/zfs-crypt/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'ZFS-Verschlüsselungsaktion fehlgeschlagen.',
    }
  );

// --- Systemd Unit Manager & Boot-Time Analysis ---
export interface SystemdUnitRow {
  unit: string;
  type: 'service' | 'timer' | 'socket';
  load: string;
  active: string;
  sub: string;
  description: string;
  protected: boolean;
}

export interface SystemdBlameItem {
  unit: string;
  durationLabel: string;
  durationMs: number;
}

export interface SystemdManagerStatusResponse {
  ok: boolean;
  checkedAt: string;
  systemctlAvailable: boolean;
  summary: { total: number; active: number; failed: number; timers: number };
  bootSummary: {
    raw: string;
    firmwareMs: number;
    loaderMs: number;
    kernelMs: number;
    userspaceMs: number;
    totalMs: number;
  };
  blame: SystemdBlameItem[];
  units: SystemdUnitRow[];
}

export const fetchLiveSystemdStatus = (token: string | null) =>
  apiJsonRequest<SystemdManagerStatusResponse>('/api/systemd/status', token, {
    errorFallback: 'Systemd-Status konnte nicht geladen werden.',
  });

export const fetchLiveSystemdLogs = (token: string | null, unit: string, lines = 80) =>
  apiJsonRequest<{ ok: boolean; unit: string; lines: string[] }>(
    `/api/systemd/logs?unit=${encodeURIComponent(unit)}&lines=${lines}`,
    token,
    { errorFallback: 'Unit-Logs konnten nicht geladen werden.' }
  );

export const runLiveSystemdAction = (
  token: string | null,
  payload: { unit: string; action: 'start' | 'stop' | 'restart' | 'reload' | 'enable' | 'disable' }
) =>
  apiJsonRequest<{ ok: boolean; status: SystemdManagerStatusResponse; message: string }>(
    '/api/systemd/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Systemd-Aktion fehlgeschlagen.',
    }
  );

// --- ECC-RAM / PCIe AER / Kernel Error Audit & Diagnostic Bundle ---
export interface EdacControllerItem {
  id: string;
  name: string;
  sizeMb: number;
  correctedErrors: number;
  uncorrectedErrors: number;
}

export interface HardwareKernelEvent {
  category: 'ecc' | 'pcie-aer' | 'mce-thermal' | 'storage-io' | 'kernel';
  severity: 'warn' | 'crit';
  line: string;
}

export interface HardwareKernelAuditResponse {
  ok: boolean;
  checkedAt: string;
  hostname: string;
  kernelRelease: string;
  eccSupported: boolean;
  totalCorrectedEcc: number;
  totalUncorrectedEcc: number;
  edacControllers: EdacControllerItem[];
  counts: {
    eccLog: number;
    pcieAer: number;
    mceThermal: number;
    storageIo: number;
    totalErrors: number;
  };
  health: 'healthy' | 'warn' | 'crit';
  events: HardwareKernelEvent[];
}

export const fetchLiveHardwareAuditStatus = (token: string | null) =>
  apiJsonRequest<HardwareKernelAuditResponse>('/api/hardware-audit/status', token, {
    errorFallback: 'Hardware-/Kernel-Audit konnte nicht geladen werden.',
  });

export interface HardwareAuditSignedReport {
  reportId: string;
  generatedAt: string;
  version: string;
  codename: string;
  hostname: string;
  kernelRelease: string;
  health: 'healthy' | 'warn' | 'crit';
  eccSupported: boolean;
  totalCorrectedEcc: number;
  totalUncorrectedEcc: number;
  counts: HardwareKernelAuditResponse['counts'];
  edacControllers: EdacControllerItem[];
  reportText: string;
  sha256: string;
}

export const generateLiveDiagnosticBundle = (token: string | null, redactIps = true) =>
  apiJsonRequest<{ ok: boolean; filename: string; bundle: Record<string, unknown>; message: string }>(
    '/api/hardware-audit/bundle',
    token,
    {
      method: 'POST',
      body: { redactIps },
      errorFallback: 'Diagnose-Bundle konnte nicht erzeugt werden.',
    }
  );

export const generateLiveHardwareAuditReport = (token: string | null, redactIps = true) =>
  apiJsonRequest<{ ok: boolean; hardwareReport: HardwareAuditSignedReport; message: string }>(
    '/api/hardware-audit/bundle',
    token,
    {
      method: 'POST',
      body: { action: 'hardware_report', redactIps },
      errorFallback: 'Signierter Hardware-Auditbericht konnte nicht erzeugt werden.',
    }
  );

// --- Temporary & Password-Protected File Share Links ---
export interface FileShareLinkItem {
  id: string;
  token: string;
  filePath: string;
  fileName: string;
  sizeBytes: number;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  hasPassword: boolean;
  maxDownloads: number;
  downloadCount: number;
  active: boolean;
  expired: boolean;
  exhausted: boolean;
}

export const fetchLiveFileShareLinks = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; links: FileShareLinkItem[] }>('/api/file-shares/status', token, {
    errorFallback: 'Freigabelinks konnten nicht geladen werden.',
  });

export const createLiveFileShareLink = (
  token: string | null,
  payload: { filePath: string; expiresInHours: number; maxDownloads: number; password?: string }
) =>
  apiJsonRequest<{ ok: boolean; link: FileShareLinkItem; links: FileShareLinkItem[]; message: string }>(
    '/api/file-shares/create',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Freigabelink konnte nicht erstellt werden.',
    }
  );

export const revokeLiveFileShareLink = (token: string | null, id: string) =>
  apiJsonRequest<{ ok: boolean; links: FileShareLinkItem[]; message: string }>(
    '/api/file-shares/revoke',
    token,
    {
      method: 'POST',
      body: { id },
      errorFallback: 'Freigabelink konnte nicht widerrufen werden.',
    }
  );

// --- User Storage Quotas ---
export interface UserStorageQuotaRow {
  username: string;
  uid: number;
  dataset: string | null;
  usedGb: number;
  quotaGb: number;
  backend: 'zfs' | 'policy';
}

export interface UserStorageQuotasResponse {
  ok: boolean;
  checkedAt: string;
  zfsAvailable: boolean;
  datasets: string[];
  quotas: UserStorageQuotaRow[];
}

export const fetchLiveUserQuotasStatus = (token: string | null) =>
  apiJsonRequest<UserStorageQuotasResponse>('/api/user-quotas/status', token, {
    errorFallback: 'Benutzer-Quotas konnten nicht geladen werden.',
  });

export const setLiveUserQuota = (
  token: string | null,
  payload: { username: string; quotaGb: number; dataset?: string }
) =>
  apiJsonRequest<{ ok: boolean; status: UserStorageQuotasResponse; message: string }>(
    '/api/user-quotas/set',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Benutzer-Quota konnte nicht gespeichert werden.',
    }
  );

// --- Dashboard Widget Layout Persistence ---
export interface DashboardWidgetLayout {
  order: string[];
  hidden: string[];
  density: 'comfortable' | 'compact';
  updatedAt?: string;
}

export const fetchLiveDashboardLayout = (token: string | null) =>
  apiJsonRequest<{ ok: boolean; user: string; layout: DashboardWidgetLayout | null }>(
    '/api/ui/dashboard-layout',
    token,
    { errorFallback: 'Dashboard-Layout konnte nicht geladen werden.' }
  );

export const saveLiveDashboardLayout = (token: string | null, layout: DashboardWidgetLayout) =>
  apiJsonRequest<{ ok: boolean; user: string; layout: DashboardWidgetLayout }>(
    '/api/ui/dashboard-layout',
    token,
    {
      method: 'POST',
      body: layout,
      errorFallback: 'Dashboard-Layout konnte nicht gespeichert werden.',
    }
  );

// ==============================================================================
// v2.81.0 "Frosta Pluvio" Client APIs
// ==============================================================================

// --- Automation Rules & Systemd Timers ---
export interface AutomationRuleItem {
  id: string;
  name: string;
  enabled: boolean;
  triggerType: 'temp_high' | 'pool_usage_high' | 'ups_on_battery' | 'smart_error' | 'cpu_load_high';
  metricTarget: string;
  threshold: number;
  unit: string;
  actionType:
    | 'fan_boost_and_alert'
    | 'prune_snapshots_and_alert'
    | 'graceful_vm_docker_stop'
    | 'push_and_incident'
    | 'webhook_notify';
  actionSummary: string;
  cooldownMin: number;
  lastTriggeredAt: string | null;
  triggerCount: number;
}

export interface SystemdTimerItem {
  unit: string;
  activates: string;
  nextRun: string;
  lastRun: string;
  enabled: boolean;
  enabledState: string;
  protected: boolean;
}

export interface AutomationStatusResponse {
  ok: boolean;
  checkedAt: string;
  rules: AutomationRuleItem[];
  timers: SystemdTimerItem[];
}

export const fetchLiveEventAutomationStatus = (token: string | null) =>
  apiJsonRequest<AutomationStatusResponse>('/api/event-automation/status', token, {
    errorFallback: 'Automatisierungsregeln & Timer konnten nicht geladen werden.',
  });

export const runLiveEventAutomationAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: AutomationStatusResponse; message: string }>(
    '/api/event-automation/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Automatisierungsaktion fehlgeschlagen.',
    }
  );

// --- 1-Click HTTPS Reverse Proxy ---
export interface ReverseProxyRouteItem {
  id: string;
  label: string;
  domain: string;
  upstreamHost: string;
  upstreamPort: number;
  tlsMode: 'auto-acme' | 'internal-ca' | 'http-only';
  websockets: boolean;
  hsts: boolean;
  lanOnly: boolean;
  enabled: boolean;
  updatedAt: string;
}

export interface ReverseProxyUpstreamSuggestion {
  label: string;
  upstreamHost: string;
  upstreamPort: number;
}

export interface ReverseProxyStatusResponse {
  ok: boolean;
  checkedAt: string;
  engine: 'caddy' | 'nginx';
  caddyInstalled: boolean;
  caddyActive: boolean;
  nginxInstalled: boolean;
  nginxActive: boolean;
  configPath: string;
  routes: ReverseProxyRouteItem[];
  discoveredUpstreams: ReverseProxyUpstreamSuggestion[];
  configPreview: string;
}

export const fetchLiveReverseProxyStatus = (token: string | null) =>
  apiJsonRequest<ReverseProxyStatusResponse>('/api/reverse-proxy/status', token, {
    errorFallback: 'Reverse-Proxy-Status konnte nicht geladen werden.',
  });

export const runLiveReverseProxyAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: ReverseProxyStatusResponse; message: string }>(
    '/api/reverse-proxy/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Reverse-Proxy-Aktion fehlgeschlagen.',
    }
  );

// --- Guided Disk Replace & Resilver Wizard ---
export interface DiskReplaceMember {
  device: string;
  state: string;
  readErrors: number;
  writeErrors: number;
  cksumErrors: number;
}

export interface DiskReplacePool {
  name: string;
  health: string;
  topology: string;
  redundant: boolean;
  size: string;
  alloc: string;
  free: string;
  cap: string;
  resilverActive: boolean;
  resilverProgressPct: number;
  resilverSummary: string;
  members: DiskReplaceMember[];
}

export interface DiskReplaceSpareCandidate {
  path: string;
  model: string;
  serial: string;
  wwn: string;
  sizeBytes: number;
}

export interface DiskReplaceStatusResponse {
  ok: boolean;
  checkedAt: string;
  zfsAvailable: boolean;
  ledctlAvailable: boolean;
  pools: DiskReplacePool[];
  spareCandidates: DiskReplaceSpareCandidate[];
}

export const fetchLiveDiskReplaceStatus = (token: string | null) =>
  apiJsonRequest<DiskReplaceStatusResponse>('/api/disk-replace/status', token, {
    errorFallback: 'Laufwerkstausch-Status konnte nicht geladen werden.',
  });

export const runLiveDiskReplaceAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: DiskReplaceStatusResponse; message: string }>(
    '/api/disk-replace/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Laufwerkstausch-Aktion fehlgeschlagen.',
    }
  );

// --- LAN Diagnostics Toolkit (iperf3, mtr, dig, Port-Check, LAN-Scanner) ---
export interface NetDiagNeighbor {
  ip: string;
  mac: string;
  iface: string;
  state: string;
}

export interface NetDiagStatusResponse {
  ok: boolean;
  checkedAt: string;
  tools: {
    iperf3: boolean;
    mtr: boolean;
    dig: boolean;
    ping: boolean;
  };
  iperf3ServerRunning: boolean;
  iperf3ServerStartedAt: string | null;
  localInterfaces: Array<{ name: string; address: string; mac: string }>;
  neighbors: NetDiagNeighbor[];
}

export interface NetDiagMtrHop {
  hop: number;
  host: string;
  lossPct: number;
  sent: number;
  lastMs: number;
  avgMs: number;
  bestMs: number;
  worstMs: number;
}

export interface NetDiagRunResponse {
  ok: boolean;
  tool: string;
  target?: string;
  port?: number;
  open?: boolean;
  latencyMs?: number;
  recordType?: string;
  answers?: string[];
  hops?: NetDiagMtrHop[];
  sendMbps?: number;
  recvMbps?: number;
  retransmits?: number;
  running?: boolean;
  mac?: string;
  rawOutput?: string;
  message: string;
}

export const fetchLiveNetDiagStatus = (token: string | null) =>
  apiJsonRequest<NetDiagStatusResponse>('/api/net-diag/status', token, {
    errorFallback: 'LAN-Diagnose-Status konnte nicht geladen werden.',
  });

export const runLiveNetDiagTool = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<NetDiagRunResponse>('/api/net-diag/run', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Diagnose-Werkzeug fehlgeschlagen.',
  });

// ==============================================================================
// v2.82.0 "Glacia Mergo" — File Time Machine, Docker Guard, Backup 3-2-1, Tuning, Inbox
// ==============================================================================

export interface FileHubRootItem {
  dataset: string;
  mountpoint: string;
  kind: 'zfs' | 'dir';
}

export interface FileHubSnapshotItem {
  fullName: string;
  dataset: string;
  snapName: string;
  mountpoint: string;
  createdAt: string;
  usedBytes: number;
}

export interface FileHubRecycleItem {
  id: string;
  rootMount: string;
  recycleDirName: '#recycle' | '.recycle';
  name: string;
  isDir: boolean;
  sizeBytes: number;
  deletedAt: string;
}

export interface FileHubStatusResponse {
  ok: boolean;
  checkedAt: string;
  roots: FileHubRootItem[];
  snapshots: FileHubSnapshotItem[];
  recycleItems: FileHubRecycleItem[];
  tools: { zfs: boolean; rg: boolean; fd: boolean };
}

export interface FileHubSnapshotEntry {
  name: string;
  relPath: string;
  isDir: boolean;
  sizeBytes: number;
  mtime: string;
}

export interface FileHubSearchHit {
  relPath: string;
  name: string;
  matchType: 'filename' | 'content';
  lineNo: number;
  snippet: string;
  sizeBytes: number;
}

export interface FileHubActionResponse {
  ok: boolean;
  message: string;
  entries?: FileHubSnapshotEntry[];
  currentPath?: string;
  kind?: 'text' | 'binary';
  name?: string;
  sizeBytes?: number;
  mtime?: string;
  preview?: string;
  truncated?: boolean;
  restoredPath?: string;
  hits?: FileHubSearchHit[];
  status?: FileHubStatusResponse;
}

export const fetchLiveFileHubStatus = (token: string | null) =>
  apiJsonRequest<FileHubStatusResponse>('/api/file-hub/status', token, {
    errorFallback: 'Datei-Zeitmaschine & Papierkorb konnten nicht geladen werden.',
  });

export const runLiveFileHubAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<FileHubActionResponse>('/api/file-hub/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Datei-Hub-Aktion fehlgeschlagen.',
  });

// --- Docker Update Guard, Limits & Compose Editor ---
export interface DockerGuardContainerItem {
  id: string;
  name: string;
  image: string;
  state: string;
  statusText: string;
  cpuLimit: number;
  memLimitMb: number;
  localDigest: string;
  composeDir: string;
  updateStatus: 'unchecked' | 'up_to_date' | 'update_available' | 'check_failed';
  remoteDigest: string;
  checkedAt: string | null;
  rollbackImage: string | null;
  rollbackAt: string | null;
}

export interface DockerGuardStackItem {
  name: string;
  composeFile: string;
  hasEnv: boolean;
  updatedAt: string;
}

export interface DockerGuardStatusResponse {
  ok: boolean;
  checkedAt: string;
  dockerAvailable: boolean;
  lastRegistryCheckAt: string | null;
  containers: DockerGuardContainerItem[];
  stacks: DockerGuardStackItem[];
}

export const fetchLiveDockerGuardStatus = (token: string | null) =>
  apiJsonRequest<DockerGuardStatusResponse>('/api/docker-guard/status', token, {
    errorFallback: 'Docker-Update-Wächter konnte nicht geladen werden.',
  });

export const runLiveDockerGuardAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    status?: DockerGuardStatusResponse;
    stackName?: string;
    yaml?: string;
    envKeys?: string[];
  }>('/api/docker-guard/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Docker-Guard-Aktion fehlgeschlagen.',
  });

// --- Backup 3-2-1 Verify & Restore Drill ---
export interface BackupMatrixRow {
  dataset: string;
  mountpoint: string;
  copies: number;
  mediaTypes: number;
  hasLocalSnapshot: boolean;
  hasOffsite: boolean;
  compliant321: boolean;
  lastDrillAt: string | null;
  lastDrillOk: boolean | null;
  lastDrillSha256: string | null;
}

export interface BackupDrillRecord {
  id: string;
  dataset: string;
  mountpoint: string;
  snapshotUsed: string;
  sampleFile: string;
  bytesVerified: number;
  sha256: string;
  durationMs: number;
  passed: boolean;
  completedAt: string;
}

export interface BackupVerifyStatusResponse {
  ok: boolean;
  checkedAt: string;
  hostname: string;
  matrix: BackupMatrixRow[];
  drills: BackupDrillRecord[];
  tools: { restic: boolean; borg: boolean; zfs: boolean };
}

export interface EmergencyRecoveryCard {
  generatedAt: string;
  hostname: string;
  arctisVersion: string;
  codename: string;
  datasets: Array<{ dataset: string; mountpoint: string }>;
  recoverySteps: string[];
  note: string;
}

export const fetchLiveBackupVerifyStatus = (token: string | null) =>
  apiJsonRequest<BackupVerifyStatusResponse>('/api/backup-verify/status', token, {
    errorFallback: 'Backup-3-2-1-Status konnte nicht geladen werden.',
  });

export const runLiveBackupVerifyAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    message: string;
    status?: BackupVerifyStatusResponse;
    drill?: BackupDrillRecord;
    card?: EmergencyRecoveryCard;
  }>('/api/backup-verify/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Backup-Verifikation fehlgeschlagen.',
  });

// --- ZFS Dataset, Kernel/Sysctl & SMB Tuning ---
export interface ZfsTuningDatasetItem {
  name: string;
  recordsize: string;
  compression: string;
  atime: string;
  sync: string;
  dedup: string;
  quota: string;
  used: string;
  compressratio: string;
}

export interface SysctlProfileDef {
  id: string;
  label: string;
  description: string;
  params: Record<string, string>;
}

export interface SystemTuningStatusResponse {
  ok: boolean;
  checkedAt: string;
  datasets: ZfsTuningDatasetItem[];
  currentSysctl: Record<string, string>;
  customSysctlPresent: boolean;
  profiles: SysctlProfileDef[];
  sambaTuningPresent: boolean;
  sambaPreview: string;
}

export const fetchLiveSystemTuningStatus = (token: string | null) =>
  apiJsonRequest<SystemTuningStatusResponse>('/api/system-tuning/status', token, {
    errorFallback: 'System-Tuning-Status konnte nicht geladen werden.',
  });

export const runLiveSystemTuningAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: SystemTuningStatusResponse; message: string }>(
    '/api/system-tuning/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'System-Tuning fehlgeschlagen.',
    }
  );

// --- Unified Notification Inbox ---
export interface InboxNotificationItem {
  id: string;
  severity: 'info' | 'warn' | 'critical';
  category: string;
  title: string;
  detail: string;
  targetSection?: string;
  targetSubTab?: string;
  createdAt: string;
  acknowledged: boolean;
  acknowledgedAt?: string;
}

export interface InboxStatusResponse {
  ok: boolean;
  checkedAt: string;
  unreadCount: number;
  items: InboxNotificationItem[];
}

export const fetchLiveInboxStatus = (token: string | null) =>
  apiJsonRequest<InboxStatusResponse>('/api/inbox/status', token, {
    errorFallback: 'Benachrichtigungs-Postfach konnte nicht geladen werden.',
  });

export const runLiveInboxAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: InboxStatusResponse; message: string }>(
    '/api/inbox/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Postfach-Aktion fehlgeschlagen.',
    }
  );

// v2.92.0 ("Norda Berniklo") Alerting Rules & Webhook API
export type AlertWebhookFormat = 'generic' | 'discord' | 'slack';

export interface AlertRulesConfig {
  enabled: boolean;
  cpuWarnPct: number;
  ramWarnPct: number;
  nvmeWarnC: number;
  poolWarnPct: number;
  alertOnJobFailed: boolean;
  cooldownMinutes: number;
  channels: {
    webPush: boolean;
    webhookEnabled: boolean;
    webhookUrl: string;
    webhookFormat: AlertWebhookFormat;
  };
  updatedAt?: string | null;
}

export interface AlertRulesResponse {
  ok: boolean;
  rules: AlertRulesConfig;
  lastEvaluatedAt: string | null;
}

export interface AlertTestResponse {
  ok: boolean;
  incidentId: string | null;
  webPush?: { ok?: boolean; sent?: number; skipped?: boolean };
  webhook?: { attempted: boolean; delivered: boolean; statusCode: number | null; error: string | null };
  message: string;
}

export const fetchLiveAlertRules = (token: string | null) =>
  apiJsonRequest<AlertRulesResponse>('/api/alerts/rules', token, {
    errorFallback: 'Alerting-Regeln konnten nicht geladen werden.',
  });

export const saveLiveAlertRules = (token: string | null, rules: AlertRulesConfig) =>
  apiJsonRequest<{ ok: boolean; rules: AlertRulesConfig; message: string }>(
    '/api/alerts/rules',
    token,
    {
      method: 'POST',
      body: rules,
      errorFallback: 'Alerting-Regeln konnten nicht gespeichert werden.',
    }
  );

export const sendLiveAlertTest = (
  token: string | null,
  payload?: { title?: string; detail?: string }
) =>
  apiJsonRequest<AlertTestResponse>('/api/alerts/test', token, {
    method: 'POST',
    body: payload ?? {},
    errorFallback: 'Test-Alarm konnte nicht gesendet werden.',
  });

// =============================================================================
// v2.83.0 ("Norda Eidero") Typed Client APIs
// =============================================================================

// --- 1. Arch Upgrade Guard & ZFS-DKMS Check ---
export interface ArchGuardStatusResponse {
  ok: boolean;
  checkedAt: string;
  pacmanInstalled: boolean;
  runningKernel: string;
  installedKernelPkg: string;
  installedLtsPkg: string | null;
  zfsPkg: string;
  zfsVersion: string;
  dkmsEntries: string[];
  pendingUpdates: Array<{ name: string; current: string; next: string }>;
  kernelUpdatePending: boolean;
  zfsUpdatePending: boolean;
  rebootRequired: boolean;
  cacheSizeMb: number;
  orphanPackages: string[];
  hookInstalled: boolean;
  rootDataset: string | null;
  zfsRiskLevel: 'safe' | 'warn' | 'critical';
  zfsRiskReason: string;
  recentSnapshots: Array<{ name: string; creation: string; used: string }>;
}

export const fetchLiveArchGuardStatus = (token: string | null) =>
  apiJsonRequest<ArchGuardStatusResponse>('/api/arch-guard/status', token, {
    errorFallback: 'Arch-Upgrade-Wächter konnte nicht geladen werden.',
  });

export const runLiveArchGuardAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: ArchGuardStatusResponse; message: string }>(
    '/api/arch-guard/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Arch-Upgrade-Wächter-Aktion fehlgeschlagen.',
    }
  );

// --- 2. Long-Term Capacity Forecast, Energy Cost Compass & HTML Monthly Report ---
export interface CapacityEnergyStatusResponse {
  ok: boolean;
  checkedAt: string;
  hostname: string;
  pools: Array<{ name: string; totalGb: number; usedGb: number; freeGb: number; health: string }>;
  totalGb: number;
  usedGb: number;
  usedPercent: number;
  dailyGrowthGb: number;
  daysTo85: number | null;
  daysTo95: number | null;
  liveWatts: number;
  powerSource: string;
  avgWatts: number;
  monthlyKwh: number;
  annualKwh: number;
  monthlyEur: number;
  annualEur: number;
  tariff: {
    eurPerKwh: number;
    idleWatts: number;
    activeWatts: number;
    activeHoursPerDay: number;
  };
  samples: Array<{ ts: string; usedGb: number; totalGb: number; watts: number }>;
}

export const fetchLiveCapacityEnergyStatus = (token: string | null) =>
  apiJsonRequest<CapacityEnergyStatusResponse>('/api/capacity-energy/status', token, {
    errorFallback: 'Kapazitäts- & Stromkosten-Status konnte nicht geladen werden.',
  });

export const runLiveCapacityEnergyAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: CapacityEnergyStatusResponse;
    message: string;
    reportHtml?: string;
    filename?: string;
  }>('/api/capacity-energy/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Kapazitäts-/Energie-Aktion fehlgeschlagen.',
  });

// --- 3. SSH Key Manager, Fail2ban, SFTP Dropboxes & Remote Security Audit ---
export interface SshBastionStatusResponse {
  ok: boolean;
  checkedAt: string;
  authorizedKeysPath: string;
  sshKeys: Array<{
    index: number;
    type: string;
    comment: string;
    fingerprint: string;
    preview: string;
  }>;
  fail2banActive: boolean;
  jails: Array<{
    name: string;
    currentlyBanned: number;
    totalBanned: number;
    bannedIps: string[];
  }>;
  dropboxes: Array<{
    id: string;
    label: string;
    path: string;
    sftpUser: string;
    readOnly: boolean;
    createdAt: string;
    expiresAt: string;
    active: boolean;
  }>;
  sshd: {
    port: string;
    permitRootLogin: string;
    passwordAuthentication: string;
    pubkeyAuthentication: string;
  };
  hardeningDropinActive: boolean;
  auditScore: number;
  auditChecks: Array<{
    id: string;
    title: string;
    status: 'pass' | 'warn' | 'fail';
    detail: string;
  }>;
}

export const fetchLiveSshBastionStatus = (token: string | null) =>
  apiJsonRequest<SshBastionStatusResponse>('/api/ssh-bastion/status', token, {
    errorFallback: 'SSH-Bastion- & Audit-Status konnte nicht geladen werden.',
  });

export interface SshBastionAuditReport {
  reportId: string;
  generatedAt: string;
  hostname: string;
  version: string;
  codename: string;
  auditScore: number;
  keyCount: number;
  bannedCount: number;
  dropboxCount: number;
  hardeningDropinActive: boolean;
  passwordAuthEnabled: boolean;
  rootLogin: string;
  checksPassed: number;
  checksTotal: number;
  sha256Digest: string;
}

export const runLiveSshBastionAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: SshBastionStatusResponse;
    message: string;
    auditReport?: SshBastionAuditReport;
  }>(
    '/api/ssh-bastion/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'SSH-Bastion-Aktion fehlgeschlagen.',
    }
  );

// --- 4. 1-Click App-Stack Deployer ---
export interface AppStackTemplateItem {
  id: string;
  name: string;
  category: string;
  description: string;
  defaultPort: number;
  zfsRecordsize: string;
  supportsGpu: boolean;
  defaultSubdomain: string;
  images: string[];
}

export interface DeployedAppStackItem {
  id: string;
  name: string;
  port: number;
  subdomain: string;
  dataPath: string;
  zfsDataset: string | null;
  enableGpu: boolean;
  proxyRegistered: boolean;
  composeFile: string;
  deployedAt: string;
  running: boolean;
}

export interface AppStacksStatusResponse {
  ok: boolean;
  checkedAt: string;
  dockerAvailable: boolean;
  gpuDevices: string[];
  zfsPools: string[];
  catalog: AppStackTemplateItem[];
  deployed: DeployedAppStackItem[];
}

export const fetchLiveAppStacksStatus = (token: string | null) =>
  apiJsonRequest<AppStacksStatusResponse>('/api/app-stacks/status', token, {
    errorFallback: 'App-Stack-Katalog konnte nicht geladen werden.',
  });

export const runLiveAppStacksAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: AppStacksStatusResponse;
    message: string;
    previewYaml?: string;
  }>('/api/app-stacks/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'App-Stack-Aktion fehlgeschlagen.',
  });

// --- 5. Safe fio Storage Benchmark & Live ZFS ARC/L2ARC Analyzer ---
export interface StorageBenchRecord {
  id: string;
  completedAt: string;
  targetPath: string;
  sizeMb: number;
  engine: string;
  seqReadMb: number;
  seqWriteMb: number;
  rand4kReadIops: number;
  rand4kWriteIops: number;
  avgLatencyMs: number;
}

export interface StorageBenchStatusResponse {
  ok: boolean;
  checkedAt: string;
  fioInstalled: boolean;
  targets: Array<{ label: string; path: string }>;
  arc: {
    available: boolean;
    sizeGb: number;
    targetGb: number;
    maxGb: number;
    hitRatioPct: number;
    metadataHitPct: number;
    l2SizeGb: number;
    l2HitRatioPct: number;
    recommendations: string[];
  };
  history: StorageBenchRecord[];
}

export interface LanBottleneckNicItem {
  iface: string;
  operstate: string;
  speedMbps: number;
}

export interface LanBottleneckReport {
  checkedAt: string;
  nicLinks: LanBottleneckNicItem[];
  maxLinkMbps: number;
  theoreticalLanMbPerSec: number;
  iperf3Available: boolean;
  latestBenchMbPerSec: number;
  latestSeqReadMb: number;
  latestSeqWriteMb: number;
  bottleneck: 'network' | 'storage' | 'balanced';
  summary: string;
  recommendations: string[];
  targets: Array<{ label: string; linkMbps: number; netMbPerSec: number }>;
}

export const fetchLiveStorageBenchStatus = (token: string | null) =>
  apiJsonRequest<StorageBenchStatusResponse>('/api/storage-bench/status', token, {
    errorFallback: 'Storage-Benchmark & ARC-Analyse konnte nicht geladen werden.',
  });

export const runLiveStorageBenchAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: StorageBenchStatusResponse;
    result?: StorageBenchRecord;
    bottleneckReport?: LanBottleneckReport;
    message: string;
  }>('/api/storage-bench/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Storage-Benchmark fehlgeschlagen.',
  });

// =============================================================================
// v2.84.0 ("Polusa Skuo") CLIENT API HELPERS
// =============================================================================

// --- 1. Live I/O, Process & SMB File-Lock Detective ---
export interface IoDetectiveProcessItem {
  pid: number;
  user: string;
  cpuPct: number;
  memPct: number;
  comm: string;
  readMb: number;
  writeMb: number;
}

export interface IoDetectiveSmbSession {
  pid: number;
  user: string;
  group: string;
  machine: string;
  ip: string;
  protocol: string;
}

export interface IoDetectiveSmbLock {
  pid: number;
  denyMode: string;
  rw: string;
  sharePath: string;
  filePath: string;
}

export interface IoDetectiveDiskItem {
  name: string;
  size: string;
  model: string;
  tran: string;
}

export interface IoDetectiveStatusResponse {
  ok: boolean;
  checkedAt: string;
  topProcesses: IoDetectiveProcessItem[];
  smbSessions: IoDetectiveSmbSession[];
  smbLocks: IoDetectiveSmbLock[];
  disks: IoDetectiveDiskItem[];
}

export const fetchLiveIoDetectiveStatus = (token: string | null) =>
  apiJsonRequest<IoDetectiveStatusResponse>('/api/io-detective/status', token, {
    errorFallback: 'Live I/O- & SMB-Sperr-Status konnte nicht geladen werden.',
  });

export interface IoDetectiveReport {
  reportId: string;
  generatedAt: string;
  hostname: string;
  version: string;
  codename: string;
  smbSessionCount: number;
  smbLockCount: number;
  topProcessCount: number;
  diskCount: number;
  sha256Digest: string;
}

export const runLiveIoDetectiveAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: IoDetectiveStatusResponse;
    busyOutput?: string;
    ioReport?: IoDetectiveReport;
    message: string;
  }>('/api/io-detective/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'I/O-Detektiv-Aktion fehlgeschlagen.',
  });

// --- 2. Local LAN-DNS Manager & Reverse-Proxy Auto-Sync ---
export interface LanDnsRecordItem {
  id: string;
  hostname: string;
  ip: string;
  source: 'manual' | 'reverse-proxy' | string;
  comment: string;
  createdAt: string;
}

export interface LanDnsStatusResponse {
  ok: boolean;
  checkedAt: string;
  hostLanIp: string;
  dnsmasqInstalled: boolean;
  dnsmasqActive: boolean;
  configApplied: boolean;
  domainSuffix: string;
  upstreamDns: string;
  records: LanDnsRecordItem[];
}

export const fetchLiveLanDnsStatus = (token: string | null) =>
  apiJsonRequest<LanDnsStatusResponse>('/api/lan-dns/status', token, {
    errorFallback: 'LAN-DNS-Status konnte nicht geladen werden.',
  });

export const runLiveLanDnsAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LanDnsStatusResponse;
    message: string;
  }>('/api/lan-dns/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'LAN-DNS-Aktion fehlgeschlagen.',
  });

// --- 3. Network QoS & Bandwidth Limit (tc CAKE / TBF) ---
export interface NetworkQosInterfaceItem {
  name: string;
  state: string;
  qdisc: string;
  activeLimitMbps: number;
}

export interface NetworkQosSchedule {
  enabled: boolean;
  dayStart: string;
  dayEnd: string;
  dayLimitMbps: number;
  nightLimitMbps: number;
}

export interface NetworkQosStatusResponse {
  ok: boolean;
  checkedAt: string;
  tcInstalled: boolean;
  interfaces: NetworkQosInterfaceItem[];
  schedule: NetworkQosSchedule;
}

export const fetchLiveNetworkQosStatus = (token: string | null) =>
  apiJsonRequest<NetworkQosStatusResponse>('/api/network-qos/status', token, {
    errorFallback: 'Netzwerk-QoS-Status konnte nicht geladen werden.',
  });

export const runLiveNetworkQosAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: NetworkQosStatusResponse;
    message: string;
  }>('/api/network-qos/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Netzwerk-QoS-Aktion fehlgeschlagen.',
  });

// --- 4. Air-Gap USB Cold-Backup Vault & Safe Eject ---
export interface UsbColdDeviceItem {
  name: string;
  path: string;
  parentPath: string;
  label: string;
  uuid: string;
  size: string;
  fstype: string;
  mountpoint: string | null;
  model: string;
}

export interface UsbColdVaultJob {
  id: string;
  label: string;
  sourcePath: string;
  targetUuid: string;
  verifyChecksum: boolean;
  autoUnmount: boolean;
  luksEncrypted?: boolean;
  autoTriggerOnPlug?: boolean;
  retentionLabel?: string;
  createdAt: string;
  lastRunAt: string | null;
  lastStatus: string;
}

export interface UsbColdVaultRunHistory {
  id: string;
  jobLabel: string;
  sourcePath: string;
  deviceLabel: string;
  verifiedSample: string;
  unmounted: boolean;
  completedAt: string;
}

export interface UsbColdVaultReceiptSummary {
  receiptId: string;
  generatedAt: string;
  hostname: string;
  deviceCount: number;
  jobCount: number;
  verifiedRunsCount: number;
  latestReceiptHash: string;
  runs: UsbColdVaultRunHistory[];
}

export interface UsbColdVaultStatusResponse {
  ok: boolean;
  checkedAt: string;
  usbDevices: UsbColdDeviceItem[];
  jobs: UsbColdVaultJob[];
  history: UsbColdVaultRunHistory[];
}

export const fetchLiveUsbColdVaultStatus = (token: string | null) =>
  apiJsonRequest<UsbColdVaultStatusResponse>('/api/usb-cold-vault/status', token, {
    errorFallback: 'USB-Backup-Tresor-Status konnte nicht geladen werden.',
  });

export const runLiveUsbColdVaultAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: UsbColdVaultStatusResponse;
    receiptSummary?: UsbColdVaultReceiptSummary;
    message: string;
  }>('/api/usb-cold-vault/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'USB-Backup-Tresor-Aktion fehlgeschlagen.',
  });

// --- 5. Family & Team Onboarding Wizard ---
export interface UserOnboardingProfileItem {
  id: string;
  username: string;
  displayName: string;
  role: 'family' | 'team' | 'guest' | string;
  quotaGb: number;
  zfsDataset: string | null;
  shareName: string;
  createdAt: string;
  scripts: {
    winBat: string;
    macCmd: string;
    wgTemplate: string;
  };
}

export interface UserOnboardingStatusResponse {
  ok: boolean;
  checkedAt: string;
  lanIp: string;
  hostname: string;
  zfsPools: string[];
  profiles: UserOnboardingProfileItem[];
}

export const fetchLiveUserOnboardingStatus = (token: string | null) =>
  apiJsonRequest<UserOnboardingStatusResponse>('/api/user-onboarding/status', token, {
    errorFallback: 'Benutzer-Onboarding-Status konnte nicht geladen werden.',
  });

export const runLiveUserOnboardingAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    profile?: UserOnboardingProfileItem;
    status: UserOnboardingStatusResponse;
    message: string;
  }>('/api/user-onboarding/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Benutzer-Onboarding-Aktion fehlgeschlagen.',
  });

// =============================================================================
// v2.85.0 ("Glacia Kormorano") CLIENT API HELPERS
// =============================================================================

// --- 1. Docker & Database Backup Vault ---
export interface DockerVaultContainerItem {
  name: string;
  image: string;
  status: string;
  running: boolean;
  dbKind: 'postgres' | 'mariadb' | null;
}

export interface DockerVaultBackupItem {
  id: string;
  containerName: string;
  dbContainerName: string | null;
  dataPath: string | null;
  dbDumped: boolean;
  sizeMb: number;
  sha256: string;
  createdAt: string;
}

export interface DockerBackupVaultStatusResponse {
  ok: boolean;
  checkedAt: string;
  dockerAvailable: boolean;
  backupDir: string;
  containers: DockerVaultContainerItem[];
  backups: DockerVaultBackupItem[];
}

export const fetchLiveDockerBackupVaultStatus = (token: string | null) =>
  apiJsonRequest<DockerBackupVaultStatusResponse>('/api/docker-backup/status', token, {
    errorFallback: 'Docker-Backup-Tresor konnte nicht geladen werden.',
  });

export interface DockerBackupManifestSummary {
  manifestId: string;
  generatedAt: string;
  hostname: string;
  backupDir: string;
  dockerAvailable: boolean;
  backupCount: number;
  dbDumpedCount: number;
  totalSizeMb: number;
  sha256Digest: string;
  backups: DockerVaultBackupItem[];
}

export const runLiveDockerBackupVaultAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: DockerBackupVaultStatusResponse;
    manifestSummary?: DockerBackupManifestSummary;
    message: string;
  }>('/api/docker-backup/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Docker-Backup-Aktion fehlgeschlagen.',
  });

// --- 2. Local HTTPS Root-CA & Let's Encrypt ---
export interface LocalCaIssuedCertItem {
  id: string;
  primaryDomain: string;
  sans: string[];
  certPath: string;
  keyPath: string;
  issuedAt: string;
  expiresAt: string;
}

export interface LocalCaStatusResponse {
  ok: boolean;
  checkedAt: string;
  opensslInstalled: boolean;
  certbotInstalled: boolean;
  caInitialized: boolean;
  caCommonName: string;
  caCreatedAt: string | null;
  caFingerprint: string;
  caValidUntil: string;
  rootCaPem: string;
  issuedCerts: LocalCaIssuedCertItem[];
}

export interface LocalCaTrustGuide {
  generatedAt: string;
  caInitialized: boolean;
  caCommonName: string;
  caFingerprint: string;
  caValidUntil: string;
  certFileName: string;
  primaryExample: string;
  commands: {
    windowsPowerShell: string;
    macosTerminal: string;
    archLinux: string;
    debianUbuntu: string;
    iosAndroidHint: string;
  };
}

export const fetchLiveLocalCaStatus = (token: string | null) =>
  apiJsonRequest<LocalCaStatusResponse>('/api/local-ca/status', token, {
    errorFallback: 'Lokale HTTPS-CA konnte nicht geladen werden.',
  });

export const runLiveLocalCaAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LocalCaStatusResponse;
    trustGuide?: LocalCaTrustGuide;
    message: string;
  }>('/api/local-ca/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Zertifikats-Aktion fehlgeschlagen.',
  });

// --- 3. Incremental ZFS-Send/Recv Offsite Replication ---
export interface ZfsOffsiteDatasetItem {
  name: string;
  used: string;
  avail: string;
}

export interface ZfsOffsiteJobItem {
  id: string;
  label: string;
  sourceDataset: string;
  remoteUser: string;
  remoteHost: string;
  remotePort: number;
  remoteDataset: string;
  sshKeyPath: string;
  bandwidthLimitMbps: number;
  schedulePreset?: string;
  quietWindow?: string;
  compressionMode?: string;
  lastSnapshot: string | null;
  resumeTokenPresent: boolean;
  lastRunAt: string | null;
  lastStatus: string;
  createdAt: string;
}

export interface ZfsOffsiteHistoryItem {
  id: string;
  jobLabel: string;
  snapshot: string;
  mode: string;
  durationSec: number;
  completedAt: string;
}

export interface ZfsOffsiteStatusResponse {
  ok: boolean;
  checkedAt: string;
  zfsAvailable: boolean;
  datasets: ZfsOffsiteDatasetItem[];
  jobs: ZfsOffsiteJobItem[];
  history: ZfsOffsiteHistoryItem[];
}

export const fetchLiveZfsOffsiteStatus = (token: string | null) =>
  apiJsonRequest<ZfsOffsiteStatusResponse>('/api/zfs-offsite/status', token, {
    errorFallback: 'ZFS-Offsite-Replikation konnte nicht geladen werden.',
  });

export const runLiveZfsOffsiteAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: ZfsOffsiteStatusResponse;
    message: string;
  }>('/api/zfs-offsite/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'ZFS-Offsite-Aktion fehlgeschlagen.',
  });

// --- 4. Historical SMART & NVMe Wear Guard ---
export interface SmartWearDiskItem {
  name: string;
  devicePath: string;
  size: string;
  model: string;
  tran: string;
  tempC: number;
  wearPct: number;
  reallocated: number;
  pending: number;
  powerOnHours: number;
  passed: boolean;
  risk: 'niedrig' | 'mittel' | 'hoch' | string;
}

export interface SmartWearSampleItem {
  id: string;
  recordedAt: string;
  devicePath: string;
  tempC: number;
  wearPct: number;
  reallocated: number;
  pending: number;
  powerOnHours: number;
}

export interface SmartWearStatusResponse {
  ok: boolean;
  checkedAt: string;
  smartctlInstalled: boolean;
  disks: SmartWearDiskItem[];
  schedule: {
    enabled: boolean;
    shortCadence: string;
    longCadence: string;
  };
  samples: SmartWearSampleItem[];
}

export const fetchLiveSmartWearStatus = (token: string | null) =>
  apiJsonRequest<SmartWearStatusResponse>('/api/smart-wear/status', token, {
    errorFallback: 'SMART-Verschleiß-Wächter konnte nicht geladen werden.',
  });

export interface SmartWearHealthReport {
  reportId: string;
  generatedAt: string;
  hostname: string;
  version: string;
  codename: string;
  smartctlInstalled: boolean;
  diskCount: number;
  maxTempC: number;
  maxWearPct: number;
  highRiskCount: number;
  warnRiskCount: number;
  sha256Digest: string;
  disks: Array<{
    name: string;
    devicePath: string;
    size: string;
    model: string;
    tran: string;
    passed: boolean;
    tempC: number;
    wearPct: number;
    reallocated: number;
    pending: number;
    powerOnHours: number;
    risk: string;
  }>;
}

export const runLiveSmartWearAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: SmartWearStatusResponse;
    message: string;
    healthReport?: SmartWearHealthReport;
  }>('/api/smart-wear/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'SMART-Aktion fehlgeschlagen.',
  });

// --- 5. Live WebGUI Updater with Rollback ---
export interface WebuiRollbackItem {
  id: string;
  sizeMb: number;
  createdAt: string;
}

export interface WebuiUpdaterStatusResponse {
  ok: boolean;
  checkedAt: string;
  activeVersion: string;
  activeCodename: string;
  distDir: string;
  distPresent: boolean;
  indexSha256: string;
  lastModified: string | null;
  rollbacks: WebuiRollbackItem[];
}

export const fetchLiveWebuiUpdaterStatus = (token: string | null) =>
  apiJsonRequest<WebuiUpdaterStatusResponse>('/api/webui-updater/status', token, {
    errorFallback: 'WebGUI-Updater-Status konnte nicht geladen werden.',
  });

export interface WebuiIntegrityReport {
  checkId: string;
  checkedAt: string;
  hostname: string;
  activeVersion: string;
  activeCodename: string;
  distPresent: boolean;
  indexSha256: string;
  rollbackCount: number;
  sha256Digest: string;
}

export const runLiveWebuiUpdaterAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: WebuiUpdaterStatusResponse;
    integrityReport?: WebuiIntegrityReport;
    message: string;
  }>('/api/webui-updater/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'WebGUI-Update fehlgeschlagen.',
  });

export interface DetectedHardwareDevice {
  pciSlot: string;
  deviceClass: string;
  name: string;
  category: 'chipset' | 'gpu';
  family: string;
  activeDriver: string | null;
}

export interface LiveHardwareDriverPackStatus {
  id: string;
  category: 'chipset' | 'gpu';
  vendor: 'Intel' | 'AMD' | 'NVIDIA';
  title: string;
  archPackages: string[];
  installedPackages: string[];
  missingPackages: string[];
  kernelModules: string[];
  loadedModules: string[];
  hardwareDetected: boolean;
  ready: boolean;
}

export interface HardwareDriversStatusResponse {
  ok: boolean;
  checkedAt: string;
  pacmanAvailable: boolean;
  modprobeConfPresent: boolean;
  modulesLoadConfPresent: boolean;
  detectedDevices: DetectedHardwareDevice[];
  packs: LiveHardwareDriverPackStatus[];
}

export const fetchLiveHardwareDriversStatus = (token: string | null) =>
  apiJsonRequest<HardwareDriversStatusResponse>('/api/hardware-drivers/status', token, {
    errorFallback: 'Hardware-Treiber-Status konnte nicht geladen werden.',
  });

export const runLiveHardwareDriversAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: HardwareDriversStatusResponse;
    message: string;
  }>('/api/hardware-drivers/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Treiber-Aktion fehlgeschlagen.',
  });

// ============================================================================
// System Config Persistence API (/api/system/config)
// ============================================================================
export const fetchLiveSystemConfig = (token: string | null) =>
  apiJsonRequest<{ exists: boolean; config: Record<string, unknown> | null }>(
    '/api/system/config',
    token,
    { errorFallback: 'Systemkonfiguration konnte nicht geladen werden.' }
  );

export const saveLiveSystemConfig = (
  token: string | null,
  config: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; savedAt: string }>('/api/system/config', token, {
    method: 'PUT',
    body: config,
    errorFallback: 'Systemkonfiguration konnte nicht gespeichert werden.',
  });

// ============================================================================
// v2.86.0 "Norda Kolimbo" — 5 Live Arch-Host Engines
// ============================================================================

// --- 1. Live hwmon PWM Fan Curves & Emergency Full Speed ---
export interface PwmFanChannelItem {
  id: string;
  hwmonId: string;
  pwmId: string;
  chipName: string;
  pwmRaw: number;
  pwmPct: number;
  enableMode: number;
  rpm: number | null;
}

export interface PwmTempSensorItem {
  id: string;
  chipName: string;
  label: string;
  kind: 'disk' | 'cpu' | 'board' | string;
  tempC: number;
}

export interface PwmFansConfig {
  profile: 'silent' | 'balanced' | 'cool' | 'custom' | string;
  sensorSource: 'hdd_max' | 'cpu_max' | 'all_max' | string;
  minTempC: number;
  maxTempC: number;
  minPwmPct: number;
  maxPwmPct: number;
  emergencyTempC: number;
  updatedAt: string | null;
}

export interface PwmFansStatusResponse {
  ok: boolean;
  checkedAt: string;
  hwmonAvailable: boolean;
  config: PwmFansConfig;
  maxDiskTempC: number | null;
  maxCpuTempC: number | null;
  activeTempC: number | null;
  recommendedPwmPct: number;
  emergencyActive: boolean;
  pwms: PwmFanChannelItem[];
  sensors: PwmTempSensorItem[];
}

export const fetchLivePwmFansStatus = (token: string | null) =>
  apiJsonRequest<PwmFansStatusResponse>('/api/pwm-fans/status', token, {
    errorFallback: 'PWM-Lüfterstatus konnte nicht geladen werden.',
  });

export const runLivePwmFansAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: PwmFansStatusResponse; message: string }>(
    '/api/pwm-fans/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'PWM-Lüfteraktion fehlgeschlagen.',
    }
  );

// --- 2. Live Folder Treemap & SHA-256 Duplicate Finder ---
export interface SpaceTreemapFolderItem {
  path: string;
  name: string;
  sizeBytes: number;
  sharePct: number;
}

export interface SpaceLargestFileItem {
  path: string;
  sizeBytes: number;
  mtime: string;
}

export interface SpaceDuplicateGroupItem {
  sha256: string;
  sizeBytes: number;
  reclaimableBytes: number;
  files: Array<{ path: string; mtime: string }>;
}

export interface SpaceDedupeStatusResponse {
  ok: boolean;
  checkedAt: string;
  lastScan: {
    rootPath: string;
    scannedAt: string;
    scannedFiles: number;
    totalBytes: number;
    reclaimableBytes: number;
    topFolders: SpaceTreemapFolderItem[];
    largestFiles: SpaceLargestFileItem[];
    duplicateGroups: SpaceDuplicateGroupItem[];
  } | null;
}

export const fetchLiveSpaceDedupeStatus = (token: string | null) =>
  apiJsonRequest<SpaceDedupeStatusResponse>('/api/space-dedupe/status', token, {
    errorFallback: 'Speicher- & Duplikate-Status konnte nicht geladen werden.',
  });

export const runLiveSpaceDedupeAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: SpaceDedupeStatusResponse; message: string }>(
    '/api/space-dedupe/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Speicher- & Duplikate-Aktion fehlgeschlagen.',
    }
  );

// --- 3. Live Systemd Services Manager & Journald Search ---
export interface SystemdLiveUnitItem {
  unit: string;
  load: string;
  active: string;
  sub: string;
  description: string;
  critical: boolean;
}

export interface JournaldLiveLogItem {
  timestamp: string;
  unit: string;
  priority: number;
  message: string;
}

export interface SystemdJournalStatusResponse {
  ok: boolean;
  checkedAt: string;
  systemctlAvailable: boolean;
  journalctlAvailable: boolean;
  failedCount: number;
  activeCount: number;
  units: SystemdLiveUnitItem[];
  logs: JournaldLiveLogItem[];
}

export const fetchLiveSystemdJournalStatus = (
  token: string | null,
  params?: { unit?: string; priority?: string; search?: string; lines?: number }
) => {
  const qs = new URLSearchParams();
  if (params?.unit) qs.set('unit', params.unit);
  if (params?.priority) qs.set('priority', params.priority);
  if (params?.search) qs.set('search', params.search);
  if (params?.lines) qs.set('lines', String(params.lines));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiJsonRequest<SystemdJournalStatusResponse>(
    `/api/systemd-journal/status${suffix}`,
    token,
    { errorFallback: 'Systemd- & Journald-Status konnte nicht geladen werden.' }
  );
};

export const runLiveSystemdJournalAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: SystemdJournalStatusResponse; message: string }>(
    '/api/systemd-journal/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Systemd-Aktion fehlgeschlagen.',
    }
  );

// --- 4. Live HDD Spindown (hdparm), RTC Night Sleep & UPS Self-Test ---
export interface SpindownDiskItem {
  name: string;
  devicePath: string;
  size: string;
  model: string;
  rotational: boolean;
  tran: string;
  powerState: string;
  configuredMinutes: number;
}

export interface UpsLiveTelemetryItem {
  name: string;
  model: string;
  status: string;
  batteryChargePct: number;
  batteryRuntimeSec: number;
  loadPct: number;
  inputVoltage: number;
}

export interface PowerSpindownStatusResponse {
  ok: boolean;
  checkedAt: string;
  tools: {
    hdparm: boolean;
    rtcwake: boolean;
    upsc: boolean;
    upscmd: boolean;
  };
  disks: SpindownDiskItem[];
  rtcAlarmIso: string | null;
  rtcSchedule: {
    enabled: boolean;
    sleepTime: string;
    wakeTime: string;
    mode: string;
    nextWakeIso: string | null;
  };
  ups: UpsLiveTelemetryItem | null;
  lastUpsTestAt: string | null;
  lastUpsTestCommand: string | null;
}

export const fetchLivePowerSpindownStatus = (token: string | null) =>
  apiJsonRequest<PowerSpindownStatusResponse>('/api/power-spindown/status', token, {
    errorFallback: 'Spindown- & RTC-Status konnte nicht geladen werden.',
  });

export const runLivePowerSpindownAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: PowerSpindownStatusResponse; message: string }>(
    '/api/power-spindown/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Energie-/Spindown-Aktion fehlgeschlagen.',
    }
  );

// --- 5. Live KVM VM Snapshot Backup & qcow2 Export Vault ---
export interface KvmLiveDomainItem {
  name: string;
  state: string;
  disks: string[];
  snapshots: string[];
}

export interface KvmBackupRecordItem {
  id: string;
  domain: string;
  sourceDisk: string;
  qcow2Path: string;
  xmlPath: string;
  sizeMb: number;
  sha256: string;
  fsFrozen: boolean;
  createdAt: string;
}

export interface KvmBackupVaultStatusResponse {
  ok: boolean;
  checkedAt: string;
  virshAvailable: boolean;
  qemuImgAvailable: boolean;
  backupDir: string;
  domains: KvmLiveDomainItem[];
  backups: KvmBackupRecordItem[];
}

export const fetchLiveKvmBackupVaultStatus = (token: string | null) =>
  apiJsonRequest<KvmBackupVaultStatusResponse>('/api/kvm-backup-vault/status', token, {
    errorFallback: 'KVM-Backup-Tresor konnte nicht geladen werden.',
  });

export const runLiveKvmBackupVaultAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: KvmBackupVaultStatusResponse; message: string }>(
    '/api/kvm-backup-vault/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'KVM-Backup-Aktion fehlgeschlagen.',
    }
  );

// ============================================================================
// v2.87.0 "Polusa Alko" — 5 Live Arch-Host Engines
// ============================================================================

// --- 1. Live Web File Manager (/srv, /mnt, /data inkl. Upload & ZIP/TAR) ---
export interface WebFmEntryItem {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  mtime: string;
  ext: string;
  isArchive: boolean;
}

export interface WebFmStatusResponse {
  ok: boolean;
  checkedAt: string;
  currentPath: string;
  parentPath: string | null;
  roots: string[];
  tools: { tar: boolean; unzip: boolean };
  entries: WebFmEntryItem[];
}

export interface WebFmPreviewPayload {
  path: string;
  name: string;
  sizeBytes: number;
  truncated: boolean;
  text: string;
}

export const fetchLiveWebFileManagerStatus = (token: string | null, dirPath?: string) => {
  const qs = dirPath ? `?path=${encodeURIComponent(dirPath)}` : '';
  return apiJsonRequest<WebFmStatusResponse>(`/api/web-file-manager/status${qs}`, token, {
    errorFallback: 'Web-Dateimanager konnte nicht geladen werden.',
  });
};

export const runLiveWebFileManagerAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: WebFmStatusResponse;
    preview?: WebFmPreviewPayload;
    message: string;
  }>('/api/web-file-manager/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Web-Dateimanager-Aktion fehlgeschlagen.',
  });

// --- 2. Live SMB & NFS Sessions Monitor + 1-Click Kick ---
export interface LiveSmbSessionItem {
  pid: number;
  username: string;
  group: string;
  machine: string;
  ip: string;
  protocol: string;
  encryption: string;
}

export interface LiveSmbOpenFileItem {
  pid: number;
  sharePath: string;
  fileName: string;
  accessMode: string;
}

export interface LiveNfsClientItem {
  host: string;
  exportPath: string;
}

export interface LiveShareSessionsStatusResponse {
  ok: boolean;
  checkedAt: string;
  tools: {
    smbstatus: boolean;
    smbcontrol: boolean;
    showmount: boolean;
    exportfs: boolean;
  };
  smbSessions: LiveSmbSessionItem[];
  openFiles: LiveSmbOpenFileItem[];
  nfsClients: LiveNfsClientItem[];
  nfsExports: Array<{ path: string; clients: string }>;
}

export const fetchLiveShareSessionsStatus = (token: string | null) =>
  apiJsonRequest<LiveShareSessionsStatusResponse>('/api/live-share-sessions/status', token, {
    errorFallback: 'SMB-/NFS-Sitzungsstatus konnte nicht geladen werden.',
  });

export const runLiveShareSessionsAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveShareSessionsStatusResponse; message: string }>(
    '/api/live-share-sessions/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Sitzungsaktion fehlgeschlagen.',
    }
  );

// --- 3. Live WireGuard (wg0) Peer Generator with QR & .conf ---
export interface LiveWireGuardPeerItem {
  id: string;
  name: string;
  address: string;
  publicKey: string;
  allowedIps?: string;
  createdAt: string;
  clientConfig: string;
  endpoint: string | null;
  latestHandshake: number;
  rxBytes: number;
  txBytes: number;
}

export interface LiveWireGuardPeersStatusResponse {
  ok: boolean;
  checkedAt: string;
  wgInstalled: boolean;
  systemctlAvailable: boolean;
  interfaceActive: boolean;
  interfaceName: string;
  listenPort: number;
  serverAddress: string;
  endpointHost: string;
  dnsServer: string;
  serverPublicKey: string | null;
  peers: LiveWireGuardPeerItem[];
}

export const fetchLiveWireGuardPeersStatus = (token: string | null) =>
  apiJsonRequest<LiveWireGuardPeersStatusResponse>('/api/wireguard-peers/status', token, {
    errorFallback: 'WireGuard-Peer-Status konnte nicht geladen werden.',
  });

export const runLiveWireGuardPeersAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveWireGuardPeersStatusResponse; message: string }>(
    '/api/wireguard-peers/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'WireGuard-Aktion fehlgeschlagen.',
    }
  );

// --- 4. Live Firewall Manager (nftables/ufw) with SSH Anti-Lockout ---
export interface LiveFirewallRuleItem {
  id: string;
  port: number;
  proto: 'tcp' | 'udp' | string;
  action: 'accept' | 'drop' | string;
  source: string;
  comment: string;
  locked: boolean;
}

export interface FirewallBlockedIpItem {
  id: string;
  ip: string;
  family: 'ipv4' | 'ipv6' | string;
  reason: string;
  bannedAt: string;
  expiresAt: string | null;
  source: string;
}

export interface LiveClientTrafficItem {
  remoteIp: string;
  localPort: number;
  service: string;
  proto: string;
  state: string;
  connections: number;
}

export interface LiveInterfaceTrafficItem {
  iface: string;
  rxMb: number;
  txMb: number;
}

export interface LiveTrafficSnapshotResult {
  capturedAt: string;
  ssAvailable: boolean;
  activeConnections: number;
  uniqueClients: number;
  clients: LiveClientTrafficItem[];
  interfaces: LiveInterfaceTrafficItem[];
}

export interface LiveFirewallStatusResponse {
  ok: boolean;
  checkedAt: string;
  backend: 'nftables' | 'ufw' | 'none' | string;
  nftAvailable: boolean;
  ufwAvailable: boolean;
  active: boolean;
  antiLockoutEnabled: boolean;
  protectedPorts: number[];
  defaultInputPolicy: 'drop' | 'accept' | string;
  rules: LiveFirewallRuleItem[];
  blockedIps?: FirewallBlockedIpItem[];
  lastAppliedAt: string | null;
  liveRulesetPreview: string;
}

export const fetchLiveFirewallStatus = (token: string | null) =>
  apiJsonRequest<LiveFirewallStatusResponse>('/api/firewall-live/status', token, {
    errorFallback: 'Firewall-Status konnte nicht geladen werden.',
  });

export const runLiveFirewallAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LiveFirewallStatusResponse;
    trafficSnapshot?: LiveTrafficSnapshotResult;
    entry?: FirewallBlockedIpItem;
    message: string;
  }>('/api/firewall-live/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Firewall-Aktion fehlgeschlagen.',
  });

// --- 5. Live Nginx Reverse-Proxy Vhosts with 1-Click Local-CA HTTPS ---
export interface LiveNginxVhostItem {
  id: string;
  domain: string;
  upstream: string;
  tlsEnabled: boolean;
  websockets: boolean;
  signedByLocalCa: boolean;
  crtPath: string | null;
  keyPath: string | null;
  createdAt: string;
}

export interface LiveNginxProxyStatusResponse {
  ok: boolean;
  checkedAt: string;
  nginxAvailable: boolean;
  opensslAvailable: boolean;
  localCaReady: boolean;
  configValid: boolean | null;
  confPath: string;
  lastReloadAt: string | null;
  vhosts: LiveNginxVhostItem[];
}

export const fetchLiveNginxProxyStatus = (token: string | null) =>
  apiJsonRequest<LiveNginxProxyStatusResponse>('/api/nginx-proxy/status', token, {
    errorFallback: 'Nginx-Proxy-Status konnte nicht geladen werden.',
  });

export interface NginxVhostProbeResult {
  targetUrl: string;
  reachable: boolean;
  statusCode: number | null;
  statusMessage: string | null;
  latencyMs: number;
  tlsEnabled: boolean;
  tlsAuthorized: boolean | null;
  tlsSubject: string | null;
  tlsValidTo: string | null;
  checkedAt: string;
  error: string | null;
}

export const runLiveNginxProxyAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LiveNginxProxyStatusResponse;
    probeResult?: NginxVhostProbeResult;
    message: string;
  }>(
    '/api/nginx-proxy/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Nginx-Proxy-Aktion fehlgeschlagen.',
    }
  );

// ============================================================================
// v2.88.0 "Arktika Kalidro" — 4 Live Arch-Host Engines
// ============================================================================

// --- 1. Live Docker-Compose Manager mit Logs & Image-Updates ---
export interface LiveDockerContainerItem {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  ports: string;
  cpuPerc: string;
  memUsage: string;
}

export interface LiveDockerComposeProjectItem {
  name: string;
  status: string;
  configFiles: string;
}

export interface LiveDockerSavedStackItem {
  name: string;
  filePath: string;
  status: string;
  updatedAt: string;
  yaml: string;
}

export interface LiveDockerImageUpdateItem {
  image: string;
  container: string;
  localDigest: string;
  remoteDigest: string;
  updateState: 'aktuell' | 'update_verfuegbar' | 'lokal_geprueft' | 'pruefbar' | 'offline' | string;
}

export interface LiveDockerComposeStatusResponse {
  ok: boolean;
  checkedAt: string;
  dockerAvailable: boolean;
  composeAvailable: boolean;
  dockerRunning: boolean;
  stacksDir: string;
  projects: LiveDockerComposeProjectItem[];
  containers: LiveDockerContainerItem[];
  savedStacks: LiveDockerSavedStackItem[];
  lastUpdateCheckAt: string | null;
  updateReport: LiveDockerImageUpdateItem[];
}

export const fetchLiveDockerComposeStatus = (token: string | null) =>
  apiJsonRequest<LiveDockerComposeStatusResponse>('/api/docker-compose-live/status', token, {
    errorFallback: 'Live Docker-Compose Status konnte nicht geladen werden.',
  });

export const runLiveDockerComposeAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status?: LiveDockerComposeStatusResponse;
    container?: string;
    logs?: string;
    output?: string;
    entries?: Array<{ key: string; value: string }>;
    envFile?: string;
    message: string;
  }>('/api/docker-compose-live/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Docker-Compose Aktion fehlgeschlagen.',
  });

// --- 2. Echter Restic & Borg Backup-Manager mit Restore & Timer ---
export interface LiveBackupSnapshotItem {
  id: string;
  fullId: string;
  time: string;
  hostname: string;
  paths: string[];
}

export interface LiveBackupRepoItem {
  id: string;
  name: string;
  engine: 'restic' | 'borg';
  repoTarget: string;
  sourcePaths: string[];
  schedule: string;
  timerInstalled: boolean;
  hasPassphrase: boolean;
  lastRunAt: string | null;
  lastStatus: string;
  lastMessage: string;
  lastVerifyAt: string | null;
  snapshots: LiveBackupSnapshotItem[];
}

export interface LiveBackupVaultStatusResponse {
  ok: boolean;
  checkedAt: string;
  resticAvailable: boolean;
  borgAvailable: boolean;
  resticVersion: string | null;
  borgVersion: string | null;
  repos: LiveBackupRepoItem[];
}

export const fetchLiveBackupVaultStatus = (token: string | null) =>
  apiJsonRequest<LiveBackupVaultStatusResponse>('/api/backup-vault-live/status', token, {
    errorFallback: 'Restic/Borg Backup-Status konnte nicht geladen werden.',
  });

export const runLiveBackupVaultAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveBackupVaultStatusResponse; message: string }>(
    '/api/backup-vault-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Backup-Aktion fehlgeschlagen.',
    }
  );

// --- 3. Echter ZFS & Btrfs Live-Pool- & Snapshot-Manager ---
export interface LiveZfsPoolItem {
  name: string;
  sizeBytes: number;
  allocBytes: number;
  freeBytes: number;
  capPercent: number;
  fragPercent: number;
  health: string;
  scrubSummary: string;
}

export interface LiveZfsDatasetItem {
  name: string;
  usedBytes: number;
  availBytes: number;
  referBytes: number;
  mountpoint: string;
  compression: string;
}

export interface LiveZfsSnapshotItem {
  name: string;
  dataset: string;
  label: string;
  usedBytes: number;
  referBytes: number;
  createdAt: string;
}

export interface LiveBtrfsFilesystemItem {
  device: string;
  mountpoint: string;
  dfSummary: string;
  scrubSummary: string;
}

export interface LiveBtrfsSubvolumeItem {
  id: number;
  generation: number;
  mountpoint: string;
  relPath: string;
  fullPath: string;
}

export interface LiveZfsBtrfsStatusResponse {
  ok: boolean;
  checkedAt: string;
  zpoolAvailable: boolean;
  zfsAvailable: boolean;
  btrfsAvailable: boolean;
  zfsPools: LiveZfsPoolItem[];
  zfsDatasets: LiveZfsDatasetItem[];
  zfsSnapshots: LiveZfsSnapshotItem[];
  btrfsFilesystems: LiveBtrfsFilesystemItem[];
  btrfsSubvolumes: LiveBtrfsSubvolumeItem[];
}

export const fetchLiveZfsBtrfsStatus = (token: string | null) =>
  apiJsonRequest<LiveZfsBtrfsStatusResponse>('/api/zfs-btrfs-live/status', token, {
    errorFallback: 'ZFS-/Btrfs-Live-Status konnte nicht geladen werden.',
  });

export const runLiveZfsBtrfsAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveZfsBtrfsStatusResponse; message: string }>(
    '/api/zfs-btrfs-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'ZFS-/Btrfs-Aktion fehlgeschlagen.',
    }
  );

// --- 4. Echter systemd-Timer Aufgabenplaner mit Fehler-Alarm ---
export interface LiveSystemdTimerPreset {
  key: string;
  label: string;
  description: string;
}

export interface LiveSystemdManagedTimer {
  unit: string;
  service: string;
  slug: string;
  taskPreset: string;
  taskLabel: string;
  onCalendar: string;
  createdAt: string;
}

export interface LiveSystemdActiveTimer {
  unit: string;
  activates: string;
  nextRun: string;
  left: string;
  lastRun: string;
  passed: string;
  isArctisManaged: boolean;
}

export interface LiveSystemdFailedUnit {
  unit: string;
  activeState: string;
  subState: string;
  description: string;
  lastLog: string;
}

export interface LiveSystemdTimersStatusResponse {
  ok: boolean;
  checkedAt: string;
  systemctlAvailable: boolean;
  journalctlAvailable: boolean;
  alertEmail: string;
  webhookUrl: string;
  alertOnFailure: boolean;
  taskPresets: LiveSystemdTimerPreset[];
  managedTimers: LiveSystemdManagedTimer[];
  timers: LiveSystemdActiveTimer[];
  failedUnits: LiveSystemdFailedUnit[];
}

export const fetchLiveSystemdTimersStatus = (token: string | null) =>
  apiJsonRequest<LiveSystemdTimersStatusResponse>('/api/systemd-timers-live/status', token, {
    errorFallback: 'systemd-Timer Status konnte nicht geladen werden.',
  });

export const runLiveSystemdTimersAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status?: LiveSystemdTimersStatusResponse;
    unit?: string;
    logs?: string;
    message: string;
  }>('/api/systemd-timers-live/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'systemd-Timer Aktion fehlgeschlagen.',
  });

// ============================================================================
// v2.89.0 "Glacia Tringo" — 5 Live Arch-Host Engines
// ============================================================================

// --- 1. Live Arch Paket- & Kernel-Manager mit Pre-Snapshot ---
export interface LiveArchPendingUpdate {
  pkg: string;
  current: string;
  next: string;
}

export interface LiveArchKernelItem {
  name: string;
  installed: boolean;
  version: string | null;
  headersInstalled: boolean;
  active: boolean;
}

export interface LiveArchPackagesStatusResponse {
  ok: boolean;
  checkedAt: string;
  pacmanAvailable: boolean;
  checkupdatesAvailable: boolean;
  paccacheAvailable: boolean;
  mkinitcpioAvailable: boolean;
  runningKernel: string;
  snapshotBackend: string;
  cacheSizeText: string;
  pendingUpdates: LiveArchPendingUpdate[];
  installedKernels: LiveArchKernelItem[];
  pacmanLogTail: string;
}

export const fetchLiveArchPackagesStatus = (token: string | null) =>
  apiJsonRequest<LiveArchPackagesStatusResponse>('/api/arch-packages-live/status', token, {
    errorFallback: 'Arch-Paket- & Kernel-Status konnte nicht geladen werden.',
  });

export const runLiveArchPackagesAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LiveArchPackagesStatusResponse;
    output?: string;
    message: string;
  }>('/api/arch-packages-live/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Arch-Paket-/Kernel-Aktion fehlgeschlagen.',
  });

// --- 2. Echter S.M.A.R.T.- & NVMe-Gesundheitsmonitor ---
export interface LiveSmartDriveItem {
  device: string;
  name: string;
  model: string;
  serial: string;
  sizeBytes: number;
  transport: string;
  rotational: boolean;
  health: string;
  tempC: number | null;
  powerOnHours: number | null;
  wearPct: number | null;
  reallocatedSectors: number;
  pendingSectors: number;
  selfTestStatus: string;
  warnings: string[];
}

export interface LiveSmartNvmeStatusResponse {
  ok: boolean;
  checkedAt: string;
  smartctlAvailable: boolean;
  nvmeAvailable: boolean;
  thresholds: { maxTempC: number; maxWearPct: number; alertOnReallocated: boolean };
  drives: LiveSmartDriveItem[];
}

export const fetchLiveSmartNvmeStatus = (token: string | null) =>
  apiJsonRequest<LiveSmartNvmeStatusResponse>('/api/smart-nvme-live/status', token, {
    errorFallback: 'S.M.A.R.T.- & NVMe-Status konnte nicht geladen werden.',
  });

export const runLiveSmartNvmeAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveSmartNvmeStatusResponse; message: string }>(
    '/api/smart-nvme-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'S.M.A.R.T.-Aktion fehlgeschlagen.',
    }
  );

// --- 3. Echter Linux-, Samba- & SSH-Key-Benutzermanager ---
export interface LiveHostUserSshKey {
  index: number;
  algo: string;
  comment: string;
  fingerprint: string;
}

export interface LiveHostUserItem {
  username: string;
  uid: number;
  gid: number;
  fullName: string;
  home: string;
  shell: string;
  groups: string[];
  sambaEnabled: boolean;
  locked: boolean;
  sshKeys: LiveHostUserSshKey[];
}

export interface LiveUsersSshStatusResponse {
  ok: boolean;
  checkedAt: string;
  useraddAvailable: boolean;
  smbpasswdAvailable: boolean;
  allowedGroups: string[];
  users: LiveHostUserItem[];
}

export const fetchLiveUsersSshStatus = (token: string | null) =>
  apiJsonRequest<LiveUsersSshStatusResponse>('/api/users-ssh-live/status', token, {
    errorFallback: 'Benutzer- & SSH-Status konnte nicht geladen werden.',
  });

export const runLiveUsersSshAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveUsersSshStatusResponse; message: string }>(
    '/api/users-ssh-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Benutzer-/SSH-Aktion fehlgeschlagen.',
    }
  );

// --- 4. Echtes Live-Prozess- & I/O-Cockpit mit 24h-Verlauf ---
export interface LiveProcessItem {
  pid: number;
  user: string;
  cpuPct: number;
  memPct: number;
  stat: string;
  comm: string;
  args: string;
  protected: boolean;
}

export interface LiveTelemetryHistoryPoint {
  ts: string;
  cpuPct: number;
  ramPct: number;
  load1: number;
}

export interface LiveProcessIoStatusResponse {
  ok: boolean;
  checkedAt: string;
  uptimeSec: number;
  loadAvg: number[];
  cpuTotalPct: number;
  perCore: Array<{ core: string; pct: number }>;
  memTotalBytes: number;
  memUsedBytes: number;
  ramPct: number;
  zfsArcBytes: number;
  netStats: Array<{ iface: string; rxBytes: number; txBytes: number }>;
  diskIo: Array<{ device: string; readMiB: number; writeMiB: number }>;
  processes: LiveProcessItem[];
  history: LiveTelemetryHistoryPoint[];
}

export const fetchLiveProcessIoStatus = (token: string | null) =>
  apiJsonRequest<LiveProcessIoStatusResponse>('/api/process-io-live/status', token, {
    errorFallback: 'Live-Prozess- & I/O-Status konnte nicht geladen werden.',
  });

export const runLiveProcessIoAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveProcessIoStatusResponse; message: string }>(
    '/api/process-io-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Prozess-Aktion fehlgeschlagen.',
    }
  );

// --- 5. Live Netzwerk-Manager mit VLAN, Bonding & 60s-Rollback-Timer ---
export interface LiveNetworkInterfaceItem {
  name: string;
  state: string;
  mac: string;
  mtu: number;
  speedMbps: number | null;
  ipv4: string[];
}

export interface LiveNetworkV289StatusResponse {
  ok: boolean;
  checkedAt: string;
  networkctlAvailable: boolean;
  ipAvailable: boolean;
  defaultGateway: string;
  dnsServers: string[];
  interfaces: LiveNetworkInterfaceItem[];
  pendingRollback: { expiresAt: string; description: string } | null;
}

export const fetchLiveNetworkV289Status = (token: string | null) =>
  apiJsonRequest<LiveNetworkV289StatusResponse>('/api/network-live-v289/status', token, {
    errorFallback: 'Live-Netzwerkstatus konnte nicht geladen werden.',
  });

export const runLiveNetworkV289Action = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status?: LiveNetworkV289StatusResponse;
    output?: string;
    message: string;
  }>('/api/network-live-v289/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Netzwerk-Aktion fehlgeschlagen.',
  });

// ============================================================================
// v2.90.0 "Arktika Laro" — 6 Live Arch-Host Engines (Zero-Mockup Completion)
// ============================================================================

// --- 1. Live Thermal Matrix & smartctl Raw ---
export interface LiveHwmonTempSensor {
  id: string;
  chip: string;
  label: string;
  tempC: number;
  maxC: number | null;
  critC: number | null;
}

export interface LiveThermalMatrixStatusResponse {
  ok: boolean;
  checkedAt: string;
  smartctlAvailable: boolean;
  nvmeAvailable: boolean;
  thresholds: { maxTempC: number; maxWearPct: number; alertOnReallocated: boolean };
  drives: LiveSmartDriveItem[];
  hwmonTemps: LiveHwmonTempSensor[];
}

export const fetchLiveThermalMatrixStatus = (token: string | null) =>
  apiJsonRequest<LiveThermalMatrixStatusResponse>('/api/thermal-matrix-live/status', token, {
    errorFallback: 'Live Thermal-Matrix Status konnte nicht geladen werden.',
  });

export const runLiveThermalMatrixAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; device?: string; output?: string; message: string }>(
    '/api/thermal-matrix-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Live smartctl-Rohdatenabfrage fehlgeschlagen.',
    }
  );

// --- 2. Live Extra File Protocols (MinIO S3, WebDAV, Time Machine, AFP, MiniDLNA) ---
export interface LiveExtraProtocolServiceItem {
  key: 'minio' | 'webdav' | 'timemachine' | 'afp' | 'minidlna' | string;
  label: string;
  unit: string;
  binaryAvailable: boolean;
  defaultPort: number;
  installed: boolean;
  active: string;
  enabled: string;
}

export interface LiveExtraProtocolsStatusResponse {
  ok: boolean;
  checkedAt: string;
  systemctlAvailable: boolean;
  services: LiveExtraProtocolServiceItem[];
}

export const fetchLiveExtraProtocolsStatus = (token: string | null) =>
  apiJsonRequest<LiveExtraProtocolsStatusResponse>('/api/extra-protocols-live/status', token, {
    errorFallback: 'Protokoll-Dienststatus konnte nicht geladen werden.',
  });

export const runLiveExtraProtocolsAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveExtraProtocolsStatusResponse; message: string }>(
    '/api/extra-protocols-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Protokoll-Dienstaktion fehlgeschlagen.',
    }
  );

// --- 3. Live Storage Specialties (mdadm, MergerFS, SnapRAID, ZFS Special VDEVs, Bitwarden CLI) ---
export interface LiveStorageSpecialStatusResponse {
  ok: boolean;
  checkedAt: string;
  mdadmAvailable: boolean;
  mergerfsAvailable: boolean;
  snapraidAvailable: boolean;
  zpoolAvailable: boolean;
  bwAvailable: boolean;
  mdArrays: Array<{ device: string; name: string; state: string; level: string; members: string }>;
  mergerfsMounts: Array<{ branches: string; mountpoint: string; options: string }>;
  snapraidConfExists: boolean;
  snapraidSummary: string;
  zfsPools: Array<{ name: string; health: string; size: string; alloc: string; free: string }>;
  bwStatus: string;
}

export const fetchLiveStorageSpecialStatus = (token: string | null) =>
  apiJsonRequest<LiveStorageSpecialStatusResponse>('/api/storage-special-live/status', token, {
    errorFallback: 'Speicher-Spezialstatus konnte nicht geladen werden.',
  });

export const runLiveStorageSpecialAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LiveStorageSpecialStatusResponse;
    output?: string;
    message: string;
  }>('/api/storage-special-live/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Speicher-Spezialaktion fehlgeschlagen.',
  });

// --- 4. Live Directory Services (AD/LDAP/SSSD) & PAM SSH-2FA ---
export interface LiveDirectoryPamStatusResponse {
  ok: boolean;
  checkedAt: string;
  realmAvailable: boolean;
  ldapsearchAvailable: boolean;
  sssd: { installed: boolean; active: string; enabled: string };
  winbind: { installed: boolean; active: string; enabled: string };
  realmOutput: string;
  pamSsh2faEnabled: boolean;
  pamGaInstalled: boolean;
  pamU2fInstalled: boolean;
}

export const fetchLiveDirectoryPamStatus = (token: string | null) =>
  apiJsonRequest<LiveDirectoryPamStatusResponse>('/api/directory-pam-live/status', token, {
    errorFallback: 'Verzeichnis- & PAM-Status konnte nicht geladen werden.',
  });

export const runLiveDirectoryPamAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LiveDirectoryPamStatusResponse;
    output?: string;
    message: string;
  }>('/api/directory-pam-live/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Verzeichnis-/PAM-Aktion fehlgeschlagen.',
  });

// --- 5. Live Hypervisor Guest Agents, Mkinitcpio & LXDE Desktop Containers ---
export interface LiveHostPlatformStatusResponse {
  ok: boolean;
  checkedAt: string;
  detectedVirt: string;
  guestAgents: Array<{ unit: string; installed: boolean; active: string; enabled: string }>;
  mkinitcpioAvailable: boolean;
  mkinitcpioConf: { exists: boolean; modules: string; hooks: string; rawPreview: string };
  dockerAvailable: boolean;
  lxdeContainers: Array<{ id: string; name: string; image: string; state: string; ports: string }>;
}

export const fetchLiveHostPlatformStatus = (token: string | null) =>
  apiJsonRequest<LiveHostPlatformStatusResponse>('/api/host-platform-live/status', token, {
    errorFallback: 'Plattform-/Gast-Agent-Status konnte nicht geladen werden.',
  });

export const runLiveHostPlatformAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{
    ok: boolean;
    status: LiveHostPlatformStatusResponse;
    output?: string;
    message: string;
  }>('/api/host-platform-live/action', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Plattform-Aktion fehlgeschlagen.',
  });

// --- 6. Live Operations Daemons (SNMPv3, PXE/TFTP dnsmasq, CPU Power Governor) ---
export interface LiveOpsDaemonsStatusResponse {
  ok: boolean;
  checkedAt: string;
  snmpd: { binaryAvailable: boolean; installed: boolean; active: string; enabled: string };
  pxeDnsmasq: {
    binaryAvailable: boolean;
    pxeConfigured: boolean;
    pxeTftpRootExists: boolean;
    installed: boolean;
    active: string;
    enabled: string;
  };
  power: {
    currentGovernor: string;
    availableGovernors: string[];
    tlp: { installed: boolean; active: string; enabled: string };
  };
}

export const fetchLiveOpsDaemonsStatus = (token: string | null) =>
  apiJsonRequest<LiveOpsDaemonsStatusResponse>('/api/ops-daemons-live/status', token, {
    errorFallback: 'Betriebs-Daemon-Status konnte nicht geladen werden.',
  });

export const runLiveOpsDaemonsAction = (
  token: string | null,
  payload: Record<string, unknown>
) =>
  apiJsonRequest<{ ok: boolean; status: LiveOpsDaemonsStatusResponse; message: string }>(
    '/api/ops-daemons-live/action',
    token,
    {
      method: 'POST',
      body: payload,
      errorFallback: 'Betriebs-Daemon-Aktion fehlgeschlagen.',
    }
  );

// =============================================================================
// v2.94.0 („Polusa Falaropo“): Konfigurations-Zeitreise mit Diff & 1-Klick-Rollback
// =============================================================================
export interface ConfigTimeMachineSummary {
  hostname: string;
  poolsCount: number;
  sharesCount: number;
  usersCount: number;
  containersCount: number;
  sections: string[];
}

export interface ConfigTimeMachineSnapshotMeta {
  id: string;
  label: string;
  note: string;
  tag: 'manual' | 'auto-pre-rollback' | 'milestone' | string;
  createdAt: string;
  createdBy: string;
  version: string;
  sha256: string;
  sizeBytes: number;
  summary: ConfigTimeMachineSummary;
}

export interface ConfigTimeMachineStateResponse {
  ok: boolean;
  checkedAt: string;
  version: string;
  codename: string;
  currentSummary: ConfigTimeMachineSummary;
  snapshots: ConfigTimeMachineSnapshotMeta[];
}

export interface ConfigDiffEntry {
  section: string;
  path: string;
  changeType: 'added' | 'removed' | 'modified';
  before: string;
  after: string;
}

export interface ConfigDiffResult {
  totalChanges: number;
  added: number;
  removed: number;
  modified: number;
  entries: ConfigDiffEntry[];
}

export interface ConfigTimeMachineDiffResponse {
  ok: boolean;
  from: { id: string; label: string; createdAt: string; version: string };
  to: { id: string; label: string };
  diff: ConfigDiffResult;
}

export const fetchLiveConfigTimeMachine = (token: string | null) =>
  apiJsonRequest<ConfigTimeMachineStateResponse>('/api/config/timemachine', token, {
    errorFallback: 'Konfigurations-Zeitreise konnte nicht geladen werden.',
  });

export const createLiveConfigSnapshot = (
  token: string | null,
  payload: { label?: string; note?: string; tag?: string; payload?: Record<string, unknown> }
) =>
  apiJsonRequest<{
    ok: boolean;
    snapshot: ConfigTimeMachineSnapshotMeta;
    state: ConfigTimeMachineStateResponse;
    message: string;
  }>('/api/config/timemachine/snapshot', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Konfigurations-Snapshot konnte nicht erstellt werden.',
  });

export const diffLiveConfigSnapshots = (
  token: string | null,
  payload: { fromId: string; toId?: string; currentPayload?: Record<string, unknown> }
) =>
  apiJsonRequest<ConfigTimeMachineDiffResponse>('/api/config/timemachine/diff', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Konfigurations-Diff konnte nicht berechnet werden.',
  });

export const rollbackLiveConfigSnapshot = (
  token: string | null,
  payload: { id: string; currentPayload?: Record<string, unknown> }
) =>
  apiJsonRequest<{
    ok: boolean;
    restoredId: string;
    restoredLabel: string;
    safetySnapshotId: string;
    restoredPayload: Record<string, unknown>;
    state: ConfigTimeMachineStateResponse;
    message: string;
  }>('/api/config/timemachine/rollback', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Konfigurations-Rollback fehlgeschlagen.',
  });

export const deleteLiveConfigSnapshot = (token: string | null, id: string) =>
  apiJsonRequest<{
    ok: boolean;
    deletedId: string;
    state: ConfigTimeMachineStateResponse;
    message: string;
  }>('/api/config/timemachine/snapshot', token, {
    method: 'DELETE',
    body: { id },
    errorFallback: 'Konfigurations-Snapshot konnte nicht gelöscht werden.',
  });

// ==============================================================================
// v2.95.0 "Arktika Pagofilo" — Snapshot File Browser & TLS Certificate Expiry Audit
// ==============================================================================

export interface SnapshotBrowseEntry {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  mtime: string;
}

export interface SnapshotBrowseRootItem {
  id: string;
  label: string;
  fsType: 'zfs' | 'btrfs' | 'backup';
  path: string;
  snapshotName: string;
  createdAt: string;
}

export interface SnapshotBrowseResponse {
  ok: boolean;
  checkedAt: string;
  currentPath: string;
  parentPath: string | null;
  snapshots: SnapshotBrowseRootItem[];
  entries: SnapshotBrowseEntry[];
}

export interface SnapshotRestoreResponse {
  ok: boolean;
  sourcePath: string;
  restoredPath: string;
  mode: 'safe_folder' | 'original';
  message: string;
}

export const fetchLiveSnapshotBrowse = (token: string | null, targetPath = '') => {
  const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
  return apiJsonRequest<SnapshotBrowseResponse>(`/api/snapshots/browse${qs}`, token, {
    errorFallback: 'Snapshot-Dateibrowser konnte nicht geladen werden.',
  });
};

export const restoreLiveSnapshotFile = (
  token: string | null,
  payload: {
    sourcePath: string;
    mode: 'safe_folder' | 'original';
    destinationPath?: string;
    confirmOverwrite?: boolean;
  }
) =>
  apiJsonRequest<SnapshotRestoreResponse>('/api/snapshots/restore-file', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Einzeldatei-Wiederherstellung fehlgeschlagen.',
  });

export interface TlsAuditCertItem {
  id: string;
  domain: string;
  issuer: string;
  path: string;
  source: 'letsencrypt' | 'local-ca' | 'proxy' | 'nginx' | 'custom';
  notBefore: string;
  notAfter: string;
  daysRemaining: number;
  status: 'ok' | 'warn' | 'critical' | 'expired';
}

export interface TlsAuditResponse {
  ok: boolean;
  checkedAt: string;
  opensslAvailable: boolean;
  scanDirs: string[];
  summary: {
    total: number;
    okCount: number;
    warnCount: number;
    criticalCount: number;
    expiredCount: number;
  };
  certificates: TlsAuditCertItem[];
}

export const fetchLiveTlsAudit = (token: string | null) =>
  apiJsonRequest<TlsAuditResponse>('/api/security/tls-audit', token, {
    errorFallback: 'TLS-Zertifikatsprüfung konnte nicht geladen werden.',
  });

// ============================================================================
// v2.96.0 "Frosta Klangulo" — Globale Log-, Audit- & Ereignis-Suche
// ============================================================================
export interface UnifiedLogSearchItem {
  id: string;
  timestamp: string;
  source: 'audit' | 'incidents' | 'journal';
  severity: 'INFO' | 'WARN' | 'ERROR';
  category: string;
  actor: string;
  action: string;
  target: string;
  message: string;
}

export interface UnifiedLogSearchResponse {
  ok: boolean;
  checkedAt: string;
  query: {
    q: string;
    source: string;
    severity: string;
    limit: number;
  };
  counts: {
    total: number;
    audit: number;
    incidents: number;
    journal: number;
    errors: number;
    warnings: number;
  };
  items: UnifiedLogSearchItem[];
}

export const fetchLiveUnifiedLogSearch = (
  token: string | null,
  params?: { q?: string; source?: string; severity?: string; limit?: number }
) => {
  const sp = new URLSearchParams();
  if (params?.q) sp.set('q', params.q);
  if (params?.source) sp.set('source', params.source);
  if (params?.severity) sp.set('severity', params.severity);
  if (params?.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return apiJsonRequest<UnifiedLogSearchResponse>(`/api/logs/unified-search${qs}`, token, {
    errorFallback: 'Globale Log- und Audit-Suche konnte nicht geladen werden.',
  });
};

// ============================================================================
// v3.12.0 "Glacia Mergulo" — Desktop Circle Dock, SHA-256 Evidence Vault, DR, /etc Diff & Fleet Compliance
// ============================================================================
export interface LiveCircleDockRecentEntry {
  id: string;
  label: string;
  section: string;
  subTab?: string;
  customEvent?: string;
  visitedAt: string;
  hits: number;
}

export interface LiveCircleDockPayload {
  mode: 'first-run' | 'recent' | 'favorites' | 'stacks';
  xPct: number;
  yPct: number;
  rotationDeg: number;
  visible: boolean;
  collapsed: boolean;
  hudEnabled?: boolean;
  glassPreset?: 'frost' | 'crystal' | 'obsidian';
  activeSubRingId?: string | null;
  loginCount: number;
  firstRunCompletedSteps: string[];
  favoriteIds: string[];
  recentItems: LiveCircleDockRecentEntry[];
}

export interface LiveCircleDockStateResponse {
  ok: boolean;
  version: string;
  codename: string;
  user: string;
  firstRunCompleted: boolean;
  updatedAt: string | null;
  state: LiveCircleDockPayload;
}

export const fetchLiveCircleDockState = (token: string | null) =>
  apiJsonRequest<LiveCircleDockStateResponse>('/api/circle-dock/state', token, {
    errorFallback: 'Circle-Dock-Status konnte nicht vom Host geladen werden.',
  });

export const saveLiveCircleDockState = (token: string | null, payload: Partial<LiveCircleDockPayload>) =>
  apiJsonRequest<LiveCircleDockStateResponse>('/api/circle-dock/state', token, {
    method: 'POST',
    body: payload,
    errorFallback: 'Circle-Dock-Status konnte nicht auf dem Host gespeichert werden.',
  });

export interface LiveEvidenceVaultEntry {
  id: string;
  kind: string;
  title: string;
  hostname: string;
  version: string;
  codename: string;
  actor?: string;
  createdAtIso: string;
  filename: string;
  summary: string;
  sha256: string;
  contentSha256?: string;
  verified?: boolean;
  contentText: string;
}

export interface LiveEvidenceVaultListResponse {
  ok: boolean;
  version: string;
  codename: string;
  count: number;
  entries: LiveEvidenceVaultEntry[];
}

export const fetchLiveEvidenceVault = (token: string | null) =>
  apiJsonRequest<LiveEvidenceVaultListResponse>('/api/evidence-vault/list', token, {
    errorFallback: 'SHA-256 Nachweis-Tresor konnte nicht geladen werden.',
  });

export const runLiveEvidenceVaultAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/evidence-vault/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Aktion im SHA-256 Nachweis-Tresor fehlgeschlagen.',
  });

export interface LiveDrSimulatorStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  pools: Array<{ name: string; health: string; size: string; cap: string }>;
  blockCount: number;
  backupTools: { restic: boolean; borg: boolean; rclone: boolean; zfs: boolean };
  etcArctisExists: boolean;
  wgInterfaces: string[];
}

export const fetchLiveDrSimulatorStatus = (token: string | null) =>
  apiJsonRequest<LiveDrSimulatorStatusResponse>('/api/dr-simulator/status', token, {
    errorFallback: 'Live-DR-Host-Status konnte nicht geladen werden.',
  });

export const runLiveDrSimulatorAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/dr-simulator/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Live-DR-Aktion fehlgeschlagen.',
  });

export interface LiveEtcConfigDiffStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  liveFiles: Record<string, string>;
  liveSha256: string;
  snapshots: Array<{
    id: string;
    label: string;
    createdAtIso: string;
    source: string;
    sha256: string;
    files: Record<string, string>;
  }>;
}

export const fetchLiveEtcConfigDiffStatus = (token: string | null) =>
  apiJsonRequest<LiveEtcConfigDiffStatusResponse>('/api/etc-config-diff/status', token, {
    errorFallback: 'Live /etc/arctisos Konfigurationsstatus konnte nicht geladen werden.',
  });

export const runLiveEtcConfigDiffAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/etc-config-diff/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Live /etc/arctisos Aktion fehlgeschlagen.',
  });

export interface LiveFleetComplianceStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  baselineId: string;
  checkedAt: string;
  avgCompliancePct: number;
  nodeCount: number;
  nodes: Array<{
    id: string;
    hostname: string;
    endpoint: string;
    role: string;
    osVersion: string;
    compliancePct: number;
    pendingPatches: number;
    status: string;
  }>;
}

export const fetchLiveFleetComplianceStatus = (token: string | null, baselineId = 'studio-production') =>
  apiJsonRequest<LiveFleetComplianceStatusResponse>(
    `/api/fleet-compliance/status?baseline=${encodeURIComponent(baselineId)}`,
    token,
    { errorFallback: 'Live Flotten-Compliance-Status konnte nicht geladen werden.' }
  );

export const runLiveFleetComplianceAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/fleet-compliance/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Live Flotten-Compliance-Aktion fehlgeschlagen.',
  });

// ============================================================================
// v3.13.0 "Norda Arenario" — Dataset Tree, Pacman CVE Radar & WireGuard/nftables Composer
// ============================================================================
export interface LiveDatasetTreeStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  zfsAvailable: boolean;
  btrfsAvailable: boolean;
  datasets: Array<{
    id: string;
    name: string;
    fsType: 'ZFS' | 'Btrfs';
    usedGb: number;
    availGb: number;
    referGb: number;
    quotaGb: number | null;
    compressRatio: number;
    mountpoint: string;
  }>;
  snapshots: Array<{
    id: string;
    dataset: string;
    name: string;
    used: string;
    createdAt: string;
  }>;
}

export const fetchLiveDatasetTreeStatus = (token: string | null) =>
  apiJsonRequest<LiveDatasetTreeStatusResponse>('/api/dataset-tree/status', token, {
    errorFallback: 'Live Dataset-Baum konnte nicht geladen werden.',
  });

export const runLiveDatasetTreeAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/dataset-tree/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Dataset-Baum-Aktion fehlgeschlagen.',
  });

export interface LivePacmanCveStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  kernel: string;
  checkedAt: string;
  pacmanAvailable: boolean;
  pendingCount: number;
  packages: Array<{
    name: string;
    currentVersion: string;
    targetVersion: string;
    severity: 'high' | 'low';
    requiresReboot: boolean;
  }>;
  preUpdateSnapshots: Array<{
    id: string;
    label: string;
    createdAtIso: string;
    kernel: string;
    pendingPackages: number;
    sha256: string;
  }>;
}

export const fetchLivePacmanCveStatus = (token: string | null) =>
  apiJsonRequest<LivePacmanCveStatusResponse>('/api/pacman-cve/status', token, {
    errorFallback: 'Live Pacman & CVE Sicherheits-Radar konnte nicht geladen werden.',
  });

export const runLivePacmanCveAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/pacman-cve/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Pacman-CVE-Aktion fehlgeschlagen.',
  });

export interface LiveNetComposerStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  wgAvailable: boolean;
  nftAvailable: boolean;
  livePeers: Array<{
    iface: string;
    publicKey: string;
    endpoint: string;
    allowedIps: string;
    latestHandshakeSec: number;
    rxBytes: number;
    txBytes: number;
  }>;
  customPeers: Array<{
    id: string;
    name: string;
    allowedIps: string;
    createdAtIso: string;
    publicKeyHint: string;
  }>;
  stagedRulesets: Array<{
    id: string;
    stagedAt: string;
    sha256: string;
    lineCount: number;
  }>;
  nftRulesetPreview: string;
}

export const fetchLiveNetComposerStatus = (token: string | null) =>
  apiJsonRequest<LiveNetComposerStatusResponse>('/api/net-composer/status', token, {
    errorFallback: 'Live WireGuard & nftables Komposer-Status konnte nicht geladen werden.',
  });

export const runLiveNetComposerAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/net-composer/action', token, {
    method: 'POST',
    body,
    errorFallback: 'WireGuard/nftables-Aktion fehlgeschlagen.',
  });

// ============================================================================
// v3.14.0 "Polusa Cepfo" — ZFS Replication, Compose Studio, Backup Drill,
// Thermal/UPS Guard, If-Then Rule Engine & Desktop Workspace Profiles
// ============================================================================
export interface LiveZfsReplicationStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  syncoidAvailable: boolean;
  zfsAvailable: boolean;
  sshAvailable: boolean;
  datasets: Array<{ name: string; usedGb: number; availGb: number }>;
  jobs: Array<{
    id: string;
    sourceDataset: string;
    targetSpec: string;
    bandwidthMbps: number;
    schedule: string;
    updatedAtIso: string;
  }>;
  history: Array<{
    id: string;
    sourceDataset: string;
    targetSpec: string;
    triggeredAtIso: string;
    status: string;
    command: string;
  }>;
}

export const fetchLiveZfsReplicationStatus = (token: string | null) =>
  apiJsonRequest<LiveZfsReplicationStatusResponse>('/api/zfs-replication/status', token, {
    errorFallback: 'Live ZFS-Replikationsstatus konnte nicht geladen werden.',
  });

export const runLiveZfsReplicationAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/zfs-replication/action', token, {
    method: 'POST',
    body,
    errorFallback: 'ZFS-Replikations-Aktion fehlgeschlagen.',
  });

export interface LiveComposeStudioStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  dockerAvailable: boolean;
  containers: Array<{ name: string; image: string; status: string; ports: string }>;
  revisions: Array<{
    id: string;
    stackName: string;
    action: string;
    targetRevision: string | null;
    sha256: string;
    createdAtIso: string;
  }>;
}

export const fetchLiveComposeStudioStatus = (token: string | null) =>
  apiJsonRequest<LiveComposeStudioStatusResponse>('/api/compose-studio/status', token, {
    errorFallback: 'Live Docker-Compose-Studio Status konnte nicht geladen werden.',
  });

export const runLiveComposeStudioAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/compose-studio/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Docker-Compose-Studio Aktion fehlgeschlagen.',
  });

export interface LiveBackupDrillStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  borgAvailable: boolean;
  resticAvailable: boolean;
  zfsAvailable: boolean;
  drills: Array<{
    id: string;
    sourceLabel: string;
    engine: string;
    executedAtIso: string;
    rtoSeconds: number;
    filesVerified: number;
    checksumSha256: string;
    sandboxCleaned: boolean;
    passed: boolean;
  }>;
}

export const fetchLiveBackupDrillStatus = (token: string | null) =>
  apiJsonRequest<LiveBackupDrillStatusResponse>('/api/backup-drill/status', token, {
    errorFallback: 'Live Backup-Restore-Drill Status konnte nicht geladen werden.',
  });

export const runLiveBackupDrillAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/backup-drill/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Backup-Restore-Drill Aktion fehlgeschlagen.',
  });

export interface LiveThermalUpsStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  sensorsAvailable: boolean;
  nutAvailable: boolean;
  sensorsSample: string;
  upsDevices: string[];
  fanCurve: {
    profile: string;
    points: Array<{ tempC: number; pwmPct: number }>;
  };
  upsPolicy: {
    shutdownBatteryPct: number;
    shutdownRuntimeMin: number;
    stopDockerBeforePoweroff: boolean;
    zfsSyncBeforePoweroff: boolean;
  };
}

export const fetchLiveThermalUpsStatus = (token: string | null) =>
  apiJsonRequest<LiveThermalUpsStatusResponse>('/api/thermal-ups/status', token, {
    errorFallback: 'Live Thermik- & USV-Status konnte nicht geladen werden.',
  });

export const runLiveThermalUpsAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/thermal-ups/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Thermik/USV-Aktion fehlgeschlagen.',
  });

export interface LiveRuleEngineStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  rules: Array<{
    id: string;
    name: string;
    triggerType: string;
    threshold: number;
    actionType: string;
    enabled: boolean;
    updatedAtIso: string;
  }>;
  executions: Array<{
    id: string;
    ruleId: string;
    ruleName: string;
    executedAtIso: string;
    status: string;
  }>;
}

export const fetchLiveRuleEngineStatus = (token: string | null) =>
  apiJsonRequest<LiveRuleEngineStatusResponse>('/api/rule-engine/status', token, {
    errorFallback: 'Live Wenn-Dann-Regel-Engine Status konnte nicht geladen werden.',
  });

export const runLiveRuleEngineAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/rule-engine/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Wenn-Dann-Regel-Engine Aktion fehlgeschlagen.',
  });

export interface LiveWorkspaceProfilesStateResponse {
  ok: boolean;
  version: string;
  codename: string;
  activeProfileId: string | null;
  profiles: Array<{
    id: string;
    name: string;
    description: string;
    primarySection: string;
    splitSection: string | null;
    splitRatio: '50-50' | '60-40' | '40-60';
    dockMode: 'first-run' | 'recent' | 'stacks' | 'favorites';
    dockSubRingId: string | null;
    dockGlassPreset: 'frost' | 'crystal' | 'obsidian';
    dockHudEnabled: boolean;
    builtin?: boolean;
    updatedAtIso?: string;
  }>;
  updatedAtIso: string | null;
}

export const fetchLiveWorkspaceProfilesState = (token: string | null) =>
  apiJsonRequest<LiveWorkspaceProfilesStateResponse>('/api/workspace-profiles/state', token, {
    errorFallback: 'Desktop-Workspace-Profile konnten nicht geladen werden.',
  });

export const saveLiveWorkspaceProfilesState = (
  token: string | null,
  body: Record<string, unknown>
) =>
  apiJsonRequest<LiveWorkspaceProfilesStateResponse>('/api/workspace-profiles/state', token, {
    method: 'POST',
    body,
    errorFallback: 'Desktop-Workspace-Profile konnten nicht gespeichert werden.',
  });

export interface LiveProxyAcmeStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  engine: 'caddy' | 'traefik' | 'nginx';
  caddyDetected: boolean;
  nginxDetected: boolean;
  routes: Array<{
    id: string;
    domain: string;
    upstream: string;
    tlsMode: 'acme-dns01' | 'acme-http01' | 'lan-ca';
    scope: 'lan' | 'wan-mtls' | 'wan-rate-limited';
    rateLimitRpm: number;
    updatedAtIso: string;
  }>;
  certs: Array<{
    id: string;
    domain: string;
    issuer: string;
    validDays: number;
    renewedAtIso: string;
    status: string;
  }>;
}

export const fetchLiveProxyAcmeStatus = (token: string | null) =>
  apiJsonRequest<LiveProxyAcmeStatusResponse>('/api/proxy-acme/status', token, {
    errorFallback: 'Live Reverse-Proxy & ACME Status konnte nicht geladen werden.',
  });

export const runLiveProxyAcmeAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/proxy-acme/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Reverse-Proxy & ACME Aktion fehlgeschlagen.',
  });

export interface LiveProtocolS3StatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  smbdDetected: boolean;
  nfsDetected: boolean;
  aclPolicies: Array<{
    id: string;
    shareName: string;
    principal: string;
    rights: string;
    protocol: 'smb-multichannel' | 'nfsv4-acl' | 'dual';
    updatedAtIso: string;
  }>;
  buckets: Array<{
    id: string;
    bucketName: string;
    engine: 'minio' | 'garage';
    quotaGb: number;
    objectLock: boolean;
    versioning: boolean;
    accessKeyPreview: string;
    createdAtIso: string;
  }>;
}

export const fetchLiveProtocolS3Status = (token: string | null) =>
  apiJsonRequest<LiveProtocolS3StatusResponse>('/api/protocol-s3/status', token, {
    errorFallback: 'Live SMB/NFSv4/S3 Status konnte nicht geladen werden.',
  });

export const runLiveProtocolS3Action = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/protocol-s3/action', token, {
    method: 'POST',
    body,
    errorFallback: 'SMB/NFSv4/S3 Aktion fehlgeschlagen.',
  });

export interface LiveRbacSftpStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  members: Array<{
    id: string;
    username: string;
    role: 'admin' | 'operator' | 'readonly' | 'backup-only';
    quotaGb: number;
    mfaRequired: boolean;
    updatedAtIso: string;
  }>;
  tempShares: Array<{
    id: string;
    path: string;
    tokenPreview: string;
    ttlHours: number;
    maxDownloads: number;
    readOnly: boolean;
    expiresAtIso: string;
    status: string;
  }>;
  chroots: Array<{
    id: string;
    username: string;
    chrootDir: string;
    bandwidthMbps: number;
    allowUpload: boolean;
    updatedAtIso: string;
  }>;
}

export const fetchLiveRbacSftpStatus = (token: string | null) =>
  apiJsonRequest<LiveRbacSftpStatusResponse>('/api/rbac-sftp/status', token, {
    errorFallback: 'Live Multi-User-RBAC & SFTP Status konnte nicht geladen werden.',
  });

export const runLiveRbacSftpAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/rbac-sftp/action', token, {
    method: 'POST',
    body,
    errorFallback: 'RBAC & SFTP Aktion fehlgeschlagen.',
  });

export interface LiveBootJournalStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  systemdDetected: boolean;
  liveBlame: Array<{
    unit: string;
    durationMs: number;
    status: string;
  }>;
  liveEntries: string[];
  restarts: Array<{
    id: string;
    unit: string;
    restartedAtIso: string;
    result: string;
  }>;
}

export const fetchLiveBootJournalStatus = (token: string | null) =>
  apiJsonRequest<LiveBootJournalStatusResponse>('/api/boot-journal/status', token, {
    errorFallback: 'Live Systemd-Boot & Journald Status konnte nicht geladen werden.',
  });

export const runLiveBootJournalAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/boot-journal/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Systemd-Boot & Journald Aktion fehlgeschlagen.',
  });

export interface LivePowerBurninStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  tariffEurPerKwh: number;
  spindownMinutes: number;
  burninJobs: Array<{
    id: string;
    device: string;
    mode: 'smart-extended' | 'badblocks-non-destructive' | 'nvme-selftest';
    stage: string;
    progressPct: number;
    badSectors: number;
    startedAtIso: string;
  }>;
}

export const fetchLivePowerBurninStatus = (token: string | null) =>
  apiJsonRequest<LivePowerBurninStatusResponse>('/api/power-burnin/status', token, {
    errorFallback: 'Live Energie- & SMART-Burn-In Status konnte nicht geladen werden.',
  });

export const runLivePowerBurninAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/power-burnin/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Energie- & SMART-Burn-In Aktion fehlgeschlagen.',
  });

export interface LiveDesktopWidgetsStateResponse {
  ok: boolean;
  version: string;
  codename: string;
  enabled: boolean;
  glassPreset: 'frost' | 'crystal' | 'obsidian';
  pinnedSplitTabs: string[];
  widgets: Array<{
    id: string;
    xPct: number;
    yPct: number;
    visible: boolean;
    compact: boolean;
  }>;
  updatedAtIso: string | null;
}

export const fetchLiveDesktopWidgetsState = (token: string | null) =>
  apiJsonRequest<LiveDesktopWidgetsStateResponse>('/api/desktop-widgets/state', token, {
    errorFallback: 'Desktop-Widgets-Status konnte nicht geladen werden.',
  });

export const saveLiveDesktopWidgetsState = (
  token: string | null,
  body: Record<string, unknown>
) =>
  apiJsonRequest<LiveDesktopWidgetsStateResponse>('/api/desktop-widgets/state', token, {
    method: 'POST',
    body,
    errorFallback: 'Desktop-Widgets-Status konnte nicht gespeichert werden.',
  });

// ==============================================================================
// v3.16.0 Glacia Hematopo: Self-Hosted App-Katalog & GPU, VFIO, Block-Target, HA-Failover & Canary-Freeze
// ==============================================================================
export interface LiveSelfHostedCatalogStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  driDetected: boolean;
  nvidiaDetected: boolean;
  dockerDetected: boolean;
  gpuProfile: 'intel-quicksync' | 'amd-vaapi' | 'nvidia-nvenc' | 'cpu-only';
  deployments: Array<{
    id: string;
    appId: string;
    pool: string;
    dataset: string;
    domain: string;
    gpuProfile: string;
    proxyScope: string;
    deployedAtIso: string;
    status: string;
  }>;
}

export const fetchLiveSelfHostedCatalogStatus = (token: string | null) =>
  apiJsonRequest<LiveSelfHostedCatalogStatusResponse>('/api/selfhosted-catalog/status', token, {
    errorFallback: 'Self-Hosted App-Katalog-Status konnte nicht geladen werden.',
  });

export const runLiveSelfHostedCatalogAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/selfhosted-catalog/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Self-Hosted App-Katalog-Aktion fehlgeschlagen.',
  });

export interface LiveVfioStudioStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  iommuDirDetected: boolean;
  livePciCount: number;
  iommuMode: 'iommu=pt' | 'iommu=force';
  bindings: Array<{
    id: string;
    pciAddress: string;
    pciId: string;
    label: string;
    mode: 'vfio-exclusive' | 'container-shared';
    targetVm: string;
    updatedAtIso: string;
  }>;
}

export const fetchLiveVfioStudioStatus = (token: string | null) =>
  apiJsonRequest<LiveVfioStudioStatusResponse>('/api/vfio-studio/status', token, {
    errorFallback: 'IOMMU/VFIO-Studio-Status konnte nicht geladen werden.',
  });

export const runLiveVfioStudioAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/vfio-studio/action', token, {
    method: 'POST',
    body,
    errorFallback: 'IOMMU/VFIO-Studio-Aktion fehlgeschlagen.',
  });

export interface LiveBlockTargetStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  targetcliDetected: boolean;
  nvmetDetected: boolean;
  targets: Array<{
    id: string;
    protocol: 'iscsi' | 'nvme-of-tcp' | 'nvme-of-rdma';
    qualifier: string;
    backingZvol: string;
    initiatorAcl: string;
    sizeGb: number;
    chapEnabled: boolean;
    port: number;
    updatedAtIso: string;
  }>;
}

export const fetchLiveBlockTargetStatus = (token: string | null) =>
  apiJsonRequest<LiveBlockTargetStatusResponse>('/api/block-target/status', token, {
    errorFallback: 'iSCSI/NVMe-oF Block-Target-Status konnte nicht geladen werden.',
  });

export const runLiveBlockTargetAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/block-target/action', token, {
    method: 'POST',
    body,
    errorFallback: 'iSCSI/NVMe-oF Block-Target-Aktion fehlgeschlagen.',
  });

export interface LiveHaFailoverStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  keepalivedDetected: boolean;
  vipAddress: string;
  interfaceName: string;
  peerHost: string;
  vrid: number;
  quorumOnline: boolean;
  drills: Array<{
    id: string;
    targetNode: string;
    vipAddress: string;
    switchoverMs: number;
    fencingVerified: boolean;
    executedAtIso: string;
  }>;
}

export const fetchLiveHaFailoverStatus = (token: string | null) =>
  apiJsonRequest<LiveHaFailoverStatusResponse>('/api/ha-failover/status', token, {
    errorFallback: 'Keepalived-VIP & HA-Failover-Status konnte nicht geladen werden.',
  });

export const runLiveHaFailoverAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/ha-failover/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Keepalived-VIP & HA-Failover-Aktion fehlgeschlagen.',
  });

export interface LiveCanaryFreezeStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  armed: boolean;
  autoSnapshotFreeze: boolean;
  autoSmbIsolate: boolean;
  renameThresholdPerMin: number;
  canaries: Array<{
    id: string;
    sharePath: string;
    filename: string;
    sha256Fingerprint: string;
    status: string;
    deployedAtIso: string;
  }>;
  incidents: Array<{
    id: string;
    dataset: string;
    snapshotCreated: string;
    smbIsolated: boolean;
    reactionMs: number;
    triggeredAtIso: string;
  }>;
}

export const fetchLiveCanaryFreezeStatus = (token: string | null) =>
  apiJsonRequest<LiveCanaryFreezeStatusResponse>('/api/canary-freeze/status', token, {
    errorFallback: 'Ransomware-Canary & Snapshot-Freeze-Status konnte nicht geladen werden.',
  });

export const runLiveCanaryFreezeAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/canary-freeze/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Ransomware-Canary & Snapshot-Freeze-Aktion fehlgeschlagen.',
  });

export interface LiveGithubOtaStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  repo: string;
  channel: 'mainline' | 'stable';
  autoCheckEnabled: boolean;
  lastCheckedIso: string;
  latestReleaseTag: string;
  latestVersion: string;
  latestCodename: string;
  latestBundleSha256: string;
  isoReleaseTag: string;
  updateAvailable: boolean;
  rollbacks: string[];
  history: Array<{
    id: string;
    repo: string;
    releaseTag: string;
    sha256: string;
    rollbackPoint: string;
    status: string;
    executedAtIso: string;
  }>;
}

export const fetchLiveGithubOtaStatus = (token: string | null) =>
  apiJsonRequest<LiveGithubOtaStatusResponse>('/api/github-ota/status', token, {
    errorFallback: 'GitHub-OTA-Updater-Status konnte nicht geladen werden.',
  });

export const runLiveGithubOtaAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/github-ota/action', token, {
    method: 'POST',
    body,
    errorFallback: 'GitHub-OTA-Updater-Aktion fehlgeschlagen.',
  });

export interface LiveRcloneCloudStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  rcloneInstalled: boolean;
  rcloneVersion: string;
  jobs: Array<{
    id: string;
    name: string;
    provider: string;
    sourcePath: string;
    remoteTarget: string;
    cryptEnabled: boolean;
    bwLimitDayMbps: number;
    bwLimitNightMbps: number;
    scheduleCron: string;
    updatedAtIso: string;
  }>;
  runs: Array<{
    id: string;
    jobId: string;
    mode: string;
    filesChecked: number;
    bytesDeltaMb: number;
    cryptVerified: boolean;
    executedAtIso: string;
  }>;
}

export const fetchLiveRcloneCloudStatus = (token: string | null) =>
  apiJsonRequest<LiveRcloneCloudStatusResponse>('/api/rclone-cloud/status', token, {
    errorFallback: 'Rclone- & S3-Multi-Cloud-Status konnte nicht geladen werden.',
  });

export const runLiveRcloneCloudAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/rclone-cloud/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Rclone- & S3-Multi-Cloud-Aktion fehlgeschlagen.',
  });

export interface LiveKvmSnapshotsStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  virshAvailable: boolean;
  liveDomains: string[];
  snapshots: Array<{
    id: string;
    vmName: string;
    snapName: string;
    quiesceFs: boolean;
    includeMemory: boolean;
    protectedBase: boolean;
    createdAtIso: string;
  }>;
  clones: Array<{
    id: string;
    sourceVm: string;
    targetVm: string;
    mode: string;
    regenerateMac: boolean;
    executedAtIso: string;
  }>;
  templates: Array<{
    id: string;
    templateName: string;
    adminUser: string;
    keyFingerprint: string;
    qemuGuestAgent: boolean;
    savedAtIso: string;
  }>;
}

export const fetchLiveKvmSnapshotsStatus = (token: string | null) =>
  apiJsonRequest<LiveKvmSnapshotsStatusResponse>('/api/kvm-snapshots/status', token, {
    errorFallback: 'KVM-Snapshot- & Cloud-Init-Status konnte nicht geladen werden.',
  });

export const runLiveKvmSnapshotsAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/kvm-snapshots/action', token, {
    method: 'POST',
    body,
    errorFallback: 'KVM-Snapshot- & Cloud-Init-Aktion fehlgeschlagen.',
  });

export interface LiveObservabilityStackStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  scrapeIntervalSec: number;
  retentionDays: number;
  otelEnabled: boolean;
  targets: Array<{
    id: string;
    jobName: string;
    endpoint: string;
    exporter: string;
    tlsVerify: boolean;
    savedAtIso: string;
  }>;
  alertDrills: Array<{
    id: string;
    alertName: string;
    receiver: string;
    severity: string;
    otelSpanId: string;
    triggeredAtIso: string;
  }>;
}

export const fetchLiveObservabilityStackStatus = (token: string | null) =>
  apiJsonRequest<LiveObservabilityStackStatusResponse>('/api/observability-stack/status', token, {
    errorFallback: 'Observability-Stack-Status konnte nicht geladen werden.',
  });

export const runLiveObservabilityStackAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/observability-stack/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Observability-Stack-Aktion fehlgeschlagen.',
  });

export interface LiveZeroTrustSiemStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  fidoKeys: Array<{
    id: string;
    label: string;
    user: string;
    residentKey: boolean;
    aaguid: string;
    enrolledAtIso: string;
  }>;
  sshCaFingerprint: string;
  issuedCerts: Array<{
    id: string;
    serial: number;
    principal: string;
    ttlHours: number;
    expiresAtIso: string;
    issuedAtIso: string;
  }>;
  siemTarget: {
    host: string;
    port: number;
    protocol: string;
    cefFormat: boolean;
    enabled: boolean;
  };
  siemTestLogs: Array<{
    id: string;
    host: string;
    port: number;
    protocol: string;
    sampleEvent: string;
    sentAtIso: string;
  }>;
}

export const fetchLiveZeroTrustSiemStatus = (token: string | null) =>
  apiJsonRequest<LiveZeroTrustSiemStatusResponse>('/api/zero-trust-siem/status', token, {
    errorFallback: 'Zero-Trust-FIDO2- & SIEM-Status konnte nicht geladen werden.',
  });

export const runLiveZeroTrustSiemAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/zero-trust-siem/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Zero-Trust-FIDO2- & SIEM-Aktion fehlgeschlagen.',
  });

// v3.18.0 Norda Numenio: Interaktive Live-Topologie & Alltags-Fokus-Deck
export interface LiveTopologyStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  discoveredInterfaces: Array<{ name: string; address: string; mac: string }>;
  pins: Array<{ id: string; nodeId: string; layer: string; note: string; pinnedAtIso: string }>;
  traces: Array<{ id: string; nodeId: string; layer: string; impactedCount: number; tracedAtIso: string }>;
}

export const fetchLiveTopologyStatus = (token: string | null) =>
  apiJsonRequest<LiveTopologyStatusResponse>('/api/live-topology/status', token, {
    errorFallback: 'Live-Topologie-Status konnte nicht geladen werden.',
  });

export const runLiveTopologyAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/live-topology/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Live-Topologie-Aktion fehlgeschlagen.',
  });

export interface LiveDailyFocusStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  completedTaskIds: string[];
  totalTasks: number;
  updatedAtIso: string | null;
  history: Array<{ taskId: string; completed: boolean; updatedAtIso: string }>;
}

export const fetchLiveDailyFocusStatus = (token: string | null) =>
  apiJsonRequest<LiveDailyFocusStatusResponse>('/api/daily-focus/status', token, {
    errorFallback: 'Alltags-Fokus-Status konnte nicht geladen werden.',
  });

export const runLiveDailyFocusAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/daily-focus/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Alltags-Fokus-Aktion fehlgeschlagen.',
  });

// v3.19.0 Arktika Limozo: Snapshot-Diff, Wartungs-Autopilot, Energie/PV & WireGuard-Mesh Flotte
export interface LiveSnapshotDiffStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  lastDiff: {
    dataset: string;
    baseSnapshot: string;
    targetSnapshot: string;
    deletedCount: number;
    modifiedCount: number;
    addedCount: number;
    reclaimableMb: number;
  };
  restores: Array<{ id: string; snapshot: string; filePath: string; restoreDir: string; restoredAtIso: string }>;
}

export const fetchLiveSnapshotDiffStatus = (token: string | null) =>
  apiJsonRequest<LiveSnapshotDiffStatusResponse>('/api/snapshot-diff/status', token, {
    errorFallback: 'Snapshot-Diff-Status konnte nicht geladen werden.',
  });

export const runLiveSnapshotDiffAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/snapshot-diff/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Snapshot-Diff-Aktion fehlgeschlagen.',
  });

export interface LiveMaintenanceAutopilotStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  policy: {
    enabled: boolean;
    quietStart: string;
    quietEnd: string;
    blockDuringActiveIo: boolean;
    autoHealLocksAndUnits: boolean;
    scrubDayOfMonth: number;
    smartShortWeekday: string;
    backupVerifyHours: number;
  };
  healRuns: Array<{ id: string; checkedChecks: number; remediatedCount: number; status: string; checkedAtIso: string }>;
}

export const fetchLiveMaintenanceAutopilotStatus = (token: string | null) =>
  apiJsonRequest<LiveMaintenanceAutopilotStatusResponse>('/api/maintenance-autopilot/status', token, {
    errorFallback: 'Wartungs-Autopilot-Status konnte nicht geladen werden.',
  });

export const runLiveMaintenanceAutopilotAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/maintenance-autopilot/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Wartungs-Autopilot-Aktion fehlgeschlagen.',
  });

export interface LiveEnergyPvStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  policy: {
    spindownMinutes: number;
    nvmeApstEnabled: boolean;
    cpuGovernor: 'powersave' | 'schedutil' | 'ondemand' | 'performance';
    pvSurplusEnabled: boolean;
    pvSurplusThresholdW: number;
    currentPvSurplusW: number;
    deferScrubUntilPv: boolean;
    deferBackupUntilPv: boolean;
    tariffEurPerKwh: number;
  };
}

export const fetchLiveEnergyPvStatus = (token: string | null) =>
  apiJsonRequest<LiveEnergyPvStatusResponse>('/api/energy-pv/status', token, {
    errorFallback: 'Energie- & PV-Status konnte nicht geladen werden.',
  });

export const runLiveEnergyPvAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/energy-pv/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Energie- & PV-Aktion fehlgeschlagen.',
  });

export interface LiveFleetMeshStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  peers: Array<{
    id: string;
    name: string;
    role: 'hub' | 'spoke';
    wgAddress: string;
    endpointHost: string;
    endpointPort: number;
    version: string;
    online: boolean;
    latencyMs: number;
  }>;
  rollouts: Array<{
    id: string;
    repo: string;
    releaseTag: string;
    strategy: 'canary' | 'rolling';
    haltOnError: boolean;
    targetPeerCount: number;
    stagedAtIso: string;
  }>;
}

export const fetchLiveFleetMeshStatus = (token: string | null) =>
  apiJsonRequest<LiveFleetMeshStatusResponse>('/api/fleet-mesh/status', token, {
    errorFallback: 'WireGuard-Mesh-Flottenstatus konnte nicht geladen werden.',
  });

export const runLiveFleetMeshAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/fleet-mesh/action', token, {
    method: 'POST',
    body,
    errorFallback: 'WireGuard-Mesh-Flottenaktion fehlgeschlagen.',
  });

// v3.20.0 Norda Podicepo: NVMe/PCIe/ZFS-ARC, Local Fulltext Search, Family Quotas, Global Activity Timeline & Mobile Emergency Ops
export interface LiveHwNvmeZfsStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  tuning: {
    arcMaxGb: number;
    arcMinGb: number;
    primarycache: 'all' | 'metadata' | 'none';
    l2arcWriteMaxMb: number;
    l2arcNoprefetch: boolean;
    prefetchEnabled: boolean;
  };
  nvmeDevices: Array<{
    device: string;
    model: string;
    pcieLinkCurrent: string;
    pcieLinkMax: string;
    wearPct: number;
    tbwWrittenTb: number;
    tbwRatedTb: number;
    tempC: number;
    criticalWarning: number;
  }>;
  arcHitRatioPct: number;
}

export const fetchLiveHwNvmeZfsStatus = (token: string | null) =>
  apiJsonRequest<LiveHwNvmeZfsStatusResponse>('/api/hw-nvme-zfs/status', token, {
    errorFallback: 'NVMe-/PCIe-/ZFS-ARC-Diagnose konnte nicht geladen werden.',
  });

export const runLiveHwNvmeZfsAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/hw-nvme-zfs/action', token, {
    method: 'POST',
    body,
    errorFallback: 'NVMe-/ZFS-ARC-Aktion fehlgeschlagen.',
  });

export interface LiveLocalSearchStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  scopes: string[];
  indexedFiles: number;
  ocrEnabled: boolean;
  exifEnabled: boolean;
  lastIndexedAtIso: string;
}

export const fetchLiveLocalSearchStatus = (token: string | null) =>
  apiJsonRequest<LiveLocalSearchStatusResponse>('/api/local-search/status', token, {
    errorFallback: 'Lokaler Suchindex-Status konnte nicht geladen werden.',
  });

export const runLiveLocalSearchAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/local-search/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Lokale Suchindex-Aktion fehlgeschlagen.',
  });

export interface LiveFamilyQuotasStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  members: Array<{
    id: string;
    username: string;
    role: 'admin' | 'family' | 'team' | 'guest';
    dataset: string;
    quotaGb: number;
    usedGb: number;
    softLimitPct: number;
    smbEnabled: boolean;
  }>;
}

export const fetchLiveFamilyQuotasStatus = (token: string | null) =>
  apiJsonRequest<LiveFamilyQuotasStatusResponse>('/api/family-quotas/status', token, {
    errorFallback: 'Familien- & Team-Kontingente konnten nicht geladen werden.',
  });

export const runLiveFamilyQuotasAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/family-quotas/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Kontingent-Aktion fehlgeschlagen.',
  });

export interface LiveActivityTimelineStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  retentionDays: number;
  events: Array<{
    id: string;
    tsIso: string;
    category: 'storage' | 'security' | 'network' | 'backup' | 'hardware' | 'quota';
    severity: 'info' | 'warn' | 'critical';
    actor: string;
    summary: string;
  }>;
}

export const fetchLiveActivityTimelineStatus = (token: string | null) =>
  apiJsonRequest<LiveActivityTimelineStatusResponse>('/api/activity-timeline/status', token, {
    errorFallback: 'Live-Aktivitäts-Zeitstrahl konnte nicht geladen werden.',
  });

export const runLiveActivityTimelineAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/activity-timeline/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Zeitstrahl-Aktion fehlgeschlagen.',
  });

export interface LiveMobileEmergencyStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  smbIsolated: boolean;
  scrubPaused: boolean;
  lastAction: { op: string; executedAtIso: string } | null;
}

export const fetchLiveMobileEmergencyStatus = (token: string | null) =>
  apiJsonRequest<LiveMobileEmergencyStatusResponse>('/api/mobile-emergency-ops/status', token, {
    errorFallback: 'Mobiler Notfallstatus konnte nicht geladen werden.',
  });

export const runLiveMobileEmergencyAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/mobile-emergency-ops/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Mobile Schnellaktion fehlgeschlagen.',
  });

// v3.21.0 Glacia Sterkorario: Capacity/RAID Planner, GPU Passthrough, Compose/Proxy Auto-TLS, Dual-NAS Failover & Webhook Router
export interface LiveCapacityPlannerStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  plan: {
    driveCount: number;
    driveTb: number;
    raidLevel: string;
    usedTb: number;
    annualGrowthTb: number;
    pricePerDriveEur: number;
    wattsPerDrive: number;
    kwhPriceEur: number;
    hotSpares: number;
  };
  history: Array<{ id: string; savedAtIso: string; summary: string }>;
}

export const fetchLiveCapacityPlannerStatus = (token: string | null) =>
  apiJsonRequest<LiveCapacityPlannerStatusResponse>('/api/capacity-raid-planner/status', token, {
    errorFallback: 'Kapazitäts- & RAID-Ausbauplan konnte nicht geladen werden.',
  });

export const runLiveCapacityPlannerAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/capacity-raid-planner/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Kapazitätsplaner-Aktion fehlgeschlagen.',
  });

export interface LiveGpuPassthroughStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  sriovVfs: number;
  devices: Array<{
    id: string;
    pciAddress: string;
    vendor: string;
    model: string;
    driver: string;
    iommuGroup: number;
    renderNode: string;
    mode: 'host-vaapi' | 'nvenc-container' | 'vfio-kvm' | 'sriov-vgpu';
    assignedTarget: string;
    maxTranscodeStreams: number;
    vramGb: number;
    tempC: number;
  }>;
}

export const fetchLiveGpuPassthroughStatus = (token: string | null) =>
  apiJsonRequest<LiveGpuPassthroughStatusResponse>('/api/gpu-passthrough-studio/status', token, {
    errorFallback: 'GPU-Passthrough-Status konnte nicht geladen werden.',
  });

export const runLiveGpuPassthroughAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/gpu-passthrough-studio/action', token, {
    method: 'POST',
    body,
    errorFallback: 'GPU-Passthrough-Aktion fehlgeschlagen.',
  });

export interface LiveComposeProxyStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  proxyEngine: 'caddy' | 'nginx';
  routes: Array<{
    id: string;
    stackName: string;
    domain: string;
    upstreamHost: string;
    upstreamPort: number;
    tlsMode: 'acme-letsencrypt' | 'internal-ca' | 'dns-01-wildcard';
    hstsEnabled: boolean;
    websocketEnabled: boolean;
    status: string;
  }>;
}

export const fetchLiveComposeProxyStatus = (token: string | null) =>
  apiJsonRequest<LiveComposeProxyStatusResponse>('/api/compose-proxy-tls/status', token, {
    errorFallback: 'Reverse-Proxy- & Auto-TLS-Status konnte nicht geladen werden.',
  });

export const runLiveComposeProxyAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/compose-proxy-tls/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Reverse-Proxy-Aktion fehlgeschlagen.',
  });

export interface LiveDualNasFailoverStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  config: {
    role: 'primary' | 'standby';
    vipCidr: string;
    peerHost: string;
    quorumWitness: 'qdevice-lan' | 'wireguard-arbiter' | 'two-node-fencing';
    rpoMinutes: number;
    autoFenceSplitBrain: boolean;
    syncState: string;
    lastDrDrillIso: string;
    lastDrResult: string;
  };
  drills: Array<{
    id: string;
    executedAtIso: string;
    mode: string;
    switchoverSec: number;
    quorumVotes: string;
    status: string;
  }>;
}

export const fetchLiveDualNasFailoverStatus = (token: string | null) =>
  apiJsonRequest<LiveDualNasFailoverStatusResponse>('/api/dual-nas-failover/status', token, {
    errorFallback: 'Dual-NAS-Failover-Status konnte nicht geladen werden.',
  });

export const runLiveDualNasFailoverAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/dual-nas-failover/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Dual-NAS-Failover-Aktion fehlgeschlagen.',
  });

export interface LiveWebhookRouterStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  channels: Array<{
    id: string;
    name: string;
    provider: 'ntfy' | 'matrix' | 'telegram' | 'webhook' | 'email';
    target: string;
    minSeverity: 'info' | 'warn' | 'critical';
    categories: string[];
    quietHoursRespect: boolean;
    enabled: boolean;
  }>;
  deliveries: Array<{
    id: string;
    channelId: string;
    channelName: string;
    provider: string;
    severity: string;
    sentAtIso: string;
    status: string;
  }>;
}

export const fetchLiveWebhookRouterStatus = (token: string | null) =>
  apiJsonRequest<LiveWebhookRouterStatusResponse>('/api/webhook-notify-router/status', token, {
    errorFallback: 'Webhook-Router-Status konnte nicht geladen werden.',
  });

export const runLiveWebhookRouterAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/webhook-notify-router/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Webhook-Router-Aktion fehlgeschlagen.',
  });

// =========================================================================
// v3.22.0 "Polusa Enanto" (Steinschmätzer) — Live Host API Clients
// =========================================================================

export interface LiveSecurityHardeningStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  score: number;
  openPorts: Array<{ port: number; service: string; scope: string; hardened: boolean }>;
  controls: Array<{ id: string; label: string; category: string; enabled: boolean; weight: number }>;
  bans: Array<{ ip: string; jail: string; hits: number; bannedAtIso: string; reason: string }>;
}

export const fetchLiveSecurityHardeningStatus = (token: string | null) =>
  apiJsonRequest<LiveSecurityHardeningStatusResponse>('/api/security-hardening-guard/status', token, {
    errorFallback: 'Sicherheits-Härtungs-Status konnte nicht geladen werden.',
  });

export const runLiveSecurityHardeningAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/security-hardening-guard/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Sicherheits-Härtungs-Aktion fehlgeschlagen.',
  });

export interface LiveAirGapVaultStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  rule32110: { copies: number; mediaTypes: number; offsiteCopies: number; airGappedCopies: number; zeroErrors: boolean };
  vaults: Array<{
    id: string;
    label: string;
    mountPath: string;
    encryptedLuks2: boolean;
    offsiteLocation: string;
    lastSyncIso: string;
    lastVerifyStatus: string;
    retentionDays: number;
    offlineAirGapped: boolean;
  }>;
  verifications: Array<{ id: string; vaultId: string; label: string; verifiedAtIso: string; checksumErrors: number; status: string }>;
}

export const fetchLiveAirGapVaultStatus = (token: string | null) =>
  apiJsonRequest<LiveAirGapVaultStatusResponse>('/api/airgap-backup-vault/status', token, {
    errorFallback: 'Air-Gap-USB-Tresor-Status konnte nicht geladen werden.',
  });

export const runLiveAirGapVaultAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/airgap-backup-vault/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Air-Gap-USB-Tresor-Aktion fehlgeschlagen.',
  });

export interface LiveDiskMigrationStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  activePlan: {
    poolName: string;
    oldDevice: string;
    newDevice: string;
    estimatedResilverHours: number;
    badblocksPrecheck: boolean;
    status: string;
  };
  migrations: Array<{
    id: string;
    sourceVendor: 'synology' | 'qnap' | 'truenas' | 'linux';
    sourceHost: string;
    targetPath: string;
    protocol: 'rsync-ssh' | 'zfs-send';
    estimatedGb: number;
    status: string;
  }>;
}

export const fetchLiveDiskMigrationStatus = (token: string | null) =>
  apiJsonRequest<LiveDiskMigrationStatusResponse>('/api/disk-migration-wizard/status', token, {
    errorFallback: 'Festplattentausch- & Migrations-Status konnte nicht geladen werden.',
  });

export const runLiveDiskMigrationAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/disk-migration-wizard/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Festplattentausch- & Migrations-Aktion fehlgeschlagen.',
  });

export interface LivePerfBottleneckStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  profile: {
    mtu: number;
    smbMultichannel: boolean;
    zfsPrefetch: boolean;
    containerMemGuardPct: number;
  };
  probes: Array<{ id: string; domain: string; valueLabel: string; thresholdLabel: string; status: 'ok' | 'warn' | 'info'; hint: string }>;
}

export const fetchLivePerfBottleneckStatus = (token: string | null) =>
  apiJsonRequest<LivePerfBottleneckStatusResponse>('/api/live-perf-bottleneck/status', token, {
    errorFallback: 'Performance- & Engpass-Status konnte nicht geladen werden.',
  });

export const runLivePerfBottleneckAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/live-perf-bottleneck/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Performance- & Engpass-Aktion fehlgeschlagen.',
  });

export interface LiveLocalMediaOcrStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  lastRunIso: string;
  rules: Array<{
    id: string;
    name: string;
    mode: 'photo-dedupe' | 'raw-preview' | 'paperless-ocr' | 'media-healthcheck';
    watchPath: string;
    schedule: string;
    processedCount: number;
    savedGb: number;
    enabled: boolean;
  }>;
}

export const fetchLiveLocalMediaOcrStatus = (token: string | null) =>
  apiJsonRequest<LiveLocalMediaOcrStatusResponse>('/api/local-media-ocr/status', token, {
    errorFallback: 'Medien- & OCR-Pipeline-Status konnte nicht geladen werden.',
  });

export const runLiveLocalMediaOcrAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/local-media-ocr/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Medien- & OCR-Pipeline-Aktion fehlgeschlagen.',
  });

// ============================================================================
// v3.23.0 Arktika Pluvio: 5 Live Host Studio Clients
// ============================================================================
export interface LiveZfsTpmKeyEscrowStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  tpmPresent: boolean;
  clevisActive: boolean;
  datasets: Array<{
    dataset: string;
    cipher: string;
    unlockMode: 'tpm2+passphrase' | 'tang-clevis' | 'yubikey-fido2' | 'passphrase-only';
    pcrBank: number[];
    keyLoaded: boolean;
    escrowVerified: boolean;
    lastRotatedIso: string;
  }>;
}

export const fetchLiveZfsTpmKeyEscrowStatus = (token: string | null) =>
  apiJsonRequest<LiveZfsTpmKeyEscrowStatusResponse>('/api/zfs-tpm-keyescrow/status', token, {
    errorFallback: 'ZFS-Verschlüsselungs- & TPM2-Status konnte nicht geladen werden.',
  });

export const runLiveZfsTpmKeyEscrowAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/zfs-tpm-keyescrow/action', token, {
    method: 'POST',
    body,
    errorFallback: 'ZFS-TPM2-Key-Escrow-Aktion fehlgeschlagen.',
  });

export interface LiveClientBackupHubStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  clients: Array<{
    id: string;
    name: string;
    protocol: 'timemachine' | 'borg' | 'restic';
    repoPath: string;
    quotaGb: number;
    usedGb: number;
    encrypted: boolean;
    lastSuccessIso: string;
    status: 'ok' | 'warn';
  }>;
}

export const fetchLiveClientBackupHubStatus = (token: string | null) =>
  apiJsonRequest<LiveClientBackupHubStatusResponse>('/api/client-backup-hub/status', token, {
    errorFallback: 'Client-Backup-Zentrale konnte nicht geladen werden.',
  });

export const runLiveClientBackupHubAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/client-backup-hub/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Client-Backup-Aktion fehlgeschlagen.',
  });

export interface LiveLanDnsAdblockStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  resolver: string;
  dotUpstream: string;
  blockedPct24h: number;
  queries24h: number;
  blocklists: Array<{ id: string; name: string; entries: number; enabled: boolean }>;
  records: Array<{ hostname: string; ipv4: string; type: string; splitHorizon: boolean }>;
  leases: Array<{ hostname: string; ipv4: string; mac: string; staticLease: boolean }>;
}

export const fetchLiveLanDnsAdblockStatus = (token: string | null) =>
  apiJsonRequest<LiveLanDnsAdblockStatusResponse>('/api/lan-dns-adblock/status', token, {
    errorFallback: 'Heimnetz-DNS- & Ad-Blocker-Status konnte nicht geladen werden.',
  });

export const runLiveLanDnsAdblockAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/lan-dns-adblock/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Heimnetz-DNS-Aktion fehlgeschlagen.',
  });

export interface LiveLocalRegistryMirrorStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  mirrors: Array<{
    id: string;
    name: string;
    kind: 'oci-registry' | 'pacman-cache' | 'git-mirror';
    upstreamUrl: string;
    localEndpoint: string;
    cacheQuotaGb: number;
    usedGb: number;
    hitRatioPct: number;
    lastSyncIso: string;
  }>;
}

export const fetchLiveLocalRegistryMirrorStatus = (token: string | null) =>
  apiJsonRequest<LiveLocalRegistryMirrorStatusResponse>('/api/local-registry-mirror/status', token, {
    errorFallback: 'OCI-Registry- & Pacman-Cache-Status konnte nicht geladen werden.',
  });

export const runLiveLocalRegistryMirrorAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/local-registry-mirror/action', token, {
    method: 'POST',
    body,
    errorFallback: 'OCI-Registry-/Mirror-Aktion fehlgeschlagen.',
  });

export interface LiveKvmCloudInitSandboxStatusResponse {
  ok: boolean;
  version: string;
  codename: string;
  hostname: string;
  checkedAt: string;
  sandboxes: Array<{
    id: string;
    name: string;
    template: 'arch-minimal' | 'debian-12' | 'ubuntu-2404-lts' | 'alpine-edge';
    vcpus: number;
    ramMb: number;
    vlanId: number;
    snapshotBase: string;
    isolatedNetwork: boolean;
    state: 'running' | 'paused';
    createdAtIso: string;
  }>;
}

export const fetchLiveKvmCloudInitSandboxStatus = (token: string | null) =>
  apiJsonRequest<LiveKvmCloudInitSandboxStatusResponse>('/api/kvm-cloudinit-sandbox/status', token, {
    errorFallback: 'KVM-Cloud-Init-Sandbox-Status konnte nicht geladen werden.',
  });

export const runLiveKvmCloudInitSandboxAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/kvm-cloudinit-sandbox/action', token, {
    method: 'POST',
    body,
    errorFallback: 'KVM-Sandbox-Aktion fehlgeschlagen.',
  });

// ============================================================================
// v3.24.0 Glacia Kalcario: 4 Live Host Studio Clients
// ============================================================================
export const fetchLivePxeBaremetalStatus = (token: string | null) =>
  apiJsonRequest<Record<string, unknown>>('/api/pxe-baremetal/status', token, {
    errorFallback: 'Bare-Metal-PXE-, Secure-Boot- & Burn-In-Status konnte nicht geladen werden.',
  });

export const runLivePxeBaremetalAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/pxe-baremetal/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Bare-Metal-PXE-/Burn-In-Aktion fehlgeschlagen.',
  });

export const fetchLiveNvrFrigateStatus = (token: string | null) =>
  apiJsonRequest<Record<string, unknown>>('/api/nvr-frigate/status', token, {
    errorFallback: 'NVR- & Frigate-Status konnte nicht geladen werden.',
  });

export const runLiveNvrFrigateAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/nvr-frigate/action', token, {
    method: 'POST',
    body,
    errorFallback: 'NVR-/Frigate-Aktion fehlgeschlagen.',
  });

export const fetchLiveSmarthomeGatewayStatus = (token: string | null) =>
  apiJsonRequest<Record<string, unknown>>('/api/smarthome-gateway/status', token, {
    errorFallback: 'Smart-Home-Gateway-Status konnte nicht geladen werden.',
  });

export const runLiveSmarthomeGatewayAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/smarthome-gateway/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Smart-Home-Gateway-Aktion fehlgeschlagen.',
  });

export const fetchLiveEdgeAiConsoleStatus = (token: string | null) =>
  apiJsonRequest<Record<string, unknown>>('/api/edge-ai-console/status', token, {
    errorFallback: 'Lokale Edge-KI-Konsole konnte nicht geladen werden.',
  });

export const runLiveEdgeAiConsoleAction = (token: string | null, body: Record<string, unknown>) =>
  apiJsonRequest<Record<string, unknown>>('/api/edge-ai-console/action', token, {
    method: 'POST',
    body,
    errorFallback: 'Edge-KI-Aktion fehlgeschlagen.',
  });













