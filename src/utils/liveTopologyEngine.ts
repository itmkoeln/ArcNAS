import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { NasState, NavSectionId } from '../types/nas';
import { sha256HexSync } from './systemHandoverPassport';

export type TopologyLayerId = 'hardware' | 'storage' | 'network' | 'workload';
export type TopologyHealthState = 'ok' | 'warn' | 'critical';

export interface TopologyNode {
  id: string;
  layer: TopologyLayerId;
  label: string;
  subtitle: string;
  health: TopologyHealthState;
  statusLabel: string;
  metrics: Array<{ key: string; value: string }>;
  targetSection: NavSectionId;
  launchEvent?: string;
}

export interface TopologyEdge {
  id: string;
  fromId: string;
  toId: string;
  relation: string;
}

export interface LiveTopologyGraph {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  summary: {
    hardwareCount: number;
    storageCount: number;
    networkCount: number;
    workloadCount: number;
    warningCount: number;
    criticalCount: number;
  };
}

export interface TopologyImpactResult {
  selectedNodeId: string;
  upstreamIds: string[];
  downstreamIds: string[];
  impactedNodeIds: string[];
  impactedEdgeIds: string[];
}

export const TOPOLOGY_LAYER_META: Record<
  TopologyLayerId,
  { title: string; subtitle: string; columnIndex: number }
> = {
  hardware: {
    title: 'Hardware & Laufwerke',
    subtitle: 'NVMe / SATA / SAS Blockgeräte',
    columnIndex: 0,
  },
  storage: {
    title: 'Speicher-Pools',
    subtitle: 'OpenZFS / Btrfs / XFS',
    columnIndex: 1,
  },
  network: {
    title: 'Netzwerk & Freigaben',
    subtitle: 'NICs, WireGuard & SMB/NFS',
    columnIndex: 2,
  },
  workload: {
    title: 'Container & KVM-VMs',
    subtitle: 'Docker & Libvirt Dienste',
    columnIndex: 3,
  },
};

export function buildLiveTopologyGraph(nasState: NasState): LiveTopologyGraph {
  const nodes: TopologyNode[] = [];
  const edges: TopologyEdge[] = [];

  const disks = (nasState.disks || []).slice(0, 6);
  const pools = (nasState.pools || []).slice(0, 4);
  const ifaces = (nasState.networkInterfaces || []).slice(0, 3);
  const containers = (nasState.dockerContainers || []).slice(0, 4);
  const vms = (nasState.kvmVms || []).slice(0, 3);

  // Layer 1: Hardware disks
  disks.forEach((d) => {
    const health: TopologyHealthState =
      d.healthStatus === 'FEHLER'
        ? 'critical'
        : d.healthStatus === 'WARNUNG' || d.temperatureC >= 52
          ? 'warn'
          : 'ok';
    const nodeId = `disk:${d.id}`;
    nodes.push({
      id: nodeId,
      layer: 'hardware',
      label: d.devicePath.replace('/dev/', ''),
      subtitle: `${d.model.slice(0, 26)}`,
      health,
      statusLabel: health === 'critical' ? 'Kritisch' : health === 'warn' ? 'Warm / Prüfen' : 'Online',
      metrics: [
        { key: 'Kapazität', value: `${Math.round(d.capacityGb)} GB` },
        { key: 'Temperatur', value: `${d.temperatureC} °C` },
        { key: 'S.M.A.R.T.', value: d.healthStatus },
        { key: 'Interface', value: d.interfaceType },
      ],
      targetSection: 'smartctl',
    });
  });

  // Layer 2: Storage pools
  pools.forEach((p) => {
    const usedPct = p.totalGb > 0 ? Math.round((p.usedGb / p.totalGb) * 100) : 0;
    const health: TopologyHealthState =
      p.status === 'DEGRADED' ? 'critical' : usedPct >= 85 || p.status === 'SCRUBBING' ? 'warn' : 'ok';
    const poolNodeId = `pool:${p.name}`;
    nodes.push({
      id: poolNodeId,
      layer: 'storage',
      label: p.name,
      subtitle: `${p.fsType} · ${p.topology}`,
      health,
      statusLabel: p.status === 'DEGRADED' ? 'Degradiert' : p.status === 'SCRUBBING' ? 'Scrub aktiv' : 'Online',
      metrics: [
        { key: 'Belegung', value: `${usedPct} % (${Math.round(p.usedGb)} / ${Math.round(p.totalGb)} GB)` },
        { key: 'IOPS R/W', value: `${p.readIops} / ${p.writeIops}` },
        { key: 'Kompression', value: p.compression.toUpperCase() },
        { key: 'Letzter Scrub', value: p.lastScrub },
      ],
      targetSection: 'storage',
      launchEvent: 'arctis:open-dataset-tree',
    });

    // Connect member disks -> pool
    disks.forEach((d) => {
      if (d.poolName === p.name || p.devices.includes(d.devicePath)) {
        edges.push({
          id: `edge:disk:${d.id}->${poolNodeId}`,
          fromId: `disk:${d.id}`,
          toId: poolNodeId,
          relation: 'VDEV-Mitglied',
        });
      }
    });
  });

  // Layer 3: Network interfaces + WireGuard + Primary SMB/NFS gateway
  const netNodeIds: string[] = [];
  ifaces.forEach((nic) => {
    const isUp = nic.linkUp;
    const nodeId = `net:${nic.name}`;
    netNodeIds.push(nodeId);
    nodes.push({
      id: nodeId,
      layer: 'network',
      label: nic.name,
      subtitle: `${nic.ipv4} · ${nic.speedMbps} Mbit/s`,
      health: isUp ? 'ok' : 'warn',
      statusLabel: isUp ? 'Verbunden' : 'Inaktiv',
      metrics: [
        { key: 'IP-Adresse', value: nic.ipv4 },
        { key: 'Link-Speed', value: `${nic.speedMbps} Mbit/s` },
        { key: 'MTU', value: String(nic.mtu) },
        { key: 'MAC', value: nic.mac },
      ],
      targetSection: 'network',
      launchEvent: 'arctis:open-net-composer',
    });
  });

  if (nasState.wireguard) {
    const wgId = 'net:wg0';
    netNodeIds.push(wgId);
    nodes.push({
      id: wgId,
      layer: 'network',
      label: nasState.wireguard.interfaceName || 'wg0',
      subtitle: `WireGuard VPN · Port ${nasState.wireguard.listenPort}`,
      health: nasState.wireguard.enabled ? 'ok' : 'warn',
      statusLabel: nasState.wireguard.enabled ? 'Tunnel aktiv' : 'Pausiert',
      metrics: [
        { key: 'Adresse', value: nasState.wireguard.addressCidr },
        { key: 'Listen-Port', value: String(nasState.wireguard.listenPort) },
        { key: 'Peers', value: String((nasState.wireguardClients || []).length) },
      ],
      targetSection: 'network',
      launchEvent: 'arctis:open-net-composer',
    });
  }

  const shareNodeId = 'net:shares-gateway';
  netNodeIds.push(shareNodeId);
  const smbCount = (nasState.smbShares || []).length;
  const nfsCount = (nasState.nfsExports || []).length;
  nodes.push({
    id: shareNodeId,
    layer: 'network',
    label: 'SMB3 / NFSv4 Gateway',
    subtitle: `${smbCount} SMB · ${nfsCount} NFS Exporte`,
    health: nasState.smbHealth?.smbActive === false ? 'warn' : 'ok',
    statusLabel: nasState.smbHealth?.smbActive === false ? 'Prüfen' : 'Bereit',
    metrics: [
      { key: 'SMB3-Freigaben', value: String(smbCount) },
      { key: 'NFSv4-Exporte', value: String(nfsCount) },
      { key: 'Multichannel', value: nasState.smbMultichannel?.enabled ? 'Aktiv' : 'Standard' },
    ],
    targetSection: 'shares',
    launchEvent: 'arctis:open-protocol-s3-studio',
  });

  // Connect pools -> share gateway & primary NICs
  pools.forEach((p, idx) => {
    const poolNodeId = `pool:${p.name}`;
    edges.push({
      id: `edge:${poolNodeId}->${shareNodeId}`,
      fromId: poolNodeId,
      toId: shareNodeId,
      relation: 'Dataset-Export',
    });
    const nicTarget = netNodeIds[idx % Math.max(1, netNodeIds.length - 1)];
    if (nicTarget && nicTarget !== shareNodeId) {
      edges.push({
        id: `edge:${poolNodeId}->${nicTarget}`,
        fromId: poolNodeId,
        toId: nicTarget,
        relation: 'Storage-I/O',
      });
    }
  });

  // Layer 4: Docker Containers & KVM VMs
  const primaryPoolId = pools[0] ? `pool:${pools[0].name}` : null;
  const primaryNetId = netNodeIds[0] || shareNodeId;

  containers.forEach((c) => {
    const isRunning = c.status === 'running';
    const nodeId = `docker:${c.id}`;
    nodes.push({
      id: nodeId,
      layer: 'workload',
      label: c.name,
      subtitle: `Docker · ${c.image.split(':')[0].slice(0, 24)}`,
      health: isRunning ? 'ok' : 'warn',
      statusLabel: isRunning ? 'Läuft' : 'Gestoppt',
      metrics: [
        { key: 'Image', value: c.image },
        { key: 'Ports', value: c.ports || 'intern' },
        { key: 'CPU / RAM', value: `${c.cpuPct}% · ${c.memoryMb} MB` },
      ],
      targetSection: 'docker',
      launchEvent: 'arctis:open-compose-studio',
    });
    edges.push({
      id: `edge:${primaryNetId}->${nodeId}`,
      fromId: primaryNetId,
      toId: nodeId,
      relation: 'Container-Netz',
    });
    if (primaryPoolId) {
      edges.push({
        id: `edge:${primaryPoolId}->${nodeId}`,
        fromId: primaryPoolId,
        toId: nodeId,
        relation: 'Volume-Mount',
      });
    }
  });

  vms.forEach((vm) => {
    const isRunning = vm.status === 'running';
    const nodeId = `kvm:${vm.id}`;
    nodes.push({
      id: nodeId,
      layer: 'workload',
      label: vm.name,
      subtitle: `KVM VM · ${vm.vcpus} vCPU · ${vm.ramGb} GB RAM`,
      health: isRunning ? 'ok' : 'warn',
      statusLabel: isRunning ? 'Läuft' : 'Ausgeschaltet',
      metrics: [
        { key: 'OS', value: vm.osType },
        { key: 'vCPU / RAM', value: `${vm.vcpus} vCPU · ${vm.ramGb} GB` },
        { key: 'Disk', value: `${vm.diskSizeGb} GB` },
        { key: 'IP', value: vm.ipAddress || 'DHCP' },
      ],
      targetSection: 'virtualization',
      launchEvent: 'arctis:open-kvm-snapshots',
    });
    edges.push({
      id: `edge:${shareNodeId}->${nodeId}`,
      fromId: shareNodeId,
      toId: nodeId,
      relation: 'VirtIO / Bridge',
    });
    if (primaryPoolId) {
      edges.push({
        id: `edge:${primaryPoolId}->${nodeId}`,
        fromId: primaryPoolId,
        toId: nodeId,
        relation: 'ZVOL / QCOW2',
      });
    }
  });

  return {
    nodes,
    edges,
    summary: {
      hardwareCount: nodes.filter((n) => n.layer === 'hardware').length,
      storageCount: nodes.filter((n) => n.layer === 'storage').length,
      networkCount: nodes.filter((n) => n.layer === 'network').length,
      workloadCount: nodes.filter((n) => n.layer === 'workload').length,
      warningCount: nodes.filter((n) => n.health === 'warn').length,
      criticalCount: nodes.filter((n) => n.health === 'critical').length,
    },
  };
}

export function computeTopologyImpact(
  graph: LiveTopologyGraph,
  selectedNodeId: string
): TopologyImpactResult {
  const upstream = new Set<string>();
  const downstream = new Set<string>();
  const impactedEdges = new Set<string>();

  const walkUp = (currentId: string) => {
    graph.edges.forEach((e) => {
      if (e.toId === currentId) {
        impactedEdges.add(e.id);
        if (!upstream.has(e.fromId) && e.fromId !== selectedNodeId) {
          upstream.add(e.fromId);
          walkUp(e.fromId);
        }
      }
    });
  };

  const walkDown = (currentId: string) => {
    graph.edges.forEach((e) => {
      if (e.fromId === currentId) {
        impactedEdges.add(e.id);
        if (!downstream.has(e.toId) && e.toId !== selectedNodeId) {
          downstream.add(e.toId);
          walkDown(e.toId);
        }
      }
    });
  };

  if (graph.nodes.some((n) => n.id === selectedNodeId)) {
    walkUp(selectedNodeId);
    walkDown(selectedNodeId);
  }

  return {
    selectedNodeId,
    upstreamIds: Array.from(upstream),
    downstreamIds: Array.from(downstream),
    impactedNodeIds: Array.from(new Set([selectedNodeId, ...upstream, ...downstream])),
    impactedEdgeIds: Array.from(impactedEdges),
  };
}

export function filterTopologyGraph(
  graph: LiveTopologyGraph,
  layerFilter: 'all' | TopologyLayerId,
  query: string
): LiveTopologyGraph {
  const q = query.trim().toLowerCase();
  const filteredNodes = graph.nodes.filter((n) => {
    const matchesLayer = layerFilter === 'all' || n.layer === layerFilter;
    const matchesQuery =
      !q ||
      n.label.toLowerCase().includes(q) ||
      n.subtitle.toLowerCase().includes(q) ||
      n.id.toLowerCase().includes(q);
    return matchesLayer && matchesQuery;
  });
  const nodeIdSet = new Set(filteredNodes.map((n) => n.id));
  const filteredEdges = graph.edges.filter((e) => nodeIdSet.has(e.fromId) && nodeIdSet.has(e.toId));
  return {
    nodes: filteredNodes,
    edges: filteredEdges,
    summary: graph.summary,
  };
}

export function buildLiveTopologyEvidenceReport(
  hostname: string,
  graph: LiveTopologyGraph,
  selectedNodeId?: string
): { text: string; sha256: string } {
  const impact = selectedNodeId ? computeTopologyImpact(graph, selectedNodeId) : null;
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Interaktive Live-Topologie Nachweis`,
    '========================================================================',
    `Host:         ${hostname}`,
    `Knoten:       ${graph.nodes.length} (HW: ${graph.summary.hardwareCount} · Pools: ${graph.summary.storageCount} · Netz: ${graph.summary.networkCount} · Workloads: ${graph.summary.workloadCount})`,
    `Kanten:       ${graph.edges.length} | Warnungen: ${graph.summary.warningCount} | Kritisch: ${graph.summary.criticalCount}`,
    ...(impact
      ? [
          `Fokus-Knoten: ${impact.selectedNodeId}`,
          `Upstream:     ${impact.upstreamIds.join(', ') || 'keine'}`,
          `Downstream:   ${impact.downstreamIds.join(', ') || 'keine'}`,
        ]
      : []),
    ...graph.nodes.map((n) => `  • [${n.layer}] ${n.label} (${n.statusLabel}) — ${n.subtitle}`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return { text: `${unsigned}\nSHA-256:      ${sha256}\n`, sha256 };
}
