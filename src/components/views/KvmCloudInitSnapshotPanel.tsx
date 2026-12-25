import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Archive,
  Camera,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  HardDrive,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  createLiveKvmCloudInit,
  fetchLiveKvmDeepStatus,
  LiveKvmDeepStatusResponse,
  runLiveKvmBackupAction,
  runLiveKvmSnapshotAction,
} from '../../utils/liveHostClient';

interface KvmCloudInitSnapshotPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

interface VmQuickProfile {
  id: string;
  templateId: string;
  name: string;
  distro: string;
  defaultUser: string;
  vcpus: number;
  ramGb: number;
  diskGb: number;
  virtioDisk: string;
  uefiTpm: boolean;
  osVariant: string;
  summary: string;
}

const VM_QUICK_PROFILES: VmQuickProfile[] = [
  {
    id: 'arch-linux',
    templateId: 'arch-linux',
    name: 'Arch Linux Cloud',
    distro: 'Arch Linux',
    defaultUser: 'arch',
    vcpus: 2,
    ramGb: 4,
    diskGb: 32,
    virtioDisk: 'virtio-scsi',
    uefiTpm: false,
    osVariant: 'archlinux',
    summary: 'Minimalistische Cloud-VM mit VirtIO-SCSI & qemu-guest-agent',
  },
  {
    id: 'ubuntu-2404',
    templateId: 'ubuntu-2404',
    name: 'Ubuntu 24.04 LTS',
    distro: 'Ubuntu 24.04 LTS',
    defaultUser: 'ubuntu',
    vcpus: 4,
    ramGb: 8,
    diskGb: 50,
    virtioDisk: 'virtio-scsi',
    uefiTpm: false,
    osVariant: 'ubuntu24.04',
    summary: 'LTS Server-Profil für Docker, Kubernetes & Web-Dienste',
  },
  {
    id: 'debian-12',
    templateId: 'debian-12',
    name: 'Debian 12 Bookworm',
    distro: 'Debian 12',
    defaultUser: 'debian',
    vcpus: 2,
    ramGb: 4,
    diskGb: 32,
    virtioDisk: 'virtio-scsi',
    uefiTpm: false,
    osVariant: 'debian12',
    summary: 'Stabile Low-Overhead Linux-VM für Infrastruktur-Services',
  },
  {
    id: 'haos-vm',
    templateId: 'debian-12',
    name: 'Home Assistant OS',
    distro: 'HAOS UEFI',
    defaultUser: 'root',
    vcpus: 2,
    ramGb: 4,
    diskGb: 64,
    virtioDisk: 'virtio-scsi',
    uefiTpm: true,
    osVariant: 'generic',
    summary: 'OVMF UEFI + VirtIO-NIC (Bridge br0) für Smart-Home mDNS',
  },
  {
    id: 'win11-virtio',
    templateId: 'ubuntu-2404',
    name: 'Windows 11 VirtIO',
    distro: 'Windows 11 + vTPM 2.0',
    defaultUser: 'admin',
    vcpus: 4,
    ramGb: 12,
    diskGb: 100,
    virtioDisk: 'virtio-scsi',
    uefiTpm: true,
    osVariant: 'win11',
    summary: 'OVMF Secure Boot, swtpm vTPM 2.0 & VirtIO-Treiber-ISO',
  },
];

const PREVIEW_KVM_DEEP: LiveKvmDeepStatusResponse = {
  ok: true,
  virshAvailable: true,
  isoToolName: 'cloud-localds',
  templates: [
    {
      id: 'arch-linux',
      name: 'Arch Linux Cloud',
      distro: 'Arch Linux',
      defaultUser: 'arch',
      imageUrlHint: 'Arch-Linux-x86_64-cloudimg.qcow2',
      packages: ['qemu-guest-agent', 'openssh', 'htop', 'curl'],
    },
    {
      id: 'ubuntu-2404',
      name: 'Ubuntu 24.04 LTS Noble',
      distro: 'Ubuntu 24.04 LTS',
      defaultUser: 'ubuntu',
      imageUrlHint: 'noble-server-cloudimg-amd64.img',
      packages: ['qemu-guest-agent', 'openssh-server', 'curl'],
    },
    {
      id: 'debian-12',
      name: 'Debian 12 Bookworm',
      distro: 'Debian 12',
      defaultUser: 'debian',
      imageUrlHint: 'debian-12-genericcloud-amd64.qcow2',
      packages: ['qemu-guest-agent', 'openssh-server', 'ca-certificates'],
    },
  ],
  vms: [
    {
      name: 'arch-dev-node',
      state: 'running',
      vcpus: 4,
      memoryMb: 8192,
      snapshots: ['pre-kernel-6.12', 'clean-base-2026-12'],
    },
    {
      name: 'homeassistant-os',
      state: 'running',
      vcpus: 2,
      memoryMb: 4096,
      snapshots: ['haos-2026-12-stable'],
    },
    {
      name: 'debian-staging',
      state: 'shut off',
      vcpus: 2,
      memoryMb: 2048,
      snapshots: [],
    },
  ],
  schedule: 'weekly',
  retentionCount: 5,
  targetDir: '/var/lib/arctis-nas/kvm-backups',
  cloudInitSeeds: [
    {
      id: 'seed-demo-1',
      templateId: 'arch-linux',
      distro: 'Arch Linux',
      hostname: 'arch-worker-01',
      username: 'arch',
      ipMode: 'static',
      staticIpCidr: '192.168.10.140/24',
      isoPath: '/var/lib/arctis-nas/cloud-init/arch-worker-01-seed.iso',
      isoBuilt: true,
      createdAt: new Date(Date.now() - 86_400_000).toISOString(),
    },
  ],
  backups: [
    {
      id: 'bk-demo-1',
      vmName: 'arch-dev-node',
      filePath: '/var/lib/arctis-nas/kvm-backups/arch-dev-node-2026-12-21.qcow2.zst',
      sizeBytes: 3_420_000_000,
      createdAt: new Date(Date.now() - 43_200_000).toISOString(),
    },
  ],
};

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  return `${(bytes / 1024).toFixed(0)} KiB`;
}

export const KvmCloudInitSnapshotPanel: React.FC<KvmCloudInitSnapshotPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useLiveDataState<LiveKvmDeepStatusResponse>(liveConnected, PREVIEW_KVM_DEEP);
  const [activeSubTab, setActiveSubTab] = useState<'cloud-init' | 'snapshots-backups'>('cloud-init');
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // VM Quick-Assistant & Cloud-Init form state
  const [selectedProfileId, setSelectedProfileId] = useState<string>('arch-linux');
  const [templateId, setTemplateId] = useState('arch-linux');
  const [hostname, setHostname] = useState('arctis-vm-01');
  const [username, setUsername] = useState('arch');
  const [sshPublicKey, setSshPublicKey] = useState('');
  const [ipMode, setIpMode] = useState<'dhcp' | 'static'>('dhcp');
  const [staticIpCidr, setStaticIpCidr] = useState('192.168.10.150/24');
  const [gateway, setGateway] = useState('192.168.10.1');
  const [vcpus, setVcpus] = useState<number>(2);
  const [ramGb, setRamGb] = useState<number>(4);
  const [diskGb, setDiskGb] = useState<number>(32);
  const [virtioNicBridge, setVirtioNicBridge] = useState<string>('br0');
  const [enableUefiTpm, setEnableUefiTpm] = useState<boolean>(false);

  // Snapshot & Backup controls
  const [snapshotNameInput, setSnapshotNameInput] = useState<Record<string, string>>({});
  const [confirmSnapAction, setConfirmSnapAction] = useState<{
    vmName: string;
    snapshotName: string;
    action: 'revert' | 'delete';
  } | null>(null);
  const [schedule, setSchedule] = useState<'daily' | 'weekly' | 'monthly' | 'manual'>('weekly');
  const [retentionCount, setRetentionCount] = useState(5);

  const loadStatus = useCallback(async () => {
    if (!liveConnected) return;
    setLoading(true);
    try {
      const resp = await fetchLiveKvmDeepStatus(liveAuthToken);
      setStatus(resp);
      setSchedule(resp.schedule);
      setRetentionCount(resp.retentionCount);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'KVM-Tiefe konnte nicht geladen werden.',
      });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSelectProfile = (profile: VmQuickProfile) => {
    setSelectedProfileId(profile.id);
    setTemplateId(profile.templateId);
    setUsername(profile.defaultUser);
    setVcpus(profile.vcpus);
    setRamGb(profile.ramGb);
    setDiskGb(profile.diskGb);
    setEnableUefiTpm(profile.uefiTpm);
  };

  const copyCommand = (cmd: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cmd);
    }
    setFeedback({ tone: 'ok', text: `Befehl „${label}“ in die Zwischenablage kopiert.` });
  };

  const handleCreateCloudInit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('cloud-init');
    setFeedback(null);
    try {
      if (!liveConnected) {
        const profile = VM_QUICK_PROFILES.find((p) => p.id === selectedProfileId);
        const newSeed = {
          id: `seed-${Date.now()}`,
          templateId,
          distro: profile?.distro || templateId,
          hostname: hostname.trim(),
          username: username.trim(),
          ipMode,
          staticIpCidr: ipMode === 'static' ? staticIpCidr.trim() : '',
          isoPath: `/var/lib/arctis-nas/cloud-init/${hostname.trim()}-seed.iso`,
          isoBuilt: true,
          createdAt: new Date().toISOString(),
        };
        setStatus((prev) => ({
          ...prev,
          cloudInitSeeds: [newSeed, ...prev.cloudInitSeeds],
        }));
        const msg = `Vorschau: Cloud-Init Seed-ISO für „${hostname.trim()}“ (${vcpus} vCPU · ${ramGb} GiB RAM · VirtIO) erzeugt.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'KVM Cloud-Init', msg);
        return;
      }
      const resp = await createLiveKvmCloudInit(liveAuthToken, {
        templateId,
        hostname: hostname.trim(),
        username: username.trim(),
        sshPublicKey: sshPublicKey.trim(),
        ipMode,
        staticIpCidr: ipMode === 'static' ? staticIpCidr.trim() : undefined,
        gateway: ipMode === 'static' ? gateway.trim() : undefined,
      });
      setStatus(resp.status);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'KVM Cloud-Init', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Cloud-Init-Seed fehlgeschlagen.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSnapshotAction = async (
    action: 'create' | 'revert' | 'delete',
    vmName: string,
    snapshotName?: string
  ) => {
    const key = `snap-${action}-${vmName}-${snapshotName || 'new'}`;
    setBusyKey(key);
    setFeedback(null);
    try {
      const snapLabel = (snapshotName || snapshotNameInput[vmName] || `snap-${new Date().toISOString().slice(0, 10)}`).trim();
      if (!liveConnected) {
        setStatus((prev) => ({
          ...prev,
          vms: prev.vms.map((vm) => {
            if (vm.name !== vmName) return vm;
            if (action === 'create') {
              return { ...vm, snapshots: [snapLabel, ...vm.snapshots.filter((s) => s !== snapLabel)] };
            }
            if (action === 'delete') {
              return { ...vm, snapshots: vm.snapshots.filter((s) => s !== snapLabel) };
            }
            return vm;
          }),
        }));
        setConfirmSnapAction(null);
        const verb =
          action === 'create' ? 'erstellt' : action === 'revert' ? 'wiederhergestellt' : 'gelöscht';
        const msg = `Vorschau: KVM-Snapshot „${snapLabel}“ für ${vmName} ${verb}.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'KVM Snapshots', msg);
        return;
      }
      const resp = await runLiveKvmSnapshotAction(liveAuthToken, {
        action,
        vmName,
        snapshotName: snapLabel,
      });
      setStatus(resp.status);
      setConfirmSnapAction(null);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'KVM Snapshots', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'KVM-Snapshot-Aktion fehlgeschlagen.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunVmBackup = async (vmName: string) => {
    setBusyKey(`bk-${vmName}`);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const record = {
          id: `bk-${Date.now()}`,
          vmName,
          filePath: `${status?.targetDir || '/var/lib/libvirt/backups'}/${vmName}-${new Date().toISOString().slice(0, 10)}.qcow2.zst`,
          sizeBytes: 2_150_000_000,
          createdAt: new Date().toISOString(),
        };
        setStatus((prev) => ({ ...prev, backups: [record, ...prev.backups] }));
        const msg = `Vorschau: VM-Backup für „${vmName}“ abgeschlossen.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'KVM Backup', msg);
        return;
      }
      const resp = await runLiveKvmBackupAction(liveAuthToken, { action: 'backup_vm', vmName });
      setStatus(resp.status);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'KVM Backup', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'VM-Backup fehlgeschlagen.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveBackupPolicy = async () => {
    setBusyKey('save-policy');
    setFeedback(null);
    try {
      if (!liveConnected) {
        setStatus((prev) => ({ ...prev, schedule, retentionCount }));
        setFeedback({ tone: 'ok', text: `Vorschau: VM-Backup-Plan (${schedule}, Aufbewahrung ${retentionCount}) gespeichert.` });
        return;
      }
      const resp = await runLiveKvmBackupAction(liveAuthToken, {
        action: 'save_policy',
        schedule,
        retentionCount,
      });
      setStatus(resp.status);
      setFeedback({ tone: 'ok', text: resp.message });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Backup-Plan konnte nicht gespeichert werden.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const activeProfile = useMemo(
    () => VM_QUICK_PROFILES.find((p) => p.id === selectedProfileId) || VM_QUICK_PROFILES[0],
    [selectedProfileId]
  );

  const cloudInitYamlPreview = useMemo(() => {
    const sshLine = sshPublicKey.trim()
      ? `    ssh_authorized_keys:\n      - ${sshPublicKey.trim()}`
      : '    lock_passwd: false';
    const netNote = ipMode === 'static' ? `# Statische IP: ${staticIpCidr} via ${gateway}` : '# Netzwerk: DHCP (VirtIO-Net)';
    return [
      '#cloud-config',
      netNote,
      `hostname: ${hostname || 'arctis-vm-01'}`,
      'users:',
      `  - name: ${username || 'arch'}`,
      '    groups: [wheel, sudo]',
      '    sudo: ALL=(ALL) NOPASSWD:ALL',
      sshLine,
      'packages:',
      '  - qemu-guest-agent',
      '  - openssh',
      'runcmd:',
      '  - systemctl enable --now qemu-guest-agent',
    ].join('\n');
  }, [hostname, username, sshPublicKey, ipMode, staticIpCidr, gateway]);

  const expertKvmCommands = useMemo(() => {
    const vmNameSafe = (hostname || 'arctis-vm-01').replace(/[^a-zA-Z0-9._-]/g, '');
    const tpmFlag = enableUefiTpm ? ' --boot uefi --tpm backend.type=emulator,backend.version=2.0,model=tpm-tis' : ' --boot uefi';
    return [
      {
        title: '1. VM mit VirtIO-SCSI, Bridge & Cloud-Init-Seed erstellen',
        cmd: `virt-install --name ${vmNameSafe} --vcpus ${vcpus} --memory ${ramGb * 1024} --os-variant ${activeProfile.osVariant} --disk path=/var/lib/libvirt/images/${vmNameSafe}.qcow2,size=${diskGb},bus=scsi,discard=unmap --controller type=scsi,model=virtio-scsi --disk path=/var/lib/arctis-nas/cloud-init/${vmNameSafe}-seed.iso,device=cdrom --network bridge=${virtioNicBridge},model=virtio${tpmFlag} --graphics vnc,listen=127.0.0.1 --noautoconsole --import`,
      },
      {
        title: '2. Live-Snapshot (atomar) erstellen & prüfen',
        cmd: `virsh snapshot-create-as --domain ${vmNameSafe} --name pre-upgrade-$(date +%F) --atomic && virsh snapshot-list ${vmNameSafe}`,
      },
      {
        title: '3. 1-Befehl Rollback auf letzten stabilen Snapshot',
        cmd: `virsh snapshot-revert --domain ${vmNameSafe} --snapshotname pre-upgrade-$(date +%F) --running`,
      },
      {
        title: '4. Komprimiertes QCOW2-Backup exportieren',
        cmd: `qemu-img convert -O qcow2 -c /var/lib/libvirt/images/${vmNameSafe}.qcow2 /var/lib/arctis-nas/kvm-backups/${vmNameSafe}-$(date +%F).qcow2`,
      },
    ];
  }, [hostname, vcpus, ramGb, diskGb, activeProfile.osVariant, virtioNicBridge, enableUefiTpm]);

  if (!status) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void loadStatus()}
      />
    );
  }

  return (
    <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      {/* Header + Dual-View Switch */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            KVM VM-Schnellassistent (Cloud-Init, VirtIO &amp; Snapshots)
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
            virsh: {status.virshAvailable ? 'bereit' : 'nicht erkannt'} · ISO-Tool:{' '}
            {status.isoToolName || 'Nur YAML-Seed'} · {status.vms.length} VMs · Aufbewahrung: {status.retentionCount} Stände
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-[#0067C0] text-white'
                  : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Ansicht 1: Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-[#0067C0] text-white'
                  : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Ansicht 2: Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="p-1.5 rounded-md border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`mx-4 mt-3 px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {viewMode === 'expert' ? (
        <div className="p-4 space-y-4">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-1.5 text-xs">
            <div className="font-semibold text-slate-900 dark:text-zinc-100">
              KVM / VirtIO / Cloud-Init Experten-Checkliste (Arch Linux Host)
            </div>
            <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-zinc-300">
              <li>Für volle SSD/ZFS-Leistung immer <span className="font-mono">virtio-scsi</span> mit <span className="font-mono">discard=unmap</span> (TRIM) und <span className="font-mono">model=virtio</span> NIC wählen.</li>
              <li>Windows 11 &amp; Home Assistant OS erfordern OVMF UEFI (<span className="font-mono">edk2-ovmf</span>) sowie für Windows 11 <span className="font-mono">swtpm</span> (vTPM 2.0).</li>
              <li>Vor jedem Kernel- oder System-Upgrade innerhalb der VM einen atomaren <span className="font-mono">virsh snapshot-create-as</span> anlegen.</li>
            </ul>
          </div>

          <div className="space-y-2.5">
            {expertKvmCommands.map((item) => (
              <div
                key={item.title}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">{item.title}</span>
                  <button
                    type="button"
                    onClick={() => copyCommand(item.cmd, item.title)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-zinc-200"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="p-2.5 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-4 space-y-4">
          {/* Sub-Navigation im Geführten Assistenten */}
          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setActiveSubTab('cloud-init')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                activeSubTab === 'cloud-init'
                  ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400'
              }`}
            >
              1. VM-Schnellassistent &amp; Cloud-Init
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('snapshots-backups')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                activeSubTab === 'snapshots-backups'
                  ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400'
              }`}
            >
              2. VM-Snapshots &amp; QCOW2-Backups ({status.vms.length})
            </button>
          </div>

          {activeSubTab === 'cloud-init' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Form */}
              <form onSubmit={handleCreateCloudInit} className="lg:col-span-7 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {VM_QUICK_PROFILES.map((prof) => (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => handleSelectProfile(prof)}
                      className={`p-2.5 text-left rounded-lg border transition-colors ${
                        selectedProfileId === prof.id
                          ? 'border-[#0067C0] bg-[#0067C0]/10'
                          : 'border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-900/50'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 leading-tight">
                        {prof.name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono tabular-nums mt-1">
                        {prof.vcpus}C · {prof.ramGb}G · {prof.diskGb}G
                      </div>
                    </button>
                  ))}
                </div>

                <div className="text-[11px] text-slate-500 dark:text-zinc-400 bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.07] rounded-lg px-3 py-2">
                  Profil: <span className="font-semibold text-slate-800 dark:text-zinc-200">{activeProfile.name}</span> — {activeProfile.summary}
                </div>

                {/* vCPU / RAM / Disk / VirtIO */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">vCPUs</label>
                    <select
                      value={vcpus}
                      onChange={(e) => setVcpus(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    >
                      {[1, 2, 4, 6, 8, 12, 16].map((c) => (
                        <option key={c} value={c}>{c} vCPU</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">Arbeitsspeicher</label>
                    <select
                      value={ramGb}
                      onChange={(e) => setRamGb(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    >
                      {[2, 4, 6, 8, 12, 16, 24, 32].map((g) => (
                        <option key={g} value={g}>{g} GiB RAM</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">VirtIO-Disk</label>
                    <input
                      type="number"
                      min={10}
                      max={2000}
                      value={diskGb}
                      onChange={(e) => setDiskGb(Math.max(10, Number(e.target.value) || 32))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">VirtIO-Bridge</label>
                    <input
                      type="text"
                      value={virtioNicBridge}
                      onChange={(e) => setVirtioNicBridge(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                      VM-Hostname
                    </label>
                    <input
                      type="text"
                      required
                      value={hostname}
                      onChange={(e) => setHostname(e.target.value)}
                      placeholder="z.B. arch-node-01"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                      Admin-Benutzername
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                    SSH Public Key (empfohlen für passwortlosen Login)
                  </label>
                  <input
                    type="text"
                    value={sshPublicKey}
                    onChange={(e) => setSshPublicKey(e.target.value)}
                    placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5..."
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                      Netzwerk-Modus
                    </label>
                    <select
                      value={ipMode}
                      onChange={(e) => setIpMode(e.target.value as 'dhcp' | 'static')}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    >
                      <option value="dhcp">DHCP (Automatisch)</option>
                      <option value="static">Statische IP (CIDR)</option>
                    </select>
                  </div>
                  {ipMode === 'static' ? (
                    <>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                          IPv4 / CIDR
                        </label>
                        <input
                          type="text"
                          value={staticIpCidr}
                          onChange={(e) => setStaticIpCidr(e.target.value)}
                          placeholder="192.168.10.150/24"
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                          Gateway
                        </label>
                        <input
                          type="text"
                          value={gateway}
                          onChange={(e) => setGateway(e.target.value)}
                          placeholder="192.168.10.1"
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                        />
                      </div>
                    </>
                  ) : (
                    <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 py-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableUefiTpm}
                        onChange={(e) => setEnableUefiTpm(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>OVMF UEFI + vTPM 2.0 (für Windows 11 / Secure Boot)</span>
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busyKey === 'cloud-init'}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {busyKey === 'cloud-init' ? 'Erzeuge Seed-ISO…' : 'Cloud-Init Seed-ISO erzeugen'}
                </button>
              </form>

              {/* Right Column: Live Cloud-Init YAML Preview + Generated Seeds */}
              <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-zinc-800 pt-3 lg:pt-0 lg:pl-4 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      Live Cloud-Init user-data Vorschau
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCommand(cloudInitYamlPreview, 'Cloud-Init user-data')}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300"
                    >
                      <Copy className="w-3 h-3" />
                      YAML
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto leading-relaxed">
                    {cloudInitYamlPreview}
                  </pre>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
                  <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                    Erzeugte Cloud-Init Seed-ISOs ({status.cloudInitSeeds.length})
                  </div>
                  {status.cloudInitSeeds.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-500 py-2">
                      Noch keine Cloud-Init-Seeds vorhanden.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-zinc-900">
                      {status.cloudInitSeeds.map((seed) => (
                        <div key={seed.id} className="py-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
                              {seed.hostname}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-500">
                              {seed.distro} · {seed.ipMode === 'static' ? seed.staticIpCidr : 'DHCP'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-500 truncate mt-0.5">
                            {seed.isoPath}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Backup Schedule Bar */}
              <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-800">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                      Backup-Intervall
                    </label>
                    <select
                      value={schedule}
                      onChange={(e) =>
                        setSchedule(e.target.value as 'daily' | 'weekly' | 'monthly' | 'manual')
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    >
                      <option value="daily">Täglich</option>
                      <option value="weekly">Wöchentlich</option>
                      <option value="monthly">Monatlich</option>
                      <option value="manual">Nur manuell</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                      Aufbewahrung (Stände)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={retentionCount}
                      onChange={(e) => setRetentionCount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === 'save-policy'}
                    onClick={() => void handleSaveBackupPolicy()}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-900 text-slate-800 dark:text-zinc-200"
                  >
                    Plan speichern
                  </button>
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-500">
                  Ziel: {status.targetDir}
                </div>
              </div>

              {/* VMs with Snapshots + 1-Click Backup */}
              <div className="divide-y divide-slate-200 dark:divide-zinc-800">
                {status.vms.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-zinc-500">
                    Keine libvirt/KVM-Maschinen gefunden.
                  </div>
                ) : (
                  status.vms.map((vm) => (
                    <div key={vm.name} className="py-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-semibold font-mono text-slate-900 dark:text-zinc-100">
                            {vm.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-500 ml-2">
                            {vm.state} · {vm.vcpus} vCPU · {(vm.memoryMb / 1024).toFixed(1)} GiB RAM
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={snapshotNameInput[vm.name] || ''}
                            onChange={(e) =>
                              setSnapshotNameInput((prev) => ({ ...prev, [vm.name]: e.target.value }))
                            }
                            placeholder="Snapshot-Name…"
                            className="w-36 px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                          />
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleSnapshotAction('create', vm.name)}
                            className="px-2.5 py-1 text-xs font-medium rounded border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 inline-flex items-center gap-1"
                          >
                            <Camera className="w-3 h-3" />
                            Snapshot
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `bk-${vm.name}`}
                            onClick={() => void handleRunVmBackup(vm.name)}
                            className="px-2.5 py-1 text-xs font-medium rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 inline-flex items-center gap-1"
                          >
                            <Archive className="w-3 h-3" />
                            {busyKey === `bk-${vm.name}` ? 'Sichere…' : 'QCOW2-Backup'}
                          </button>
                        </div>
                      </div>

                      {vm.snapshots.length > 0 && (
                        <div className="pl-3 border-l-2 border-slate-200 dark:border-zinc-800 space-y-1">
                          {vm.snapshots.map((snap) => {
                            const isConfirming =
                              confirmSnapAction?.vmName === vm.name &&
                              confirmSnapAction?.snapshotName === snap;
                            return (
                              <div
                                key={snap}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs py-0.5"
                              >
                                <span className="font-mono text-slate-700 dark:text-zinc-300 inline-flex items-center gap-1.5">
                                  <History className="w-3 h-3 text-slate-400" />
                                  {snap}
                                </span>
                                {isConfirming ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleSnapshotAction(
                                          confirmSnapAction.action,
                                          vm.name,
                                          snap
                                        )
                                      }
                                      className={`px-2 py-0.5 text-[11px] font-medium rounded text-white ${
                                        confirmSnapAction.action === 'delete'
                                          ? 'bg-rose-600 hover:bg-rose-700'
                                          : 'bg-amber-600 hover:bg-amber-700'
                                      }`}
                                    >
                                      {confirmSnapAction.action === 'delete'
                                        ? 'Endgültig löschen'
                                        : 'Jetzt zurückrollen'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmSnapAction(null)}
                                      className="px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300"
                                    >
                                      Abbruch
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmSnapAction({
                                          vmName: vm.name,
                                          snapshotName: snap,
                                          action: 'revert',
                                        })
                                      }
                                      className="px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      Rollback
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmSnapAction({
                                          vmName: vm.name,
                                          snapshotName: snap,
                                          action: 'delete',
                                        })
                                      }
                                      className="px-2 py-0.5 text-[11px] rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Löschen
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Backup Archives List */}
              {status.backups.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                    Letzte VM-Backup-Archive ({status.backups.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-zinc-900">
                    {status.backups.slice(0, 6).map((bk) => (
                      <div
                        key={bk.id}
                        className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                      >
                        <span className="text-slate-800 dark:text-zinc-200 truncate">
                          {bk.vmName} · <span className="text-slate-500">{bk.filePath}</span>
                        </span>
                        <span className="text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
                          {formatSize(bk.sizeBytes)} ·{' '}
                          {new Date(bk.createdAt).toLocaleDateString('de-DE')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
