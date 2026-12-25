import React, { useState } from 'react';
import {
  Monitor,
  Play,
  Square,
  RotateCw,
  Trash2,
  Plus,
  X,
  FileCode2,
  Terminal,
  FolderOpen,
  Cpu,
  HardDrive,
  Copy,
  Check,
  Volume2,
  Clipboard,
  ExternalLink,
} from 'lucide-react';
import { LxdeContainer, NasState } from '../../types/nas';
import { LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LxdeContainersPanelProps {
  state: NasState;
  onUpdateLxdeContainers: (containers: LxdeContainer[]) => void;
  onNotify: (msg: string) => void;
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  connectionMode?: LiveConnectionMode;
  initialViewMode?: DualViewMode;
}

const LXDE_PRESETS: Record<
  LxdeContainer['baseDistro'],
  { dockerImage: string; lxcImage: string }
> = {
  'Arch Linux + LXDE': {
    dockerImage: 'lscr.io/linuxserver/webtop:arch-lxde',
    lxcImage: 'images:archlinux (lxde + xrdp + tigervnc)',
  },
  'Debian 12 + LXDE': {
    dockerImage: 'lscr.io/linuxserver/webtop:debian-lxde',
    lxcImage: 'images:debian/12 (lxde-core + xrdp + novnc)',
  },
  'Ubuntu 24.04 + LXDE': {
    dockerImage: 'lscr.io/linuxserver/webtop:ubuntu-lxde',
    lxcImage: 'images:ubuntu/24.04 (lxde + xrdp + tigervnc)',
  },
};

function generateLxdeConfig(cnt: LxdeContainer, hostname: string): string {
  if (cnt.runtime === 'LXC / Incus System-Container') {
    const baseAlias = cnt.baseDistro.startsWith('Arch')
      ? 'images:archlinux'
      : cnt.baseDistro.startsWith('Debian')
      ? 'images:debian/12'
      : 'images:ubuntu/24.04';
    return `# ArctisOS — LXC / Incus LXDE Desktop System-Container (${cnt.name})
incus launch ${baseAlias} ${cnt.name} \\
  -c limits.cpu=${cnt.cpuCores} \\
  -c limits.memory=${cnt.ramLimitGb}GiB \\
  -c security.nesting=true

# NAS-Freigabe & GPU-Passthrough einbinden
incus config device add ${cnt.name} nas-share disk source=${cnt.sharedNasMount.split(':')[0]} path=${cnt.sharedNasMount.split(':')[1] || '/mnt/nas'}
${cnt.gpuVaapi ? `incus config device add ${cnt.name} gpu-vaapi gpu gputype=physical` : '# GPU VAAPI deaktiviert'}

# LXDE, XRDP & noVNC im Container installieren
incus exec ${cnt.name} -- bash -c "
  # Arch: pacman -Syu --noconfirm lxde-gtk3 xorg-server tigervnc xrdp novnc
  # Debian/Ubuntu: apt-get update && apt-get install -y lxde-core xrdp tigervnc-standalone-server novnc
  systemctl enable --now xrdp.service
"

# Port-Forwarding (Web-VNC :${cnt.webVncPort} & XRDP :${cnt.rdpPort})
incus config device add ${cnt.name} webvnc proxy listen=tcp:0.0.0.0:${cnt.webVncPort} connect=tcp:127.0.0.1:6080
incus config device add ${cnt.name} xrdp proxy listen=tcp:0.0.0.0:${cnt.rdpPort} connect=tcp:127.0.0.1:3389`;
  }

  return `# docker-compose.yml — LXDE Desktop-Container (${cnt.name}) auf ${hostname}
services:
  ${cnt.name}:
    image: ${cnt.image}
    container_name: ${cnt.name}
    security_opt:
      - seccomp:unconfined
    environment:
      - PUID=1000
      - PGID=1000
      - TZ=Europe/Berlin
      - CUSTOM_USER=${cnt.username}
      - TITLE=ArctisOS LXDE (${cnt.name})
      - KASM_RESOLUTION=${cnt.resolution}
      - CLIPBOARD_SYNC=${cnt.clipboardSync ? 'true' : 'false'}
      - AUDIO_ENABLED=${cnt.audioEnabled ? 'true' : 'false'}
    volumes:
      - ${cnt.homeVolumePath}:/config
      - ${cnt.sharedNasMount}
    ports:
      - "${cnt.webVncPort}:3000"   # Browser Web-Desktop (KasmVNC / noVNC)
      - "${cnt.rdpPort}:3389"      # XRDP Client Zugriff
    shm_size: "2gb"
    deploy:
      resources:
        limits:
          cpus: "${cnt.cpuCores}"
          memory: ${cnt.ramLimitGb}G
${cnt.gpuVaapi ? `    devices:\n      - /dev/dri:/dev/dri` : '    # GPU VAAPI deaktiviert'}
    restart: unless-stopped`;
}

export const LxdeContainersPanel: React.FC<LxdeContainersPanelProps> = ({
  state,
  onUpdateLxdeContainers,
  onNotify,
  showCreateModal,
  onCloseCreateModal,
  connectionMode = 'preview',
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const containers = state.lxdeContainers;

  // Modals
  const [configModalCnt, setConfigModalCnt] = useState<LxdeContainer | null>(null);
  const [desktopModalCnt, setDesktopModalCnt] = useState<LxdeContainer | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Interactive LXTerminal inside Web-Desktop preview
  const [termInput, setTermInput] = useState('');
  const [termLines, setTermLines] = useState<string[]>([
    'LXDE Session aktiv (Openbox 3.6 + LXPanel + PCManFM + KasmVNC)',
    'Befehle zum Testen: uname -a | df -h | free -h | ls /mnt | neofetch',
  ]);

  // Create form state
  const [name, setName] = useState('');
  const [distro, setDistro] = useState<LxdeContainer['baseDistro']>('Arch Linux + LXDE');
  const [runtime, setRuntime] = useState<LxdeContainer['runtime']>('Docker (KasmVNC / noVNC)');
  const [resolution, setResolution] = useState<LxdeContainer['resolution']>('1920x1080');
  const [cpuCores, setCpuCores] = useState(2);
  const [ramLimitGb, setRamLimitGb] = useState(4);
  const [webVncPort, setWebVncPort] = useState(3004);
  const [rdpPort, setRdpPort] = useState(3394);
  const [sharedNasMount, setSharedNasMount] = useState('/srv/tank/projekte:/mnt/nas-projekte');
  const [username, setUsername] = useState('arctis-user');
  const [gpuVaapi, setGpuVaapi] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [clipboardSync, setClipboardSync] = useState(true);

  const runningCount = containers.filter((c) => c.status === 'running').length;
  const totalRamMb = containers.reduce((acc, c) => acc + c.memoryMb, 0);

  const handleAction = (id: string, action: 'start' | 'stop' | 'restart') => {
    onUpdateLxdeContainers(
      containers.map((c) => {
        if (c.id !== id) return c;
        if (action === 'stop') {
          return { ...c, status: 'stopped', cpuPct: 0, memoryMb: 0, uptime: 'Gestoppt' };
        }
        return {
          ...c,
          status: 'running',
          cpuPct: c.cpuPct || 1.8,
          memoryMb: c.memoryMb || 460,
          uptime: 'Gerade gestartet',
        };
      })
    );
    onNotify(
      action === 'stop'
        ? 'LXDE Desktop-Container gestoppt.'
        : action === 'restart'
        ? 'LXDE Desktop-Container neu gestartet.'
        : 'LXDE Desktop-Container gestartet (Web-VNC & XRDP bereit).'
    );
  };

  const handleDelete = (id: string) => {
    const target = containers.find((c) => c.id === id);
    onUpdateLxdeContainers(containers.filter((c) => c.id !== id));
    onNotify(`LXDE Container „${target?.name ?? id}“ entfernt.`);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const preset = LXDE_PRESETS[distro];
    const created: LxdeContainer = {
      id: `lxde-${Date.now()}`,
      name: slug,
      baseDistro: distro,
      runtime,
      image: runtime === 'Docker (KasmVNC / noVNC)' ? preset.dockerImage : preset.lxcImage,
      status: 'running',
      webVncPort,
      rdpPort,
      resolution,
      cpuCores,
      ramLimitGb,
      homeVolumePath:
        runtime === 'Docker (KasmVNC / noVNC)'
          ? `/srv/nvme-fast/@lxde-homes/${slug}`
          : `/srv/tank/lxc/${slug}`,
      sharedNasMount: sharedNasMount.trim() || '/srv/tank/projekte:/mnt/nas',
      gpuVaapi,
      audioEnabled,
      clipboardSync,
      username: username.trim() || 'arctis-user',
      uptime: 'Gerade gestartet',
      cpuPct: 1.6,
      memoryMb: 440,
    };
    onUpdateLxdeContainers([created, ...containers]);
    setName('');
    setWebVncPort((p) => p + 1);
    setRdpPort((p) => p + 1);
    onCloseCreateModal();
    onNotify(
      `LXDE Container „${created.name}“ (${created.baseDistro}) gestartet — Web-Desktop auf Port ${created.webVncPort}.`
    );
  };

  const handleCopyText = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
      onNotify(`${label} kopiert.`);
    } catch {
      onNotify('Zwischenablage nicht verfügbar.');
    }
  };

  const handleRunTerm = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = termInput.trim();
    if (!cmd || !desktopModalCnt) return;
    let out = `${cmd}: ausgeführt (Exit 0)`;
    if (cmd === 'uname -a') {
      out = `Linux ${desktopModalCnt.name} 6.12.4-arch1-1 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`;
    } else if (cmd === 'df -h') {
      out = `Filesystem      Size  Used Avail Use% Mounted on\noverlay         1.9T  780G  1.1T  41% /\n${desktopModalCnt.sharedNasMount.split(':')[0]}   16T  9.8T  6.2T  61% ${desktopModalCnt.sharedNasMount.split(':')[1] || '/mnt/nas'}`;
    } else if (cmd === 'free -h') {
      out = `               total        used        free      shared  buff/cache   available\nMem:           ${desktopModalCnt.ramLimitGb}.0Gi       ${desktopModalCnt.memoryMb}Mi       ${Math.max(1, desktopModalCnt.ramLimitGb * 1024 - desktopModalCnt.memoryMb)}Mi        48Mi       320Mi       ${Math.max(1, desktopModalCnt.ramLimitGb * 1024 - desktopModalCnt.memoryMb)}Mi`;
    } else if (cmd === 'neofetch') {
      out = `${desktopModalCnt.username}@${desktopModalCnt.name}\nOS: ${desktopModalCnt.baseDistro}\nDE: LXDE (Openbox 3.6 + LXPanel)\nResolution: ${desktopModalCnt.resolution} (KasmVNC :${desktopModalCnt.webVncPort})\nGPU VAAPI: ${desktopModalCnt.gpuVaapi ? '/dev/dri/renderD128 aktiv' : 'Software llvmpipe'}`;
    } else if (cmd.startsWith('ls')) {
      out = `Desktop  Dokumente  Downloads  ${desktopModalCnt.sharedNasMount.split(':')[1] || '/mnt/nas'}  .config/lxsession`;
    } else if (cmd === 'clear') {
      setTermLines([]);
      setTermInput('');
      return;
    }
    setTermLines((prev) => [
      ...prev,
      `${desktopModalCnt.username}@${desktopModalCnt.name}:~$ ${cmd}`,
      out,
    ]);
    setTermInput('');
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="LXC / Incus & LXDE Desktop-Container-Studio"
        subtitle="Leichtgewichtige Linux-System- & Desktop-Container mit Web-VNC, XRDP, NAS-Mounts und GPU-VAAPI."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-lxc-containers-${state.hostname}.txt`}
        buildReportText={() =>
          [
            `ArctisOS LXC / LXDE Container-Bericht`,
            `Host: ${state.hostname} · Laufend: ${runningCount}/${containers.length}`,
            `Aktiver RAM-Verbrauch: ${totalRamMb} MB`,
            ...containers.map((c) => `- ${c.name} (${c.runtime}, ${c.status}, VNC:${c.webVncPort}, RDP:${c.rdpPort})`),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Container aktiv',
            value: `${runningCount} / ${containers.length}`,
            sublabel: 'LXC / Incus & Docker Desktop',
            tone: runningCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'RAM-Verbrauch',
            value: `${totalRamMb} MB`,
            sublabel: 'Openbox / System-Container',
          },
          {
            label: 'GPU VAAPI',
            value: `${containers.filter((c) => c.gpuVaapi).length}`,
            sublabel: 'Hardware-Beschleunigung aktiv',
          },
          {
            label: 'Zugriffsprotokolle',
            value: 'VNC + XRDP',
            sublabel: 'Browser-Desktop & Remote-Client',
          },
        ]}
        templates={[
          {
            id: 'lxc-inspect-first',
            title: 'Incus/Compose-Konfiguration prüfen',
            description: 'Öffnet das fertige Launch-/Compose-Manifest des ersten Containers.',
            actionLabel: 'Manifest zeigen',
            onApply: () => {
              const first = containers[0];
              if (first) {
                setConfigModalCnt(first);
                onNotify(`Konfigurations-Manifest für „${first.name}“ geöffnet.`);
              }
            },
          },
          {
            id: 'lxc-open-desktop',
            title: 'Web-Desktop Vorschau starten',
            description: 'Öffnet den interaktiven LXDE-Container-Desktop inkl. LXTerminal.',
            actionLabel: 'Desktop öffnen',
            onApply: () => {
              const first = containers.find((c) => c.status === 'running') ?? containers[0];
              if (first) setDesktopModalCnt(first);
            },
          },
          {
            id: 'lxc-start-all',
            title: 'Alle Container starten',
            description: 'Schaltet angehaltene LXDE/LXC-Container in den Status „running“.',
            actionLabel: 'Alle starten',
            onApply: () => {
              onUpdateLxdeContainers(
                containers.map((c) => ({ ...c, status: 'running' }))
              );
              onNotify(`${containers.length} LXC/LXDE-Container gestartet.`);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'incus-list-cli',
            title: 'Laufende Incus/LXC-Instanzen & IPs prüfen',
            description: 'Listet Status, IPv4/IPv6-Adressen, Typ und Snapshot-Anzahl aller Container auf.',
            command: 'incus list -c ns46tS',
          },
          {
            id: 'incus-resources',
            title: 'Container CPU/RAM-Limits & GPU-Devices prüfen',
            description: 'Zeigt cgroup-Limits und durchgereichte /dev/dri-Geräte je Instanz.',
            command: 'incus config show --expanded <CONTAINER_NAME>',
          },
          {
            id: 'incus-snapshot-cli',
            title: 'Sofort-Snapshot vor Container-Upgrade erstellen',
            description: 'Legt einen atomaren Snapshot für schnellen Rollback an.',
            command: 'incus snapshot create <CONTAINER_NAME> pre-upgrade-$(date +%Y%m%d)',
          },
        ]}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="text-xs text-slate-500">LXDE Desktop-Container</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {runningCount} / {containers.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Aktiv über Browser &amp; XRDP</div>
        </div>
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="text-xs text-slate-500">Arbeitsspeicher (LXDE)</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalRamMb} MB
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Sehr leichtgewichtig (Openbox)</div>
        </div>
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="text-xs text-slate-500">Unterstützte Runtimes</div>
          <div className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
            Docker &amp; LXC/Incus
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-1">KasmVNC · noVNC · XRDP</div>
        </div>
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="text-xs text-slate-500">GPU-Beschleunigung</div>
          <div className="mt-1 text-base font-semibold text-emerald-700 dark:text-emerald-400">
            /dev/dri VAAPI bereit
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-1">Hardware-Rendering optional</div>
        </div>
      </div>

      {/* Container List */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Grafische LXDE Linux-Desktops im Container
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Direkter Browser-Zugriff (KasmVNC / noVNC) oder Remote-Desktop (XRDP) mit direkten NAS-Pool-Bind-Mounts.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
          {containers.map((cnt) => {
            const webUrl = `https://${state.hostname}:${cnt.webVncPort}`;
            const rdpAddr = `${state.hostname}:${cnt.rdpPort}`;
            return (
              <div
                key={cnt.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Monitor className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                    <span className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
                      {cnt.name}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      {cnt.baseDistro}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span
                      className={`text-xs font-medium ${
                        cnt.status === 'running'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {cnt.status === 'running' ? `Aktiv (${cnt.uptime})` : 'Gestoppt'}
                    </span>
                  </div>

                  <div className="text-xs font-mono text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{cnt.runtime}</span>
                    <span>·</span>
                    <span>Auflösung {cnt.resolution}</span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {cnt.cpuCores} vCPU / {cnt.ramLimitGb} GB Limit ({cnt.memoryMb} MB genutzt)
                    </span>
                  </div>

                  <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <HardDrive className="w-3 h-3" />
                      NAS-Mount: {cnt.sharedNasMount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Cpu className="w-3 h-3" />
                      VAAPI: {cnt.gpuVaapi ? 'An' : 'Aus'}
                    </span>
                    {cnt.audioEnabled && (
                      <span className="inline-flex items-center gap-1">
                        <Volume2 className="w-3 h-3" />
                        Audio
                      </span>
                    )}
                    {cnt.clipboardSync && (
                      <span className="inline-flex items-center gap-1">
                        <Clipboard className="w-3 h-3" />
                        Zwischenablage
                      </span>
                    )}
                  </div>

                  <div className="pt-1 flex flex-wrap items-center gap-3 text-[11px] font-mono">
                    <button
                      type="button"
                      onClick={() => handleCopyText(`vnc-${cnt.id}`, webUrl, 'Web-VNC URL')}
                      className="inline-flex items-center gap-1 text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                    >
                      {copiedId === `vnc-${cnt.id}` ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Web-VNC: {webUrl}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyText(`rdp-${cnt.id}`, rdpAddr, 'XRDP Adresse')}
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    >
                      {copiedId === `rdp-${cnt.id}` ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      XRDP: {rdpAddr}
                    </button>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={cnt.status !== 'running'}
                    onClick={() => {
                      setTermLines([
                        `LXDE Session verbunden (${cnt.baseDistro} · ${cnt.resolution} · KasmVNC :${cnt.webVncPort})`,
                        'Befehle zum Testen: uname -a | df -h | free -h | ls /mnt | neofetch',
                      ]);
                      setDesktopModalCnt(cnt);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] rounded-lg disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Web-Desktop
                  </button>

                  {connectionMode !== 'live-host' && (
                    <button
                      type="button"
                      onClick={() => setConfigModalCnt(cnt)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      Config
                    </button>
                  )}

                  {cnt.status === 'running' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAction(cnt.id, 'restart')}
                        title="Neu starten"
                        className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction(cnt.id, 'stop')}
                        title="Stoppen"
                        className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                      >
                        <Square className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAction(cnt.id, 'start')}
                      title="Starten"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Starten
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(cnt.id)}
                    title="Container entfernen"
                    className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Modal: Live LXDE Web-Desktop (Real KasmVNC/noVNC iframe in live-host, interactive preview otherwise) */}
      {desktopModalCnt && (() => {
        const hostName =
          typeof window !== 'undefined' && window.location.hostname
            ? window.location.hostname
            : state.hostname;
        const proto =
          typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'https' : 'http';
        const desktopUrl = `${proto}://${hostName}:${desktopModalCnt.webVncPort}`;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-5xl bg-[#0D1117] border border-white/[0.14] rounded-xl shadow-2xl overflow-hidden flex flex-col">
              {/* Browser VNC Top Bar */}
              <div className="px-4 py-2.5 bg-[#161B22] border-b border-white/[0.1] flex items-center justify-between gap-3 text-xs text-slate-200">
                <div className="flex items-center gap-2 font-mono truncate">
                  <Monitor className="w-4 h-4 text-[#4CC2FF] shrink-0" />
                  <span className="font-semibold">{desktopModalCnt.name}</span>
                  <span className="text-slate-400">
                    — {desktopModalCnt.baseDistro} · {desktopModalCnt.resolution} · KasmVNC :{desktopModalCnt.webVncPort}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isLiveHost && (
                    <a
                      href={desktopUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-slate-100 text-[11px] font-medium"
                    >
                      <ExternalLink className="w-3 h-3" />
                      In neuem Tab öffnen
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setDesktopModalCnt(null)}
                    className="p-1 text-slate-400 hover:text-white"
                    aria-label="LXDE Sitzung schließen"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {isLiveHost ? (
                <div className="bg-black">
                  <iframe
                    src={desktopUrl}
                    title={`LXDE Web-Desktop ${desktopModalCnt.name}`}
                    className="w-full h-[540px] border-0 bg-black"
                    allow="clipboard-read; clipboard-write"
                  />
                  <div className="px-4 py-2 bg-[#161B22] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                    <span>Direkte Live-KasmVNC/noVNC-Sitzung: {desktopUrl}</span>
                    <span>XRDP: {hostName}:{desktopModalCnt.rdpPort}</span>
                  </div>
                </div>
              ) : (
                <>
                  {/* Simulated Authentic LXDE Desktop Canvas (Preview mode only) */}
                  <div className="p-4 bg-gradient-to-br from-[#1b2e4b] via-[#132238] to-[#0b1524] min-h-[390px] grid grid-cols-1 md:grid-cols-5 gap-4">
                    {/* PCManFM Window */}
                    <div className="md:col-span-2 bg-[#F4F6F9] text-slate-900 rounded-md border border-slate-500/60 shadow-xl overflow-hidden flex flex-col">
                      <div className="px-2.5 py-1.5 bg-[#2B5B84] text-white text-[11px] font-semibold flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <FolderOpen className="w-3.5 h-3.5" />
                          PCManFM — {desktopModalCnt.sharedNasMount.split(':')[1] || '/mnt/nas'}
                        </span>
                        <span className="font-mono text-[10px]">_ □ ×</span>
                      </div>
                      <div className="p-3 text-[11px] font-mono space-y-1.5 flex-1">
                        <div className="text-slate-500 pb-1 border-b border-slate-200">
                          Quelle: {desktopModalCnt.sharedNasMount.split(':')[0]}
                        </div>
                        <div className="py-1 px-2 rounded bg-blue-50 text-blue-900">📁 Dokumente/</div>
                        <div className="py-1 px-2 rounded hover:bg-slate-200/70">📁 Medien_Archiv/</div>
                        <div className="py-1 px-2 rounded hover:bg-slate-200/70">📁 Snapshots_ZFS/</div>
                        <div className="py-1 px-2 rounded hover:bg-slate-200/70">📄 README-ArctisOS.txt</div>
                      </div>
                    </div>

                    {/* Interactive LXTerminal Window */}
                    <div className="md:col-span-3 bg-[#090C10] text-slate-100 rounded-md border border-slate-600/80 shadow-xl overflow-hidden flex flex-col">
                      <div className="px-2.5 py-1.5 bg-[#2B5B84] text-white text-[11px] font-semibold flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-mono">
                          <Terminal className="w-3.5 h-3.5" />
                          LXTerminal — {desktopModalCnt.username}@{desktopModalCnt.name}
                        </span>
                        <span className="font-mono text-[10px]">_ □ ×</span>
                      </div>
                      <div className="p-3 font-mono text-[11px] space-y-1.5 flex-1 overflow-y-auto max-h-[260px]">
                        {termLines.map((line, i) => (
                          <pre key={i} className="whitespace-pre-wrap leading-relaxed text-slate-200">
                            {line}
                          </pre>
                        ))}
                      </div>
                      <form
                        onSubmit={handleRunTerm}
                        className="px-3 py-2 border-t border-white/10 flex items-center gap-2 bg-black/50"
                      >
                        <span className="font-mono text-[11px] text-[#4CC2FF] shrink-0">
                          {desktopModalCnt.username}@lxde:~$
                        </span>
                        <input
                          type="text"
                          value={termInput}
                          onChange={(e) => setTermInput(e.target.value)}
                          placeholder="neofetch, df -h, free -h..."
                          className="flex-1 bg-transparent text-xs font-mono text-white focus:outline-none"
                        />
                      </form>
                    </div>
                  </div>

                  {/* Authentic LXPanel Bottom Bar */}
                  <div className="px-3 py-1.5 bg-[#1F242B] border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-slate-300">
                    <div className="flex items-center gap-3">
                      <span className="px-2 py-0.5 rounded bg-[#0077e6] text-white font-semibold">
                        LXDE Menü
                      </span>
                      <span>PCManFM</span>
                      <span>LXTerminal</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span>CPU {desktopModalCnt.cpuPct}%</span>
                      <span>RAM {desktopModalCnt.memoryMb} MB</span>
                      <span>{desktopModalCnt.gpuVaapi ? 'VAAPI' : 'SW'}</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal: Compose / LXC Config Preview (Mockup/Preview only) */}
      {connectionMode !== 'live-host' && configModalCnt && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.14] rounded-xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                {configModalCnt.runtime === 'Docker (KasmVNC / noVNC)'
                  ? `docker-compose.yml — ${configModalCnt.name}`
                  : `incus / lxc Setup — ${configModalCnt.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setConfigModalCnt(null)}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto max-h-[420px] border border-white/[0.1]">
              {generateLxdeConfig(configModalCnt, state.hostname)}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    `cfg-${configModalCnt.id}`,
                    generateLxdeConfig(configModalCnt, state.hostname),
                    'LXDE Container-Konfiguration'
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0077e6] rounded-lg"
              >
                <Copy className="w-3.5 h-3.5" />
                Konfiguration kopieren
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create New LXDE Container */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.14] rounded-2xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Neuen LXDE Desktop-Container erstellen
              </h3>
              <button
                type="button"
                onClick={onCloseCreateModal}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Container-Name</label>
                  <input
                    type="text"
                    required
                    placeholder="z. B. arch-lxde-work"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Desktop-Benutzer</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Basis-Distribution</label>
                  <select
                    value={distro}
                    onChange={(e) =>
                      setDistro(e.target.value as LxdeContainer['baseDistro'])
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="Arch Linux + LXDE">Arch Linux + LXDE</option>
                    <option value="Debian 12 + LXDE">Debian 12 + LXDE</option>
                    <option value="Ubuntu 24.04 + LXDE">Ubuntu 24.04 + LXDE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Container-Runtime</label>
                  <select
                    value={runtime}
                    onChange={(e) =>
                      setRuntime(e.target.value as LxdeContainer['runtime'])
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="Docker (KasmVNC / noVNC)">Docker (KasmVNC / noVNC)</option>
                    <option value="LXC / Incus System-Container">LXC / Incus System-Container</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Auflösung</label>
                  <select
                    value={resolution}
                    onChange={(e) =>
                      setResolution(e.target.value as LxdeContainer['resolution'])
                    }
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="1920x1080">1920×1080</option>
                    <option value="2560x1440">2560×1440</option>
                    <option value="1600x900">1600×900</option>
                    <option value="1280x720">1280×720</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">vCPUs</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={cpuCores}
                    onChange={(e) => setCpuCores(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">RAM Limit (GB)</label>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    value={ramLimitGb}
                    onChange={(e) => setRamLimitGb(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Web-VNC Port</label>
                  <input
                    type="number"
                    min={1024}
                    max={65000}
                    value={webVncPort}
                    onChange={(e) => setWebVncPort(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">XRDP Port</label>
                  <input
                    type="number"
                    min={1024}
                    max={65000}
                    value={rdpPort}
                    onChange={(e) => setRdpPort(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">NAS-Freigabe einbinden (Host:Container)</label>
                <input
                  type="text"
                  value={sharedNasMount}
                  onChange={(e) => setSharedNasMount(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gpuVaapi}
                    onChange={(e) => setGpuVaapi(e.target.checked)}
                    className="accent-[#0077e6]"
                  />
                  <span>GPU VAAPI (/dev/dri)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={audioEnabled}
                    onChange={(e) => setAudioEnabled(e.target.checked)}
                    className="accent-[#0077e6]"
                  />
                  <span>Web-Audio</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clipboardSync}
                    onChange={(e) => setClipboardSync(e.target.checked)}
                    className="accent-[#0077e6]"
                  />
                  <span>Zwischenablage</span>
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onCloseCreateModal}
                  className="px-4 py-2 text-slate-500"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0077e6] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  LXDE Container starten
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
