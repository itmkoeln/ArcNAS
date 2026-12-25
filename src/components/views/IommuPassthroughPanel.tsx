import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { IommuConfig, IommuGroup, NasState } from '../../types/nas';
import { LiveConnectionMode } from '../../utils/liveHostClient';

interface IommuPassthroughPanelProps {
  state: NasState;
  onUpdateIommuConfig: (cfg: IommuConfig) => void;
  onUpdateIommuGroups: (groups: IommuGroup[]) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  initialViewMode?: 'guided' | 'expert';
}

const IOMMU_EXPERT_CHECKLIST = [
  'Niemals die einzige Host-GPU oder den Boot-NVMe-Controller an vfio-pci binden — vorher SSH-Zugang & iGPU/Serial-Konsole absichern.',
  'GPU-Video- und HDMI-Audio-Funktion derselben IOMMU-Gruppe immer gemeinsam an vfio-pci binden und an dieselbe KVM-VM durchreichen.',
  'Geräte ohne Function-Level-Reset (FLR = Nein) können den bekannten GPU-Reset-Bug zeigen — vendor-reset oder sauberes VM-Shutdown einplanen.',
  'PCIe ACS Override nur aktivieren, wenn Mainboard-IOMMU-Gruppen zwingend getrennt werden müssen (vermindert Hardware-DMA-Isolation).',
  'Nach jeder Anpassung von /etc/default/grub oder /etc/mkinitcpio.conf zwingend mkinitcpio -P und grub-mkconfig ausführen.',
];

const IOMMU_EXPERT_CLI = [
  {
    id: 'lspci-vfio',
    label: 'PCIe-Geräte, Vendor-IDs & aktive Kernel-Treiber prüfen',
    cmd: "lspci -nnk | grep -A3 -iE 'VGA|3D|Audio|SAS|NVMe|Ethernet'",
  },
  {
    id: 'dmesg-iommu',
    label: 'Intel VT-d / AMD-Vi Aktivierung im Kernel-Log prüfen',
    cmd: "sudo dmesg | grep -iE 'DMAR|IOMMU|AMD-Vi|vfio'",
  },
  {
    id: 'iommu-groups',
    label: 'Alle IOMMU-Gruppen & zugehörige PCI-Adressen auflisten',
    cmd: 'find /sys/kernel/iommu_groups/ -type l | sort -V',
  },
  {
    id: 'mkinitcpio-grub',
    label: 'Initramfs & GRUB nach VFIO-Änderungen neu bauen',
    cmd: 'sudo mkinitcpio -P && sudo grub-mkconfig -o /boot/grub/grub.cfg',
  },
];

function generateVfioConfigBundle(cfg: IommuConfig, groups: IommuGroup[]): string {
  const boundIds = Array.from(
    new Set(
      groups
        .flatMap((g) => g.devices)
        .filter((d) => d.vfioBound)
        .map((d) => d.vendorDeviceId)
    )
  );

  const cmdlineParts = [
    cfg.cpuVendor === 'intel' ? 'intel_iommu=on' : 'amd_iommu=on',
    cfg.iommuPt ? 'iommu=pt' : '',
    cfg.acsOverride ? 'pcie_acs_override=downstream,multifunction' : '',
    boundIds.length > 0 ? `vfio-pci.ids=${boundIds.join(',')}` : '',
  ].filter(Boolean);

  return `# ==============================================================================
# 1) /etc/default/grub — Kernel-Parameter (anschließend: grub-mkconfig -o /boot/grub/grub.cfg)
# ==============================================================================
GRUB_CMDLINE_LINUX_DEFAULT="loglevel=3 quiet ${cmdlineParts.join(' ')}"

# ==============================================================================
# 2) /etc/modprobe.d/vfio.conf — PCIe-Geräte direkt an vfio-pci binden
# ==============================================================================
${boundIds.length > 0 ? `options vfio-pci ids=${boundIds.join(',')}` : '# Noch keine PCIe-Geräte an vfio-pci gebunden'}
${cfg.allowUnsafeInterrupts ? 'options vfio_iommu_type1 allow_unsafe_interrupts=1' : '# allow_unsafe_interrupts bleibt sicher deaktiviert'}
softdep nvidia pre: vfio-pci
softdep nouveau pre: vfio-pci
softdep amdgpu pre: vfio-pci

# ==============================================================================
# 3) /etc/mkinitcpio.conf — Frühes Laden der VFIO-Module (anschließend: mkinitcpio -P)
# ==============================================================================
MODULES=(${cfg.vfioEarlyLoad ? 'vfio_pci vfio vfio_iommu_type1' : ''})`;
}

export const IommuPassthroughPanel: React.FC<IommuPassthroughPanelProps> = ({
  state,
  onUpdateIommuConfig,
  onUpdateIommuGroups,
  onNotify,
  connectionMode,
  initialViewMode = 'guided',
}) => {
  const cfg = state.iommuConfig;
  const groups = state.iommuGroups;
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'GPU' | 'HBA / Storage' | 'Netzwerk (NIC)' | 'vfio'>('all');
  const [showConfig, setShowConfig] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copiedCliId, setCopiedCliId] = useState<string | null>(null);

  const allDevices = groups.flatMap((g) => g.devices);
  const boundCount = allDevices.filter((d) => d.vfioBound).length;
  const isolatedGroups = groups.filter((g) => g.isolationStatus === 'Sauber isoliert').length;
  const flrMissingCount = allDevices.filter((d) => !d.resetSupported).length;

  const filteredRows = useMemo(() => {
    const rows: Array<{ group: IommuGroup; dev: IommuGroup['devices'][number] }> = [];
    for (const group of groups) {
      for (const dev of group.devices) {
        if (deviceFilter === 'vfio' && !dev.vfioBound) continue;
        if (
          deviceFilter !== 'all' &&
          deviceFilter !== 'vfio' &&
          dev.deviceClass !== deviceFilter
        ) {
          continue;
        }
        rows.push({ group, dev });
      }
    }
    return rows;
  }, [groups, deviceFilter]);

  const vfioBundle = useMemo(() => generateVfioConfigBundle(cfg, groups), [cfg, groups]);

  const handleApplyTemplate = (preset: 'intel-safe' | 'amd-safe' | 'acs-split') => {
    if (preset === 'intel-safe') {
      onUpdateIommuConfig({
        ...cfg,
        iommuEnabled: true,
        cpuVendor: 'intel',
        iommuPt: true,
        vfioEarlyLoad: true,
        acsOverride: false,
        allowUnsafeInterrupts: false,
      });
      onNotify('Vorlage „Intel VT-d Standard“ (iommu=pt + Early VFIO) angewendet.');
    } else if (preset === 'amd-safe') {
      onUpdateIommuConfig({
        ...cfg,
        iommuEnabled: true,
        cpuVendor: 'amd',
        iommuPt: true,
        vfioEarlyLoad: true,
        acsOverride: false,
        allowUnsafeInterrupts: false,
      });
      onNotify('Vorlage „AMD-Vi Standard“ (iommu=pt + Early VFIO) angewendet.');
    } else {
      onUpdateIommuConfig({
        ...cfg,
        iommuEnabled: true,
        iommuPt: true,
        vfioEarlyLoad: true,
        acsOverride: true,
      });
      onNotify('Vorlage „ACS-Override für geteilte Gruppen“ aktiviert (GRUB neu erzeugen).');
    }
  };

  const handleToggleVfioBind = (groupId: number, deviceId: string) => {
    const nextGroups = groups.map((g) => {
      if (g.groupId !== groupId) return g;
      return {
        ...g,
        devices: g.devices.map((dev) => {
          if (dev.id !== deviceId) return dev;
          const nextBound = !dev.vfioBound;
          const fallbackDriver =
            dev.deviceClass === 'GPU'
              ? 'nvidia'
              : dev.deviceClass === 'HBA / Storage'
              ? 'mpt3sas'
              : dev.deviceClass === 'Netzwerk (NIC)'
              ? 'mlx5_core'
              : 'nvme';
          return {
            ...dev,
            vfioBound: nextBound,
            currentDriver: nextBound ? 'vfio-pci' : fallbackDriver,
            assignedVmId: nextBound ? dev.assignedVmId : null,
          };
        }),
      };
    });
    onUpdateIommuGroups(nextGroups);
    onNotify('VFIO-Treiberbindung aktualisiert (mkinitcpio -P nach Änderung ausführen).');
  };

  const handleAssignVm = (groupId: number, deviceId: string, vmId: string) => {
    const nextGroups = groups.map((g) => {
      if (g.groupId !== groupId) return g;
      return {
        ...g,
        devices: g.devices.map((dev) => {
          if (dev.id !== deviceId) return dev;
          const assigned = vmId || null;
          return {
            ...dev,
            assignedVmId: assigned,
            vfioBound: assigned ? true : dev.vfioBound,
            currentDriver: assigned ? 'vfio-pci' : dev.currentDriver,
          };
        }),
      };
    });
    onUpdateIommuGroups(nextGroups);
    const vmName = state.kvmVms.find((v) => v.id === vmId)?.name;
    onNotify(
      vmName
        ? `PCIe-Gerät direkt an KVM-VM "${vmName}" durchgereicht (vfio-pci aktiv).`
        : 'VM-Passthrough-Zuweisung aufgehoben.'
    );
  };

  const handleCopyBundle = () => {
    navigator.clipboard?.writeText(vfioBundle);
    setCopied(true);
    onNotify('GRUB-, vfio.conf- & mkinitcpio-Konfiguration kopiert.');
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyCli = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedCliId(id);
    onNotify('CLI-Befehl in die Zwischenablage kopiert.');
    window.setTimeout(() => setCopiedCliId((cur) => (cur === id ? null : cur)), 1800);
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Hardware-IOMMU</span>
            <Cpu className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-lg font-mono font-semibold text-emerald-700 dark:text-emerald-400">
            {cfg.iommuEnabled ? (cfg.cpuVendor === 'intel' ? 'Intel VT-d Aktiv' : 'AMD-Vi Aktiv') : 'Deaktiviert'}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            {cfg.iommuPt ? 'Passthrough-Modus (iommu=pt)' : 'Standard-DMAR'}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Erkannte IOMMU-Gruppen</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {isolatedGroups} / {groups.length}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sauber isolierte PCIe-Gruppen
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>An vfio-pci gebunden</span>
            <HardDrive className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {boundCount} / {allDevices.length}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            GPU · SAS HBA · 25GbE NIC · NVMe
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>FLR Reset-Bug &amp; VFIO</span>
            <Terminal className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1.5 text-lg font-mono font-semibold text-slate-900 dark:text-white">
            {cfg.vfioEarlyLoad ? 'Early VFIO Aktiv' : 'Spätes Laden'}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            Ohne FLR: {flrMissingCount} · ACS: {cfg.acsOverride ? 'Ein' : 'Aus'}
          </p>
        </div>
      </div>

      {/* Main Studio Container */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              IOMMU / VFIO Hardware-Passthrough-Studio (KVM / QEMU)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dedizierte GPUs, LSI SAS-HBAs, NVMe-Laufwerke oder 25GbE-NICs exklusiv an <span className="font-mono">vfio-pci</span> binden und direkt an KVM-VMs durchreichen.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'guided'
                    ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'expert'
                    ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                Experten-Checkliste
              </button>
            </div>

            {viewMode === 'guided' && connectionMode !== 'live-host' && (
              <button
                type="button"
                onClick={() => setShowConfig((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                {showConfig ? 'GRUB / vfio.conf ausblenden' : 'GRUB / vfio.conf anzeigen'}
              </button>
            )}
          </div>
        </div>

        {viewMode === 'expert' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505] space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Experten-Checkliste: IOMMU-Isolation, VFIO &amp; Reset-Bug
              </div>
              <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                {IOMMU_EXPERT_CHECKLIST.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505] space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Arch Linux CLI-Referenz (`lspci -nnk`, `dmesg`, `iommu_groups`, `mkinitcpio`)
              </div>
              <div className="space-y-2.5">
                {IOMMU_EXPERT_CLI.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{entry.label}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyCli(entry.id, entry.cmd)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-white/15 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/10"
                      >
                        {copiedCliId === entry.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        {copiedCliId === entry.id ? 'Kopiert' : 'Kopieren'}
                      </button>
                    </div>
                    <code className="block text-[11px] font-mono text-slate-900 dark:text-slate-100 break-all">
                      {entry.cmd}
                    </code>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* 1-Klick Passthrough-Vorlagen & Geräteklassen-Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">1-Klick VM-Vorlagen:</span>
                <button
                  type="button"
                  onClick={() => handleApplyTemplate('intel-safe')}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                >
                  Intel VT-d Standard
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyTemplate('amd-safe')}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                >
                  AMD-Vi Standard
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyTemplate('acs-split')}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200 hover:border-amber-500"
                >
                  ACS-Override (Geteilte Gruppen)
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {(['all', 'GPU', 'HBA / Storage', 'Netzwerk (NIC)', 'vfio'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDeviceFilter(f)}
                    className={`px-2 py-1 rounded border ${
                      deviceFilter === f
                        ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f === 'all' ? 'Alle' : f === 'vfio' ? 'Nur VFIO' : f}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggle Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">CPU-Plattform</label>
                <select
                  value={cfg.cpuVendor}
                  onChange={(e) =>
                    onUpdateIommuConfig({ ...cfg, cpuVendor: e.target.value as 'intel' | 'amd' })
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="intel">Intel VT-d (intel_iommu=on)</option>
                  <option value="amd">AMD-Vi (amd_iommu=on)</option>
                </select>
              </div>

              {(
                [
                  { key: 'iommuPt', label: 'iommu=pt (Host-Performance)' },
                  { key: 'vfioEarlyLoad', label: 'Early vfio-pci in mkinitcpio' },
                  { key: 'acsOverride', label: 'PCIe ACS Override (Geteilte Gruppen)' },
                  { key: 'allowUnsafeInterrupts', label: 'Unsafe Interrupts erlauben' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={cfg[item.key]}
                    onChange={(e) =>
                      onUpdateIommuConfig({ ...cfg, [item.key]: e.target.checked })
                    }
                    className="accent-[#0067C0]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            {/* IOMMU Groups Table */}
            <div className="border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-white/[0.02] border-b border-slate-100 dark:border-white/[0.08]">
                      <th className="py-3 px-4 font-medium">Gruppe &amp; Isolation</th>
                      <th className="py-3 px-4 font-medium">PCI-Adresse / ID</th>
                      <th className="py-3 px-4 font-medium">Gerät &amp; Klasse</th>
                      <th className="py-3 px-4 font-medium">Aktiver Treiber</th>
                      <th className="py-3 px-4 font-medium">KVM-VM Zuweisung</th>
                      <th className="py-3 px-4 font-medium text-right">VFIO-Bindung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 px-4 text-center text-slate-500 dark:text-slate-400">
                          Keine PCIe-Geräte in der aktuellen Filterkategorie gefunden.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map(({ group, dev }) => (
                        <tr
                          key={dev.id}
                          className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02]"
                        >
                          <td className="py-3 px-4 font-mono whitespace-nowrap">
                            <div className="font-semibold text-slate-900 dark:text-white tabular-nums">
                              Gruppe {group.groupId}
                            </div>
                            <div
                              className={`text-[11px] ${
                                group.isolationStatus === 'Sauber isoliert'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {group.isolationStatus}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono whitespace-nowrap text-slate-700 dark:text-slate-300">
                            <div>{dev.pciAddress}</div>
                            <div className="text-[11px] text-slate-500">[{dev.vendorDeviceId}]</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 dark:text-white">
                              {dev.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {dev.deviceClass} · FLR Reset: {dev.resetSupported ? 'Ja' : 'Nein'}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono whitespace-nowrap">
                            <span
                              className={
                                dev.vfioBound
                                  ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                                  : 'text-slate-600 dark:text-slate-300'
                              }
                            >
                              {dev.currentDriver}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={dev.assignedVmId ?? ''}
                              onChange={(e) => handleAssignVm(group.groupId, dev.id, e.target.value)}
                              className="px-2.5 py-1.5 font-mono text-[11px] bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                            >
                              <option value="">— Host (nicht zugewiesen) —</option>
                              {state.kvmVms.map((vm) => (
                                <option key={vm.id} value={vm.id}>
                                  VM: {vm.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggleVfioBind(group.groupId, dev.id)}
                              className={`px-3 py-1.5 rounded-lg font-medium border transition-colors ${
                                dev.vfioBound
                                  ? 'border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10'
                                  : 'border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10'
                              }`}
                            >
                              {dev.vfioBound ? 'VFIO lösen' : 'An vfio-pci binden'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Auto-Generated GRUB + vfio.conf + mkinitcpio (Mockup/Preview only) */}
            {connectionMode !== 'live-host' && showConfig && (
              <div className="border border-slate-200 dark:border-white/[0.1] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    Arch Linux VFIO-Passthrough Konfiguration (GRUB · modprobe.d · mkinitcpio)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyBundle}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        Kopiert
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Kopieren
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 text-[11px] font-mono leading-relaxed bg-[#090B0E] text-slate-200 overflow-x-auto">
                  {vfioBundle}
                </pre>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
