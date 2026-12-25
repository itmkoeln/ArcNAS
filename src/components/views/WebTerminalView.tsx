import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Lock,
  Monitor,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import {
  executeHostAction,
  executeHostTerminal,
  fetchHostLogs,
  LiveConnectionMode,
} from '../../utils/liveHostClient';
import { ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE } from '../../data/releaseHistory';
import {
  generateArctisConsoleBannerScript,
  generateArctisConsoleService,
  generateArctisLogindLockConf,
  renderConsoleScreenPreview,
} from '../../utils/consoleBannerGenerator';
import { generateFramebufferConsoleScript } from '../../utils/framebufferConsoleGenerator';
import {
  ARCTIS_QUIET_BOOT_PARAMS,
  generateBootSplashScript,
  generateBootSplashService,
  generateQuietPrintkSysctl,
} from '../../utils/bootSplashGenerator';
import { GrayscaleAsciiStudio } from './GrayscaleAsciiStudio';
import { LiveSystemdJournalPanel } from './LiveSystemdJournalPanel';
import arctisNasConsoleImg from '../../assets/console/arctis-nas.png';
import arctisAnimalConsoleImg from '../../assets/console/arctis-animal.png';

interface WebTerminalViewProps {
  state: NasState;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  consoleLocked?: boolean;
  bootSplashEnabled?: boolean;
  onRefreshLiveHost?: () => void;
  sessionUser?: string | null;
  rootContext?: boolean;
  initialSubTab?: string | null;
}

interface TermLine {
  id: string;
  kind: 'cmd' | 'out' | 'err' | 'info';
  text: string;
}

interface JournalEntry {
  id: string;
  ts: string;
  unit: string;
  level: 'INFO' | 'WARN' | 'ERR';
  message: string;
}

const WEBTERM_HISTORY_STORAGE_KEY = 'arctis_webterm_history_v1';

const QUICK_COMMANDS = [
  'df -h',
  'free -h',
  'zpool status',
  'zfs list',
  'lsblk -f',
  'ip -br a',
  'sensors',
  'systemctl --failed',
  'smartctl --scan',
  'docker ps',
  'uptime',
  'whoami',
  'help',
];

function executeSimulatedCommand(rawCmd: string, state: NasState): { kind: 'out' | 'err'; text: string } {
  const cmd = rawCmd.trim();
  const lower = cmd.toLowerCase();

  if (lower === 'help') {
    return {
      kind: 'out',
      text: [
        'Verfügbare Befehle in der ArctisOS Root-Konsole:',
        '  zpool status          — OpenZFS Pool-Gesundheit & Scrub-Status',
        '  zfs list              — ZFS Datasets & verschlüsselte Volumes anzeigen',
        '  lsblk                 — Physische Blockgeräte, NVMe & HDDs auflisten',
        '  ip -br a              — Netzwerkschnittstellen & IP-Adressen anzeigen',
        '  smartctl --scan       — SMART-Laufwerke & Temperaturen prüfen',
        '  targetcli ls          — iSCSI SAN Targets & LUNs anzeigen',
        '  bw status             — Bitwarden CLI / Vaultwarden Keystore Status',
        '  lspci -nnk            — PCIe-Geräte & VFIO/IOMMU Treiberbindung',
        '  docker ps             — Laufende Docker- & LXDE-Container',
        '  systemctl status      — Aktive ArctisOS systemd-Dienste',
        '  uname -a | free -h    — Kernel-Version & Arbeitsspeicher / ZFS ARC',
        '  clear                 — Terminal-Ausgabe leeren',
      ].join('\n'),
    };
  }

  if (lower === 'whoami') {
    return {
      kind: 'out',
      text: 'root (Root-Kontext via sudo -i)',
    };
  }

  if (lower === 'id') {
    return {
      kind: 'out',
      text: 'uid=0(root) gid=0(root) groups=0(root)',
    };
  }

  if (lower === 'uname -a') {
    return {
      kind: 'out',
      text: `Linux ${state.hostname} ${state.archKernel} #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`,
    };
  }

  if (lower === 'uptime') {
    return {
      kind: 'out',
      text: ` 09:42:18 up ${state.uptimeText},  1 user,  load average: 0.42, 0.38, 0.31`,
    };
  }

  if (lower === 'free -h') {
    return {
      kind: 'out',
      text: [
        '               total        used        free      shared  buff/cache   available',
        'Mem:           62Gi        34Gi        18Gi       412Mi        10Gi        27Gi',
        'Swap:          8.0Gi         0B        8.0Gi',
      ].join('\n'),
    };
  }

  if (lower.startsWith('lsblk')) {
    const header = 'NAME        SIZE  TYPE INTERFACE          TEMP  STATUS  POOL';
    const rows = state.disks.map(
      (d) =>
        `${d.devicePath.replace('/dev/', '').padEnd(11)} ${(d.capacityGb >= 1000
          ? `${(d.capacityGb / 1000).toFixed(1)}T`
          : `${d.capacityGb}G`
        ).padEnd(5)} disk ${d.interfaceType.padEnd(18)} ${`${d.temperatureC}°C`.padEnd(5)} ${d.healthStatus.padEnd(7)} ${d.poolName ?? '-'}`
    );
    return { kind: 'out', text: [header, ...rows].join('\n') };
  }

  if (lower.startsWith('zpool status')) {
    const zfsPools = state.pools.filter((p) => p.fsType === 'ZFS');
    if (zfsPools.length === 0) {
      return { kind: 'out', text: 'no pools available' };
    }
    return {
      kind: 'out',
      text: zfsPools
        .map((p) =>
          [
            `  pool: ${p.name}`,
            ` state: ${p.status}`,
            `  scan: scrub repaired 0B in 02:14:09 with 0 errors on ${p.lastScrub}`,
            `config:`,
            `        NAME                 STATE     READ WRITE CKSUM`,
            `        ${p.name.padEnd(20)} ${p.status.padEnd(9)}    0     0     0`,
            `          ${p.topology.padEnd(18)} ${p.status.padEnd(9)}    0     0     0`,
            ...p.devices.map(
              (dev) => `            ${dev.replace('/dev/', '').padEnd(16)} ONLINE       0     0     0`
            ),
            `errors: No known data errors`,
          ].join('\n')
        )
        .join('\n\n'),
    };
  }

  if (lower.startsWith('zfs list') || lower.startsWith('zfs get')) {
    const header = 'NAME                      USED   ENC          KEYSTATUS    MOUNTPOINT';
    const poolRows = state.pools.map(
      (p) =>
        `${p.name.padEnd(25)} ${`${p.usedGb}G`.padEnd(6)} ${'off'.padEnd(12)} ${'-'.padEnd(12)} ${p.mountpoint}`
    );
    const encRows = state.zfsEncryptedDatasets.map(
      (d) =>
        `${d.dataset.padEnd(25)} ${`${d.usedGb}G`.padEnd(6)} ${d.cipher.padEnd(12)} ${d.keyStatus.padEnd(12)} ${d.mounted ? d.mountpoint : '(unmounted)'}`
    );
    return { kind: 'out', text: [header, ...poolRows, ...encRows].join('\n') };
  }

  if (lower.startsWith('ip ')) {
    return {
      kind: 'out',
      text: [
        'lo               UNKNOWN        127.0.0.1/8 ::1/128',
        ...state.networkInterfaces.map(
          (nic) =>
            `${nic.name.padEnd(16)} ${(nic.linkUp ? 'UP' : 'DOWN').padEnd(14)} ${nic.ipv4} (MTU ${nic.mtu})`
        ),
        `${state.wireguard.interfaceName.padEnd(16)} UNKNOWN        ${state.wireguard.addressCidr}`,
      ].join('\n'),
    };
  }

  if (lower.startsWith('smartctl')) {
    return {
      kind: 'out',
      text: state.disks
        .map(
          (d) =>
            `${d.devicePath} -d ${d.devicePath.includes('nvme') ? 'nvme' : 'sat'} # ${d.model} · ${d.temperatureC}°C · ${d.healthStatus}`
        )
        .join('\n'),
    };
  }

  if (lower.startsWith('targetcli')) {
    const lines = ['o- / ................................................................ [...]'];
    lines.push('  o- iscsi ...................................................... [Targets: ' + state.iscsiTargets.length + ']');
    state.iscsiTargets.forEach((t) => {
      lines.push(`    o- ${t.iqn} ................... [${t.enabled ? 'ONLINE' : 'STOPPED'}, TPGs: 1]`);
      lines.push(`      o- tpg1 ...................................... [CHAP: ${t.chapEnabled ? 'on' : 'off'}, ACLs: ${t.allowedInitiators.length}]`);
      lines.push(`        o- portals ................................. [${t.portalIp}:${t.portalPort}]`);
      t.luns.forEach((l) => {
        lines.push(`        o- lun${l.lunId} .................................... [${l.backstoreType}/${l.name} (${l.backingPath}, ${l.sizeGb}G)]`);
      });
    });
    return { kind: 'out', text: lines.join('\n') };
  }

  if (lower.startsWith('bw ')) {
    const bw = state.bitwardenCli;
    return {
      kind: 'out',
      text: JSON.stringify(
        {
          serverUrl: bw.serverUrl,
          provider: bw.providerFlavor ?? 'Vaultwarden (Self-Hosted)',
          authMode: 'apikey (BW_CLIENTID/BW_CLIENTSECRET)',
          userEmail: bw.email,
          status: bw.sessionStatus.includes('Entsperrt') ? 'unlocked' : 'locked',
          lastSync: bw.lastSync,
        },
        null,
        2
      ),
    };
  }

  if (lower.startsWith('lspci')) {
    const lines: string[] = [];
    state.iommuGroups.forEach((g) => {
      g.devices.forEach((dev) => {
        lines.push(`[IOMMU Group ${g.groupId}] ${dev.pciAddress} ${dev.deviceClass}: ${dev.name} [${dev.vendorDeviceId}]`);
        lines.push(`    Kernel driver in use: ${dev.currentDriver} ${dev.assignedVmId ? `(Passthrough -> ${dev.assignedVmId})` : ''}`);
      });
    });
    return { kind: 'out', text: lines.join('\n') };
  }

  if (lower.startsWith('docker ps')) {
    const header = 'CONTAINER NAME          IMAGE                                    STATUS     PORTS';
    const rows = state.dockerContainers.map(
      (c) =>
        `${c.name.padEnd(23)} ${c.image.slice(0, 39).padEnd(40)} ${c.status.padEnd(10)} ${c.ports}`
    );
    return { kind: 'out', text: [header, ...rows].join('\n') };
  }

  if (lower.startsWith('systemctl')) {
    return {
      kind: 'out',
      text: [
        '● arctis-nas-01 (System state: running · 0 failed units)',
        '  sshd.service                  active (running) — OpenSSH Daemon (Drop-In validiert)',
        '  systemd-networkd.service      active (running) — Wired DHCP / VLAN / LACP',
        '  zfs-zed.service               active (running) — OpenZFS Event Daemon',
        '  arctis-zfs-bw-unlock.service  active (exited)  — Bitwarden CLI / Vaultwarden Keystore',
        '  target.service                active (running) — iSCSI LIO Kernel Target (targetcli-fb)',
        '  smb.service                   active (running) — Samba SMB3 Multichannel',
        '  docker.service                active (running) — Docker Engine + Compose',
        '  smartd.service                active (running) — Predictive SMART Thermal Monitor',
      ].join('\n'),
    };
  }

  return {
    kind: 'err',
    text: `bash: ${cmd.split(' ')[0]}: Befehl in der Web-Sandbox nicht simuliert. Tippen Sie "help" für verfügbare NAS-Diagnosebefehle.`,
  };
}

export const WebTerminalView: React.FC<WebTerminalViewProps> = ({
  state,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  consoleLocked = true,
  bootSplashEnabled = true,
  onRefreshLiveHost,
  sessionUser = null,
  rootContext = true,
  initialSubTab = null,
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const effectivePromptUser = rootContext ? 'root' : sessionUser || 'webuser';
  const promptSymbol = rootContext ? '#' : '$';
  const promptLabel = `${effectivePromptUser}@${state.hostname}:~${promptSymbol}`;
  const [activeTab, setActiveTab] = useState<'terminal' | 'systemd' | 'journal' | 'console'>(() =>
    initialSubTab === 'systemd' || initialSubTab === 'journal' || initialSubTab === 'console'
      ? initialSubTab
      : 'terminal'
  );

  useEffect(() => {
    if (
      initialSubTab === 'terminal' ||
      initialSubTab === 'systemd' ||
      initialSubTab === 'journal' ||
      initialSubTab === 'console'
    ) {
      setActiveTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [inputVal, setInputVal] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(WEBTERM_HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((x): x is string => typeof x === 'string').slice(0, 60);
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return [];
  });
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [runningCmd, setRunningCmd] = useState<string | null>(null);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [showTtydSnippet, setShowTtydSnippet] = useState(false);
  const [copiedTtyd, setCopiedTtyd] = useState(false);
  const [consoleLockBusy, setConsoleLockBusy] = useState(false);
  const [localConsoleLocked, setLocalConsoleLocked] = useState<boolean>(consoleLocked);
  const [bootSplashBusy, setBootSplashBusy] = useState(false);
  const [localBootSplashEnabled, setLocalBootSplashEnabled] = useState<boolean>(bootSplashEnabled);
  const [splashPhaseIdx, setSplashPhaseIdx] = useState(0);
  const [consoleMode, setConsoleMode] = useState<'framebuffer' | 'text'>('framebuffer');
  const [customConsolePngDataUrl, setCustomConsolePngDataUrl] = useState<string | null>(null);
  const [customConsolePngName, setCustomConsolePngName] = useState<string | null>(null);
  const fbUploadInputRef = useRef<HTMLInputElement>(null);
  const [copiedConsoleArtifact, setCopiedConsoleArtifact] = useState<
    'fb' | 'script' | 'unit' | 'logind' | 'splashScript' | 'splashUnit' | 'splashPrintk' | null
  >(null);

  useEffect(() => {
    setLocalConsoleLocked(consoleLocked);
  }, [consoleLocked]);

  useEffect(() => {
    setLocalBootSplashEnabled(bootSplashEnabled);
  }, [bootSplashEnabled]);

  useEffect(() => {
    if (activeTab !== 'console') return;
    const id = window.setInterval(() => {
      setSplashPhaseIdx((prev) => (prev + 1) % 4);
    }, 2400);
    return () => window.clearInterval(id);
  }, [activeTab]);

  const [lines, setLines] = useState<TermLine[]>(() => [
    {
      id: 'init-1',
      kind: 'info',
      text:
        connectionMode === 'live-host'
          ? `ArctisOS NAS Live-Host Konsole (${state.hostname} · ${state.archKernel}) — Echte Arch-Linux Befehlsausführung aktiv`
          : `ArctisOS NAS Web-Konsole (${state.hostname} · ${state.archKernel}) — Vorschau-Modus`,
    },
    {
      id: 'init-2',
      kind: 'info',
      text: `Tippen Sie "help" oder wählen Sie einen Schnellbefehl oben (lsblk, btrfs filesystem show, zpool status, k3s kubectl get nodes, systemctl status).`,
    },
  ]);

  const terminalEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  // Journalctl Viewer State
  const [unitFilter, setUnitFilter] = useState<string>('Alle');
  const [levelFilter, setLevelFilter] = useState<'Alle' | 'INFO' | 'WARN' | 'ERR'>('Alle');
  const [logSearch, setLogSearch] = useState('');

  const baseJournalEntries = useMemo<JournalEntry[]>(() => {
    const entries: JournalEntry[] = [
      {
        id: 'j-1',
        ts: '11.12.2026 08:01:02',
        unit: 'sshd.service',
        level: 'INFO',
        message: 'Server listening on 0.0.0.0 port 22 (Drop-In 99-archvault-sftp.conf validiert).',
      },
      {
        id: 'j-2',
        ts: '11.12.2026 08:01:05',
        unit: 'systemd-networkd.service',
        level: 'INFO',
        message: `NIC ${state.networkInterfaces[0]?.name ?? 'ens33'}: DHCPv4 address ${state.networkInterfaces[0]?.ipv4 ?? '10.10.20.10/24'} configured.`,
      },
      {
        id: 'j-3',
        ts: '11.12.2026 08:01:09',
        unit: 'arctis-zfs-bw-unlock.service',
        level: 'INFO',
        message: `Bitwarden CLI (${state.bitwardenCli.providerFlavor ?? 'Vaultwarden'}) via API-Key synchronisiert — ${state.zfsEncryptedDatasets.filter((d) => d.keyStatus === 'available').length} verschlüsselte Datasets entsperrt.`,
      },
      {
        id: 'j-4',
        ts: '11.12.2026 08:01:12',
        unit: 'target.service',
        level: 'INFO',
        message: `LIO iSCSI Kernel Target gestartet (${state.iscsiTargets.length} Targets, ${state.iscsiTargets.reduce((s, t) => s + t.luns.length, 0)} LUNs auf Port 3260).`,
      },
      {
        id: 'j-5',
        ts: '11.12.2026 08:01:16',
        unit: 'kernel',
        level: 'INFO',
        message: `DMAR: IOMMU enabled (${state.iommuConfig.cpuVendor === 'intel' ? 'Intel VT-d' : 'AMD-Vi'}) · vfio-pci bound to ${state.iommuGroups.flatMap((g) => g.devices).filter((d) => d.vfioBound).length} PCIe device(s).`,
      },
      {
        id: 'j-6',
        ts: '11.12.2026 08:04:41',
        unit: 'zfs-zed.service',
        level: 'INFO',
        message: `WORM Hold aktiv: ${state.wormLocks.length} unveränderliche Snapshots verifiziert (Compliance & Governance).`,
      },
      {
        id: 'j-7',
        ts: '11.12.2026 08:12:19',
        unit: 'smartd.service',
        level: state.disks.some((d) => d.healthStatus !== 'PASSED') ? 'WARN' : 'INFO',
        message: state.disks.some((d) => d.healthStatus !== 'PASSED')
          ? `Prädiktive SMART-Warnung auf ${state.disks.find((d) => d.healthStatus !== 'PASSED')?.devicePath}: Sektor-Trend & Temperatur unter Beobachtung.`
          : `Alle ${state.disks.length} Laufwerke PASSED · Thermik im Zielbereich.`,
      },
      {
        id: 'j-8',
        ts: '11.12.2026 08:25:04',
        unit: 'smb.service',
        level: 'INFO',
        message: `SMB3 Multichannel aktiv (${state.smbShares.filter((s) => s.enabled).length} Freigaben) · Ransomware Guard überwacht Schreibmuster.`,
      },
      {
        id: 'j-9',
        ts: '11.12.2026 08:30:11',
        unit: 'docker.service',
        level: 'INFO',
        message: `Container Runtime bereit (${state.dockerContainers.filter((c) => c.status === 'running').length} aktive Container).`,
      },
    ];

    state.ransomwareGuard.alerts.forEach((a) => {
      entries.unshift({
        id: `j-rw-${a.id}`,
        ts: a.timestamp,
        unit: 'smb.service',
        level: a.severity === 'Kritisch' ? 'ERR' : 'WARN',
        message: `[Ransomware-Guard] Share "${a.shareName}" (${a.clientIp}): ${a.triggerReason} -> ${a.autoActionTaken}`,
      });
    });

    return entries;
  }, [state]);

  const [extraLogs, setExtraLogs] = useState<JournalEntry[]>([]);
  const [liveJournalEntries, setLiveJournalEntries] = useState<JournalEntry[] | null>(null);

  useEffect(() => {
    if (connectionMode !== 'live-host') return;
    let cancelled = false;
    fetchHostLogs('', 80).then((entries) => {
      if (!cancelled && entries.length > 0) {
        setLiveJournalEntries(entries);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [connectionMode]);

  const allLogs = useMemo(
    () =>
      connectionMode === 'live-host' && liveJournalEntries
        ? [...extraLogs, ...liveJournalEntries]
        : [...extraLogs, ...baseJournalEntries],
    [connectionMode, liveJournalEntries, extraLogs, baseJournalEntries]
  );

  const units = useMemo(() => {
    const baseUnits = ['Alle', 'k3s', 'smb', 'nmb', 'docker', 'nginx', 'archvault-webui', 'sshd', 'smartd', 'kernel'];
    if (connectionMode === 'live-host' && liveJournalEntries) {
      const dynamic = Array.from(new Set(liveJournalEntries.map((e) => e.unit))).slice(0, 14);
      return ['Alle', ...dynamic];
    }
    return [
      'Alle',
      'sshd.service',
      'arctis-zfs-bw-unlock.service',
      'zfs-zed.service',
      'target.service',
      'smb.service',
      'smartd.service',
      'docker.service',
      'kernel',
      ...baseUnits.filter((u) => u !== 'Alle' && !u.endsWith('.service')),
    ];
  }, [connectionMode, liveJournalEntries]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return allLogs.filter((entry) => {
      if (unitFilter !== 'Alle' && entry.unit !== unitFilter) return false;
      if (levelFilter !== 'Alle' && entry.level !== levelFilter) return false;
      if (
        q &&
        !entry.message.toLowerCase().includes(q) &&
        !entry.unit.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allLogs, unitFilter, levelFilter, logSearch]);

  const runCommand = async (cmdText: string) => {
    const trimmed = cmdText.trim();
    if (!trimmed) return;
    setCmdHistory((prev) => {
      const next = [trimmed, ...prev.filter((c) => c !== trimmed)].slice(0, 60);
      try {
        window.localStorage.setItem(WEBTERM_HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
    setHistoryIdx(-1);

    if (trimmed.toLowerCase() === 'clear') {
      setLines([]);
      setInputVal('');
      return;
    }

    setInputVal('');

    if (connectionMode === 'live-host') {
      const cmdId = `c-${Date.now()}`;
      setLines((prev) => [
        ...prev,
        { id: cmdId, kind: 'cmd', text: `${promptLabel} ${trimmed}` },
      ]);
      setRunningCmd(trimmed);
      try {
        const output = await executeHostTerminal(adminToken, trimmed);
        setLines((prev) => [
          ...prev,
          { id: `o-${Date.now() + 1}`, kind: 'out', text: output || '(keine Ausgabe)' },
        ]);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          setLines((prev) => [
            ...prev,
            {
              id: `e-${Date.now() + 1}`,
              kind: 'err',
              text: 'Admin-Anmeldung erforderlich, um Live-Befehle auf dem Arch-Host auszuführen.',
            },
          ]);
          onRequireAuth?.();
        } else {
          setLines((prev) => [
            ...prev,
            {
              id: `e-${Date.now() + 1}`,
              kind: 'err',
              text: err instanceof Error ? err.message : 'Fehler bei der Befehlsausführung.',
            },
          ]);
        }
      } finally {
        setRunningCmd(null);
      }
      return;
    }

    const res =
      trimmed.toLowerCase() === 'whoami'
        ? {
            kind: 'out' as const,
            text: rootContext
              ? `root (Root-Kontext via sudo -i · Webnutzer: ${sessionUser || 'nasadmin'})`
              : `${sessionUser || 'nasadmin'} (Standard-Benutzerkontext · sudo -i inaktiv)`,
          }
        : trimmed.toLowerCase() === 'id'
        ? {
            kind: 'out' as const,
            text: rootContext
              ? `uid=0(root) gid=0(root) groups=0(root) [sudo -i: ${sessionUser || 'nasadmin'}]`
              : `uid=1000(${sessionUser || 'nasadmin'}) gid=1000(${sessionUser || 'nasadmin'}) groups=1000(${sessionUser || 'nasadmin'}),998(wheel)`,
          }
        : executeSimulatedCommand(trimmed, state);
    setLines((prev) => [
      ...prev,
      { id: `c-${Date.now()}`, kind: 'cmd', text: `${promptLabel} ${trimmed}` },
      { id: `o-${Date.now() + 1}`, kind: res.kind, text: res.text },
    ]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void runCommand(inputVal);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(cmdHistory.length - 1, historyIdx + 1);
      if (next >= 0 && cmdHistory[next]) {
        setHistoryIdx(next);
        setInputVal(cmdHistory[next]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = historyIdx - 1;
      if (next < 0) {
        setHistoryIdx(-1);
        setInputVal('');
      } else if (cmdHistory[next]) {
        setHistoryIdx(next);
        setInputVal(cmdHistory[next]);
      }
    }
  };

  const handlePollLog = async () => {
    if (connectionMode === 'live-host') {
      const entries = await fetchHostLogs(unitFilter === 'Alle' ? '' : unitFilter, 80);
      setLiveJournalEntries(entries);
      setExtraLogs([]);
      onNotify(`${entries.length} aktuelle Live-Journalctl-Einträge geladen.`);
      return;
    }
    const now = new Date();
    const ts = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}.${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    setExtraLogs((prev) => [
      {
        id: `poll-${Date.now()}`,
        ts,
        unit: unitFilter === 'Alle' ? 'zfs-zed.service' : unitFilter,
        level: 'INFO',
        message: `Live-Heartbeat: Alle Pools ONLINE, ARC Hit-Ratio stabil, keine I/O-Fehler gemeldet.`,
      },
      ...prev,
    ]);
    onNotify('Aktuellen journalctl-Eintrag abgerufen.');
  };

  const handleExportLogs = () => {
    const content = filteredLogs
      .map((l) => `${l.ts} ${state.hostname} ${l.unit} [${l.level}]: ${l.message}`)
      .join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.hostname}-journalctl.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Systemprotokoll (${filteredLogs.length} Zeilen) als .log exportiert.`);
  };

  const ttydConfig = `# Arch Linux Paket: pacman -S ttyd
# /etc/systemd/system/arctis-webterm.service
[Unit]
Description=ArctisOS Web-Terminal (ttyd über localhost TLS-Proxy)
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/ttyd --interface 127.0.0.1 --port 7681 --writable /bin/login
Restart=always

[Install]
WantedBy=multi-user.target`;

  const [customConsoleAscii, setCustomConsoleAscii] = useState<string | null>(null);

  const consolePreviewText = useMemo(
    () =>
      renderConsoleScreenPreview({
        hostname: state.hostname,
        archKernel: state.archKernel,
        uptimeText: state.uptimeText,
        interfaces: state.networkInterfaces,
        version: ARCTIS_CURRENT_VERSION,
        codename: ARCTIS_LATEST_RELEASE.codename,
        customAsciiArt: customConsoleAscii,
      }),
    [state.hostname, state.archKernel, state.uptimeText, state.networkInterfaces, customConsoleAscii]
  );

  const consoleBannerScript = useMemo(
    () =>
      generateArctisConsoleBannerScript(
        ARCTIS_CURRENT_VERSION,
        ARCTIS_LATEST_RELEASE.codename,
        customConsoleAscii,
        consoleMode
      ),
    [customConsoleAscii, consoleMode]
  );
  const consoleFbScript = useMemo(
    () => generateFramebufferConsoleScript(ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE.codename),
    []
  );
  const consoleServiceUnit = useMemo(() => generateArctisConsoleService(), []);
  const consoleLogindConf = useMemo(() => generateArctisLogindLockConf(), []);
  const bootSplashScript = useMemo(
    () => generateBootSplashScript(ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE.codename),
    []
  );
  const bootSplashUnit = useMemo(() => generateBootSplashService(), []);
  const bootSplashPrintkConf = useMemo(() => generateQuietPrintkSysctl(), []);

  const splashPhases = [
    { label: 'Dateisystem & Speicherpools werden initialisiert...', pct: 28 },
    { label: 'Netzwerk (IPv4 / IPv6) wird initialisiert...', pct: 56 },
    { label: 'Netzwerk aktiv — starte Speicherdienste & WebUI...', pct: 82 },
    { label: 'ArctisOS NAS bereit — öffne Status-Konsole...', pct: 100 },
  ];
  const currentSplashPhase = splashPhases[splashPhaseIdx] ?? splashPhases[0];

  const handleToggleBootSplash = async (enabled: boolean) => {
    if (connectionMode !== 'live-host') {
      setLocalBootSplashEnabled(enabled);
      onNotify(
        enabled
          ? 'Vorschau: Boot-Screen („ArctisOS NAS startet…“) aktiviert — Boot-Meldungen im TTY verborgen.'
          : 'Vorschau: Boot-Screen deaktiviert — klassische Kernel-/Systemd-Boot-Meldungen sichtbar.'
      );
      return;
    }
    setBootSplashBusy(true);
    try {
      const res = await executeHostAction(adminToken, 'apply_boot_splash', { enabled });
      setLocalBootSplashEnabled(enabled);
      onNotify(
        res.message ||
          (enabled
            ? 'Boot-Screen („ArctisOS NAS startet…“) aktiviert — beim nächsten Neustart aktiv.'
            : 'Boot-Screen deaktiviert — Boot-Meldungen sind beim nächsten Neustart wieder sichtbar.')
      );
      onRefreshLiveHost?.();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else if (err instanceof Error && err.message === 'ROOT_CONTEXT_REQUIRED') {
        onNotify('Änderung der Boot-Screen-Konfiguration erfordert den Root-Kontext (sudo -i).');
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Fehler beim Konfigurieren des Boot-Screens.');
      }
    } finally {
      setBootSplashBusy(false);
    }
  };

  const fbNetworkSummary = useMemo(() => {
    const phys = state.networkInterfaces.filter(
      (n) => n.name && n.name !== 'lo' && !/^(docker\d*|br-|veth|cni|flannel|cali|kube|virbr)/.test(n.name)
    );
    const v4 = phys.filter((n) => n.ipv4 && n.ipv4 !== 'Kein IPv4');
    const v6 = phys.filter((n) => Boolean(n.ipv6));
    const primaryV4 = v4[0]?.ipv4.split('/')[0] || '';
    const primaryV6 =
      v6.find((n) => n.ipv6 && !n.ipv6.toLowerCase().startsWith('fe80:'))?.ipv6?.split('/')[0] || '';
    return { v4, v6, primaryV4, primaryV6 };
  }, [state.networkInterfaces]);

  const handleUploadFramebufferImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Bitte eine gültige Bilddatei (PNG, JPG oder WebP) auswählen.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const srcUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!srcUrl) return;
      const img = new window.Image();
      img.onload = () => {
        const maxW = 640;
        const maxH = 340;
        const ratio = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(64, Math.round(img.width * ratio));
        const h = Math.max(64, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#05080D';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const pngDataUrl = canvas.toDataURL('image/png');
        const approxBytes = Math.round((pngDataUrl.length * 3) / 4);
        if (approxBytes > 500 * 1024) {
          onNotify('Bild ist nach Konvertierung größer als 500 KB — bitte eine kleinere Grafik wählen.');
          return;
        }
        setCustomConsolePngDataUrl(pngDataUrl);
        setCustomConsolePngName(file.name);
        setConsoleMode('framebuffer');
        onNotify(`Echtbild "${file.name}" (${w}×${h} PNG) geladen — bereit für /dev/fb0.`);
      };
      img.onerror = () => onNotify('Bild konnte im Browser nicht dekodiert werden.');
      img.src = srcUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleToggleConsoleLock = async (
    locked: boolean,
    opts?: {
      overrideAscii?: string | null;
      overrideMode?: 'framebuffer' | 'text';
      overridePngDataUrl?: string | null;
      resetCustomImage?: boolean;
    }
  ) => {
    const modeToUse = opts?.overrideMode ?? consoleMode;
    const asciiPayload = opts?.overrideAscii !== undefined ? opts.overrideAscii : customConsoleAscii;
    const pngDataUrl =
      opts?.resetCustomImage === true
        ? null
        : opts?.overridePngDataUrl !== undefined
        ? opts.overridePngDataUrl
        : customConsolePngDataUrl;

    if (connectionMode !== 'live-host') {
      setLocalConsoleLocked(locked);
      if (opts?.resetCustomImage) {
        setCustomConsolePngDataUrl(null);
        setCustomConsolePngName(null);
      }
      onNotify(
        locked
          ? modeToUse === 'framebuffer'
            ? pngDataUrl
              ? 'Vorschau: /dev/fb0 Grafik-Konsole (tty1) gesperrt & eigene PNG-Grafik aktiviert.'
              : 'Vorschau: /dev/fb0 Grafik-Konsole (tty1) gesperrt & Echtbild-Dashboard aktiviert.'
            : 'Vorschau: Lokale Standard-Konsole (tty1) im Text-Fallback gesperrt.'
          : 'Vorschau: Lokale Standard-Konsole (tty1) wieder entsperrt.'
      );
      return;
    }
    setConsoleLockBusy(true);
    try {
      const payload: Record<string, unknown> = {
        locked,
        consoleMode: modeToUse,
      };
      if (locked) {
        if (opts?.resetCustomImage) {
          payload.resetCustomImage = true;
        } else if (modeToUse === 'framebuffer' && pngDataUrl) {
          payload.customImagePngBase64 = pngDataUrl;
        }
        if (modeToUse === 'text' && asciiPayload) {
          payload.customAsciiArt = asciiPayload;
        }
      }
      const res = await executeHostAction(adminToken, 'apply_console_lock', payload);
      setLocalConsoleLocked(locked);
      if (opts?.resetCustomImage) {
        setCustomConsolePngDataUrl(null);
        setCustomConsolePngName(null);
      }
      onNotify(
        res.message ||
          (locked
            ? 'Standard-Konsole (tty1) gesperrt & Grafik-Konsole (/dev/fb0) aktiviert.'
            : 'Standard-Konsole (tty1) entsperrt.')
      );
      onRefreshLiveHost?.();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else if (err instanceof Error && err.message === 'ROOT_CONTEXT_REQUIRED') {
        onNotify('Konsolen-Sperre erfordert den Root-Kontext (sudo -i).');
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Fehler beim Umschalten der Konsolen-Sperre.');
      }
    } finally {
      setConsoleLockBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Mode Tabs */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Web-Terminal, Host-Konsole (tty1) &amp; journalctl
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Direkte Arch-Linux-Diagnosekonsole (<span className="font-mono">root@{state.hostname}</span>), gesperrte lokale Status-Konsole (<span className="font-mono">tty1</span>) sowie filterbare systemd-Logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('terminal')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'terminal'
                ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                : 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Root-Konsole
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('console')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'console'
                ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                : 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            Host-Konsole (tty1)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('systemd')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'systemd'
                ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                : 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            Systemd &amp; Boot-Analyse
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('journal')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'journal'
                ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                : 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            journalctl Logs ({allLogs.length})
          </button>
        </div>
      </section>

      {activeTab === 'systemd' && (
        <LiveSystemdJournalPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'terminal' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          {/* Quick Command Strip */}
          <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => runCommand(cmd)}
                  className="notranslate px-2.5 py-1 rounded-md font-mono text-[11px] bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200 hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors"
                >
                  {cmd}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {connectionMode !== 'live-host' && (
                <button
                  type="button"
                  onClick={() => setShowTtydSnippet((v) => !v)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  ttyd systemd Unit
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const text = lines.map((l) => l.text).join('\n');
                  if (!text) return;
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopiedOutput(true);
                    onNotify('Terminal-Ausgabe in die Zwischenablage kopiert.');
                    window.setTimeout(() => setCopiedOutput(false), 1800);
                  } catch {
                    onNotify('Zwischenablage nicht verfügbar.');
                  }
                }}
                title="Gesamte Ausgabe kopieren"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
              >
                {copiedOutput ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copiedOutput ? 'Kopiert' : 'Kopieren'}</span>
              </button>
              <button
                type="button"
                onClick={() => setLines([])}
                title="Konsole leeren"
                className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Terminal Viewport */}
          <div className="notranslate bg-[#06080B] text-slate-100 font-mono text-xs p-4 h-[430px] overflow-y-auto space-y-2">
            {lines.map((line) => (
              <pre
                key={line.id}
                className={`whitespace-pre-wrap break-words leading-relaxed ${
                  line.kind === 'cmd'
                    ? 'text-[#4CC2FF] font-semibold'
                    : line.kind === 'err'
                    ? 'text-red-400'
                    : line.kind === 'info'
                    ? 'text-emerald-400'
                    : 'text-slate-200'
                }`}
              >
                {line.text}
              </pre>
            ))}
            {runningCmd && (
              <div className="text-[11px] text-amber-300 animate-pulse">
                … führe aus: {runningCmd}
              </div>
            )}
            <div ref={terminalEndRef} />
          </div>

          {/* Command Prompt Input */}
          <div className="notranslate px-4 py-3 bg-[#0C1016] border-t border-white/[0.1] flex items-center gap-2 font-mono text-xs">
            <span className={`${rootContext ? 'text-emerald-400' : 'text-amber-300'} shrink-0`}>
              {promptLabel}
            </span>
            {rootContext && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] shrink-0">
                sudo -i
              </span>
            )}
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Befehl eingeben (z. B. zpool status, targetcli ls, bw status, help)..."
              className="flex-1 bg-transparent text-white focus:outline-none placeholder:text-slate-500"
              autoFocus
            />
            <button
              type="button"
              onClick={() => runCommand(inputVal)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0078D4] hover:bg-[#1890EB] text-white font-sans font-semibold text-xs whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              Ausführen
            </button>
          </div>

          {connectionMode !== 'live-host' && showTtydSnippet && (
            <div className="border-t border-slate-200 dark:border-white/[0.1]">
              <div className="px-4 py-2 bg-slate-50 dark:bg-[#111111] flex items-center justify-between text-xs">
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  /etc/systemd/system/arctis-webterm.service (ttyd)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(ttydConfig);
                    setCopiedTtyd(true);
                    onNotify('ttyd systemd-Konfiguration kopiert.');
                    window.setTimeout(() => setCopiedTtyd(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  {copiedTtyd ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedTtyd ? 'Kopiert' : 'Kopieren'}
                </button>
              </div>
              <pre className="p-4 text-[11px] font-mono bg-[#090B0E] text-slate-200 overflow-x-auto">
                {ttydConfig}
              </pre>
            </div>
          )}
        </section>
      )}

      {activeTab === 'journal' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              >
                {units.map((u) => (
                  <option key={u} value={u}>
                    Unit: {u}
                  </option>
                ))}
              </select>
              <select
                value={levelFilter}
                onChange={(e) =>
                  setLevelFilter(e.target.value as 'Alle' | 'INFO' | 'WARN' | 'ERR')
                }
                className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              >
                <option value="Alle">Priorität: Alle</option>
                <option value="ERR">ERR (Fehler)</option>
                <option value="WARN">WARN (Warnung)</option>
                <option value="INFO">INFO</option>
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Logs durchsuchen..."
                  className="pl-8 pr-3 py-1.5 w-52 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePollLog}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Aktualisieren
              </button>
              <button
                type="button"
                onClick={handleExportLogs}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                .log exportieren
              </button>
            </div>
          </div>

          <div className="notranslate bg-[#06080B] text-slate-200 font-mono text-[11px] divide-y divide-white/[0.05] max-h-[460px] overflow-y-auto">
            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                Keine passenden journalctl-Einträge für den aktuellen Filter.
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-start gap-3 hover:bg-white/[0.03]"
                >
                  <span className="text-slate-500 tabular-nums shrink-0">{log.ts}</span>
                  <span
                    className={`font-semibold w-10 shrink-0 ${
                      log.level === 'ERR'
                        ? 'text-red-400'
                        : log.level === 'WARN'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {log.level}
                  </span>
                  <span className="text-[#4CC2FF] w-48 shrink-0 truncate">{log.unit}</span>
                  <span className="text-slate-200 break-words flex-1">{log.message}</span>
                </div>
              ))
            )}
          </div>
        </section>
      )}
      {activeTab === 'console' && (
        <section className="space-y-4">
          {/* Top Control Bar */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Lokale Server-Konsole (tty1) — Echtbild-Framebuffer (/dev/fb0) &amp; Sperrmodus
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                    localConsoleLocked
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {localConsoleLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {localConsoleLocked ? 'tty1 gesperrt (Grafik-Status aktiv)' : 'tty1 entsperrt (getty aktiv)'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Zeichnet echte PNG-Pixelgrafiken direkt auf den Linux-Kernel-Framebuffer (<span className="font-mono">/dev/fb0</span> — VMware, KVM/Proxmox, Hyper-V &amp; UEFI ohne X11) und fällt auf seriellen Konsolen automatisch auf Text zurück.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={consoleLockBusy}
                onClick={() => void handleToggleConsoleLock(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] hover:bg-[#0057A8] text-white font-semibold whitespace-nowrap disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                {consoleLockBusy ? 'Wird angewendet...' : 'tty1 sperren & auf Host aktivieren'}
              </button>
              <button
                type="button"
                disabled={consoleLockBusy}
                onClick={() => void handleToggleConsoleLock(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] font-medium whitespace-nowrap disabled:opacity-50"
              >
                <Unlock className="w-3.5 h-3.5" />
                tty1 entsperren
              </button>
            </div>
          </div>

          {/* Renderer Mode Switch & Custom PNG Upload Toolbar */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConsoleMode('framebuffer')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  consoleMode === 'framebuffer'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Echtbild-Framebuffer (/dev/fb0)
              </button>
              <button
                type="button"
                onClick={() => setConsoleMode('text')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  consoleMode === 'text'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Text-Fallback (Serial / VGA)
              </button>
            </div>

            {consoleMode === 'framebuffer' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fbUploadInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadFramebufferImage}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fbUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] font-medium"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Eigenes Bild für /dev/fb0 laden
                </button>
                {customConsolePngDataUrl && (
                  <button
                    type="button"
                    disabled={consoleLockBusy}
                    onClick={() => void handleToggleConsoleLock(true, { resetCustomImage: true })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Standard-Grafiken wiederherstellen
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Live /dev/fb0 Real Pixel Graphics Preview OR Text-Fallback Preview */}
          {consoleMode === 'framebuffer' ? (
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#111111] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  /dev/fb0 · arctis-fb-console.mjs (Native 32bpp Echtbild-Konsole · 5s Live-Refresh)
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {customConsolePngName
                    ? `Custom PNG: ${customConsolePngName}`
                    : `Release v${ARCTIS_CURRENT_VERSION} — ${ARCTIS_LATEST_RELEASE.codename}`}
                </span>
              </div>

              {/* Authentic OLED /dev/fb0 Framebuffer Screen */}
              <div className="notranslate bg-[#05080D] text-slate-100 select-none">
                {/* Brand Header Bar */}
                <div className="bg-[#0A111C] border-b-2 border-[#0078D4] px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono font-bold tracking-wider text-sm sm:text-base text-[#F0F8FF]">
                    ARCTIS-OS NAS &nbsp;v{ARCTIS_CURRENT_VERSION} &nbsp;({ARCTIS_LATEST_RELEASE.codename})
                  </div>
                  <div className="font-mono text-[11px] text-[#94B9DC]">
                    HOST: {state.hostname} &nbsp;|&nbsp; UPTIME: {state.uptimeText}
                  </div>
                </div>

                {/* Real Pixel PNG Artwork Area */}
                <div className="p-4 sm:p-5 space-y-4">
                  {customConsolePngDataUrl ? (
                    <div className="bg-[#080D15] border border-[#1E344E] rounded-lg p-3 flex flex-col items-center justify-center">
                      <img
                        src={customConsolePngDataUrl}
                        alt="Benutzerdefinierte Framebuffer-Konsole"
                        referrerPolicy="no-referrer"
                        className="max-h-64 w-auto object-contain rounded"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-[#080D15] border border-[#1E344E] rounded-lg p-3 flex flex-col items-center justify-between">
                        <img
                          src={arctisNasConsoleImg}
                          alt="ArctisOS 4-Bay NAS Appliance"
                          referrerPolicy="no-referrer"
                          className="h-48 sm:h-56 w-auto object-contain"
                        />
                        <div className="w-full pt-2 mt-1 border-t border-[#1E344E]/60 font-mono text-[11px] tracking-wider text-[#78C3FF]">
                          ARCTIS-OS 4-BAY APPLIANCE
                        </div>
                      </div>
                      <div className="bg-[#080D15] border border-[#1E344E] rounded-lg p-3 flex flex-col items-center justify-between">
                        <img
                          src={arctisAnimalConsoleImg}
                          alt={`ArctisOS Codename ${ARCTIS_LATEST_RELEASE.codename}`}
                          referrerPolicy="no-referrer"
                          className="h-48 sm:h-56 w-auto object-contain"
                        />
                        <div className="w-full pt-2 mt-1 border-t border-[#1E344E]/60 font-mono text-[11px] tracking-wider text-[#78C3FF]">
                          CODENAME: {ARCTIS_LATEST_RELEASE.codename.toUpperCase()}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Live Network & WebUI Dashboard Row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                    <div className="bg-[#090E16] border border-[#1C2E44] rounded-lg p-4 space-y-3">
                      <div>
                        <div className="text-[11px] text-[#4CC2FF] mb-1.5">[ IPv4-ADRESSE(N) ]</div>
                        {fbNetworkSummary.v4.length === 0 ? (
                          <div className="text-slate-400">Warte auf IPv4 / DHCP...</div>
                        ) : (
                          <div className="space-y-1">
                            {fbNetworkSummary.v4.slice(0, 3).map((nic) => (
                              <div key={`v4-${nic.name}`} className="text-[#6EEEAA] font-semibold">
                                {nic.name}: {nic.ipv4}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-[11px] text-[#4CC2FF] mb-1.5">[ IPv6-ADRESSE(N) ]</div>
                        {fbNetworkSummary.v6.length === 0 ? (
                          <div className="text-slate-400 text-[11px]">Keine IPv6-Adresse aktiv</div>
                        ) : (
                          <div className="space-y-1 text-[11px]">
                            {fbNetworkSummary.v6.slice(0, 3).map((nic) => (
                              <div key={`v6-${nic.name}`} className="text-[#B9DCFF] break-all">
                                {nic.name}: {nic.ipv6}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="bg-[#090E16] border border-[#1C2E44] rounded-lg p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-[#4CC2FF] mb-1.5">[ WEBUI VERWALTUNG ]</div>
                        {fbNetworkSummary.primaryV4 ? (
                          <div className="space-y-1">
                            <div className="text-white text-sm font-semibold">
                              http://{fbNetworkSummary.primaryV4}
                            </div>
                            <div className="text-[#94BEE6] text-[11px]">
                              http://{fbNetworkSummary.primaryV4}:3000
                            </div>
                          </div>
                        ) : (
                          <div className="text-amber-300">Warte auf Netzwerk-IP...</div>
                        )}
                        {fbNetworkSummary.primaryV6 && (
                          <div className="text-[#B9DCFF] text-[11px] mt-1.5 break-all">
                            http://[{fbNetworkSummary.primaryV6}]
                          </div>
                        )}
                      </div>
                      <div className="pt-2 border-t border-[#1C2E44]/70 text-[11px] text-slate-400 space-y-0.5">
                        <div>KERNEL : {state.archKernel}</div>
                        <div className="text-[#6482A0]">FRAME &nbsp;: 1024x768 (32bpp /dev/fb0 · Zero-X11)</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Console Lock Security Bar */}
                <div className="bg-[#0E1C16] border-t border-emerald-500 px-5 py-2 font-mono text-[11px] text-emerald-300">
                  [TERMINAL GESPERRT] Lokale Konsole (tty1) im Grafik-Statusmodus &nbsp;|&nbsp; Zugriff ausschließlich über WebUI oder SSH
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#111111] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    /dev/tty1 · Text-Fallback (für serielle / Headless-Konsolen ohne /dev/fb0)
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Release v{ARCTIS_CURRENT_VERSION} — {ARCTIS_LATEST_RELEASE.codename}
                  </span>
                </div>
                <div className="notranslate bg-[#040608] text-emerald-300 font-mono text-[10px] sm:text-[11px] p-5 overflow-x-auto leading-[1.18]">
                  <pre className="whitespace-pre">{consolePreviewText}</pre>
                </div>
              </div>

              <GrayscaleAsciiStudio
                activeCustomAscii={customConsoleAscii}
                busy={consoleLockBusy}
                onPreviewAsciiChange={setCustomConsoleAscii}
                onApplyToHost={(ascii) =>
                  void handleToggleConsoleLock(true, { overrideAscii: ascii, overrideMode: 'text' })
                }
                onNotify={onNotify}
              />
            </>
          )}

          {/* Boot-Screen ("ArctisOS NAS startet...") — Hide Boot Logs on tty1 */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Power className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Boot-Screen („ArctisOS NAS startet…“) — TTY Boot-Meldungen verbergen
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                      localBootSplashEnabled
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200/70 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {localBootSplashEnabled ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {localBootSplashEnabled ? 'Boot-Meldungen verborgen (Boot-Screen aktiv)' : 'Verbose Boot-Logs sichtbar'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Unterdrückt Kernel-, udev- und systemd-Startmeldungen auf <span className="font-mono">tty1</span> via GRUB (<span className="font-mono text-[11px]">{ARCTIS_QUIET_BOOT_PARAMS}</span>) + <span className="font-mono">kernel.printk=3 3 3 3</span> und zeigt stattdessen den grafischen Startbildschirm bis zur Übergabe an die Status-Konsole. Alle Logs bleiben vollständig in <span className="font-mono">journalctl</span> erhalten.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={bootSplashBusy}
                  onClick={() => void handleToggleBootSplash(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] hover:bg-[#0057A8] text-white font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  {bootSplashBusy ? 'Aktualisiere GRUB...' : 'Boot-Screen aktivieren'}
                </button>
                <button
                  type="button"
                  disabled={bootSplashBusy}
                  onClick={() => void handleToggleBootSplash(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] font-medium whitespace-nowrap disabled:opacity-50"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Boot-Logs anzeigen
                </button>
              </div>
            </div>

            {/* Live Animated Boot-Screen Preview */}
            <div className="notranslate bg-[#05080D] border-t-2 border-[#0078D4] px-6 py-8 flex flex-col items-center text-center select-none">
              <img
                src={customConsolePngDataUrl || arctisNasConsoleImg}
                alt="ArctisOS NAS Boot-Screen Grafik"
                referrerPolicy="no-referrer"
                className="h-32 sm:h-40 w-auto object-contain mb-4"
              />
              <div className="font-mono font-bold tracking-[0.16em] text-base sm:text-xl text-[#F0F8FF]">
                ARCTIS-OS NAS STARTET...
              </div>
              <div className="font-mono text-[11px] text-[#78C3FF] mt-1">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_LATEST_RELEASE.codename}) &nbsp;|&nbsp; {state.hostname}
              </div>

              <div className="w-full max-w-md mt-5">
                <div className="h-2.5 w-full rounded bg-[#101A28] border border-[#223A56] overflow-hidden p-[1px]">
                  <div
                    className="h-full rounded-sm bg-gradient-to-r from-[#0078D4] via-[#4CC2FF] to-[#0078D4] transition-all duration-700"
                    style={{ width: `${currentSplashPhase.pct}%` }}
                  />
                </div>
                <div className="font-mono text-[11px] text-[#A8C0DA] mt-2.5">
                  {currentSplashPhase.label}
                </div>
              </div>

              <div className="font-mono text-[10px] text-[#526C88] mt-6">
                Boot-Meldungen ausgeblendet &nbsp;|&nbsp; Systemprotokoll (journalctl) in der WebUI verfügbar
              </div>
            </div>
          </div>

          {/* Copyable Systemd, Boot-Screen & Framebuffer Script Artifacts (Mockup/Preview only) */}
          {connectionMode !== 'live-host' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              {(
                [
                  {
                    key: 'fb',
                    title: '/usr/local/bin/arctis-fb-console.mjs',
                    content: consoleFbScript,
                    label: 'Framebuffer-Renderer (/dev/fb0)',
                  },
                  {
                    key: 'splashScript',
                    title: '/usr/local/bin/arctis-boot-splash.mjs',
                    content: bootSplashScript,
                    label: 'Boot-Screen Renderer (/dev/fb0)',
                  },
                  {
                    key: 'splashUnit',
                    title: '/etc/systemd/system/arctis-boot-splash.service',
                    content: bootSplashUnit,
                    label: 'Boot-Screen Systemd Unit',
                  },
                  {
                    key: 'splashPrintk',
                    title: '/etc/sysctl.d/20-arctis-quiet-printk.conf',
                    content: bootSplashPrintkConf,
                    label: 'Quiet Printk Sysctl',
                  },
                  {
                    key: 'script',
                    title: '/usr/local/bin/arctis-console-banner.sh',
                    content: consoleBannerScript,
                    label: 'Starter & Text-Fallback',
                  },
                  {
                    key: 'unit',
                    title: '/etc/systemd/system/arctis-console.service',
                    content: consoleServiceUnit,
                    label: 'Systemd Unit',
                  },
                  {
                    key: 'logind',
                    title: '/etc/systemd/logind.conf.d/99-arctis-console-lock.conf',
                    content: consoleLogindConf,
                    label: 'logind Sperre',
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                      {item.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(item.content);
                        setCopiedConsoleArtifact(item.key);
                        onNotify(`${item.label} in die Zwischenablage kopiert.`);
                        window.setTimeout(() => setCopiedConsoleArtifact(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0"
                    >
                      {copiedConsoleArtifact === item.key ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedConsoleArtifact === item.key ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="notranslate p-3 text-[10px] font-mono bg-[#090B0E] text-slate-200 overflow-x-auto max-h-52 overflow-y-auto flex-1">
                    {item.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
