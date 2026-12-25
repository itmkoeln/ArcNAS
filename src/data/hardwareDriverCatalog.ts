export type NvidiaDriverMode = 'nvidia-open-dkms' | 'nvidia-dkms' | 'nouveau' | 'none';

export type HardwareDriverPackId =
  | 'intel-chipset'
  | 'amd-chipset'
  | 'nforce-chipset'
  | 'amd-gpu'
  | 'intel-hd-gpu'
  | 'intel-arc-gpu'
  | 'nvidia-open-dkms'
  | 'nvidia-dkms'
  | 'nvidia-nouveau';

export interface HardwareDriverPackSpec {
  id: HardwareDriverPackId;
  category: 'chipset' | 'gpu';
  vendor: 'Intel' | 'AMD' | 'NVIDIA';
  title: string;
  subtitle: string;
  archPackages: string[];
  kernelModules: string[];
  initramfsModules?: string[];
  modprobeLines?: string[];
}

export const HARDWARE_DRIVER_PACKS: HardwareDriverPackSpec[] = [
  {
    id: 'intel-chipset',
    category: 'chipset',
    vendor: 'Intel',
    title: 'Intel Chipsätze (ICH / PCH / Xeon)',
    subtitle: 'Microcode, Management Engine, SMBus, Thermal-Steuerung, Watchdog & Onboard-NICs',
    archPackages: ['intel-ucode', 'thermald', 'i2c-tools', 'lm_sensors', 'linux-firmware'],
    kernelModules: [
      'ahci',
      'mei',
      'mei_me',
      'i2c_i801',
      'i2c_smbus',
      'lpc_ich',
      'iTCO_wdt',
      'coretemp',
      'intel_pch_thermal',
      'e1000e',
      'igb',
      'igc',
      'ixgbe',
    ],
  },
  {
    id: 'amd-chipset',
    category: 'chipset',
    vendor: 'AMD',
    title: 'AMD Chipsätze (FCH / AM4 / AM5 / EPYC)',
    subtitle: 'Microcode, FCH-SMBus, SP5100-Watchdog, Crypto-Coprozessor, Power-Management & Sensoren',
    archPackages: ['amd-ucode', 'i2c-tools', 'lm_sensors', 'linux-firmware'],
    kernelModules: [
      'ahci',
      'i2c_piix4',
      'sp5100_tco',
      'k10temp',
      'fam15h_power',
      'ccp',
      'amd_pmc',
      'r8169',
    ],
  },
  {
    id: 'nforce-chipset',
    category: 'chipset',
    vendor: 'NVIDIA',
    title: 'NVIDIA nForce Chipsätze (nForce 2–700 / MCP)',
    subtitle: 'nForce SATA (sata_nv), PATA (pata_amd), Gigabit-LAN (forcedeth), SMBus & TCO-Watchdog',
    archPackages: ['linux-firmware', 'i2c-tools', 'lm_sensors', 'ethtool'],
    kernelModules: [
      'sata_nv',
      'pata_amd',
      'forcedeth',
      'i2c_nforce2',
      'nv_tco',
      'ohci_pci',
      'ehci_pci',
    ],
    initramfsModules: ['sata_nv', 'pata_amd'],
    modprobeLines: [
      '# NVIDIA nForce Chipsatz: Stabiler SATA/LAN-Betrieb (forcedeth)',
      'options sata_nv adma=0 swncq=0',
    ],
  },
  {
    id: 'amd-gpu',
    category: 'gpu',
    vendor: 'AMD',
    title: 'AMD Grafikkarten (AMDGPU & Radeon)',
    subtitle: 'RX 400–9000, Vega, RDNA, Ryzen iGPU & Legacy Radeon mit Mesa, Vulkan, VA-API & radeontop',
    archPackages: [
      'mesa',
      'vulkan-radeon',
      'libva-utils',
      'radeontop',
      'xf86-video-amdgpu',
      'xf86-video-ati',
      'linux-firmware',
    ],
    kernelModules: ['amdgpu', 'radeon'],
    modprobeLines: [
      '# AMD Radeon / AMDGPU: Vulkan & VA-API (Mesa Gallium)',
      'options amdgpu dpm=1',
    ],
  },
  {
    id: 'intel-hd-gpu',
    category: 'gpu',
    vendor: 'Intel',
    title: 'Intel HD Graphics (HD / UHD / Iris)',
    subtitle: 'Gen4–Gen12 iGPUs mit Legacy-VA-API (libva-intel-driver), QuickSync (iHD) & Vulkan',
    archPackages: [
      'mesa',
      'vulkan-intel',
      'libva-intel-driver',
      'intel-media-driver',
      'libva-utils',
      'intel-gpu-tools',
      'linux-firmware',
    ],
    kernelModules: ['i915'],
  },
  {
    id: 'intel-arc-gpu',
    category: 'gpu',
    vendor: 'Intel',
    title: 'Intel Arc Graphics (Alchemist & Battlemage)',
    subtitle: 'Arc A310–A770, B570/B580 & Core Ultra mit xe- & i915-GuC/HuC, AV1-QuickSync & OneVPL',
    archPackages: [
      'mesa',
      'vulkan-intel',
      'intel-media-driver',
      'vpl-gpu-rt',
      'intel-compute-runtime',
      'libva-utils',
      'intel-gpu-tools',
      'linux-firmware',
    ],
    kernelModules: ['xe', 'i915'],
    modprobeLines: [
      '# Intel Arc Graphics: GuC & HuC Firmware für AV1/HEVC Hardware-Transcoding',
      'options i915 enable_guc=3',
    ],
  },
  {
    id: 'nvidia-open-dkms',
    category: 'gpu',
    vendor: 'NVIDIA',
    title: 'NVIDIA nvdriver (Open Kernel DKMS)',
    subtitle: 'Offener NVIDIA Kernel-Treiber für RTX 20xx/30xx/40xx/50xx inkl. NVENC & Docker-Toolkit',
    archPackages: [
      'nvidia-open-dkms',
      'nvidia-utils',
      'libva-nvidia-driver',
      'nvidia-container-toolkit',
      'linux-firmware',
    ],
    kernelModules: ['nvidia', 'nvidia_modeset', 'nvidia_uvm', 'nvidia_drm'],
    modprobeLines: [
      '# NVIDIA nvdriver (Open DKMS): DRM KMS & nouveau-Ausschluss',
      'options nvidia_drm modeset=1 fbdev=1',
      'blacklist nouveau',
    ],
  },
  {
    id: 'nvidia-dkms',
    category: 'gpu',
    vendor: 'NVIDIA',
    title: 'NVIDIA nvdriver (Proprietär DKMS)',
    subtitle: 'Klassischer proprietärer nvdriver für GTX 9xx/10xx/16xx & RTX inkl. NVENC & Docker-Toolkit',
    archPackages: [
      'nvidia-dkms',
      'nvidia-utils',
      'libva-nvidia-driver',
      'nvidia-container-toolkit',
      'linux-firmware',
    ],
    kernelModules: ['nvidia', 'nvidia_modeset', 'nvidia_uvm', 'nvidia_drm'],
    modprobeLines: [
      '# NVIDIA nvdriver (Proprietär DKMS): DRM KMS & nouveau-Ausschluss',
      'options nvidia_drm modeset=1 fbdev=1',
      'blacklist nouveau',
    ],
  },
  {
    id: 'nvidia-nouveau',
    category: 'gpu',
    vendor: 'NVIDIA',
    title: 'NVIDIA Open-Source (nouveau)',
    subtitle: 'Mainline-Kernel-Treiber für ältere GeForce/Quadro Karten ohne DKMS-Kompilierung',
    archPackages: ['mesa', 'vulkan-nouveau', 'xf86-video-nouveau', 'linux-firmware'],
    kernelModules: ['nouveau'],
  },
];

export interface IsoDriverSelectionInput {
  includeIntelChipsetDrivers?: boolean;
  includeAmdChipsetDrivers?: boolean;
  includeNforceChipsetDrivers?: boolean;
  includeAmdGpuDrivers?: boolean;
  includeIntelHdGpuDrivers?: boolean;
  includeIntelArcGpuDrivers?: boolean;
  nvidiaDriverMode?: NvidiaDriverMode;
}

export interface ResolvedIsoHardwareDrivers {
  enabledPackIds: HardwareDriverPackId[];
  archPackages: string[];
  kernelModules: string[];
  initramfsModules: string[];
  modprobeConf: string;
  modulesLoadConf: string;
  hasNvidiaDkms: boolean;
}

export function resolveIsoHardwareDrivers(
  cfg: IsoDriverSelectionInput
): ResolvedIsoHardwareDrivers {
  const enabledPackIds: HardwareDriverPackId[] = [];
  if (cfg.includeIntelChipsetDrivers !== false) enabledPackIds.push('intel-chipset');
  if (cfg.includeAmdChipsetDrivers !== false) enabledPackIds.push('amd-chipset');
  if (cfg.includeNforceChipsetDrivers !== false) enabledPackIds.push('nforce-chipset');
  if (cfg.includeAmdGpuDrivers !== false) enabledPackIds.push('amd-gpu');
  if (cfg.includeIntelHdGpuDrivers !== false) enabledPackIds.push('intel-hd-gpu');
  if (cfg.includeIntelArcGpuDrivers !== false) enabledPackIds.push('intel-arc-gpu');

  const nvMode: NvidiaDriverMode = cfg.nvidiaDriverMode ?? 'nvidia-open-dkms';
  if (nvMode === 'nvidia-open-dkms') enabledPackIds.push('nvidia-open-dkms');
  else if (nvMode === 'nvidia-dkms') enabledPackIds.push('nvidia-dkms');
  else if (nvMode === 'nouveau') enabledPackIds.push('nvidia-nouveau');

  const selectedSpecs = enabledPackIds
    .map((id) => HARDWARE_DRIVER_PACKS.find((p) => p.id === id))
    .filter((p): p is HardwareDriverPackSpec => Boolean(p));

  const archPackages = Array.from(new Set(selectedSpecs.flatMap((s) => s.archPackages)));
  const kernelModules = Array.from(new Set(selectedSpecs.flatMap((s) => s.kernelModules)));
  const initramfsModules = Array.from(
    new Set(selectedSpecs.flatMap((s) => s.initramfsModules || []))
  );

  const modprobeLines = [
    '# /etc/modprobe.d/arctis-hardware-drivers.conf — ArctisOS Chipsatz- & GPU-Treiber-Optionen',
    '# Generiert für Intel/AMD/nForce Chipsätze sowie AMD, Intel HD, Intel Arc & NVIDIA nvdriver',
    '',
    ...selectedSpecs.flatMap((s) => (s.modprobeLines && s.modprobeLines.length ? [...s.modprobeLines, ''] : [])),
  ];

  // Safe modules-load.d: only load chipset/sensor/storage helpers automatically; GPUs load via PCI modalias
  const safeAutoloadModules = Array.from(
    new Set(
      selectedSpecs
        .filter((s) => s.category === 'chipset')
        .flatMap((s) => s.kernelModules)
    )
  );

  const modulesLoadLines = [
    '# /etc/modules-load.d/arctis-hardware-drivers.conf — Chipsatz- & Plattform-Kernelmodule',
    '# GPUs (amdgpu, radeon, i915, xe, nvidia, nouveau) werden automatisch per PCI-Hardware-ID geladen.',
    ...safeAutoloadModules,
  ];

  return {
    enabledPackIds,
    archPackages,
    kernelModules,
    initramfsModules,
    modprobeConf: `${modprobeLines.join('\n').trim()}\n`,
    modulesLoadConf: `${modulesLoadLines.join('\n')}\n`,
    hasNvidiaDkms: nvMode === 'nvidia-open-dkms' || nvMode === 'nvidia-dkms',
  };
}
