import React, { useCallback, useEffect, useState } from 'react';
import {
  Play,
  Square,
  RotateCw,
  Terminal,
  Plus,
  X,
  Box,
  Layers,
  HardDrive,
  Network,
  Package,
  Trash2,
  Search,
  Pause,
  Monitor,
  FileCode2,
  Cpu,
  Download,
  RefreshCw,
  Power,
  Globe,
  GitBranch,
  Film,
  Rocket,
  Archive,
} from 'lucide-react';
import {
  AppStoreConfig,
  DockerContainer,
  DockerImage,
  DockerNetwork,
  DockerStack,
  DockerVolume,
  IommuConfig,
  IommuGroup,
  K3sClusterConfig,
  KvmVirtualMachine,
  LxdeContainer,
  NasState,
} from '../../types/nas';
import { LxdeContainersPanel } from './LxdeContainersPanel';
import { LiveHostPlatformPanel } from './LiveHostPlatformPanel';
import { IommuPassthroughPanel } from './IommuPassthroughPanel';
import { K3sClusterPanel } from './K3sClusterPanel';
import { AppStorePanel } from './AppStorePanel';
import { AppStoreStacksBackupPanel } from './AppStoreStacksBackupPanel';
import { AppStackDeployerPanel } from './AppStackDeployerPanel';
import { DockerBackupVaultPanel } from './DockerBackupVaultPanel';
import { GitRegistryHubPanel } from './GitRegistryHubPanel';
import { GpuTranscodingCenterPanel } from './GpuTranscodingCenterPanel';
import { PassthroughOrchestratorPanel } from './PassthroughOrchestratorPanel';
import { VirtLiveOpsPanel } from './VirtLiveOpsPanel';
import { PreFlightGuardPanel } from './PreFlightGuardPanel';
import { KvmCloudInitSnapshotPanel } from './KvmCloudInitSnapshotPanel';
import { KvmVmBackupVaultPanel } from './KvmVmBackupVaultPanel';
import { LiveNginxProxyTlsPanel } from './LiveNginxProxyTlsPanel';
import { LiveDockerComposeManagerPanel } from './LiveDockerComposeManagerPanel';
import {
  executeLiveAction,
  fetchLiveDockerLogs,
  LiveConnectionMode,
} from '../../utils/liveHostClient';
import { useExperienceMode } from '../../context/ExperienceModeContext';

interface DockerViewProps {
  state: NasState;
  onContainerAction: (id: string, action: 'start' | 'stop' | 'restart') => void;
  onAddContainer: (container: DockerContainer) => void;
  onDeleteContainer: (id: string) => void;
  onUpdateStacks: (stacks: DockerStack[]) => void;
  onUpdateImages: (images: DockerImage[]) => void;
  onUpdateVolumes: (volumes: DockerVolume[]) => void;
  onUpdateNetworks: (networks: DockerNetwork[]) => void;
  onUpdateK3s: (k3s: K3sClusterConfig) => void;
  onUpdateLxdeContainers: (containers: LxdeContainer[]) => void;
  onUpdateKvmVms: (vms: KvmVirtualMachine[]) => void;
  onUpdateIommuConfig: (cfg: IommuConfig) => void;
  onUpdateIommuGroups: (groups: IommuGroup[]) => void;
  onUpdateAppStore?: (cfg: AppStoreConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  dockerServiceActive?: boolean;
  k3sServiceActive?: boolean;
  onToggleContainerRuntime?: (runtime: 'docker' | 'k3s', enabled: boolean) => Promise<void> | void;
  initialSubTab?: string | null;
}

type DockerEngineMode = 'app-store' | 'stack-deployer' | 'update-guard' | 'app-backups' | 'app-proxy' | 'git-registry' | 'docker' | 'k3s' | 'lxde' | 'kvm' | 'iommu' | 'gpu';
type DockerDomainId = 'apps-containers' | 'cluster-desktop' | 'kvm-hardware';

const DOCKER_DOMAINS: Array<{
  id: DockerDomainId;
  label: string;
  modes: DockerEngineMode[];
}> = [
  {
    id: 'apps-containers',
    label: 'Apps & Container',
    modes: ['app-store', 'stack-deployer', 'docker', 'update-guard', 'app-backups', 'app-proxy', 'git-registry'],
  },
  {
    id: 'cluster-desktop',
    label: 'Cluster & Desktop',
    modes: ['k3s', 'lxde'],
  },
  {
    id: 'kvm-hardware',
    label: 'KVM, GPU & Passthrough',
    modes: ['kvm', 'iommu', 'gpu'],
  },
];

const VALID_DOCKER_MODES = new Set<string>(DOCKER_DOMAINS.flatMap((d) => d.modes));
function getDockerDomain(mode: DockerEngineMode): DockerDomainId {
  return DOCKER_DOMAINS.find((d) => d.modes.includes(mode))?.id ?? 'apps-containers';
}

const COMPOSE_TEMPLATES: Record<string, { label: string; servicesCount: number; yaml: string }> = {
  vaultwarden: {
    label: 'Vaultwarden (Bitwarden Server)',
    servicesCount: 1,
    yaml: `services:
  vaultwarden:
    image: vaultwarden/server:latest
    container_name: vaultwarden
    restart: unless-stopped
    environment:
      DOMAIN: "https://vault.arctis.local"
      SIGNUPS_ALLOWED: "false"
    volumes:
      - /srv/nvme-fast/@docker-volumes/vaultwarden:/data
    ports:
      - "8222:80"`,
  },
  jellyfin: {
    label: 'Jellyfin + VAAPI Hardware-Transcoding',
    servicesCount: 1,
    yaml: `services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    container_name: jellyfin-media
    restart: unless-stopped
    devices:
      - /dev/dri:/dev/dri
    volumes:
      - /srv/nvme-fast/@docker-volumes/jellyfin:/config
      - /srv/tank/medien:/media:ro
    ports:
      - "8096:8096"`,
  },
  monitoring: {
    label: 'Prometheus + Grafana + Node-Exporter',
    servicesCount: 3,
    yaml: `services:
  prometheus:
    image: prom/prometheus:latest
    restart: unless-stopped
    ports: ["9090:9090"]
  grafana:
    image: grafana/grafana-oss:latest
    restart: unless-stopped
    ports: ["3000:3000"]
  node-exporter:
    image: prom/node-exporter:latest
    network_mode: host
    restart: unless-stopped`,
  },
};

function generateLibvirtXml(vm: KvmVirtualMachine): string {
  return `<domain type='kvm'>
  <name>${vm.name}</name>
  <memory unit='GiB'>${vm.ramGb}</memory>
  <vcpu placement='static'>${vm.vcpus}</vcpu>
  <os${vm.uefiOvmf ? " firmware='efi'" : ''}>
    <type arch='x86_64' machine='pc-q35-9.1'>hvm</type>
    <boot dev='hd'/>
  </os>
  <features><acpi/><apic/></features>
  <cpu mode='host-passthrough' check='none'/>
  <devices>
    <disk type='${vm.diskPath.startsWith('/dev/') ? 'block' : 'file'}' device='disk'>
      <driver name='qemu' type='${vm.diskPath.startsWith('/dev/') ? 'raw' : 'qcow2'}' cache='none' io='native' discard='unmap'/>
      <source ${vm.diskPath.startsWith('/dev/') ? 'dev' : 'file'}='${vm.diskPath}'/>
      <target dev='vda' bus='virtio'/>
    </disk>
    <interface type='bridge'>
      <source bridge='${vm.bridge}'/>
      ${vm.vlanId ? `<vlan><tag id='${vm.vlanId}'/></vlan>` : ''}
      <model type='virtio'/>
    </interface>
    ${vm.tpm2 ? `<tpm model='tpm-crb'><backend type='emulator' version='2.0'/></tpm>` : ''}
    <graphics type='vnc' port='${vm.vncPort}' listen='0.0.0.0'/>
  </devices>
</domain>`;
}

export const DockerView: React.FC<DockerViewProps> = ({
  state,
  onContainerAction,
  onAddContainer,
  onDeleteContainer,
  onUpdateStacks,
  onUpdateImages,
  onUpdateVolumes,
  onUpdateNetworks,
  onUpdateK3s,
  onUpdateLxdeContainers,
  onUpdateKvmVms,
  onUpdateIommuConfig,
  onUpdateIommuGroups,
  onUpdateAppStore,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  dockerServiceActive = false,
  k3sServiceActive = false,
  onToggleContainerRuntime,
  initialSubTab = null,
}) => {
  const [engineMode, setEngineMode] = useState<DockerEngineMode>(() =>
    initialSubTab && VALID_DOCKER_MODES.has(initialSubTab)
      ? (initialSubTab as DockerEngineMode)
      : 'app-store'
  );

  useEffect(() => {
    if (initialSubTab && VALID_DOCKER_MODES.has(initialSubTab)) {
      setEngineMode(initialSubTab as DockerEngineMode);
    }
  }, [initialSubTab]);
  const [runtimeToggleBusy, setRuntimeToggleBusy] = useState(false);
  const [execBusy, setExecBusy] = useState(false);
  const [showK3sDeployModal, setShowK3sDeployModal] = useState(false);
  const [showLxdeModal, setShowLxdeModal] = useState(false);
  const [portainerTab, setPortainerTab] = useState<
    'containers' | 'stacks' | 'images' | 'volumes' | 'networks'
  >('containers');

  // Container controls
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'stopped'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [liveDockerLogs, setLiveDockerLogs] = useState<string | null>(null);
  const [loadingLiveLogs, setLoadingLiveLogs] = useState(false);
  const [execContainerId, setExecContainerId] = useState<string | null>(null);

  const loadLiveContainerLogs = useCallback(
    async (containerId: string) => {
      if (connectionMode !== 'live-host') return;
      setLoadingLiveLogs(true);
      try {
        const text = await fetchLiveDockerLogs(adminToken, containerId, 120);
        setLiveDockerLogs(text || '(Keine Log-Ausgaben vorhanden)');
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          setLiveDockerLogs('Admin-Anmeldung erforderlich, um Live-Container-Logs zu lesen.');
          onRequireAuth?.();
        } else {
          setLiveDockerLogs(err instanceof Error ? err.message : 'Logs konnten nicht geladen werden.');
        }
      } finally {
        setLoadingLiveLogs(false);
      }
    },
    [connectionMode, adminToken, onRequireAuth]
  );

  useEffect(() => {
    if (!selectedLogId || connectionMode !== 'live-host') {
      setLiveDockerLogs(null);
      return;
    }
    void loadLiveContainerLogs(selectedLogId);
  }, [selectedLogId, connectionMode, loadLiveContainerLogs]);
  const [execInput, setExecInput] = useState('');
  const [execHistory, setExecHistory] = useState<string[]>([
    '# Verbunden via docker exec -it /bin/sh (cgroups v2)',
    '# Beispielbefehle: ps aux | df -h | env | uptime | id',
  ]);
  const [showDeployModal, setShowDeployModal] = useState(false);

  // Deploy container form
  const [name, setName] = useState('');
  const [image, setImage] = useState('ghcr.io/gethomepage/homepage:latest');
  const [stack, setStack] = useState('utilities');
  const [ports, setPorts] = useState('3005:3000');
  const [volumes, setVolumes] = useState('/srv/nvme-fast/@docker-volumes/app:/app/config');
  const [network, setNetwork] = useState('arctis_proxy');

  // Stacks state
  const [activeStackId, setActiveStackId] = useState<string>(state.dockerStacks[0]?.id ?? '');
  const [showNewStackModal, setShowNewStackModal] = useState(false);
  const [newStackName, setNewStackName] = useState('');
  const [newStackYaml, setNewStackYaml] = useState(COMPOSE_TEMPLATES.vaultwarden.yaml);

  // Image / Volume / Network quick add
  const [pullImageRef, setPullImageRef] = useState('redis:7-alpine');
  const [newVolName, setNewVolName] = useState('');
  const [newVolPool, setNewVolPool] = useState('nvme-fast');
  const [newNetName, setNewNetName] = useState('');
  const [newNetDriver, setNewNetDriver] = useState<DockerNetwork['driver']>('bridge');
  const [newNetSubnet, setNewNetSubnet] = useState('172.30.0.0/24');

  // KVM / QEMU state
  const [showVmModal, setShowVmModal] = useState(false);
  const [xmlModalVm, setXmlModalVm] = useState<KvmVirtualMachine | null>(null);
  const [vmName, setVmName] = useState('');
  const [vmOs, setVmOs] = useState<KvmVirtualMachine['osType']>('Linux (Arch/Debian)');
  const [vmCpus, setVmCpus] = useState(4);
  const [vmRam, setVmRam] = useState(8);
  const [vmDiskGb, setVmDiskGb] = useState(80);
  const [vmBridge, setVmBridge] = useState('br0');
  const [vmVlan, setVmVlan] = useState('20');
  const [vmUefi, setVmUefi] = useState(true);
  const [vmTpm, setVmTpm] = useState(true);

  const runningCount = state.dockerContainers.filter((c) => c.status === 'running').length;
  const runningLxde = state.lxdeContainers.filter((c) => c.status === 'running').length;
  const totalMemMb = state.dockerContainers.reduce((acc, c) => acc + c.memoryMb, 0);
  const runningVms = state.kvmVms.filter((v) => v.status === 'running').length;
  const allocatedVcpus = state.kvmVms.reduce((acc, v) => acc + (v.status === 'running' ? v.vcpus : 0), 0);
  const allocatedRamGb = state.kvmVms.reduce((acc, v) => acc + (v.status === 'running' ? v.ramGb : 0), 0);

  const filteredContainers = state.dockerContainers.filter((c) => {
    const matchesQ =
      !searchQuery.trim() ||
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.image.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.stack.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesS = statusFilter === 'all' || c.status === statusFilter;
    return matchesQ && matchesS;
  });

  const selectedLogContainer = state.dockerContainers.find((c) => c.id === selectedLogId);
  const execContainer = state.dockerContainers.find((c) => c.id === execContainerId);
  const activeStack =
    state.dockerStacks.find((s) => s.id === activeStackId) ?? state.dockerStacks[0] ?? null;

  const handleDeploy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !image.trim()) return;
    onAddContainer({
      id: `cnt-${Date.now()}`,
      name: name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
      image: image.trim(),
      stack: stack.trim() || 'custom',
      status: 'running',
      ports: ports.trim() || '—',
      volumes: volumes.trim() || '—',
      network: network || 'arctis_proxy',
      cpuPct: 0.8,
      memoryMb: 128,
      uptime: 'Gerade gestartet',
      restartPolicy: 'unless-stopped',
      recentLogs: [
        `[${new Date().toLocaleTimeString('de-DE')}] INFO: Image ${image.trim()} pulled & verified`,
        `[${new Date().toLocaleTimeString('de-DE')}] INFO: Container started on cgroups v2 (overlay2 / btrfs)`,
      ],
    });
    setName('');
    setShowDeployModal(false);
  };

  const handleBulkAction = (action: 'start' | 'stop' | 'restart') => {
    selectedIds.forEach((id) => onContainerAction(id, action));
    onNotify(`Aktion "${action}" für ${selectedIds.length} Container ausgeführt.`);
    setSelectedIds([]);
  };

  const handleExecCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = execInput.trim();
    if (!cmd || !execContainer) return;
    if (cmd === 'clear') {
      setExecHistory([]);
      setExecInput('');
      return;
    }
    if (connectionMode === 'live-host') {
      setExecBusy(true);
      setExecHistory((prev) => [...prev, `root@${execContainer.name}:/# ${cmd}`]);
      setExecInput('');
      try {
        const res = await executeLiveAction(adminToken, 'docker_exec', {
          containerId: execContainer.id,
          command: cmd,
        });
        const out = typeof res.output === 'string' && res.output.trim()
          ? res.output.trimEnd()
          : res.message || '(Ausgeführt, keine Ausgabe)';
        setExecHistory((prev) => [...prev, out]);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          setExecHistory((prev) => [...prev, '[Fehler] Admin-Anmeldung erforderlich.']);
        } else {
          setExecHistory((prev) => [
            ...prev,
            `[Fehler] ${err instanceof Error ? err.message : 'docker exec fehlgeschlagen.'}`,
          ]);
        }
      } finally {
        setExecBusy(false);
      }
      return;
    }
    let out = `sh: ${cmd}: ausgeführt (Exit 0)`;
    if (cmd === 'ps aux' || cmd === 'ps') {
      out = `PID   USER     TIME  COMMAND\n  1   root     0:14  /init --service=${execContainer.name}\n 42   app      1:03  worker --threads=4 --network=${execContainer.network}`;
    } else if (cmd === 'df -h') {
      out = `Filesystem      Size  Used Avail Use% Mounted on\noverlay         3.8T  1.1T  2.7T  29% /\n/dev/nvme0n1p2  3.8T  1.1T  2.7T  29% /data`;
    } else if (cmd === 'id') {
      out = 'uid=1000(arctis) gid=1000(arctis) groups=1000(arctis),984(docker)';
    } else if (cmd === 'uptime') {
      out = ` 07:15:00 up ${execContainer.uptime},  load average: 0.14, 0.19, 0.17`;
    } else if (cmd === 'env') {
      out = `HOSTNAME=${execContainer.name}\nSTACK=${execContainer.stack}\nTZ=Europe/Berlin\nDOCKER_NETWORK=${execContainer.network}`;
    }
    setExecHistory((prev) => [...prev, `root@${execContainer.name}:/# ${cmd}`, out]);
    setExecInput('');
  };

  const handleCreateStack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStackName.trim()) return;
    const servicesCount = Math.max(
      1,
      (newStackYaml.match(/^\s{2}[a-zA-Z0-9_-]+:\s*$/gm) || []).length
    );
    const created: DockerStack = {
      id: `stk-${Date.now()}`,
      name: newStackName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
      status: 'active',
      servicesCount,
      composeYaml: newStackYaml,
      updatedAt: 'Gerade eben',
    };
    onUpdateStacks([created, ...state.dockerStacks]);
    setActiveStackId(created.id);
    setNewStackName('');
    setShowNewStackModal(false);
    onNotify(`Compose Stack "${created.name}" bereitgestellt (docker compose up -d).`);
  };

  const handlePullImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pullImageRef.trim()) return;
    const [repo, tag = 'latest'] = pullImageRef.trim().split(':');
    const isLive = connectionMode === 'live-host';
    onUpdateImages([
      {
        id: `img-${Date.now()}`,
        repository: repo,
        tag,
        sizeMb: isLive ? 0 : Math.floor(45 + Math.random() * 420),
        created: isLive ? 'Pull gestartet...' : 'Gerade eben',
        inUse: false,
      },
      ...state.dockerImages,
    ]);
    if (!isLive) {
      onNotify(`Image "${repo}:${tag}" erfolgreich geladen (docker pull).`);
    }
    setPullImageRef('');
  };

  const handleCreateVm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vmName.trim()) return;
    const slug = vmName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const isLive = connectionMode === 'live-host';
    const created: KvmVirtualMachine = {
      id: `vm-${Date.now()}`,
      name: slug,
      osType: vmOs,
      status: isLive ? 'stopped' : 'running',
      vcpus: vmCpus,
      ramGb: vmRam,
      diskPath: isLive ? `/var/lib/libvirt/images/${slug}.qcow2` : `/dev/zvol/tank/vms/${slug}`,
      diskSizeGb: vmDiskGb,
      bridge: vmBridge,
      vlanId: vmVlan.trim() ? Number(vmVlan) : null,
      uefiOvmf: vmUefi,
      tpm2: vmTpm,
      autostart: true,
      vncPort: 5900 + state.kvmVms.length + 1,
      cpuUsagePct: isLive ? 0 : 4.2,
      ipAddress: isLive ? 'DHCP (ausstehend)' : `10.10.${vmVlan.trim() || '20'}.${60 + state.kvmVms.length}`,
    };
    onUpdateKvmVms([created, ...state.kvmVms]);
    setVmName('');
    setShowVmModal(false);
    if (!isLive) {
      onNotify(`KVM/QEMU VM "${created.name}" auf ZVOL erstellt & gestartet (Vorschau).`);
    }
  };

  const { isDailyMode, setExperienceMode } = useExperienceMode();
  const activeDockerDomain = getDockerDomain(engineMode);
  const dailyDockerModes: DockerEngineMode[] = ['app-store', 'docker', 'stack-deployer', 'kvm'];
  const currentDomainModes = isDailyMode
    ? dailyDockerModes.includes(engineMode)
      ? dailyDockerModes
      : [...dailyDockerModes, engineMode]
    : DOCKER_DOMAINS.find((d) => d.id === activeDockerDomain)?.modes ?? DOCKER_DOMAINS[0].modes;
  const hiddenDockerModesCount = isDailyMode
    ? Math.max(0, DOCKER_DOMAINS.reduce((acc, d) => acc + d.modes.length, 0) - currentDomainModes.length)
    : 0;

  return (
    <div className="space-y-6">
      {/* Structured 3-Domain Navigation (focused single-row in Everyday Mode) */}
      <div className="space-y-2.5">
        {!isDailyMode && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
              {DOCKER_DOMAINS.map((dom) => {
                const isActive = dom.id === activeDockerDomain;
                return (
                  <button
                    key={dom.id}
                    type="button"
                    onClick={() => {
                      if (!dom.modes.includes(engineMode)) {
                        setEngineMode(dom.modes[0]);
                      }
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {dom.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] rounded-lg">
          {currentDomainModes.includes('app-store') && (
          <button
            type="button"
            onClick={() => setEngineMode('app-store')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'app-store'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            App-Store (1-Klick) · {state.appStore?.installedApps?.length || 0}
          </button>
          )}
          {currentDomainModes.includes('docker') && (
          <button
            type="button"
            onClick={() => setEngineMode('docker')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'docker'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            Docker Studio · {runningCount}/{state.dockerContainers.length}
          </button>
          )}
          {currentDomainModes.includes('stack-deployer') && (
          <button
            type="button"
            onClick={() => setEngineMode('stack-deployer')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'stack-deployer'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Rocket className="w-3.5 h-3.5" />
            1-Klick-Stacks (ZFS/GPU)
          </button>
          )}
          {currentDomainModes.includes('update-guard') && (
          <button
            type="button"
            onClick={() => setEngineMode('update-guard')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'update-guard'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Update-Wächter &amp; Compose
          </button>
          )}
          {currentDomainModes.includes('app-backups') && (
          <button
            type="button"
            onClick={() => setEngineMode('app-backups')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'app-backups'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            App-Backups &amp; DB-Tresor
          </button>
          )}
          {currentDomainModes.includes('app-proxy') && (
          <button
            type="button"
            onClick={() => setEngineMode('app-proxy')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'app-proxy'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            App-Portal &amp; Auto-SSL
          </button>
          )}
          {currentDomainModes.includes('git-registry') && (
          <button
            type="button"
            onClick={() => setEngineMode('git-registry')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'git-registry'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            Git &amp; Registry-Hub
          </button>
          )}
          {currentDomainModes.includes('k3s') && (
          <button
            type="button"
            onClick={() => setEngineMode('k3s')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'k3s'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            K3s Kubernetes · {state.k3s.nodes.filter((n) => n.status === 'Ready').length}/{state.k3s.nodes.length}
          </button>
          )}
          {currentDomainModes.includes('lxde') && (
          <button
            type="button"
            onClick={() => setEngineMode('lxde')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'lxde'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            LXDE Desktop-Container · {runningLxde}/{state.lxdeContainers.length}
          </button>
          )}
          {currentDomainModes.includes('kvm') && (
          <button
            type="button"
            onClick={() => setEngineMode('kvm')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'kvm'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            KVM / QEMU VMs · {runningVms}/{state.kvmVms.length}
          </button>
          )}
          {currentDomainModes.includes('iommu') && (
          <button
            type="button"
            onClick={() => setEngineMode('iommu')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'iommu'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            IOMMU / VFIO Passthrough · {state.iommuGroups.flatMap((g) => g.devices).filter((d) => d.vfioBound).length}
          </button>
          )}
          {currentDomainModes.includes('gpu') && (
          <button
            type="button"
            onClick={() => setEngineMode('gpu')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'gpu'
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            GPU &amp; Transcoding
          </button>
          )}
          {hiddenDockerModesCount > 0 && (
            <button
              type="button"
              onClick={() => setExperienceMode('expert')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-dashed border-slate-300 dark:border-white/[0.16] text-slate-600 dark:text-slate-300 hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors whitespace-nowrap shrink-0"
            >
              + {hiddenDockerModesCount} Experten-Tabs
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {engineMode === 'docker' ? (
            <>
              <button
                type="button"
                onClick={() => setShowNewStackModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg whitespace-nowrap shrink-0"
              >
                <Layers className="w-3.5 h-3.5" />
                Compose Stack
              </button>
              <button
                type="button"
                onClick={() => setShowDeployModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Container erstellen
              </button>
            </>
          ) : engineMode === 'k3s' ? (
            <button
              type="button"
              onClick={() => setShowK3sDeployModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              K3s Workload ausrollen
            </button>
          ) : engineMode === 'lxde' ? (
            <button
              type="button"
              onClick={() => setShowLxdeModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Neuer LXDE Container
            </button>
          ) : engineMode === 'kvm' ? (
            <button
              type="button"
              onClick={() => setShowVmModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Neue KVM / QEMU VM
            </button>
          ) : null}
        </div>
      </div>
      </div>

      {/* Kompakter Pre-Flight-Check für Docker, K3s, KVM, IOMMU/VFIO & GPU-Render-Nodes */}
      <PreFlightGuardPanel
        connectionMode={connectionMode}
        adminToken={adminToken}
        hostname={state.hostname}
        defaultScope="virtualization"
        compact
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {(engineMode === 'docker' || engineMode === 'k3s' || engineMode === 'kvm') && (
        <VirtLiveOpsPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* ================================================================= */}
      {/* MODE 1: PORTAINER-STYLE DOCKER ENVIRONMENT                        */}
      {/* ================================================================= */}
      {engineMode === 'docker' && (
        <div className="space-y-5">
          {/* On-Demand Docker Runtime Control Banner */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Power
                  className={`w-4 h-4 ${
                    dockerServiceActive ? 'text-emerald-500' : 'text-slate-400'
                  }`}
                />
                <span>
                  Docker Engine (docker.service):{' '}
                  <span
                    className={
                      dockerServiceActive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {dockerServiceActive ? 'Aktiv' : 'Deaktiviert (On-Demand)'}
                  </span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dockerServiceActive
                  ? 'Docker Daemon läuft aktiv. Zum Ressourcensparen kann der Dienst jederzeit gestoppt und aus dem Autostart entfernt werden.'
                  : 'Standardmäßig ausgeschaltet, um RAM und CPU auf dem NAS zu schonen. Erst aktivieren, wenn Docker-Container genutzt werden.'}
              </p>
            </div>
            {onToggleContainerRuntime && (
              <button
                type="button"
                disabled={runtimeToggleBusy}
                onClick={async () => {
                  setRuntimeToggleBusy(true);
                  try {
                    await onToggleContainerRuntime('docker', !dockerServiceActive);
                  } finally {
                    setRuntimeToggleBusy(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                  dockerServiceActive
                    ? 'border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
                    : 'text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {runtimeToggleBusy
                  ? 'Wird umgeschaltet...'
                  : dockerServiceActive
                  ? 'Docker stoppen & deaktivieren'
                  : 'Docker Engine aktivieren'}
              </button>
            )}
          </section>

          {/* Portainer Environment KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              {
                key: 'containers' as const,
                label: 'Container',
                value: `${runningCount} / ${state.dockerContainers.length}`,
                sub: `${totalMemMb} MB RAM`,
                icon: Box,
              },
              {
                key: 'stacks' as const,
                label: 'Compose Stacks',
                value: `${state.dockerStacks.length}`,
                sub: `${state.dockerStacks.filter((s) => s.status === 'active').length} aktiv`,
                icon: Layers,
              },
              {
                key: 'images' as const,
                label: 'Images',
                value: `${state.dockerImages.length}`,
                sub: `${(state.dockerImages.reduce((a, i) => a + i.sizeMb, 0) / 1024).toFixed(2)} GB`,
                icon: Package,
              },
              {
                key: 'volumes' as const,
                label: 'Volumes',
                value: `${state.dockerVolumes.length}`,
                sub: `${state.dockerVolumes.reduce((a, v) => a + v.sizeGb, 0)} GB belegt`,
                icon: HardDrive,
              },
              {
                key: 'networks' as const,
                label: 'Netzwerke',
                value: `${state.dockerNetworks.length}`,
                sub: 'bridge / macvlan',
                icon: Network,
              },
            ].map((card) => {
              const Icon = card.icon;
              const active = portainerTab === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setPortainerTab(card.key)}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#0A0A0A] border-[#0067C0] dark:border-[#4CC2FF]'
                      : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{card.label}</span>
                    <Icon
                      className={`w-4 h-4 ${
                        active ? 'text-[#0067C0] dark:text-[#4CC2FF]' : 'text-slate-400'
                      }`}
                    />
                  </div>
                  <div className="mt-2 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {card.value}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">{card.sub}</div>
                </button>
              );
            })}
          </div>

          {/* PORTAINER TAB 1: CONTAINERS */}
          {portainerTab === 'containers' && (
            <div className="space-y-4">
              <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                {/* Portainer Toolbar */}
                <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Container, Image oder Stack filtern..."
                        className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg w-60"
                      />
                    </div>
                    <select
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(e.target.value as 'all' | 'running' | 'stopped')
                      }
                      className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    >
                      <option value="all">Alle Status</option>
                      <option value="running">Läuft</option>
                      <option value="stopped">Gestoppt</option>
                    </select>
                  </div>

                  {selectedIds.length > 0 ? (
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-slate-500 mr-1">{selectedIds.length} gewählt:</span>
                      <button
                        type="button"
                        onClick={() => handleBulkAction('start')}
                        className="px-2.5 py-1 font-medium text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 rounded-md"
                      >
                        Start
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkAction('stop')}
                        className="px-2.5 py-1 font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-md"
                      >
                        Stop
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkAction('restart')}
                        className="px-2.5 py-1 font-medium text-[#0067C0] dark:text-[#4CC2FF] border border-slate-200 dark:border-white/[0.14] rounded-md"
                      >
                        Restart
                      </button>
                    </div>
                  ) : (
                    <div className="text-[11px] font-mono text-slate-500">
                      Endpoint: local (unix:///var/run/docker.sock · overlay2)
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                      <tr>
                        <th className="py-2.5 pl-5 pr-2 w-8">
                          <input
                            type="checkbox"
                            checked={
                              filteredContainers.length > 0 &&
                              selectedIds.length === filteredContainers.length
                            }
                            onChange={(e) =>
                              setSelectedIds(
                                e.target.checked ? filteredContainers.map((c) => c.id) : []
                              )
                            }
                            className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                          />
                        </th>
                        <th className="py-2.5 px-3 font-medium">Name &amp; Stack</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium">Image &amp; Netzwerk</th>
                        <th className="py-2.5 px-3 font-medium">Ports</th>
                        <th className="py-2.5 px-3 font-medium text-right">CPU / RAM</th>
                        <th className="py-2.5 px-5 font-medium text-right">Quick Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                      {filteredContainers.map((cnt) => (
                        <tr
                          key={cnt.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]"
                        >
                          <td className="py-3 pl-5 pr-2">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(cnt.id)}
                              onChange={(e) =>
                                setSelectedIds((prev) =>
                                  e.target.checked
                                    ? [...prev, cnt.id]
                                    : prev.filter((id) => id !== cnt.id)
                                )
                              }
                              className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                            />
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {cnt.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Stack: <span className="font-mono">{cnt.stack}</span> ·{' '}
                              {cnt.restartPolicy}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs">
                            <span
                              className={`font-semibold ${
                                cnt.status === 'running'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {cnt.status === 'running' ? 'running' : 'exited'}
                            </span>
                            <div className="font-mono text-[11px] text-slate-500">{cnt.uptime}</div>
                          </td>
                          <td className="py-3 px-3 text-xs font-mono">
                            <div className="text-slate-800 dark:text-slate-200 truncate max-w-[220px]">
                              {cnt.image}
                            </div>
                            <div className="text-[11px] text-slate-500">{cnt.network}</div>
                          </td>
                          <td className="py-3 px-3 text-xs font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                            {cnt.ports}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                            {cnt.cpuPct.toFixed(1)}% · {cnt.memoryMb} MB
                          </td>
                          <td className="py-3 px-5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {cnt.status === 'running' ? (
                                <button
                                  type="button"
                                  onClick={() => onContainerAction(cnt.id, 'stop')}
                                  title="Stoppen"
                                  className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-600 dark:text-slate-300 hover:text-red-500"
                                >
                                  <Square className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onContainerAction(cnt.id, 'start')}
                                  title="Starten"
                                  className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-emerald-600"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onContainerAction(cnt.id, 'restart')}
                                title="Neustarten"
                                className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-600 dark:text-slate-300 hover:text-[#0067C0] dark:hover:text-[#4CC2FF]"
                              >
                                <RotateCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setExecContainerId(null);
                                  setSelectedLogId(cnt.id === selectedLogId ? null : cnt.id);
                                }}
                                title="Logs anzeigen"
                                className={`p-1.5 border rounded-md ${
                                  selectedLogId === cnt.id
                                    ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                                    : 'border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <FileCode2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLogId(null);
                                  setExecContainerId(cnt.id === execContainerId ? null : cnt.id);
                                }}
                                title="Exec Konsole (/bin/sh)"
                                className={`p-1.5 border rounded-md ${
                                  execContainerId === cnt.id
                                    ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                                    : 'border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <Terminal className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteContainer(cnt.id)}
                                title="Container entfernen"
                                className="p-1.5 text-slate-400 hover:text-red-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Logs Viewer */}
              {selectedLogContainer && (
                <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                      docker logs --tail 120 {selectedLogContainer.name}
                      {connectionMode === 'live-host' ? ' · Live Arch-Host' : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {connectionMode === 'live-host' && (
                        <button
                          type="button"
                          onClick={() => void loadLiveContainerLogs(selectedLogContainer.id)}
                          disabled={loadingLiveLogs}
                          className="inline-flex items-center gap-1 text-xs text-[#0067C0] dark:text-[#4CC2FF] hover:underline disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${loadingLiveLogs ? 'animate-spin' : ''}`} />
                          Aktualisieren
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedLogId(null)}
                        className="text-xs text-slate-400 hover:text-slate-200"
                      >
                        Schließen
                      </button>
                    </div>
                  </div>
                  <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto max-h-72 border border-white/[0.1] whitespace-pre-wrap">
                    {connectionMode === 'live-host'
                      ? loadingLiveLogs && !liveDockerLogs
                        ? 'Lade Live-Logs vom Arch-Host...'
                        : liveDockerLogs ?? selectedLogContainer.recentLogs.join('\n')
                      : selectedLogContainer.recentLogs.join('\n')}
                  </pre>
                </section>
              )}

              {/* Interactive Exec Console */}
              {execContainer && (
                <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                      docker exec -it {execContainer.name} /bin/sh
                    </span>
                    <button
                      type="button"
                      onClick={() => setExecContainerId(null)}
                      className="text-xs text-slate-400 hover:text-slate-200"
                    >
                      Konsole trennen
                    </button>
                  </div>
                  <pre className="p-4 bg-[#050505] text-emerald-300 font-mono text-xs leading-relaxed rounded-lg overflow-auto border border-white/[0.1] max-h-56">
                    {execHistory.join('\n')}
                  </pre>
                  <form onSubmit={handleExecCommand} className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">
                      root@{execContainer.name}:/#
                    </span>
                    <input
                      type="text"
                      value={execInput}
                      onChange={(e) => setExecInput(e.target.value)}
                      placeholder="ps aux | df -h | env | uptime | id | clear"
                      className="flex-1 px-3 py-1.5 font-mono text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={execBusy}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
                    >
                      {execBusy ? 'Läuft...' : 'Ausführen'}
                    </button>
                  </form>
                </section>
              )}
            </div>
          )}

          {/* PORTAINER TAB 2: COMPOSE STACKS */}
          {portainerTab === 'stacks' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-2 h-fit">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-white/[0.08]">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Docker Compose Stacks
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewStackModal(true)}
                    className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                  >
                    + Neu
                  </button>
                </div>
                {state.dockerStacks.map((stk) => (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => setActiveStackId(stk.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      activeStack?.id === stk.id
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                        : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {stk.name}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          stk.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {stk.status === 'active' ? 'Aktiv' : 'Gestoppt'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                      {stk.servicesCount} Services · {stk.updatedAt}
                    </div>
                  </button>
                ))}
              </section>

              {activeStack && (
                <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                    <div>
                      <h3 className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                        /srv/docker/stacks/{activeStack.name}/docker-compose.yml
                      </h3>
                      <p className="text-xs text-slate-500">
                        Web-Editor mit Live-Deployment via <span className="font-mono">docker compose up -d --remove-orphans</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const nextStatus = activeStack.status === 'active' ? 'inactive' : 'active';
                          onUpdateStacks(
                            state.dockerStacks.map((s) =>
                              s.id === activeStack.id
                                ? { ...s, status: nextStatus, updatedAt: 'Gerade eben' }
                                : s
                            )
                          );
                          onNotify(
                            nextStatus === 'active'
                              ? `Stack "${activeStack.name}" gestartet (compose up -d).`
                              : `Stack "${activeStack.name}" gestoppt (compose down).`
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg"
                      >
                        {activeStack.status === 'active' ? 'Stack stoppen' : 'Stack starten'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNotify(
                            `Stack "${activeStack.name}" aktualisiert & neu ausgerollt (docker compose up -d).`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Stack aktualisieren
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={14}
                    value={activeStack.composeYaml}
                    onChange={(e) =>
                      onUpdateStacks(
                        state.dockerStacks.map((s) =>
                          s.id === activeStack.id ? { ...s, composeYaml: e.target.value } : s
                        )
                      )
                    }
                    className="w-full p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg border border-white/[0.12] focus:outline-none focus:border-[#4CC2FF]"
                  />
                </section>
              )}
            </div>
          )}

          {/* PORTAINER TAB 3: IMAGES */}
          {portainerTab === 'images' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <form onSubmit={handlePullImage} className="flex items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={pullImageRef}
                    onChange={(e) => setPullImageRef(e.target.value)}
                    placeholder="z. B. ghcr.io/immich-app/immich-server:release"
                    className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg w-72"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Image ziehen
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => {
                    const unused = state.dockerImages.filter((i) => !i.inUse).length;
                    onUpdateImages(state.dockerImages.filter((i) => i.inUse));
                    onNotify(`${unused} unbenutzte Docker Images bereinigt (docker image prune).`);
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
                >
                  Unbenutzte Images bereinigen
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 border-b border-slate-100 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2.5 px-6 font-medium">Repository</th>
                      <th className="py-2.5 px-4 font-medium">Tag</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                      <th className="py-2.5 px-4 font-medium text-right">Größe</th>
                      <th className="py-2.5 px-6 font-medium text-right">Aktion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                    {state.dockerImages.map((img) => (
                      <tr key={img.id}>
                        <td className="py-3 px-6 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {img.repository}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                          {img.tag}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={
                              img.inUse
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-slate-400'
                            }
                          >
                            {img.inUse ? 'In Verwendung' : 'Ungenutzt'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {img.sizeMb} MB
                        </td>
                        <td className="py-3 px-6 text-right">
                          <button
                            type="button"
                            disabled={img.inUse}
                            onClick={() => {
                              onUpdateImages(state.dockerImages.filter((i) => i.id !== img.id));
                              onNotify(`Image ${img.repository}:${img.tag} gelöscht.`);
                            }}
                            className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* PORTAINER TAB 4: VOLUMES */}
          {portainerTab === 'volumes' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newVolName.trim()) return;
                  const clean = newVolName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '_');
                  onUpdateVolumes([
                    ...state.dockerVolumes,
                    {
                      id: `vol-${Date.now()}`,
                      name: clean,
                      driver: 'local (Btrfs/ZFS)',
                      mountpoint: `/srv/${newVolPool}/@docker-volumes/${clean}`,
                      pool: newVolPool,
                      sizeGb: 0,
                    },
                  ]);
                  setNewVolName('');
                  onNotify(`Docker Volume "${clean}" auf Pool ${newVolPool} erstellt.`);
                }}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <input
                  type="text"
                  value={newVolName}
                  onChange={(e) => setNewVolName(e.target.value)}
                  placeholder="Neuer Volume-Name (z. B. postgres_data)"
                  className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg w-64"
                />
                <select
                  value={newVolPool}
                  onChange={(e) => setNewVolPool(e.target.value)}
                  className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  {state.pools.map((p) => (
                    <option key={p.id} value={p.name}>
                      Pool: {p.name} ({p.fsType})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                >
                  + Volume anlegen
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
                {state.dockerVolumes.map((vol) => (
                  <div
                    key={vol.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {vol.name}{' '}
                        <span className="text-[#0067C0] dark:text-[#4CC2FF]">({vol.pool})</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {vol.mountpoint} · Treiber: {vol.driver}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {vol.sizeGb} GB
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateVolumes(state.dockerVolumes.filter((v) => v.id !== vol.id));
                          onNotify(`Docker Volume "${vol.name}" entfernt.`);
                        }}
                        className="p-1 text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* PORTAINER TAB 5: NETWORKS */}
          {portainerTab === 'networks' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newNetName.trim()) return;
                  onUpdateNetworks([
                    ...state.dockerNetworks,
                    {
                      id: `net-${Date.now()}`,
                      name: newNetName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '_'),
                      driver: newNetDriver,
                      subnet: newNetSubnet.trim(),
                      gateway: newNetSubnet.replace(/0\/\d+$/, '1'),
                      containersCount: 0,
                    },
                  ]);
                  setNewNetName('');
                  onNotify(`Docker Netzwerk "${newNetName.trim()}" (${newNetDriver}) erstellt.`);
                }}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <input
                  type="text"
                  value={newNetName}
                  onChange={(e) => setNewNetName(e.target.value)}
                  placeholder="Netzwerk-Name (z. B. dmz_macvlan)"
                  className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg w-56"
                />
                <select
                  value={newNetDriver}
                  onChange={(e) => setNewNetDriver(e.target.value as DockerNetwork['driver'])}
                  className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="bridge">bridge</option>
                  <option value="macvlan">macvlan (LAN-IP)</option>
                  <option value="overlay">overlay</option>
                  <option value="host">host</option>
                </select>
                <input
                  type="text"
                  value={newNetSubnet}
                  onChange={(e) => setNewNetSubnet(e.target.value)}
                  placeholder="Subnetz CIDR"
                  className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg w-40"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                >
                  + Netzwerk
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
                {state.dockerNetworks.map((net) => (
                  <div
                    key={net.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {net.name}{' '}
                        <span className="text-[#0067C0] dark:text-[#4CC2FF]">({net.driver})</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Subnetz: {net.subnet} · Gateway: {net.gateway}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-slate-600 dark:text-slate-400">
                        {net.containersCount} Container
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateNetworks(state.dockerNetworks.filter((n) => n.id !== net.id));
                          onNotify(`Docker Netzwerk "${net.name}" entfernt.`);
                        }}
                        className="p-1 text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 2: KVM / QEMU HOST VIRTUALIZATION MANAGER                    */}
      {/* ================================================================= */}
      {engineMode === 'kvm' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
              <div className="text-xs text-slate-500">Aktive KVM VMs</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {runningVms} / {state.kvmVms.length}
              </div>
              <div className="text-[11px] font-mono text-slate-500">libvirtd · QEMU 9.1 Q35</div>
            </div>
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
              <div className="text-xs text-slate-500">Zugewiesene vCPUs</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {allocatedVcpus} Cores
              </div>
              <div className="text-[11px] font-mono text-slate-500">host-passthrough (VT-x/AMD-V)</div>
            </div>
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
              <div className="text-xs text-slate-500">VM RAM Belegung</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {allocatedRamGb} GiB
              </div>
              <div className="text-[11px] font-mono text-slate-500">HugePages &amp; VirtIO Balloon</div>
            </div>
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
              <div className="text-xs text-slate-500">Firmware &amp; Sicherheit</div>
              <div className="mt-1 text-sm font-semibold font-mono text-emerald-700 dark:text-emerald-400">
                OVMF UEFI + swtpm 2.0
              </div>
              <div className="text-[11px] font-mono text-slate-500">ZVOL &amp; VFIO Passthrough</div>
            </div>
          </div>

          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2.5 px-6 font-medium">VM &amp; Betriebssystem</th>
                    <th className="py-2.5 px-4 font-medium">Ressourcen &amp; Disk</th>
                    <th className="py-2.5 px-4 font-medium">Netzwerk &amp; Firmware</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-6 font-medium text-right">Steuerung</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {state.kvmVms.map((vm) => (
                    <tr key={vm.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                      <td className="py-3.5 px-6">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                          {vm.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {vm.osType} · IP {vm.ipAddress}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono">
                        <div className="text-slate-800 dark:text-slate-200">
                          {vm.vcpus} vCPU · {vm.ramGb} GiB RAM · {vm.diskSizeGb} GB
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                          {vm.diskPath}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                        <div>
                          {vm.bridge}
                          {vm.vlanId ? ` · VLAN ${vm.vlanId}` : ''} · VNC :{vm.vncPort}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {vm.uefiOvmf ? 'UEFI OVMF' : 'SeaBIOS'}
                          {vm.tpm2 ? ' · TPM 2.0' : ''}
                          {vm.autostart ? ' · Autostart' : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div
                          className={`font-semibold ${
                            vm.status === 'running'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : vm.status === 'paused'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {vm.status === 'running'
                            ? `Läuft (${vm.cpuUsagePct.toFixed(1)}% CPU)`
                            : vm.status === 'paused'
                            ? 'Pausiert'
                            : 'Ausgeschaltet'}
                        </div>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {vm.status !== 'running' ? (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateKvmVms(
                                  state.kvmVms.map((item) =>
                                    item.id === vm.id
                                      ? { ...item, status: 'running', cpuUsagePct: 5.4 }
                                      : item
                                  )
                                );
                                onNotify(`KVM VM "${vm.name}" gestartet (virsh start).`);
                              }}
                              title="VM starten"
                              className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-emerald-600"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateKvmVms(
                                    state.kvmVms.map((item) =>
                                      item.id === vm.id
                                        ? { ...item, status: 'paused', cpuUsagePct: 0 }
                                        : item
                                    )
                                  );
                                  onNotify(`KVM VM "${vm.name}" pausiert (virsh suspend).`);
                                }}
                                title="Pausieren"
                                className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-amber-600"
                              >
                                <Pause className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateKvmVms(
                                    state.kvmVms.map((item) =>
                                      item.id === vm.id
                                        ? { ...item, status: 'stopped', cpuUsagePct: 0 }
                                        : item
                                    )
                                  );
                                  onNotify(`KVM VM "${vm.name}" heruntergefahren (virsh shutdown).`);
                                }}
                                title="Herunterfahren"
                                className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-600 dark:text-slate-300 hover:text-red-500"
                              >
                                <Square className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onNotify(
                                `noVNC / SPICE Konsole für "${vm.name}" auf Port ${vm.vncPort} bereit (vnc://${state.hostname}:${vm.vncPort}).`
                              )
                            }
                            title="VNC / SPICE Konsole"
                            className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-[#0067C0] dark:text-[#4CC2FF]"
                          >
                            <Monitor className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setXmlModalVm(vm)}
                            title="libvirt XML anzeigen"
                            className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-600 dark:text-slate-300"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateKvmVms(state.kvmVms.filter((item) => item.id !== vm.id));
                              onNotify(`KVM VM "${vm.name}" entfernt.`);
                            }}
                            title="VM löschen"
                            className="p-1.5 text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <KvmVmBackupVaultPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />

          <KvmCloudInitSnapshotPanel
            liveConnected={connectionMode === 'live-host'}
            liveAuthToken={adminToken}
            onAddLog={(_t, _s, msg) => onNotify(msg)}
          />
        </div>
      )}

      {/* MODE 1b: K3s LIGHTWEIGHT KUBERNETES */}
      {engineMode === 'k3s' && (
        <K3sClusterPanel
          state={state}
          onUpdateK3s={onUpdateK3s}
          onNotify={onNotify}
          showDeployModal={showK3sDeployModal}
          onCloseDeployModal={() => setShowK3sDeployModal(false)}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          k3sServiceActive={k3sServiceActive}
          onToggleContainerRuntime={onToggleContainerRuntime}
        />
      )}

      {/* ================================================================= */}
      {/* MODE 3: LXDE DESKTOP CONTAINERS (Docker KasmVNC & LXC/Incus)      */}
      {/* ================================================================= */}
      {engineMode === 'lxde' &&
        (connectionMode === 'live-host' ? (
          <LiveHostPlatformPanel
            mode="lxde"
            connectionMode={connectionMode}
            authToken={adminToken}
            onRequireAuth={onRequireAuth}
          />
        ) : (
          <LxdeContainersPanel
            state={state}
            onUpdateLxdeContainers={onUpdateLxdeContainers}
            onNotify={onNotify}
            showCreateModal={showLxdeModal}
            onCloseCreateModal={() => setShowLxdeModal(false)}
            connectionMode={connectionMode}
          />
        ))}

      {/* MODE 0: 1-KLICK APP-STORE (PAKET-ZENTRUM) & CONTAINER-/VOLUME-BACKUP */}
      {engineMode === 'app-store' && (
        <div className="space-y-6">
          <AppStoreStacksBackupPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            availablePools={state.pools.filter((p) => p.fsType === 'ZFS').map((p) => p.name)}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <AppStorePanel
            state={state}
            onUpdateAppStore={(cfg) => onUpdateAppStore?.(cfg)}
            onNotify={onNotify}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
          />
        </div>
      )}

      {/* MODE 0A1: 1-KLICK-APP-STACK-DEPLOYER (v2.83.0) */}
      {engineMode === 'stack-deployer' && (
        <AppStackDeployerPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* MODE 0A2: LIVE DOCKER-COMPOSE MANAGER, CONTAINER-LOGS & IMAGE-UPDATES (v2.88.0) */}
      {engineMode === 'update-guard' && (
        <LiveDockerComposeManagerPanel
          isLiveMode={connectionMode === 'live-host'}
          liveAuthToken={adminToken ?? null}
          onLog={onNotify}
        />
      )}

      {/* MODE 0A3: DOCKER- & DATENBANK-BACKUP-TRESOR MIT 1-KLICK-RESTORE (v2.85.0) */}
      {engineMode === 'app-backups' && (
        <DockerBackupVaultPanel
          connectionMode={connectionMode || 'preview'}
          adminToken={adminToken ?? null}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* MODE 0B: LIVE NGINX REVERSE-PROXY MIT 1-KLICK LOCAL-CA-HTTPS (v2.87.0) */}
      {engineMode === 'app-proxy' && (
        <LiveNginxProxyTlsPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* MODE 0C: PRIVATER GIT- & LOKALER CONTAINER-REGISTRY-HUB */}
      {engineMode === 'git-registry' && (
        <GitRegistryHubPanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* MODE 4: IOMMU / VFIO HARDWARE PASSTHROUGH MANAGER */}
      {engineMode === 'iommu' && (
        <div className="space-y-5">
          <PassthroughOrchestratorPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <IommuPassthroughPanel
            state={state}
            onUpdateIommuConfig={onUpdateIommuConfig}
            onUpdateIommuGroups={onUpdateIommuGroups}
            onNotify={onNotify}
            connectionMode={connectionMode}
          />
        </div>
      )}

      {/* MODE 5: GPU & HARDWARE-TRANSCODING CENTER */}
      {engineMode === 'gpu' && (
        <GpuTranscodingCenterPanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* Modal: Deploy Container */}
      {showDeployModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Neuen Docker Container erstellen
              </h3>
              <button type="button" onClick={() => setShowDeployModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleDeploy} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Container-Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="z. B. grafana-metrics"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Docker Image
                </label>
                <input
                  type="text"
                  required
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Compose Stack
                  </label>
                  <input
                    type="text"
                    value={stack}
                    onChange={(e) => setStack(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Port-Mapping
                  </label>
                  <input
                    type="text"
                    value={ports}
                    onChange={(e) => setPorts(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Netzwerk
                  </label>
                  <select
                    value={network}
                    onChange={(e) => setNetwork(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    {state.dockerNetworks.map((n) => (
                      <option key={n.id} value={n.name}>
                        {n.name} ({n.driver})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Volume Bind-Mount
                  </label>
                  <input
                    type="text"
                    value={volumes}
                    onChange={(e) => setVolumes(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowDeployModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
                >
                  Pull &amp; Start
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Compose Stack */}
      {showNewStackModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-2xl w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Neuen Docker Compose Stack ausrollen
              </h3>
              <button type="button" onClick={() => setShowNewStackModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateStack} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stack-Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newStackName}
                    onChange={(e) => setNewStackName(e.target.value)}
                    placeholder="z. B. vaultwarden-prod"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    App-Vorlage laden
                  </label>
                  <select
                    onChange={(e) => {
                      const tpl = COMPOSE_TEMPLATES[e.target.value];
                      if (tpl) {
                        setNewStackYaml(tpl.yaml);
                        if (!newStackName) setNewStackName(e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    {Object.entries(COMPOSE_TEMPLATES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                rows={11}
                value={newStackYaml}
                onChange={(e) => setNewStackYaml(e.target.value)}
                className="w-full p-3.5 bg-[#050505] text-slate-200 font-mono text-xs rounded-lg border border-white/[0.12]"
              />
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewStackModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                >
                  Stack deployen (compose up -d)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create KVM / QEMU VM */}
      {showVmModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Neue KVM / QEMU Virtuelle Maschine erstellen
              </h3>
              <button type="button" onClick={() => setShowVmModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateVm} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    VM-Name
                  </label>
                  <input
                    type="text"
                    required
                    value={vmName}
                    onChange={(e) => setVmName(e.target.value)}
                    placeholder="z. B. ubuntu-k3s-node"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Gast-Betriebssystem
                  </label>
                  <select
                    value={vmOs}
                    onChange={(e) => setVmOs(e.target.value as KvmVirtualMachine['osType'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="Linux (Arch/Debian)">Linux (Arch/Debian)</option>
                    <option value="Windows Server 2025">Windows Server 2025</option>
                    <option value="Windows 11">Windows 11</option>
                    <option value="FreeBSD / OPNsense">FreeBSD / OPNsense</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    vCPUs
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    value={vmCpus}
                    onChange={(e) => setVmCpus(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    RAM (GiB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={256}
                    value={vmRam}
                    onChange={(e) => setVmRam(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ZVOL Disk (GB)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={4000}
                    value={vmDiskGb}
                    onChange={(e) => setVmDiskGb(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Netzwerk-Bridge
                  </label>
                  <input
                    type="text"
                    value={vmBridge}
                    onChange={(e) => setVmBridge(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    VLAN-Tag (optional)
                  </label>
                  <input
                    type="text"
                    value={vmVlan}
                    onChange={(e) => setVmVlan(e.target.value)}
                    placeholder="z. B. 20"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vmUefi}
                    onChange={(e) => setVmUefi(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>UEFI OVMF (Secure Boot)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vmTpm}
                    onChange={(e) => setVmTpm(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Virtuelles TPM 2.0 (swtpm)</span>
                </label>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowVmModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                >
                  VM anlegen &amp; starten
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: libvirt XML Preview */}
      {xmlModalVm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-2xl w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                virsh dumpxml {xmlModalVm.name}
              </h3>
              <button type="button" onClick={() => setXmlModalVm(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="mt-4 p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto border border-white/[0.1] max-h-[420px]">
              {generateLibvirtXml(xmlModalVm)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
