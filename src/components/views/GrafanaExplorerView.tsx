import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Columns2,
  Clock,
  RefreshCw,
  Download,
  Copy,
  Check,
  History,
  Database,
  FileText,
  LineChart,
  BarChart3,
  LayoutGrid,
  Table2,
  ChevronRight,
  ChevronDown,
  Search,
  Sparkles,
  Trash2,
  Layers,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import { ZfsArcTimelinePanel } from './ZfsArcTimelinePanel';
import {
  fetchHostLogs,
  LiveConnectionMode,
  queryLiveGrafanaTelemetry,
} from '../../utils/liveHostClient';
import { LiveGrafanaProxyBar } from './LiveSubsystemBar';

interface GrafanaExplorerViewProps {
  state: NasState;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
}

type DatasourceType = 'prometheus' | 'loki';
type TimeRangeKey = '15m' | '1h' | '6h' | '24h' | '7d';
type VizType = 'timeseries' | 'bargauge' | 'stat' | 'table';
type LogLevel = 'INFO' | 'WARN' | 'ERROR';

interface MetricSeries {
  id: string;
  label: string;
  metricName: string;
  labels: Record<string, string>;
  color: string;
  unit: string;
  points: number[];
  warnThreshold?: number;
  critThreshold?: number;
  maxScale?: number;
}

interface LokiLogEntry {
  id: string;
  timestamp: string;
  bucketIdx: number;
  level: LogLevel;
  job: string;
  unit: string;
  host: string;
  message: string;
  extraLabels: Record<string, string>;
}

interface QueryHistoryItem {
  id: string;
  datasource: DatasourceType;
  query: string;
  ranAt: string;
}

interface ExplorePaneState {
  id: 'left' | 'right';
  datasource: DatasourceType;
  query: string;
  executedQuery: string;
  viz: VizType;
  hiddenSeriesIds: string[];
  levelFilter: 'ALL' | LogLevel;
  logSearch: string;
  wrapLines: boolean;
  expandedLogId: string | null;
}

const SERIES_PALETTE = [
  '#FF6B00', // Grafana Orange
  '#38BDF8', // Sky
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#A855F7', // Purple
  '#EC4899', // Pink
  '#06B6D4', // Cyan
];

const TIME_RANGES: Array<{ key: TimeRangeKey; label: string; minutes: number; stepLabel: string }> = [
  { key: '15m', label: 'Letzte 15 Min.', minutes: 15, stepLabel: '30s' },
  { key: '1h', label: 'Letzte 1 Std.', minutes: 60, stepLabel: '2m' },
  { key: '6h', label: 'Letzte 6 Std.', minutes: 360, stepLabel: '12m' },
  { key: '24h', label: 'Letzte 24 Std.', minutes: 1440, stepLabel: '45m' },
  { key: '7d', label: 'Letzte 7 Tage', minutes: 10080, stepLabel: '6h' },
];

const PROM_TEMPLATES: Array<{ label: string; query: string }> = [
  {
    label: 'lm-sensors Temperaturen',
    query: 'node_hwmon_temp_celsius{chip=~"coretemp.*|nvme.*|nct6798.*"}',
  },
  {
    label: 'NVMe SMART Wear-Level',
    query: 'smartmon_nvme_percentage_used{interface="NVMe PCIe 4.0"}',
  },
  {
    label: 'ZFS Pool Auslastung',
    query: 'zfs_pool_allocated_percent{state="ONLINE"}',
  },
  {
    label: '10GbE / SMB3 Durchsatz',
    query: 'rate(node_network_transmit_bytes_total{device=~"enp4s0f.*|bond0"}[5m]) / 1048576',
  },
  {
    label: 'Docker & LXDE RAM',
    query: 'container_memory_working_set_mb{status="running"}',
  },
  {
    label: 'USV NUT Last & Akku',
    query: 'nut_ups_metrics{ups="apc-smartups-1500"}',
  },
];

const LOKI_TEMPLATES: Array<{ label: string; query: string }> = [
  {
    label: 'ZFS, Smartd & Sensoren',
    query: '{job="systemd-journal", unit=~"zfs-zed|smartd|sensord"}',
  },
  {
    label: 'Samba SMB3 & NFSv4',
    query: '{job="storage-daemons", unit=~"smbd|nfsd"}',
  },
  {
    label: 'Docker & LXDE Container',
    query: '{job="containers", runtime=~"dockerd|lxde-vnc"}',
  },
  {
    label: 'VeraCrypt, Bitwarden & VPN',
    query: '{job="security", unit=~"veracrypt-bw|wireguard|sshd"}',
  },
  {
    label: 'Alle System-Logs',
    query: '{host="arctis-nas01"}',
  },
];

// Deterministic pseudo-random wave generator for reproducible, smooth time series
function generateTimeSeriesCurve(
  base: number,
  variance: number,
  seed: number,
  pointCount: number,
  tickOffset: number,
  minClamp = 0,
  maxClamp = 100000
): number[] {
  const arr: number[] = [];
  for (let i = 0; i < pointCount; i++) {
    const t = i + tickOffset;
    const wave1 = Math.sin((t + seed * 3.1) * 0.35) * variance * 0.55;
    const wave2 = Math.cos((t * 0.72 + seed * 1.7)) * variance * 0.3;
    const micro = Math.sin((t * 1.9 + seed * 5.3)) * variance * 0.15;
    const val = Math.max(minClamp, Math.min(maxClamp, base + wave1 + wave2 + micro));
    arr.push(Number(val.toFixed(2)));
  }
  return arr;
}

function buildTimeLabels(rangeKey: TimeRangeKey, pointCount: number, nowMs: number): string[] {
  const meta = TIME_RANGES.find((r) => r.key === rangeKey) ?? TIME_RANGES[1];
  const spanMs = meta.minutes * 60_000;
  const labels: string[] = [];
  for (let i = 0; i < pointCount; i++) {
    const ts = new Date(nowMs - spanMs + (i / Math.max(1, pointCount - 1)) * spanMs);
    if (rangeKey === '7d') {
      labels.push(
        ts.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) +
          ' ' +
          ts.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
      );
    } else {
      labels.push(
        ts.toLocaleTimeString('de-DE', {
          hour: '2-digit',
          minute: '2-digit',
          ...(rangeKey === '15m' ? { second: '2-digit' } : {}),
        })
      );
    }
  }
  return labels;
}

function evaluatePromQuery(
  query: string,
  state: NasState,
  pointCount: number,
  tickOffset: number
): { series: MetricSeries[]; matchedRule: string } {
  const q = query.toLowerCase();

  // 1) NVMe SMART Wear-Level & Endurance
  if (q.includes('nvme') && (q.includes('wear') || q.includes('percentage') || q.includes('smartmon') || q.includes('tbw'))) {
    const nvmes = state.disks.filter((d) => Boolean(d.nvmeLog));
    return {
      matchedRule: 'smartctl_exporter (NVMe Log 0x02)',
      series: nvmes.map((d, idx) => {
        const used = d.nvmeLog?.percentageUsed ?? 5;
        return {
          id: `nvme-wear-${d.id}`,
          label: `${d.devicePath} · ${d.model.split(' ').slice(0, 2).join(' ')}`,
          metricName: 'smartmon_nvme_percentage_used',
          labels: {
            device: d.devicePath,
            model: d.model,
            pool: d.poolName ?? 'unassigned',
            host: state.hostname,
          },
          color: SERIES_PALETTE[idx % SERIES_PALETTE.length],
          unit: '%',
          points: generateTimeSeriesCurve(used, 0.08, idx + 1, pointCount, tickOffset, 0, 100),
          warnThreshold: 65,
          critThreshold: 85,
          maxScale: 100,
        };
      }),
    };
  }

  // 2) ZFS Pool Allocation / ARC
  if (q.includes('zfs') || q.includes('pool') || q.includes('arc')) {
    const poolSeries: MetricSeries[] = state.pools.map((p, idx) => {
      const pct = p.totalGb > 0 ? Number(((p.usedGb / p.totalGb) * 100).toFixed(1)) : 0;
      return {
        id: `pool-${p.id}`,
        label: `${p.name} (${p.fsType} · ${p.topology})`,
        metricName: 'zfs_pool_allocated_percent',
        labels: { pool: p.name, fs: p.fsType, topology: p.topology, host: state.hostname },
        color: SERIES_PALETTE[idx % SERIES_PALETTE.length],
        unit: '%',
        points: generateTimeSeriesCurve(pct, 0.35, idx + 2, pointCount, tickOffset, 0, 100),
        warnThreshold: 80,
        critThreshold: 92,
        maxScale: 100,
      };
    });
    poolSeries.push({
      id: 'zfs-arc-hit',
      label: 'ZFS ARC Hit Ratio',
      metricName: 'zfs_arc_hit_ratio_percent',
      labels: { subsystem: 'arc', host: state.hostname },
      color: SERIES_PALETTE[poolSeries.length % SERIES_PALETTE.length],
      unit: '%',
      points: generateTimeSeriesCurve(96.4, 1.4, 9, pointCount, tickOffset, 70, 100),
      maxScale: 100,
    });
    return { matchedRule: 'zfs_exporter (OpenZFS / Btrfs)', series: poolSeries };
  }

  // 3) Network / SMB3 throughput
  if (q.includes('network') || q.includes('smb') || q.includes('transmit') || q.includes('enp') || q.includes('bond')) {
    const activeNics = state.networkInterfaces.filter((n) => n.linkUp);
    return {
      matchedRule: 'node_exporter (ethtool / netdev)',
      series: activeNics.slice(0, 4).map((nic, idx) => {
        const speedLabel = nic.speedMbps >= 1000 ? `${nic.speedMbps / 1000} GbE` : `${nic.speedMbps} Mbps`;
        const baseMbPerSec = Math.max(18, Math.round((nic.txMbps + nic.rxMbps) / 8));
        return {
          id: `nic-${nic.id}`,
          label: `${nic.name} (${speedLabel})`,
          metricName: 'node_network_throughput_mbps',
          labels: { device: nic.name, driver: nic.driver, ip: nic.ipv4, host: state.hostname },
          color: SERIES_PALETTE[idx % SERIES_PALETTE.length],
          unit: 'MB/s',
          points: generateTimeSeriesCurve(
            baseMbPerSec,
            Math.max(12, baseMbPerSec * 0.22),
            idx + 3,
            pointCount,
            tickOffset,
            8,
            1250
          ),
          maxScale: 1250,
        };
      }),
    };
  }

  // 4) Docker & LXDE Container Memory
  if (q.includes('container') || q.includes('docker') || q.includes('lxde') || q.includes('memory')) {
    const runningDocker = state.dockerContainers.filter((c) => c.status === 'running').slice(0, 4);
    const runningLxde = state.lxdeContainers.filter((c) => c.status === 'running').slice(0, 2);
    const combined = [
      ...runningDocker.map((c) => ({
        id: `dk-${c.id}`,
        label: `${c.name} (Docker)`,
        mem: c.memoryMb || 256,
        runtime: 'docker',
      })),
      ...runningLxde.map((c) => ({
        id: `lxde-${c.id}`,
        label: `${c.name} (LXDE)`,
        mem: c.memoryMb || 320,
        runtime: 'lxde',
      })),
    ];
    return {
      matchedRule: 'cAdvisor / Docker Engine Metrics',
      series: combined.map((item, idx) => ({
        id: item.id,
        label: item.label,
        metricName: 'container_memory_working_set_mb',
        labels: { name: item.label, runtime: item.runtime, host: state.hostname },
        color: SERIES_PALETTE[idx % SERIES_PALETTE.length],
        unit: 'MB',
        points: generateTimeSeriesCurve(item.mem, item.mem * 0.08, idx + 4, pointCount, tickOffset, 24, 16384),
        maxScale: Math.max(1024, Math.ceil(Math.max(...combined.map((x) => x.mem)) * 1.25)),
      })),
    };
  }

  // 5) UPS NUT Metrics
  if (q.includes('nut') || q.includes('ups') || q.includes('usv') || q.includes('battery')) {
    const ups = state.upsNut;
    return {
      matchedRule: 'nut_exporter (Network UPS Tools)',
      series: [
        {
          id: 'ups-battery',
          label: `Akkustand (${ups.model})`,
          metricName: 'nut_battery_charge_percent',
          labels: { ups: ups.upsName, status: ups.status, host: state.hostname },
          color: '#10B981',
          unit: '%',
          points: generateTimeSeriesCurve(ups.batteryChargePct, 0.2, 1, pointCount, tickOffset, 0, 100),
          maxScale: 100,
        },
        {
          id: 'ups-load',
          label: 'USV Auslastung (%)',
          metricName: 'nut_ups_load_percent',
          labels: { ups: ups.upsName, host: state.hostname },
          color: '#FF6B00',
          unit: '%',
          points: generateTimeSeriesCurve(ups.loadPct, 3.2, 2, pointCount, tickOffset, 5, 100),
          warnThreshold: 75,
          critThreshold: 90,
          maxScale: 100,
        },
        {
          id: 'ups-power',
          label: 'Leistungsaufnahme (W)',
          metricName: 'nut_ups_power_watts',
          labels: { ups: ups.upsName, host: state.hostname },
          color: '#38BDF8',
          unit: 'W',
          points: generateTimeSeriesCurve(state.ipmi.psuWatts, 14, 3, pointCount, tickOffset, 40, 1200),
          maxScale: 600,
        },
      ],
    };
  }

  // Default: lm-sensors CPU, NVMe & Mainboard Temperatures
  const keySensors = [
    state.lmSensors.sensors.find((s) => s.id === 'sen-cpu-pkg') ?? state.lmSensors.sensors[0],
    ...state.lmSensors.sensors.filter((s) => s.category === 'nvme').slice(0, 3),
    state.lmSensors.sensors.find((s) => s.id === 'sen-mb-vrm'),
    state.lmSensors.sensors.find((s) => s.id === 'sen-mb-pch'),
  ].filter((s): s is NonNullable<typeof s> => Boolean(s));

  return {
    matchedRule: 'node_exporter (lm_sensors / sysfs hwmon)',
    series: keySensors.map((s, idx) => ({
      id: `hwmon-${s.id}`,
      label: `${s.label} (${s.chip})`,
      metricName: 'node_hwmon_temp_celsius',
      labels: {
        chip: s.chip,
        sensor: s.label,
        category: s.category,
        ...(s.deviceRef ? { device: s.deviceRef } : {}),
        host: state.hostname,
      },
      color: SERIES_PALETTE[idx % SERIES_PALETTE.length],
      unit: '°C',
      points: generateTimeSeriesCurve(
        s.currentC,
        s.category === 'cpu' ? 3.2 : 1.5,
        idx + 1,
        pointCount,
        tickOffset,
        18,
        95
      ),
      warnThreshold: s.highC,
      critThreshold: s.critC,
      maxScale: 95,
    })),
  };
}

function buildLokiLogs(state: NasState, query: string, nowMs: number): LokiLogEntry[] {
  const nvmeHot = state.disks.find((d) => d.nvmeLog && d.nvmeLog.percentageUsed >= 10) ?? state.disks[0];
  const mountedVc = state.veraCryptContainers.find((v) => v.mounted);
  const runningLxde = state.lxdeContainers.find((c) => c.status === 'running');
  const primaryPool = state.pools[0];

  const baseLogs: Array<Omit<LokiLogEntry, 'id' | 'timestamp' | 'bucketIdx'> & { offsetMin: number }> = [
    {
      offsetMin: 1,
      level: 'INFO',
      job: 'systemd-journal',
      unit: 'sensord',
      host: state.hostname,
      message: `hwmon poll OK: coretemp-isa-0000=+${state.lmSensors.sensors[0]?.currentC ?? 46}°C, nvme-pci-0400=+46.0°C, nct6798-VRM=+48.0°C`,
      extraLabels: { chip: 'coretemp-isa-0000', interval: `${state.lmSensors.pollingIntervalSec}s` },
    },
    {
      offsetMin: 3,
      level: 'WARN',
      job: 'systemd-journal',
      unit: 'smartd',
      host: state.hostname,
      message: `Device: ${nvmeHot?.devicePath ?? '/dev/nvme2n1'} [NVMe Log 0x02]: Percentage Used=${nvmeHot?.nvmeLog?.percentageUsed ?? 14}%, Available Spare=${nvmeHot?.nvmeLog?.availableSparePct ?? 98}%, Warning Temp Time=${nvmeHot?.nvmeLog?.warningCompositeTempMin ?? 4}m`,
      extraLabels: { device: nvmeHot?.devicePath ?? '/dev/nvme2n1', log_page: '0x02' },
    },
    {
      offsetMin: 5,
      level: 'INFO',
      job: 'storage-daemons',
      unit: 'smbd',
      host: state.hostname,
      message: `SMB3_11 Multichannel session established (4 channels, RSS+AES-256-GCM) for share [${state.smbShares[0]?.name ?? 'media'}]`,
      extraLabels: { protocol: 'SMB3_11', channels: String(state.smbMultichannel.maxChannelsPerClient) },
    },
    {
      offsetMin: 8,
      level: 'INFO',
      job: 'systemd-journal',
      unit: 'zfs-zed',
      host: state.hostname,
      message: `Pool "${primaryPool?.name ?? 'tank'}" scrub checkpoint verified: 0 checksum errors, ARC hit ratio 96.4%`,
      extraLabels: { pool: primaryPool?.name ?? 'tank', topology: primaryPool?.topology ?? 'RAIDZ2' },
    },
    {
      offsetMin: 11,
      level: 'INFO',
      job: 'containers',
      unit: 'lxde-vnc',
      host: state.hostname,
      message: `LXDE Desktop Container "${runningLxde?.name ?? 'lxde-admin-workstation'}" noVNC/KasmVNC stream healthy (${runningLxde?.resolution ?? '1920x1080'}, ${runningLxde?.memoryMb ?? 410} MB RAM)`,
      extraLabels: { container: runningLxde?.name ?? 'lxde-admin-workstation', port: String(runningLxde?.webVncPort ?? 6080) },
    },
    {
      offsetMin: 14,
      level: 'INFO',
      job: 'security',
      unit: 'veracrypt-bw',
      host: state.hostname,
      message: `Bitwarden CLI (${state.bitwardenCli.serverUrl}) unlocked slot ${mountedVc?.slot ?? 1} (${mountedVc?.name ?? 'Tresor-Finanzen'}) via /dev/shm keyfile — shredded after mount`,
      extraLabels: { slot: String(mountedVc?.slot ?? 1), cipher: mountedVc?.cipher ?? 'AES-Twofish-Serpent' },
    },
    {
      offsetMin: 18,
      level: 'WARN',
      job: 'storage-daemons',
      unit: 'nfsd',
      host: state.hostname,
      message: `NFSv4.2 client 10.10.20.42 experienced transient RPC latency spike (18.4 ms) during ZFS sync transaction`,
      extraLabels: { export: state.nfsExports[0]?.path ?? '/srv/tank/proxmox-vms', proto: 'NFSv4.2' },
    },
    {
      offsetMin: 22,
      level: 'INFO',
      job: 'security',
      unit: 'wireguard',
      host: state.hostname,
      message: `Rosenpass PQC PSK rotation completed on ${state.wireguard.interfaceName} (${state.pqcSecurity.kemAlgorithm})`,
      extraLabels: { interface: state.wireguard.interfaceName, kem: state.pqcSecurity.kemAlgorithm },
    },
    {
      offsetMin: 27,
      level: 'INFO',
      job: 'containers',
      unit: 'dockerd',
      host: state.hostname,
      message: `Compose stack reconciled (${state.dockerContainers.filter((c) => c.status === 'running').length} active containers, network arctis-bridge healthy)`,
      extraLabels: { runtime: 'docker-ce', network: 'arctis-bridge' },
    },
    {
      offsetMin: 31,
      level: 'ERROR',
      job: 'systemd-journal',
      unit: 'smartd',
      host: state.hostname,
      message: `Device: /dev/sdd [SAT]: 2 Current_Pending_Sector detected — scheduled extended offline self-test`,
      extraLabels: { device: '/dev/sdd', attr_id: '197' },
    },
    {
      offsetMin: 36,
      level: 'INFO',
      job: 'kernel',
      unit: 'kernel',
      host: state.hostname,
      message: `nvme nvme2: PCIe 4.0 x4 link trained at 64.0 GT/s, APST disabled for ZFS SLOG low-latency profile`,
      extraLabels: { subsystem: 'pci', driver: 'nvme' },
    },
    {
      offsetMin: 42,
      level: 'INFO',
      job: 'security',
      unit: 'sshd',
      host: state.hostname,
      message: `Accepted publickey + FIDO2/TOTP for admin from 10.10.10.15 port 54120 ssh2 (KEX mlkem768x25519-sha256)`,
      extraLabels: { kex: 'mlkem768x25519-sha256', auth: 'publickey+2fa' },
    },
  ];

  const q = query.toLowerCase();
  const filtered = baseLogs.filter((entry) => {
    if (q.includes('zfs-zed') || q.includes('smartd') || q.includes('sensord')) {
      return ['zfs-zed', 'smartd', 'sensord'].includes(entry.unit);
    }
    if (q.includes('smbd') || q.includes('nfsd') || q.includes('storage-daemons')) {
      return entry.job === 'storage-daemons';
    }
    if (q.includes('docker') || q.includes('lxde') || q.includes('containers')) {
      return entry.job === 'containers';
    }
    if (q.includes('veracrypt') || q.includes('wireguard') || q.includes('security') || q.includes('sshd')) {
      return entry.job === 'security';
    }
    if (q.includes('kernel')) {
      return entry.job === 'kernel' || entry.unit === 'smartd' || entry.unit === 'sensord';
    }
    return true;
  });

  const list = filtered.length > 0 ? filtered : baseLogs;
  return list.map((item, idx) => {
    const dt = new Date(nowMs - item.offsetMin * 60_000);
    return {
      id: `log-${idx}-${item.unit}`,
      timestamp: dt.toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      bucketIdx: Math.max(0, Math.min(11, 11 - Math.floor(item.offsetMin / 4))),
      level: item.level,
      job: item.job,
      unit: item.unit,
      host: item.host,
      message: item.message,
      extraLabels: item.extraLabels,
    };
  });
}

// =============================================================================
// SINGLE GRAFANA EXPLORE PANE (Prometheus PromQL or Loki LogQL)
// =============================================================================
interface ExplorePaneProps {
  pane: ExplorePaneState;
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  timeRange: TimeRangeKey;
  tickOffset: number;
  nowMs: number;
  onUpdatePane: (next: ExplorePaneState) => void;
  onRunQuery: (paneId: 'left' | 'right', query: string, datasource: DatasourceType) => void;
  onExportJson: (pane: ExplorePaneState) => void;
  onNotify: (msg: string) => void;
}

const ExplorePane: React.FC<ExplorePaneProps> = ({
  pane,
  state,
  connectionMode,
  adminToken,
  onRequireAuth,
  timeRange,
  tickOffset,
  nowMs,
  onUpdatePane,
  onRunQuery,
  onExportJson,
  onNotify,
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [copiedQuery, setCopiedQuery] = useState(false);
  const [livePromSeries, setLivePromSeries] = useState<MetricSeries[]>([]);
  const [liveLokiLogs, setLiveLokiLogs] = useState<LokiLogEntry[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveStatusNote, setLiveStatusNote] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!isLiveHost) return;
    let cancelled = false;
    const runLive = async () => {
      setLiveLoading(true);
      setLiveStatusNote(null);
      if (pane.datasource === 'loki') {
        if (adminToken) {
          try {
            const res = await queryLiveGrafanaTelemetry(adminToken, 'loki', pane.executedQuery);
            const streams = (res.data as { data?: { result?: Array<{ stream?: Record<string, string>; values?: Array<[string, string]> }> } })?.data?.result;
            if (!cancelled && Array.isArray(streams) && streams.length > 0) {
              const parsed: LokiLogEntry[] = [];
              streams.forEach((st, sIdx) => {
                const labels = st.stream ?? {};
                (st.values ?? []).forEach(([ns, line], lIdx) => {
                  const tsMs = Math.floor(Number(ns) / 1e6) || Date.now();
                  const level: LogLevel = /error|err|fatal|crit/i.test(line)
                    ? 'ERROR'
                    : /warn/i.test(line)
                    ? 'WARN'
                    : 'INFO';
                  parsed.push({
                    id: `loki-${sIdx}-${lIdx}`,
                    timestamp: new Date(tsMs).toLocaleTimeString('de-DE', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    }),
                    bucketIdx: Math.min(11, Math.max(0, 11 - (lIdx % 12))),
                    level,
                    job: labels.job || 'loki',
                    unit: labels.unit || labels.container || 'host',
                    host: labels.host || state.hostname,
                    message: line,
                    extraLabels: labels,
                  });
                });
              });
              setLiveLokiLogs(parsed.slice(0, 80));
              setLiveStatusNote(`Live Loki 127.0.0.1:3100 (${parsed.length} Zeilen)`);
              setLiveLoading(false);
              return;
            }
          } catch {
            // Fall through to real host journald logs
          }
        }
        const jLogs = await fetchHostLogs('', 60);
        if (!cancelled) {
          setLiveLokiLogs(
            jLogs.map((j, idx) => ({
              id: j.id,
              timestamp: j.ts.slice(11, 19) || j.ts,
              bucketIdx: Math.min(11, Math.max(0, 11 - Math.floor(idx / 5))),
              level: j.level === 'ERR' ? 'ERROR' : j.level,
              job: 'systemd-journal',
              unit: j.unit,
              host: state.hostname,
              message: j.message,
              extraLabels: { source: 'journalctl' },
            }))
          );
          setLiveStatusNote(
            jLogs.length > 0
              ? `Host journalctl Live-Stream (${jLogs.length} Zeilen — lokales Loki 127.0.0.1:3100 nicht aktiv)`
              : 'Loki (127.0.0.1:3100) nicht erreichbar und keine Journal-Einträge.'
          );
        }
        if (!cancelled) setLiveLoading(false);
        return;
      }

      // Prometheus live query
      if (!adminToken) {
        if (!cancelled) {
          setLivePromSeries([]);
          setLiveStatusNote('Bitte als Admin anmelden, um PromQL live gegen 127.0.0.1:9090 abzufragen.');
          setLiveLoading(false);
        }
        return;
      }
      try {
        const res = await queryLiveGrafanaTelemetry(adminToken, 'prometheus', pane.executedQuery);
        const results = (res.data as { data?: { result?: Array<{ metric?: Record<string, string>; value?: [number, string]; values?: Array<[number, string]> }> } })?.data?.result;
        if (!cancelled) {
          if (Array.isArray(results) && results.length > 0) {
            const mapped: MetricSeries[] = results.slice(0, 10).map((item, idx) => {
              const metric = item.metric ?? {};
              const name = metric.__name__ || pane.executedQuery.slice(0, 32);
              const labelStr = Object.entries(metric)
                .filter(([k]) => k !== '__name__')
                .map(([k, v]) => `${k}=${v}`)
                .join(', ');
              const rawPts = Array.isArray(item.values)
                ? item.values.map((v) => Number(v[1]) || 0)
                : item.value
                ? Array.from({ length: 12 }, () => Number(item.value![1]) || 0)
                : [0];
              return {
                id: `prom-live-${idx}`,
                label: labelStr ? `${name} (${labelStr})` : name,
                metricName: name,
                labels: metric,
                color: SERIES_PALETTE[idx % SERIES_PALETTE.length],
                unit: '',
                points: rawPts,
              };
            });
            setLivePromSeries(mapped);
            setLiveStatusNote(`Live Prometheus 127.0.0.1:9090 (${mapped.length} Serien)`);
          } else {
            setLivePromSeries([]);
            setLiveStatusNote('Prometheus antwortete mit 0 Serien für diese PromQL-Abfrage.');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLivePromSeries([]);
          const msg = err instanceof Error ? err.message : 'Prometheus nicht erreichbar.';
          if (msg === 'AUTH_REQUIRED') {
            onRequireAuth?.();
          } else {
            setLiveStatusNote(`Lokaler Prometheus (127.0.0.1:9090) nicht erreichbar: ${msg}`);
          }
        }
      } finally {
        if (!cancelled) setLiveLoading(false);
      }
    };
    void runLive();
    return () => {
      cancelled = true;
    };
  }, [isLiveHost, pane.datasource, pane.executedQuery, adminToken, tickOffset, state.hostname, onRequireAuth]);

  const pointCount = isLiveHost ? Math.max(2, livePromSeries[0]?.points.length ?? 12) : 28;
  const timeLabels = useMemo(
    () => buildTimeLabels(timeRange, pointCount, nowMs),
    [timeRange, pointCount, nowMs]
  );

  const promResult = useMemo(() => {
    if (pane.datasource !== 'prometheus') return null;
    if (isLiveHost) {
      return {
        matchedRule: liveStatusNote || 'Prometheus 127.0.0.1:9090 (Live-Proxy)',
        series: livePromSeries,
      };
    }
    return evaluatePromQuery(pane.executedQuery, state, pointCount, tickOffset);
  }, [pane.datasource, pane.executedQuery, state, pointCount, tickOffset, isLiveHost, livePromSeries, liveStatusNote]);

  const visibleSeries = useMemo(() => {
    if (!promResult) return [];
    return promResult.series.filter((s) => !pane.hiddenSeriesIds.includes(s.id));
  }, [promResult, pane.hiddenSeriesIds]);

  const lokiLogs = useMemo(() => {
    if (pane.datasource !== 'loki') return [];
    const all = isLiveHost ? liveLokiLogs : buildLokiLogs(state, pane.executedQuery, nowMs);
    const searchLower = pane.logSearch.trim().toLowerCase();
    return all.filter((l) => {
      if (pane.levelFilter !== 'ALL' && l.level !== pane.levelFilter) return false;
      if (!searchLower) return true;
      return (
        l.message.toLowerCase().includes(searchLower) ||
        l.unit.toLowerCase().includes(searchLower) ||
        l.job.toLowerCase().includes(searchLower)
      );
    });
  }, [pane.datasource, pane.executedQuery, pane.levelFilter, pane.logSearch, state, nowMs, isLiveHost, liveLokiLogs]);

  const toggleSeriesVisibility = (id: string) => {
    const exists = pane.hiddenSeriesIds.includes(id);
    onUpdatePane({
      ...pane,
      hiddenSeriesIds: exists
        ? pane.hiddenSeriesIds.filter((x) => x !== id)
        : [...pane.hiddenSeriesIds, id],
    });
  };

  const handleCopyQuery = async () => {
    try {
      await navigator.clipboard.writeText(pane.query);
      setCopiedQuery(true);
      window.setTimeout(() => setCopiedQuery(false), 1600);
      onNotify('Abfrage in die Zwischenablage kopiert.');
    } catch {
      onNotify('Zwischenablage nicht verfügbar.');
    }
  };

  // Chart calculations for Time Series SVG
  const chartW = 760;
  const chartH = 228;
  const padL = 44;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const allVals = visibleSeries.flatMap((s) => s.points);
  const rawMin = allVals.length > 0 ? Math.min(...allVals) : 0;
  const rawMax = allVals.length > 0 ? Math.max(...allVals) : 100;
  const yMin = Math.max(0, Math.floor(rawMin * 0.85));
  const yMax = Math.max(yMin + 10, Math.ceil(rawMax * 1.12));
  const unitLabel = visibleSeries[0]?.unit ?? promResult?.series[0]?.unit ?? '';

  const getX = (idx: number) => padL + (idx / Math.max(1, pointCount - 1)) * plotW;
  const getY = (val: number) =>
    padT + plotH - ((Math.max(yMin, Math.min(yMax, val)) - yMin) / Math.max(1, yMax - yMin)) * plotH;

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const relX = ((e.clientX - rect.left) / rect.width) * chartW;
    const clamped = Math.max(padL, Math.min(chartW - padR, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (pointCount - 1));
    setHoverIdx(idx);
  };

  // Loki volume histogram (12 buckets)
  const lokiBuckets = useMemo(() => {
    const arr = Array.from({ length: 12 }, () => ({ info: 0, warn: 0, error: 0 }));
    lokiLogs.forEach((l) => {
      if (l.level === 'ERROR') arr[l.bucketIdx].error += 1;
      else if (l.level === 'WARN') arr[l.bucketIdx].warn += 1;
      else arr[l.bucketIdx].info += 1;
    });
    return arr;
  }, [lokiLogs]);
  const maxBucketTotal = Math.max(
    1,
    ...lokiBuckets.map((b) => b.info + b.warn + b.error)
  );

  return (
    <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl overflow-hidden flex flex-col">
      {/* Pane Header: Datasource + Visualization Switcher */}
      <div className="px-4 py-3 bg-slate-50 dark:bg-[#050505] border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`w-6 h-6 rounded-md inline-flex items-center justify-center text-white shrink-0 ${
              pane.datasource === 'prometheus' ? 'bg-[#FF6B00]' : 'bg-[#0077e6]'
            }`}
          >
            {pane.datasource === 'prometheus' ? (
              <Database className="w-3.5 h-3.5" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
          </span>
          <select
            aria-label="Grafana Datenquelle"
            value={pane.datasource}
            onChange={(e) => {
              const nextDs = e.target.value as DatasourceType;
              const defaultQ =
                nextDs === 'prometheus' ? PROM_TEMPLATES[0].query : LOKI_TEMPLATES[0].query;
              onUpdatePane({
                ...pane,
                datasource: nextDs,
                query: defaultQ,
                executedQuery: defaultQ,
                hiddenSeriesIds: [],
              });
            }}
            className="px-2.5 py-1 text-xs font-semibold bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-900 dark:text-white"
          >
            <option value="prometheus">Prometheus · prometheus-arctis:9090</option>
            <option value="loki">Loki · loki-arctis:3100</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          {pane.datasource === 'prometheus' && (
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/70 dark:bg-[#141414] rounded-md">
              {(
                [
                  { id: 'timeseries', icon: LineChart, label: 'Zeitreihe' },
                  { id: 'bargauge', icon: BarChart3, label: 'Bar Gauge' },
                  { id: 'stat', icon: LayoutGrid, label: 'Stat' },
                  { id: 'table', icon: Table2, label: 'Tabelle' },
                ] as const
              ).map((v) => {
                const Icon = v.icon;
                return (
                  <button
                    key={v.id}
                    type="button"
                    title={v.label}
                    onClick={() => onUpdatePane({ ...pane, viz: v.id })}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                      pane.viz === v.id
                        ? 'bg-white dark:bg-[#0A0A0A] text-slate-950 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">{v.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => onExportJson(pane)}
            title="Als Grafana Panel JSON exportieren"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* Query Editor Block (PromQL / LogQL) */}
      <div className="p-4 border-b border-slate-100 dark:border-white/[0.08] space-y-3">
        {/* Quick Metric / Log Template Shortcuts */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 mr-1">
            <Sparkles className="w-3 h-3 text-[#FF6B00]" />
            Vorlagen:
          </span>
          {(pane.datasource === 'prometheus' ? PROM_TEMPLATES : LOKI_TEMPLATES).map((tpl) => {
            const active = pane.executedQuery === tpl.query;
            return (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  onUpdatePane({
                    ...pane,
                    query: tpl.query,
                    executedQuery: tpl.query,
                    hiddenSeriesIds: [],
                  });
                  onRunQuery(pane.id, tpl.query, pane.datasource);
                }}
                className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                  active
                    ? 'bg-[#FF6B00]/15 text-[#c2410c] dark:text-[#FF8C3A]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                }`}
              >
                {tpl.label}
              </button>
            );
          })}
        </div>

        {/* Code Input Row */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <textarea
              rows={2}
              value={pane.query}
              onChange={(e) => onUpdatePane({ ...pane, query: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.shiftKey || e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  onUpdatePane({ ...pane, executedQuery: pane.query, hiddenSeriesIds: [] });
                  onRunQuery(pane.id, pane.query, pane.datasource);
                }
              }}
              spellCheck={false}
              placeholder={
                pane.datasource === 'prometheus'
                  ? 'PromQL eingeben (z. B. smartmon_nvme_percentage_used)...'
                  : 'LogQL eingeben (z. B. {job="systemd-journal", unit=~"zfs-zed|smartd"})...'
              }
              className="w-full px-3 py-2 pr-10 font-mono text-xs bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-[#F4F6F9] focus:outline-none focus:border-[#FF6B00] resize-none"
            />
            <button
              type="button"
              onClick={handleCopyQuery}
              title="Query kopieren"
              className="absolute top-2 right-2 p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-white"
            >
              {copiedQuery ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onUpdatePane({ ...pane, executedQuery: pane.query, hiddenSeriesIds: [] });
              onRunQuery(pane.id, pane.query, pane.datasource);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF6B00] hover:bg-[#e05d00] rounded-lg transition-colors whitespace-nowrap shrink-0 self-stretch sm:self-start"
          >
            <Play className="w-3.5 h-3.5" />
            Ausführen
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          <span>
            {pane.datasource === 'prometheus'
              ? `Exporter: ${promResult?.matchedRule ?? 'Prometheus'} · ${promResult?.series.length ?? 0} Serien`
              : `${liveStatusNote ? `${liveStatusNote} · ` : ''}Loki Stream · ${lokiLogs.length} Zeilen`}
          </span>
          <span>
            {liveLoading ? 'Frage Host ab...' : `Shift+Enter zum Ausführen · Step ${TIME_RANGES.find((r) => r.key === timeRange)?.stepLabel}`}
          </span>
        </div>
      </div>

      {/* VISUALIZATION AREA */}
      <div className="p-4 flex-1">
        {isLiveHost && pane.datasource === 'prometheus' && promResult && promResult.series.length === 0 ? (
          <div className="py-10 px-4 text-center rounded-lg border border-dashed border-slate-200 dark:border-white/[0.12] bg-slate-50/50 dark:bg-[#050505]">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {liveLoading
                ? 'Führe PromQL-Abfrage gegen lokalen Prometheus aus...'
                : liveStatusNote || 'Keine Prometheus-Serien für diese Abfrage.'}
            </p>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1">
              Stellen Sie sicher, dass Prometheus lokal auf 127.0.0.1:9090 läuft (z. B. via Docker/Systemd).
            </p>
          </div>
        ) : pane.datasource === 'prometheus' && promResult ? (
          <div className="space-y-4">
            {/* VIZ 1: TIME SERIES */}
            {pane.viz === 'timeseries' && (
              <div>
                <div className="relative">
                  <svg
                    ref={svgRef}
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="w-full h-56 select-none overflow-visible"
                    onMouseMove={handleSvgMouseMove}
                    onMouseLeave={() => setHoverIdx(null)}
                    role="img"
                    aria-label="Grafana Prometheus Zeitreihen-Diagramm"
                  >
                    {/* Horizontal Y gridlines */}
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const val = yMin + (yMax - yMin) * ratio;
                      const y = getY(val);
                      return (
                        <g key={ratio}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={chartW - padR}
                            y2={y}
                            className="stroke-slate-200 dark:stroke-white/[0.08]"
                            strokeDasharray="3 4"
                            strokeWidth="1"
                          />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                          >
                            {val.toFixed(val >= 100 ? 0 : 1)}
                          </text>
                        </g>
                      );
                    })}

                    {/* X Axis timestamps */}
                    {[0, Math.floor(pointCount / 3), Math.floor((pointCount * 2) / 3), pointCount - 1].map(
                      (idx) => (
                        <text
                          key={idx}
                          x={getX(idx)}
                          y={chartH - 6}
                          textAnchor={idx === 0 ? 'start' : idx === pointCount - 1 ? 'end' : 'middle'}
                          className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                        >
                          {timeLabels[idx]}
                        </text>
                      )
                    )}

                    {/* Series Polylines + Soft Area Fill for single series */}
                    {visibleSeries.map((s) => {
                      const pts = s.points
                        .map((v, idx) => `${getX(idx).toFixed(1)},${getY(v).toFixed(1)}`)
                        .join(' ');
                      return (
                        <g key={s.id}>
                          <polyline
                            fill="none"
                            stroke={s.color}
                            strokeWidth="2.1"
                            strokeLinejoin="round"
                            points={pts}
                          />
                          {hoverIdx !== null && s.points[hoverIdx] !== undefined && (
                            <circle
                              cx={getX(hoverIdx)}
                              cy={getY(s.points[hoverIdx])}
                              r="4"
                              fill={s.color}
                              stroke="#000"
                              strokeWidth="1.2"
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* Interactive Vertical Crosshair */}
                    {hoverIdx !== null && (
                      <line
                        x1={getX(hoverIdx)}
                        y1={padT}
                        x2={getX(hoverIdx)}
                        y2={padT + plotH}
                        stroke="#FF6B00"
                        strokeOpacity="0.6"
                        strokeDasharray="4 3"
                        strokeWidth="1"
                      />
                    )}
                  </svg>

                  {/* Hover Tooltip */}
                  {hoverIdx !== null && visibleSeries.length > 0 && (
                    <div
                      className={`absolute top-2 ${
                        hoverIdx > pointCount / 2 ? 'left-12' : 'right-3'
                      } z-20 pointer-events-none bg-white/96 dark:bg-[#0D0D0D]/96 backdrop-blur-md border border-slate-200 dark:border-white/[0.15] rounded-lg px-3 py-2 shadow-xl text-[11px] font-mono min-w-[200px]`}
                    >
                      <div className="text-slate-500 dark:text-slate-400 pb-1 mb-1 border-b border-slate-100 dark:border-white/[0.08]">
                        {timeLabels[hoverIdx]}
                      </div>
                      <div className="space-y-1">
                        {visibleSeries.map((s) => (
                          <div key={s.id} className="flex items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 truncate max-w-[160px]">
                              <span
                                className="w-2.5 h-0.5 shrink-0"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="truncate">{s.label}</span>
                            </span>
                            <span className="font-semibold tabular-nums text-slate-950 dark:text-white shrink-0">
                              {s.points[hoverIdx]?.toFixed(1)} {s.unit}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Clickable Grafana Legend Table (Min / Mean / Max / Last) */}
                <div className="mt-3 overflow-x-auto border-t border-slate-100 dark:border-white/[0.08] pt-2">
                  <table className="w-full text-left text-[11px] font-mono tabular-nums">
                    <thead className="text-slate-400 dark:text-slate-500">
                      <tr>
                        <th className="py-1 pr-3 font-medium">Serie (Klick zum Ein-/Ausblenden)</th>
                        <th className="py-1 px-2 text-right font-medium">Min</th>
                        <th className="py-1 px-2 text-right font-medium">Ø</th>
                        <th className="py-1 px-2 text-right font-medium">Max</th>
                        <th className="py-1 pl-2 text-right font-medium">Aktuell</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100/80 dark:divide-white/[0.05]">
                      {promResult.series.map((s) => {
                        const hidden = pane.hiddenSeriesIds.includes(s.id);
                        const minV = Math.min(...s.points);
                        const maxV = Math.max(...s.points);
                        const avgV = s.points.reduce((a, b) => a + b, 0) / s.points.length;
                        const lastV = s.points[s.points.length - 1];
                        return (
                          <tr
                            key={s.id}
                            onClick={() => toggleSeriesVisibility(s.id)}
                            className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03] ${
                              hidden ? 'opacity-40' : ''
                            }`}
                          >
                            <td className="py-1.5 pr-3 text-slate-800 dark:text-slate-200">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className="w-3 h-1 rounded-full shrink-0"
                                  style={{ backgroundColor: s.color }}
                                />
                                <span className="truncate">{s.label}</span>
                              </span>
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-500">
                              {minV.toFixed(1)} {unitLabel}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-500">
                              {avgV.toFixed(1)} {unitLabel}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-500">
                              {maxV.toFixed(1)} {unitLabel}
                            </td>
                            <td className="py-1.5 pl-2 text-right font-semibold text-slate-950 dark:text-white">
                              {lastV.toFixed(1)} {s.unit}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* VIZ 2: BAR GAUGE */}
            {pane.viz === 'bargauge' && (
              <div className="space-y-3 py-1">
                {promResult.series.map((s) => {
                  const lastV = s.points[s.points.length - 1];
                  const scale = s.maxScale ?? Math.max(100, lastV * 1.25);
                  const pct = Math.min(100, Math.max(2, (lastV / scale) * 100));
                  const barColor =
                    s.critThreshold && lastV >= s.critThreshold
                      ? 'bg-red-500'
                      : s.warnThreshold && lastV >= s.warnThreshold
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
                  return (
                    <div key={s.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="text-slate-700 dark:text-slate-200 truncate pr-2">
                          {s.label}
                        </span>
                        <span className="font-semibold text-slate-950 dark:text-white shrink-0">
                          {lastV.toFixed(1)} {s.unit}
                        </span>
                      </div>
                      <div className="h-3 w-full bg-slate-100 dark:bg-white/[0.08] rounded-sm overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* VIZ 3: STAT CARDS WITH SPARKLINE */}
            {pane.viz === 'stat' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {promResult.series.map((s) => {
                  const lastV = s.points[s.points.length - 1];
                  const minV = Math.min(...s.points);
                  const maxV = Math.max(...s.points);
                  const sparkPts = s.points
                    .map((v, i) => {
                      const x = (i / Math.max(1, s.points.length - 1)) * 160;
                      const y = 34 - ((v - minV) / Math.max(0.5, maxV - minV)) * 28;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(' ');
                  return (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]"
                    >
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                        {s.label}
                      </div>
                      <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                        {lastV.toFixed(1)}{' '}
                        <span className="text-xs font-normal text-slate-500">{s.unit}</span>
                      </div>
                      <svg viewBox="0 0 160 38" className="w-full h-9 mt-2 overflow-visible">
                        <polyline
                          fill="none"
                          stroke={s.color}
                          strokeWidth="1.8"
                          points={sparkPts}
                        />
                      </svg>
                    </div>
                  );
                })}
              </div>
            )}

            {/* VIZ 4: DATA FRAME TABLE INSPECTOR */}
            {pane.viz === 'table' && (
              <div className="overflow-x-auto border border-slate-200/80 dark:border-white/[0.08] rounded-lg">
                <table className="w-full text-left text-xs font-mono tabular-nums">
                  <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Metrik &amp; Labels</th>
                      <th className="py-2 px-3 text-right font-medium">Min</th>
                      <th className="py-2 px-3 text-right font-medium">Ø</th>
                      <th className="py-2 px-3 text-right font-medium">Max</th>
                      <th className="py-2 px-3 text-right font-medium">Aktuell</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {promResult.series.map((s) => {
                      const minV = Math.min(...s.points);
                      const maxV = Math.max(...s.points);
                      const avgV = s.points.reduce((a, b) => a + b, 0) / s.points.length;
                      const lastV = s.points[s.points.length - 1];
                      const labelStr = Object.entries(s.labels)
                        .map(([k, v]) => `${k}="${v}"`)
                        .join(', ');
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                          <td className="py-2 px-3">
                            <div className="text-slate-900 dark:text-slate-100 font-semibold">
                              {s.metricName}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate max-w-[360px]">
                              {`{${labelStr}}`}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                            {minV.toFixed(1)} {s.unit}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                            {avgV.toFixed(1)} {s.unit}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                            {maxV.toFixed(1)} {s.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-950 dark:text-white">
                            {lastV.toFixed(1)} {s.unit}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* LOKI LOGS VIEW */
          <div className="space-y-4">
            {/* Log Volume Histogram */}
            <div className="p-3 bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] rounded-lg">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 mb-2">
                <span>Log-Volumen Histogramm ({lokiLogs.length} Einträge)</span>
                <span>INFO · WARN · ERROR</span>
              </div>
              <div className="h-14 flex items-end gap-1.5">
                {lokiBuckets.map((b, i) => {
                  const total = b.info + b.warn + b.error;
                  const hPct = total > 0 ? Math.max(12, Math.round((total / maxBucketTotal) * 100)) : 4;
                  return (
                    <div
                      key={i}
                      title={`Bucket ${i + 1}: ${b.info} INFO, ${b.warn} WARN, ${b.error} ERROR`}
                      className="flex-1 h-full flex flex-col justify-end"
                    >
                      <div
                        className="w-full rounded-t-xs overflow-hidden flex flex-col justify-end"
                        style={{ height: `${hPct}%` }}
                      >
                        {b.error > 0 && (
                          <div
                            className="w-full bg-red-500"
                            style={{ flexGrow: b.error }}
                          />
                        )}
                        {b.warn > 0 && (
                          <div
                            className="w-full bg-amber-500"
                            style={{ flexGrow: b.warn }}
                          />
                        )}
                        {b.info > 0 && (
                          <div
                            className="w-full bg-[#0077e6] dark:bg-[#4CC2FF]"
                            style={{ flexGrow: b.info }}
                          />
                        )}
                        {total === 0 && (
                          <div className="w-full h-full bg-slate-200 dark:bg-white/[0.07]" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Log Controls: Level Filter + Text Search + Wrap */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#141414] rounded-md text-[11px]">
                {(['ALL', 'INFO', 'WARN', 'ERROR'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onUpdatePane({ ...pane, levelFilter: lvl })}
                    className={`px-2.5 py-1 rounded font-mono font-medium transition-colors ${
                      pane.levelFilter === lvl
                        ? 'bg-white dark:bg-[#0A0A0A] text-slate-950 dark:text-white shadow-2xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lvl === 'ALL' ? 'Alle' : lvl}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                <div className="relative flex-1 sm:w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pane.logSearch}
                    onChange={(e) => onUpdatePane({ ...pane, logSearch: e.target.value })}
                    placeholder="Log-Zeilen filtern..."
                    className="w-full pl-8 pr-2.5 py-1 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-md"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={pane.wrapLines}
                    onChange={(e) => onUpdatePane({ ...pane, wrapLines: e.target.checked })}
                    className="accent-[#FF6B00]"
                  />
                  Umbruch
                </label>
              </div>
            </div>

            {/* Log Lines Stream */}
            <div className="border border-slate-200/80 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06] font-mono text-[11px] max-h-[340px] overflow-y-auto bg-slate-50/50 dark:bg-[#040404]">
              {lokiLogs.map((log) => {
                const expanded = pane.expandedLogId === log.id;
                const levelColor =
                  log.level === 'ERROR'
                    ? 'text-red-600 dark:text-red-400'
                    : log.level === 'WARN'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';
                return (
                  <div key={log.id}>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePane({
                          ...pane,
                          expandedLogId: expanded ? null : log.id,
                        })
                      }
                      className="w-full text-left px-3 py-2 flex items-start gap-2.5 hover:bg-slate-100/70 dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <span className="text-slate-400 mt-0.5 shrink-0">
                        {expanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span className="text-slate-500 tabular-nums shrink-0">{log.timestamp}</span>
                      <span className={`font-semibold w-11 shrink-0 ${levelColor}`}>
                        {log.level}
                      </span>
                      <span className="text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
                        {log.unit}
                      </span>
                      <span
                        className={`text-slate-800 dark:text-slate-200 flex-1 ${
                          pane.wrapLines ? 'break-words whitespace-pre-wrap' : 'truncate'
                        }`}
                      >
                        {log.message}
                      </span>
                    </button>

                    {expanded && (
                      <div className="px-9 pb-3 pt-1 bg-white dark:bg-[#0A0A0A] border-t border-slate-100 dark:border-white/[0.06] space-y-1.5">
                        <div className="text-[10px] font-sans font-semibold text-slate-400">
                          Erkannte Loki-Labels
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                          {Object.entries({
                            job: log.job,
                            unit: log.unit,
                            host: log.host,
                            level: log.level,
                            ...log.extraLabels,
                          }).map(([k, v]) => (
                            <div key={k} className="flex items-center gap-2">
                              <span className="text-slate-500">{k}:</span>
                              <span className="text-slate-900 dark:text-slate-100">{v}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {lokiLogs.length === 0 && (
                <div className="py-8 text-center text-slate-500 font-sans text-xs">
                  Keine Log-Einträge für diesen Filter gefunden.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =============================================================================
// MAIN GRAFANA EXPLORER VIEW
// =============================================================================
export const GrafanaExplorerView: React.FC<GrafanaExplorerViewProps> = ({
  state,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
}) => {
  const [viewMode, setViewMode] = useState<'all' | 'explore' | 'zfs_arc'>('all');
  const [splitView, setSplitView] = useState(false);
  const [timeRange, setTimeRange] = useState<TimeRangeKey>('1h');
  const [refreshSec, setRefreshSec] = useState<0 | 5 | 15 | 30>(5);
  const [tickOffset, setTickOffset] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showHistory, setShowHistory] = useState(false);

  const [leftPane, setLeftPane] = useState<ExplorePaneState>({
    id: 'left',
    datasource: 'prometheus',
    query: PROM_TEMPLATES[0].query,
    executedQuery: PROM_TEMPLATES[0].query,
    viz: 'timeseries',
    hiddenSeriesIds: [],
    levelFilter: 'ALL',
    logSearch: '',
    wrapLines: true,
    expandedLogId: null,
  });

  const [rightPane, setRightPane] = useState<ExplorePaneState>({
    id: 'right',
    datasource: 'loki',
    query: LOKI_TEMPLATES[0].query,
    executedQuery: LOKI_TEMPLATES[0].query,
    viz: 'timeseries',
    hiddenSeriesIds: [],
    levelFilter: 'ALL',
    logSearch: '',
    wrapLines: true,
    expandedLogId: null,
  });

  const [history, setHistory] = useState<QueryHistoryItem[]>(() =>
    connectionMode === 'live-host'
      ? []
      : [
          {
            id: 'h-1',
            datasource: 'prometheus',
            query: PROM_TEMPLATES[0].query,
            ranAt: 'Gerade eben',
          },
          {
            id: 'h-2',
            datasource: 'prometheus',
            query: PROM_TEMPLATES[1].query,
            ranAt: 'Vor 4 Min.',
          },
          {
            id: 'h-3',
            datasource: 'loki',
            query: LOKI_TEMPLATES[0].query,
            ranAt: 'Vor 9 Min.',
          },
        ]
  );

  useEffect(() => {
    if (refreshSec === 0) return;
    if (connectionMode === 'live-host' && !adminToken) return;
    const id = window.setInterval(() => {
      setTickOffset((t) => t + 1);
      setNowMs(Date.now());
    }, refreshSec * 1000);
    return () => window.clearInterval(id);
  }, [refreshSec, connectionMode, adminToken]);

  const handleManualRefresh = () => {
    setTickOffset((t) => t + 1);
    setNowMs(Date.now());
    onNotify('Grafana Explorer Datenquellen aktualisiert.');
  };

  const handleRunQuery = (_paneId: 'left' | 'right', query: string, datasource: DatasourceType) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const ranAt = new Date().toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setNowMs(Date.now());
    setHistory((prev) => [
      { id: `hist-${Date.now()}`, datasource, query: trimmed, ranAt },
      ...prev.filter((item) => item.query !== trimmed).slice(0, 11),
    ]);
  };

  const handleExportPanelJson = (pane: ExplorePaneState) => {
    const panelJson = {
      title: `ArctisOS Explore (${pane.datasource === 'prometheus' ? 'PromQL' : 'LogQL'})`,
      type: pane.datasource === 'loki' ? 'logs' : pane.viz,
      datasource: {
        type: pane.datasource,
        uid: pane.datasource === 'prometheus' ? 'prometheus-arctis' : 'loki-arctis',
      },
      targets: [
        {
          refId: 'A',
          expr: pane.executedQuery,
        },
      ],
      timeFrom: timeRange,
      exportedFrom: `ArctisOS Grafana Explorer (${state.hostname})`,
    };
    const blob = new Blob([JSON.stringify(panelJson, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-grafana-panel-${pane.datasource}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Grafana Panel JSON (${pane.datasource}) heruntergeladen.`);
  };

  return (
    <div className="space-y-5">
      <LiveGrafanaProxyBar
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {/* Top Global Grafana Explore Control Bar */}
      <div className="p-3.5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#FF6B00] to-[#c2410c] text-white inline-flex items-center justify-center shrink-0">
              <LineChart className="w-4 h-4" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                Grafana Explore
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {state.hostname} · Prometheus + Loki + ZFS ARC Timeline
              </div>
            </div>
          </div>

          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#141414] rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'all'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-950 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Gesamtansicht
            </button>
            <button
              type="button"
              onClick={() => setViewMode('zfs_arc')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'zfs_arc'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-950 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              ZFS ARC Timeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('explore')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'explore'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-950 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              PromQL / Loki
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setSplitView((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              splitView
                ? 'bg-[#FF6B00]/12 border-[#FF6B00]/40 text-[#c2410c] dark:text-[#FF8C3A]'
                : 'bg-white dark:bg-[#111111] border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            {splitView ? 'Split-Ansicht schließen' : 'Split-Ansicht'}
          </button>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showHistory
                ? 'bg-[#0077e6]/12 border-[#0077e6]/40 text-[#0067C0] dark:text-[#4CC2FF]'
                : 'bg-white dark:bg-[#111111] border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Verlauf ({history.length})
          </button>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <select
              aria-label="Zeitbereich"
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value as TimeRangeKey)}
              className="bg-transparent text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none"
            >
              {TIME_RANGES.map((r) => (
                <option key={r.key} value={r.key} className="dark:bg-[#111111]">
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Auto-Refresh"
            value={refreshSec}
            onChange={(e) => setRefreshSec(Number(e.target.value) as 0 | 5 | 15 | 30)}
            className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
          >
            <option value={0}>Auto: Aus</option>
            <option value={5}>Auto: 5s</option>
            <option value={15}>Auto: 15s</option>
            <option value={30}>Auto: 30s</option>
          </select>

          <button
            type="button"
            onClick={handleManualRefresh}
            title="Jetzt aktualisieren"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Laden
          </button>
        </div>
      </div>

      {/* Collapsible Query History Drawer */}
      {showHistory && (
        <section className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              Abfrage-Verlauf (PromQL &amp; LogQL)
            </span>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-red-500"
            >
              <Trash2 className="w-3 h-3" />
              Leeren
            </button>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">Noch keine ausgeführten Abfragen im Verlauf.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase shrink-0 ${
                        item.datasource === 'prometheus'
                          ? 'text-[#FF6B00]'
                          : 'text-[#0077e6] dark:text-[#4CC2FF]'
                      }`}
                    >
                      {item.datasource}
                    </span>
                    <code className="font-mono text-slate-800 dark:text-slate-200 truncate">
                      {item.query}
                    </code>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {item.ranAt}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLeftPane((prev) => ({
                          ...prev,
                          datasource: item.datasource,
                          query: item.query,
                          executedQuery: item.query,
                          hiddenSeriesIds: [],
                        }));
                        setShowHistory(false);
                      }}
                      className="text-[11px] font-semibold text-[#FF6B00] hover:underline"
                    >
                      Laden
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Dedicated Recharts ZFS ARC Hit-Rate & Cache Usage Timeline */}
      {(viewMode === 'all' || viewMode === 'zfs_arc') && (
        <ZfsArcTimelinePanel
          state={state}
          connectionMode={connectionMode}
          timeRange={timeRange}
          tickOffset={tickOffset}
          nowMs={nowMs}
          onInspectPromQl={(query) => {
            setLeftPane((prev) => ({
              ...prev,
              datasource: 'prometheus',
              query,
              executedQuery: query,
              viz: 'timeseries',
              hiddenSeriesIds: [],
            }));
            handleRunQuery('left', query, 'prometheus');
            if (viewMode === 'zfs_arc') setViewMode('all');
            onNotify('ZFS ARC PromQL Abfrage im Grafana Explorer geladen.');
          }}
          onNotify={onNotify}
        />
      )}

      {/* Single or Split Explore Panes */}
      {(viewMode === 'all' || viewMode === 'explore') && (
        <div className={splitView ? 'grid grid-cols-1 xl:grid-cols-2 gap-5' : 'space-y-5'}>
          <ExplorePane
            pane={leftPane}
            state={state}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            timeRange={timeRange}
            tickOffset={tickOffset}
            nowMs={nowMs}
            onUpdatePane={setLeftPane}
            onRunQuery={handleRunQuery}
            onExportJson={handleExportPanelJson}
            onNotify={onNotify}
          />

          {splitView && (
            <ExplorePane
              pane={rightPane}
              state={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onRequireAuth={onRequireAuth}
              timeRange={timeRange}
              tickOffset={tickOffset}
              nowMs={nowMs}
              onUpdatePane={setRightPane}
              onRunQuery={handleRunQuery}
              onExportJson={handleExportPanelJson}
              onNotify={onNotify}
            />
          )}
        </div>
      )}
    </div>
  );
};
