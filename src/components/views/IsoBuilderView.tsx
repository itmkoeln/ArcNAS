import React, { useEffect, useMemo, useState } from 'react';
import {
  Disc,
  Download,
  Copy,
  Check,
  ShieldCheck,
  Terminal,
  FileCode2,
  CheckCircle2,
  FolderTree,
  AlertTriangle,
  SlidersHorizontal,
  Package,
  WifiOff,
  RefreshCw,
  Sparkles,
  Cpu,
} from 'lucide-react';
import { FilesystemType, IsoBuilderConfig, NasState } from '../../types/nas';
import {
  generateArchIsoProjectFiles,
  IsoProjectFile,
  toTarEntries,
} from '../../utils/archIsoGenerators';
import {
  NvidiaDriverMode,
  resolveIsoHardwareDrivers,
} from '../../data/hardwareDriverCatalog';
import { buildUstarTarBlob, TarFileEntry } from '../../utils/tarBuilder';
import { MkinitcpioAutofixPanel } from './MkinitcpioAutofixPanel';
import { LiveHostPlatformPanel } from './LiveHostPlatformPanel';
import { AutocompleteSelect } from '../AutocompleteSelect';
import {
  getWorldKeymapOptions,
  getWorldLanguageOptions,
  getWorldTimezoneOptions,
} from '../../data/worldLocaleCatalog';
import { LiveConnectionMode } from '../../utils/liveHostClient';
import { sha256BlobStreaming } from '../../utils/sha256Stream';
import {
  IsoIntegritySigningPanel,
  LastTarHashInfo,
} from './IsoIntegritySigningPanel';
import { IsoLifecyclePanel } from './IsoLifecyclePanel';

interface IsoBuilderViewProps {
  state: NasState;
  onUpdateIsoConfig: (cfg: IsoBuilderConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
}

const CATEGORIES: IsoProjectFile['category'][] = [
  'Build-Tools',
  'Archiso Kern',
  'Boot & Secure Boot',
  'Installer & Systemd',
  'NAS Dienste (airootfs)',
];

export const IsoBuilderView: React.FC<IsoBuilderViewProps> = ({
  state,
  onUpdateIsoConfig,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
}) => {
  const iso = state.isoConfig;
  const projectFiles = useMemo(() => generateArchIsoProjectFiles(state), [state]);
  const languageOptions = useMemo(() => getWorldLanguageOptions(), []);
  const timezoneOptions = useMemo(() => getWorldTimezoneOptions(), []);
  const keymapOptions = useMemo(() => getWorldKeymapOptions(), []);
  const [selectedPath, setSelectedPath] = useState<string>(projectFiles[0]?.path ?? '');
  const [copied, setCopied] = useState(false);
  const [buildChecklistVerified, setBuildChecklistVerified] = useState(false);
  const [buildOs, setBuildOs] = useState<'windows' | 'linux'>('windows');
  const [webUiBundleSizeKb, setWebUiBundleSizeKb] = useState<number | null>(null);
  const [isPackagingTar, setIsPackagingTar] = useState(false);
  const [lastTarHash, setLastTarHash] = useState<LastTarHashInfo | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const hardwarePresets: Array<{
    id: string;
    title: string;
    subtitle: string;
    specs: string;
    patch: Partial<IsoBuilderConfig>;
  }> = useMemo(
    () => [
      {
        id: 'mini-pc-n100',
        title: 'Mini-PC & Home-NAS (N100 / Ryzen)',
        subtitle: 'Sparsam, wartungsfrei ohne ZFS-DKMS-Risiko, QuickSync/VA-API iGPU',
        specs: 'Btrfs · linux-lts · zstd · Intel/AMD iGPU · 2.5GbE',
        patch: {
          kernelFlavor: 'linux-lts',
          rootFsType: 'Btrfs',
          includeZfsRepo: false,
          squashfsCompression: 'zstd',
          includeSecureBootShim: true,
          includeAllNicDkms: true,
          includeAllHypervisorAgents: false,
          includeIntelChipsetDrivers: true,
          includeAmdChipsetDrivers: true,
          includeIntelHdGpuDrivers: true,
          includeAmdGpuDrivers: true,
          nvidiaDriverMode: 'none',
          offlineRepoEnabled: false,
          mkinitcpioAutoHeal: true,
          generateSha256: true,
          rescueFailbackAutodetect: true,
        },
      },
      {
        id: 'zfs-pro-server',
        title: 'Enterprise ZFS Pro-Server (ECC / HBA)',
        subtitle: 'Maximale Datenintegrität mit OpenZFS, [archzfs] & 10GbE-NIC-Treibern',
        specs: 'ZFS · linux-lts · [archzfs] · 10GbE · Failback',
        patch: {
          kernelFlavor: 'linux-lts',
          rootFsType: 'ZFS',
          includeZfsRepo: true,
          squashfsCompression: 'zstd',
          includeSecureBootShim: true,
          includeAllNicDkms: true,
          includeAllHypervisorAgents: false,
          includeIntelChipsetDrivers: true,
          includeAmdChipsetDrivers: true,
          includeIntelHdGpuDrivers: false,
          includeAmdGpuDrivers: false,
          nvidiaDriverMode: 'none',
          mkinitcpioAutoHeal: true,
          generateSha256: true,
          rescueFailbackAutodetect: true,
        },
      },
      {
        id: 'vm-hypervisor',
        title: 'VM / Proxmox / ESXi / Hyper-V Gast',
        subtitle: 'Schlankes Gast-Profil mit allen Hypervisor-Agenten, schnellem lz4-Boot',
        specs: 'Btrfs · linux-lts · lz4 · Gast-Agenten · schlank',
        patch: {
          kernelFlavor: 'linux-lts',
          rootFsType: 'Btrfs',
          includeZfsRepo: false,
          squashfsCompression: 'lz4',
          includeSecureBootShim: true,
          includeAllHypervisorAgents: true,
          includeAllNicDkms: false,
          includeIntelChipsetDrivers: false,
          includeAmdChipsetDrivers: false,
          includeIntelHdGpuDrivers: false,
          includeAmdGpuDrivers: false,
          includeIntelArcGpuDrivers: false,
          nvidiaDriverMode: 'none',
          offlineRepoEnabled: false,
          mkinitcpioAutoHeal: true,
          generateSha256: true,
        },
      },
      {
        id: 'airgap-rescue',
        title: 'Offline-Airgap & Notfall-Rescue USB',
        subtitle: 'Vollständiger Offline-Paket-Cache, ZFS+Btrfs Recovery & In-Place-Failback',
        specs: 'Btrfs + ZFS-Tools · Offline-Repo · Auto-Failback',
        patch: {
          kernelFlavor: 'linux-lts',
          rootFsType: 'Btrfs',
          includeZfsRepo: true,
          squashfsCompression: 'zstd',
          includeSecureBootShim: true,
          includeAllNicDkms: true,
          includeAllHypervisorAgents: true,
          offlineRepoEnabled: true,
          mkinitcpioAutoHeal: true,
          enableInPlaceUpgrade: true,
          rescueFailbackAutodetect: true,
          autoBootFailbackOnInplaceError: true,
          generateSha256: true,
        },
      },
    ],
    []
  );

  useEffect(() => {
    let active = true;
    const probeBundle = async () => {
      for (const endpoint of ['/arctisos-webui-bundle.bin', '/arctisos-dist.tar.gz']) {
        try {
          const res = await fetch(endpoint, { method: 'HEAD', cache: 'no-store' });
          if (!active || !res.ok) continue;
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('text/html')) continue;
          const len = Number(res.headers.get('content-length') || 0);
          if (len > 1000) {
            setWebUiBundleSizeKb(Math.round(len / 1024));
            return;
          }
        } catch {
          // Try next endpoint
        }
      }
    };
    probeBundle();
    return () => {
      active = false;
    };
  }, []);

  const selectedFile =
    projectFiles.find((f) => f.path === selectedPath) ?? projectFiles[0];

  const packageCount = useMemo(() => {
    const pkgFile = projectFiles.find((f) => f.path.endsWith('packages.x86_64'));
    if (!pkgFile) return 0;
    return pkgFile.content
      .split('\n')
      .filter((line) => line.trim() && !line.trim().startsWith('#')).length;
  }, [projectFiles]);

  const offlineRepoEnabled = iso.offlineRepoEnabled !== false;
  const k3sAirgapEnabled = offlineRepoEnabled && iso.includeK3sAirgap !== false && state.k3s.enabled;
  const resolvedHwDrivers = useMemo(() => resolveIsoHardwareDrivers(iso), [iso]);

  const estimatedSizeGb = useMemo(() => {
    let base = 1.15;
    if (iso.includeZfsRepo) base += 0.14;
    if (iso.includeAllHypervisorAgents) base += 0.08;
    if (iso.includeLiveWebGui) base += 0.12;
    if (resolvedHwDrivers.hasNvidiaDkms) base += 0.24;
    if (iso.includeIntelArcGpuDrivers !== false || iso.includeAmdGpuDrivers !== false) base += 0.12;
    if (iso.squashfsCompression === 'xz') base *= 0.88;
    if (iso.squashfsCompression === 'lz4') base *= 1.18;
    // Eingebettete .pkg.tar.zst Pakete & K3s Airgap-Tarballs sind bereits zstd-komprimiert
    if (offlineRepoEnabled) base += 1.65;
    if (k3sAirgapEnabled) base += 0.65;
    return base.toFixed(2);
  }, [iso, offlineRepoEnabled, k3sAirgapEnabled, resolvedHwDrivers.hasNvidiaDkms]);

  const isValidUstarTar = (bytes: Uint8Array): boolean => {
    if (bytes.length < 512) return false;
    // POSIX USTAR magic "ustar" at offset 257..261
    return (
      bytes[257] === 0x75 &&
      bytes[258] === 0x73 &&
      bytes[259] === 0x74 &&
      bytes[260] === 0x61 &&
      bytes[261] === 0x72
    );
  };

  const gzipBytesInBrowser = async (plain: Uint8Array): Promise<Uint8Array> => {
    if (typeof CompressionStream === 'undefined') return plain;
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    writer.write(plain.slice().buffer as unknown as BufferSource);
    writer.close();
    const compressedBuf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(compressedBuf);
  };

  const fetchWebUiDistBytes = async (): Promise<{
    bytes: Uint8Array;
    bundleVersion: string | null;
    bundleCodename: string | null;
  } | null> => {
    const bust = `?v=${encodeURIComponent(iso.isoVersion)}&t=${Date.now()}`;
    for (const endpoint of ['/arctisos-webui-bundle.bin', '/arctisos-dist.tar.gz']) {
      try {
        const res = await fetch(`${endpoint}${bust}`, { cache: 'no-store' });
        if (!res.ok) continue;
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('text/html')) continue;
        const bundleVersion = res.headers.get('x-arctis-bundle-version');
        const bundleCodename = res.headers.get('x-arctis-bundle-codename');
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        // Case 1: Raw GZIP archive (magic bytes 0x1f 0x8b)
        if (bytes.length > 1000 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
          setWebUiBundleSizeKb(Math.round(bytes.length / 1024));
          return { bytes, bundleVersion, bundleCodename };
        }
        // Case 2: Browser/proxy transparently gunzipped it into a plain USTAR tar -> re-gzip cleanly
        if (bytes.length > 1000 && isValidUstarTar(bytes)) {
          const recompressed = await gzipBytesInBrowser(bytes);
          setWebUiBundleSizeKb(Math.round(recompressed.length / 1024));
          return { bytes: recompressed, bundleVersion, bundleCodename };
        }
      } catch {
        // Try next candidate
      }
    }
    return null;
  };

  const handleDownloadTarBundle = async () => {
    setIsPackagingTar(true);
    try {
      const entries: TarFileEntry[] = toTarEntries(projectFiles);
      let webUiEmbedded = false;
      let embeddedKb = 0;
      let embeddedVersion: string | null = null;
      if (iso.includeLiveWebGui) {
        const fetched = await fetchWebUiDistBytes();
        if (fetched) {
          entries.push({
            path: `${iso.isoName}-archiso/airootfs/root/arctisos-dist.tar.gz`,
            content: fetched.bytes,
            mode: 0o644,
          });
          webUiEmbedded = true;
          embeddedKb = Math.round(fetched.bytes.length / 1024);
          embeddedVersion = fetched.bundleVersion;
        }
      }
      const blob = buildUstarTarBlob(entries);
      const filename = `${iso.isoName}-${iso.isoVersion}-archiso.tar`;
      let computedSha256 = '';
      if (iso.generateSha256 !== false) {
        try {
          computedSha256 = await sha256BlobStreaming(blob);
          setLastTarHash({
            filename,
            sha256: computedSha256,
            sizeBytes: blob.size,
            computedAt: new Date().toISOString(),
          });
        } catch {
          // Non-blocking fallback
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const shaHint = computedSha256 ? ` · SHA256: ${computedSha256.slice(0, 16)}…` : '';
      const versionMismatch =
        embeddedVersion && embeddedVersion !== 'unknown' && embeddedVersion !== iso.isoVersion;
      const versionHint = embeddedVersion && embeddedVersion !== 'unknown' ? ` · WebGUI v${embeddedVersion}` : '';
      onNotify(
        !webUiEmbedded
          ? `WARNUNG: Archiso-Paket "${filename}" ohne WebGUI-Bundle geladen${shaHint} — bitte arctisos-dist.tar.gz separat laden.`
          : versionMismatch
          ? `WARNUNG: WebGUI-Bundle v${embeddedVersion} weicht von ISO-Version v${iso.isoVersion} ab! Bitte Build aktualisieren.`
          : `Archiso-Paket "${filename}" (${entries.length} Dateien inkl. React WebGUI${versionHint} · ${embeddedKb} KB${shaHint}) heruntergeladen.`
      );
    } finally {
      setIsPackagingTar(false);
    }
  };

  const handleDownloadWebUiBundleOnly = async () => {
    const fetched = await fetchWebUiDistBytes();
    if (!fetched) {
      onNotify(
        'Fehler beim Laden von arctisos-dist.tar.gz — bitte Seite neu laden und erneut versuchen.'
      );
      return;
    }
    const blob = new Blob([fetched.bytes.slice().buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arctisos-dist.tar.gz';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    const verLabel =
      fetched.bundleVersion && fetched.bundleVersion !== 'unknown'
        ? ` (v${fetched.bundleVersion}${fetched.bundleCodename ? ` ${fetched.bundleCodename}` : ''})`
        : '';
    onNotify(
      `React WebGUI Bundle "arctisos-dist.tar.gz"${verLabel} · ${Math.round(fetched.bytes.length / 1024)} KB erfolgreich heruntergeladen.`
    );
  };

  const handleDownloadSingleFile = (file: IsoProjectFile) => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const shortName = file.path.split('/').pop() || 'file.txt';
    const a = document.createElement('a');
    a.href = url;
    a.download = shortName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Datei "${shortName}" heruntergeladen.`);
  };

  const liveValidationChecks = useMemo(() => {
    const validIsoName = /^[a-z0-9][a-z0-9._-]{1,40}$/i.test((iso.isoName || '').trim());
    const validVersion = /^[0-9][0-9A-Za-z._-]{0,24}$/.test((iso.isoVersion || '').trim());
    const zfsKernelSafe =
      iso.rootFsType !== 'ZFS' || (iso.kernelFlavor === 'linux-lts' && iso.includeZfsRepo);
    const validDisk = /^\/dev\/[a-zA-Z0-9._/-]+$/.test((iso.targetInstallDisk || '').trim());
    const validLocale =
      Boolean((iso.timezone || '').includes('/')) &&
      Boolean((iso.keymap || '').trim()) &&
      Boolean((iso.locale || 'de_DE.UTF-8').trim());
    const hasBuildScripts =
      projectFiles.some((f) => f.path.endsWith('build-iso.sh')) &&
      projectFiles.some((f) => f.path.endsWith('build-iso.ps1'));
    const profilePlausible = projectFiles.length >= 15 && packageCount >= 25 && hasBuildScripts;
    const bootHardened = iso.includeSecureBootShim && iso.mkinitcpioAutoHeal !== false;
    const integrityReady = iso.generateSha256 !== false && iso.rescueFailbackAutodetect !== false;
    const bundleReady = webUiBundleSizeKb !== null && webUiBundleSizeKb > 100;

    return [
      {
        id: 'iso-naming',
        label: 'ISO-Dateiname & Versionskennung',
        status: validIsoName && validVersion ? ('ok' as const) : ('error' as const),
        detail:
          validIsoName && validVersion
            ? `${iso.isoName}-${iso.isoVersion}-x86_64.iso`
            : 'Ungültige Zeichen im ISO-Namen oder fehlende Version',
        fixLabel: !validIsoName || !validVersion ? 'Namen bereinigen' : undefined,
        onFix: () => {
          onUpdateIsoConfig({
            ...iso,
            isoName: (iso.isoName || 'arctisos-nas').toLowerCase().replace(/[^a-z0-9._-]+/g, '-') || 'arctisos-nas',
            isoVersion: (iso.isoVersion || '2026.12').replace(/[^0-9A-Za-z._-]+/g, '') || '2026.12',
          });
          onNotify('ISO-Name und Version auf POSIX-konformes Format bereinigt.');
        },
      },
      {
        id: 'kernel-fs',
        label: 'Kernel-ABI & Dateisystem-Kompatibilität',
        status: zfsKernelSafe ? ('ok' as const) : ('warn' as const),
        detail: zfsKernelSafe
          ? `${iso.rootFsType} mit ${iso.kernelFlavor} stabil abgestimmt`
          : `ZFS mit ${iso.kernelFlavor} birgt DKMS-ABI-Risiko — linux-lts + [archzfs] empfohlen`,
        fixLabel: !zfsKernelSafe ? 'Auf linux-lts fixieren' : undefined,
        onFix: () => {
          onUpdateIsoConfig({ ...iso, kernelFlavor: 'linux-lts', includeZfsRepo: true });
          onNotify('Kernel auf linux-lts und [archzfs]-Repository umgestellt.');
        },
      },
      {
        id: 'target-disk',
        label: 'Ziel-Laufwerk für Bare-Metal-Installer',
        status: validDisk ? ('ok' as const) : ('error' as const),
        detail: validDisk ? iso.targetInstallDisk : 'Kein gültiger /dev/-Gerätepfad gesetzt',
        fixLabel: !validDisk ? '/dev/nvme0n1 setzen' : undefined,
        onFix: () => {
          onUpdateIsoConfig({ ...iso, targetInstallDisk: '/dev/nvme0n1' });
          onNotify('Ziel-Laufwerk auf /dev/nvme0n1 gesetzt.');
        },
      },
      {
        id: 'locale-tz',
        label: 'Sprache, Tastaturlayout & Zeitzone',
        status: validLocale ? ('ok' as const) : ('warn' as const),
        detail: validLocale
          ? `${iso.locale || 'de_DE.UTF-8'} · ${iso.keymap} · ${iso.timezone}`
          : 'Unvollständige Regionsdaten',
        fixLabel: !validLocale ? 'DE-Standard setzen' : undefined,
        onFix: () => {
          onUpdateIsoConfig({
            ...iso,
            locale: 'de_DE.UTF-8',
            keymap: 'de-latin1',
            timezone: 'Europe/Berlin',
          });
          onNotify('Sprache, Keymap und Zeitzone auf Deutsch (Europe/Berlin) gesetzt.');
        },
      },
      {
        id: 'webui-bundle',
        label: 'Eingebettetes React WebGUI-Bundle',
        status: bundleReady ? ('ok' as const) : ('warn' as const),
        detail: bundleReady
          ? `arctisos-dist.tar.gz bereit (${(webUiBundleSizeKb / 1024).toFixed(2)} MB)`
          : 'WebGUI-Bundle wird geladen oder steht noch aus',
      },
      {
        id: 'boot-heal',
        label: 'Secure Boot & mkinitcpio Auto-Heal',
        status: bootHardened ? ('ok' as const) : ('warn' as const),
        detail: bootHardened
          ? 'UEFI Secure Boot Shim & Initramfs-Selbstheilung aktiv'
          : 'Secure Boot Shim oder mkinitcpio Auto-Heal deaktiviert',
        fixLabel: !bootHardened ? 'Aktivieren' : undefined,
        onFix: () => {
          onUpdateIsoConfig({ ...iso, includeSecureBootShim: true, mkinitcpioAutoHeal: true });
          onNotify('Secure Boot Shim und mkinitcpio Auto-Heal aktiviert.');
        },
      },
      {
        id: 'profile-integrity',
        label: 'Archiso-Bauplan & Build-Skripte',
        status: profilePlausible ? ('ok' as const) : ('error' as const),
        detail: `${projectFiles.length} Dateien · ${packageCount} Pakete · build-iso.sh & .ps1`,
      },
      {
        id: 'sha-failback',
        label: 'SHA-256 Prüfsumme & Notfall-Failback',
        status: integrityReady ? ('ok' as const) : ('warn' as const),
        detail: integrityReady
          ? 'SHA-256 Signaturdatei & Rescue-Failback-Erkennung aktiv'
          : 'SHA-256 oder Failback-Erkennung deaktiviert',
        fixLabel: !integrityReady ? 'Aktivieren' : undefined,
        onFix: () => {
          onUpdateIsoConfig({ ...iso, generateSha256: true, rescueFailbackAutodetect: true });
          onNotify('SHA-256 Integritätsprüfung und Failback-Autodetect aktiviert.');
        },
      },
    ];
  }, [iso, projectFiles, packageCount, webUiBundleSizeKb, onUpdateIsoConfig, onNotify]);

  const validationPassedCount = liveValidationChecks.filter((c) => c.status === 'ok').length;
  const validationErrorCount = liveValidationChecks.filter((c) => c.status === 'error').length;

  const handleApplyHardwarePreset = (preset: (typeof hardwarePresets)[number]) => {
    setActivePresetId(preset.id);
    onUpdateIsoConfig({ ...iso, ...preset.patch });
    onNotify(`Hardware-Preset „${preset.title}“ auf das Archiso-Profil angewendet.`);
  };

  const handleVerifyPreflight = () => {
    setBuildChecklistVerified(true);
    onNotify(
      validationErrorCount > 0
        ? `Archiso Live-Prüfung: ${validationErrorCount} Blocker vor dem TAR-Export bitte beheben.`
        : `Archiso Pre-Flight bestanden (${validationPassedCount}/${liveValidationChecks.length}): ${packageCount} Pakete, ${projectFiles.length} Dateien & ${iso.rootFsType}-Installer bereit.`
    );
  };

  const windowsCmd = `tar -xf ${iso.isoName}-${iso.isoVersion}-archiso.tar; cd ${iso.isoName}-archiso; powershell -ExecutionPolicy Bypass -File .\\build-iso.ps1`;
  const linuxCmd = `tar -xf ${iso.isoName}-${iso.isoVersion}-archiso.tar && cd ${iso.isoName}-archiso && chmod +x build-iso.sh && ./build-iso.sh`;
  const activeBuildCmd = buildOs === 'windows' ? windowsCmd : linuxCmd;

  return (
    <div className="space-y-6">
      <IsoLifecyclePanel
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {/* Top Action Header */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-white/[0.09]">
          <div>
            <div className="flex items-center gap-2">
              <Disc className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                ArctisOS Custom Arch Linux Install ISO Builder (Archiso)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
              Erzeugt das vollständige <span className="font-mono">archiso</span>-Profil inklusive Ihrer aktuellen SMB3-, NFS-, PXE-SecureBoot-, WireGuard-, Snapshot- und AD/LDAP/RADIUS-Konfigurationen, Bare-Metal-Installer sowie einem Docker/Arch-Build-Skript für die bootfähige{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {iso.isoName}-{iso.isoVersion}-x86_64.iso
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleVerifyPreflight}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Profil validieren
            </button>
            <button
              type="button"
              onClick={handleDownloadWebUiBundleOnly}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 rounded-lg whitespace-nowrap shrink-0"
            >
              <Package className="w-3.5 h-3.5" />
              React WebGUI laden (arctisos-dist.tar.gz
              {webUiBundleSizeKb ? ` · ${(webUiBundleSizeKb / 1024).toFixed(2)} MB` : ''})
            </button>
            <button
              type="button"
              disabled={isPackagingTar}
              onClick={handleDownloadTarBundle}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {isPackagingTar
                ? 'Packe ISO + WebGUI...'
                : 'Komplettes Archiso-Paket (.tar inkl. WebGUI) laden'}
            </button>
          </div>
        </div>

        {/* Explicit WebGUI Bundle Embedding Status Banner */}
        <div className="mt-4 px-4 py-3 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                webUiBundleSizeKb
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-500'
              }`}
            />
            <span>
              <strong className="font-semibold">Fertiges React WebGUI-Bundle:</strong>{' '}
              {webUiBundleSizeKb ? (
                <>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    airootfs/root/arctisos-dist.tar.gz ({(webUiBundleSizeKb / 1024).toFixed(2)} MB)
                  </span>{' '}
                  wird automatisch ins <span className="font-mono">.tar</span>-Paket eingebettet und kann zusätzlich über den Button oben direkt geladen werden.
                </>
              ) : (
                <span>Prüfe fertiges React WebGUI-Bundle…</span>
              )}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Roh-Download: /arctisos-webui-bundle.bin · kein Content-Encoding-Bug
          </span>
        </div>

        {/* ZFS Kernel ABI / DKMS Compatibility Notice */}
        {iso.rootFsType === 'ZFS' && (
          <div className="mt-4 p-4 rounded-xl border border-amber-300/80 dark:border-amber-500/35 bg-amber-50/70 dark:bg-amber-500/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-amber-950 dark:text-amber-100">
                <span className="font-semibold">
                  OpenZFS &amp; [archzfs] Hinweis ({iso.kernelFlavor}):
                </span>{' '}
                Das ISO nutzt jetzt das aktuelle{' '}
                <span className="font-mono">github.com/archzfs/archzfs</span>-Repository (OpenZFS
                2.4 für Linux <span className="font-mono">6.18-lts</span>) statt der veralteten{' '}
                <span className="font-mono">archzfs.com</span>-Domain, und initialisiert den{' '}
                <span className="font-mono">archlinux-keyring</span> automatisch vor{' '}
                <span className="font-mono">pacstrap</span>. Wenn du komplett ohne externes
                DKMS-Modul installieren möchtest, wähle direkt{' '}
                <span className="font-mono font-semibold">Btrfs</span> (im Mainline-Kernel
                integriert, Subvolumes + Snapshots + zstd).
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {iso.kernelFlavor !== 'linux-lts' && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateIsoConfig({ ...iso, kernelFlavor: 'linux-lts' });
                    onNotify('ISO-Kernel auf linux-lts umgestellt.');
                  }}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-amber-600/50 text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 whitespace-nowrap"
                >
                  Kernel: linux-lts
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onUpdateIsoConfig({
                    ...iso,
                    rootFsType: 'Btrfs',
                    kernelFlavor: 'linux-lts',
                    includeZfsRepo: false,
                  });
                  onNotify('Root-Dateisystem auf natives Btrfs (linux-lts, ohne zfs-dkms) umgestellt.');
                }}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white whitespace-nowrap"
              >
                Auf Btrfs umstellen (Empfohlen)
              </button>
            </div>
          </div>
        )}

        {/* v2.93.0 Hardware-Presets & Live-Konfigurationsprüfung vor dem TAR-Export */}
        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-white/[0.08] space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>Fertige Hardware-Presets (1-Klick Bauplan)</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Wähle ein geprüftes Zielprofil — Kernel, Dateisystem, Treiber, Secure Boot und Failback werden sofort konsistent abgestimmt.
                </p>
              </div>
              {activePresetId && (
                <span className="text-[11px] font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                  Aktives Preset: {hardwarePresets.find((p) => p.id === activePresetId)?.title}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {hardwarePresets.map((preset) => {
                const selected = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyHardwarePreset(preset)}
                    className={`text-left p-3.5 rounded-lg border transition-colors ${
                      selected
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0077e6]/[0.06] dark:bg-[#4CC2FF]/[0.08]'
                        : 'border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] hover:border-slate-300 dark:hover:border-white/[0.2]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                      {preset.title}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      {preset.subtitle}
                    </p>
                    <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.07] text-[10.5px] font-mono text-slate-600 dark:text-slate-300">
                      {preset.specs}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 8-Punkte Live-Konfigurationsprüfung */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-[#050505] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-white/[0.07]">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    validationErrorCount > 0
                      ? 'text-rose-500'
                      : validationPassedCount === liveValidationChecks.length
                      ? 'text-emerald-500'
                      : 'text-amber-500'
                  }`}
                />
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Live-Konfigurationsprüfung vor dem TAR-Export
                </span>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {validationPassedCount}/{liveValidationChecks.length} OK
                {validationErrorCount > 0
                  ? ` · ${validationErrorCount} Blocker`
                  : ' · Bereit für TAR-Export'}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {liveValidationChecks.map((chk) => (
                <div
                  key={chk.id}
                  className="flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200/80 dark:border-white/[0.07] text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[10.5px] font-semibold shrink-0 ${
                          chk.status === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : chk.status === 'warn'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {chk.status === 'ok' ? 'OK' : chk.status === 'warn' ? 'HINWEIS' : 'BLOCKER'}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {chk.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">
                      {chk.detail}
                    </div>
                  </div>
                  {chk.fixLabel && chk.onFix && (
                    <button
                      type="button"
                      onClick={chk.onFix}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/35 dark:border-[#4CC2FF]/35 hover:bg-[#0077e6]/10 whitespace-nowrap shrink-0"
                    >
                      {chk.fixLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ISO Summary Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Ausgabe-Image</div>
            <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
              {iso.isoName}-{iso.isoVersion}-x86_64.iso
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Enthaltene Pakete &amp; Dateien</div>
            <div className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {packageCount} Pakete · {projectFiles.length + (iso.includeLiveWebGui && webUiBundleSizeKb ? 1 : 0)} Dateien
              {iso.includeLiveWebGui && webUiBundleSizeKb ? ' (+ React WebGUI)' : ''}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Geschätzte ISO-Größe</div>
            <div className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
              ~{estimatedSizeGb} GB ({iso.squashfsCompression.toUpperCase()} SquashFS)
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Installations-Modus</div>
            <div className="mt-0.5 font-mono text-emerald-700 dark:text-emerald-400 font-medium">
              {offlineRepoEnabled
                ? k3sAirgapEnabled
                  ? '100% Offline-ISO (Pacman + K3s Airgap)'
                  : '100% Offline-ISO (Lokales Pacman-Repo)'
                : iso.includeSecureBootShim
                ? 'Online-ISO · UEFI Secure Boot + BIOS'
                : 'Online-ISO · UEFI + Legacy BIOS'}
            </div>
          </div>
        </div>

        {buildChecklistVerified && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-emerald-700 dark:text-emerald-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {iso.rootFsType === 'ZFS' && iso.kernelFlavor !== 'linux-lts'
                ? `Kernel ${iso.kernelFlavor} (Btrfs-Fallback aktiv, linux-lts für ZFS empfohlen)`
                : `Kernel ${iso.kernelFlavor} + ${iso.rootFsType} kompatibel`}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {offlineRepoEnabled
                ? `Offline-Repo (/var/cache/arctis-repo${k3sAirgapEnabled ? ' + K3s Airgap' : ''}) eingebettet`
                : 'Online-Mirrors (HTTPS) + Pacman-Keyring geprüft'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              OpenSSH Drop-In validiert &amp; Dual-Boot (UEFI + BIOS) geprüft
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Interaktiver Server-Setup Assistent (Deutsch / Europe/Berlin) aktiv
            </span>
          </div>
        )}
      </section>

      {/* Live Host /etc/mkinitcpio.conf Inspector & mkinitcpio -P (Live) or ISO Autofix (Preview) */}
      {connectionMode === 'live-host' ? (
        <LiveHostPlatformPanel
          mode="mkinitcpio"
          connectionMode={connectionMode}
          authToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      ) : (
        <MkinitcpioAutofixPanel
          iso={iso}
          projectFiles={projectFiles}
          buildOs={buildOs}
          onUpdateIsoConfig={onUpdateIsoConfig}
          onNotify={onNotify}
        />
      )}

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 pb-3 border-b border-slate-100 dark:border-white/[0.09]">
            ISO-Parameter, Kernel &amp; Installer-Vorgaben
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">ISO Name</label>
              <input
                type="text"
                value={iso.isoName}
                onChange={(e) =>
                  onUpdateIsoConfig({
                    ...iso,
                    isoName: e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''),
                  })
                }
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">Volume Label (max 16)</label>
              <input
                type="text"
                maxLength={16}
                value={iso.isoLabel}
                onChange={(e) =>
                  onUpdateIsoConfig({
                    ...iso,
                    isoLabel: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
                  })
                }
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">Release Version</label>
              <input
                type="text"
                value={iso.isoVersion}
                onChange={(e) => onUpdateIsoConfig({ ...iso, isoVersion: e.target.value })}
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">Arch Linux Kernel</label>
              <select
                value={iso.kernelFlavor}
                onChange={(e) =>
                  onUpdateIsoConfig({
                    ...iso,
                    kernelFlavor: e.target.value as IsoBuilderConfig['kernelFlavor'],
                  })
                }
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="linux-lts">linux-lts (Empfohlen für ZFS)</option>
                <option value="linux">linux (Mainline Rolling)</option>
                <option value="linux-zen">linux-zen (Low Latency)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                Ziel Root-Dateisystem
              </label>
              <select
                value={iso.rootFsType}
                onChange={(e) =>
                  onUpdateIsoConfig({
                    ...iso,
                    rootFsType: e.target.value as FilesystemType,
                  })
                }
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="ZFS">ZFS-on-Root (zroot + zstd)</option>
                <option value="Btrfs">Btrfs-on-Root (Subvolumes + Snapper)</option>
                <option value="XFS">XFS-on-Root (Reflink + CRC)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                Ziel-Laufwerk Vorschlag
              </label>
              <select
                value={iso.targetInstallDisk || 'auto'}
                onChange={(e) => onUpdateIsoConfig({ ...iso, targetInstallDisk: e.target.value })}
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="auto">auto (Kleinstes verbundenes Laufwerk automatisch vorschlagen)</option>
                {[...state.disks]
                  .sort((a, b) => a.capacityGb - b.capacityGb)
                  .map((d) => (
                    <option key={d.id} value={d.devicePath}>
                      {d.devicePath} ({d.capacityGb} GB · {d.model})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                SquashFS Kompression
              </label>
              <select
                value={iso.squashfsCompression}
                onChange={(e) =>
                  onUpdateIsoConfig({
                    ...iso,
                    squashfsCompression: e.target.value as IsoBuilderConfig['squashfsCompression'],
                  })
                }
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="zstd">ZSTD Level 15 (Ausgewogen)</option>
                <option value="xz">XZ (Kleinste ISO-Datei)</option>
                <option value="lz4">LZ4 (Schnellster Boot)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                Systemsprache / Locale ({languageOptions.length} Sprachen)
              </label>
              <AutocompleteSelect
                value={iso.locale || 'de_DE.UTF-8'}
                onChange={(nextLocale) => onUpdateIsoConfig({ ...iso, locale: nextLocale })}
                options={languageOptions}
                placeholder="Sprache suchen (z. B. Deutsch, English, Français)..."
                ariaLabel="ISO Systemsprache"
              />
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                Eingabeschema / Tastaturlayout ({keymapOptions.length} Layouts)
              </label>
              <AutocompleteSelect
                value={iso.keymap}
                onChange={(nextKeymap) => onUpdateIsoConfig({ ...iso, keymap: nextKeymap })}
                options={keymapOptions}
                placeholder="QWERTZ, QWERTY, AZERTY, Dvorak, Colemak..."
                ariaLabel="ISO Tastaturlayout"
                allowCustomValue
              />
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                Zeitzone weltweit ({timezoneOptions.length} IANA-Zonen)
              </label>
              <AutocompleteSelect
                value={iso.timezone}
                onChange={(nextTz) => onUpdateIsoConfig({ ...iso, timezone: nextTz })}
                options={timezoneOptions}
                placeholder="Stadt, Land oder UTC-Offset suchen..."
                ariaLabel="ISO Zeitzone"
              />
            </div>
          </div>

          <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="font-semibold text-slate-900 dark:text-slate-100">Schnell-Installer in der ISO-Konsole:</strong>{' '}
              Passwort-, Zeitzonen- &amp; Tastaturabfragen werden in der Konsole übersprungen — Root-Standardpasswort ist{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-white">arctisnas</span>.
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400">
              {iso.locale || 'de_DE.UTF-8'} · {iso.timezone} · {iso.keymap}
            </span>
          </div>

          <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={iso.includeSecureBootShim}
                onChange={(e) =>
                  onUpdateIsoConfig({ ...iso, includeSecureBootShim: e.target.checked })
                }
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>UEFI Secure Boot Unterstützung (systemd-boot + sbsign + MOK-Skript)</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={iso.includeZfsRepo}
                onChange={(e) => onUpdateIsoConfig({ ...iso, includeZfsRepo: e.target.checked })}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>OpenZFS [archzfs] Repo &amp; zfs-dkms direkt ins ISO integrieren</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={iso.includeAllHypervisorAgents}
                onChange={(e) =>
                  onUpdateIsoConfig({ ...iso, includeAllHypervisorAgents: e.target.checked })
                }
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>Alle Hypervisor-Clients (ESXi 7+, Hyper-V, KVM/Proxmox)</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={iso.includeLiveWebGui}
                onChange={(e) =>
                  onUpdateIsoConfig({ ...iso, includeLiveWebGui: e.target.checked })
                }
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>ArctisOS WebGUI Autostart im Live-ISO (Port 3000)</span>
            </label>
            <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 text-[11px] text-emerald-900 dark:text-emerald-200">
              <strong>Sichere Laufwerksauswahl aktiv:</strong> Das Setup erkennt automatisch das kleinste angeschlossene interne Laufwerk (unter Ausschluss des USB-/ISO-Bootmediums) als Vorschlag und erfordert vor dem Löschen immer eine explizite Bestätigung. Ein Boot-Eintrag ohne Rückfrage ist dauerhaft entfernt.
            </div>
          </div>

          {/* Chipsatz- & GPU-Treiber-Integration (Intel, AMD, nForce, Radeon, Intel HD/Arc, NVIDIA nvdriver) */}
          <div className="mt-2 p-4 rounded-xl border border-slate-200 dark:border-white/[0.11] bg-slate-50/70 dark:bg-[#050505] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Chipsatz- &amp; GPU-Treiber im ISO &amp; Zielsystem
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {resolvedHwDrivers.archPackages.length} Pakete · {resolvedHwDrivers.kernelModules.length} Kernel-Module
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={iso.includeIntelChipsetDrivers !== false}
                  onChange={(e) =>
                    onUpdateIsoConfig({ ...iso, includeIntelChipsetDrivers: e.target.checked })
                  }
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">Intel Chipsätze</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    intel-ucode, thermald, MEI, SMBus, PCH-NICs
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={iso.includeAmdChipsetDrivers !== false}
                  onChange={(e) =>
                    onUpdateIsoConfig({ ...iso, includeAmdChipsetDrivers: e.target.checked })
                  }
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">AMD Chipsätze</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    amd-ucode, FCH, SP5100, k10temp, CCP, PMC
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={iso.includeNforceChipsetDrivers !== false}
                  onChange={(e) =>
                    onUpdateIsoConfig({ ...iso, includeNforceChipsetDrivers: e.target.checked })
                  }
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">NVIDIA nForce Chipsätze</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    sata_nv (initramfs), pata_amd, forcedeth LAN
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={iso.includeAmdGpuDrivers !== false}
                  onChange={(e) =>
                    onUpdateIsoConfig({ ...iso, includeAmdGpuDrivers: e.target.checked })
                  }
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">AMD Grafikkarten</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    amdgpu, radeon, Mesa, Vulkan &amp; radeontop
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={iso.includeIntelHdGpuDrivers !== false}
                  onChange={(e) =>
                    onUpdateIsoConfig({ ...iso, includeIntelHdGpuDrivers: e.target.checked })
                  }
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">Intel HD Graphics</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    i915, libva-intel-driver, intel-media-driver
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={iso.includeIntelArcGpuDrivers !== false}
                  onChange={(e) =>
                    onUpdateIsoConfig({ ...iso, includeIntelArcGpuDrivers: e.target.checked })
                  }
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">Intel Arc Graphics</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    xe + i915 GuC/HuC, vpl-gpu-rt, OpenCL &amp; AV1
                  </span>
                </span>
              </label>
            </div>
            <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <label className="text-slate-600 dark:text-slate-300 font-medium">
                NVIDIA <span className="font-mono">nvdriver</span> Modus (DKMS / Open / Nouveau):
              </label>
              <select
                value={iso.nvidiaDriverMode ?? 'nvidia-open-dkms'}
                onChange={(e) =>
                  onUpdateIsoConfig({
                    ...iso,
                    nvidiaDriverMode: e.target.value as NvidiaDriverMode,
                  })
                }
                className="sm:w-80 px-3 py-1.5 font-mono text-xs bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="nvidia-open-dkms">nvidia-open-dkms (RTX 20xx–50xx · Empfohlen)</option>
                <option value="nvidia-dkms">nvidia-dkms (Proprietärer nvdriver · GTX/RTX)</option>
                <option value="nouveau">nouveau (Open-Source Legacy · ohne DKMS)</option>
                <option value="none">Deaktiviert (z. B. reines VFIO-Passthrough)</option>
              </select>
            </div>
          </div>

          {/* Offline-ISO & K3s Airgap Package Bundling Panel */}
          <div className="mt-2 p-4 rounded-xl border border-slate-200 dark:border-white/[0.11] bg-slate-50/70 dark:bg-[#050505] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Offline-ISO: Arch-Pakete direkt in die ISO einbetten
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {offlineRepoEnabled
                  ? `+${k3sAirgapEnabled ? '~2.3' : '~1.65'} GB im fertigen ISO-Image`
                  : 'Online-Download bei Installation'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Lädt beim Ausführen von <span className="font-mono">build-iso.sh</span> /{' '}
              <span className="font-mono">build-iso.ps1</span> automatisch alle{' '}
              <span className="font-mono">pacstrap</span>-Zielpakete inkl. Abhängigkeiten in ein lokales Repository (
              <span className="font-mono">/var/cache/arctis-repo</span> via <span className="font-mono">repo-add</span>).{' '}
              Die Installation auf dem NAS läuft dadurch <strong className="text-slate-800 dark:text-slate-200">100 % offline</strong>, schneller und ohne Mirror-/Keyring-Ausfälle. Spätere Updates laufen wie gewohnt online per 1-Klick-Update.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={offlineRepoEnabled}
                  onChange={(e) => {
                    onUpdateIsoConfig({
                      ...iso,
                      offlineRepoEnabled: e.target.checked,
                    });
                    onNotify(
                      e.target.checked
                        ? 'Offline-ISO aktiviert: build-offline-repo.sh bettet alle Arch-Installationspakete direkt in die ISO ein.'
                        : 'Offline-ISO deaktiviert: Kompakte Online-ISO (pacstrap lädt Pakete während der Installation).'
                    );
                  }}
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    Lokales Pacman-Repository einbetten
                  </strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Kernel, Firmware, Samba, NFS, Docker, Node.js, Btrfs/XFS{iso.includeZfsRepo ? '/ZFS' : ''} (~+1,65 GB)
                  </span>
                </span>
              </label>
              <label
                className={`flex items-start gap-2.5 ${
                  offlineRepoEnabled && state.k3s.enabled
                    ? 'cursor-pointer'
                    : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!offlineRepoEnabled || !state.k3s.enabled}
                  checked={k3sAirgapEnabled}
                  onChange={(e) => {
                    onUpdateIsoConfig({
                      ...iso,
                      includeK3sAirgap: e.target.checked,
                    });
                    onNotify(
                      e.target.checked
                        ? 'K3s Airgap-Bundle aktiviert (Binary + Container-Images werden ins ISO eingebettet).'
                        : 'K3s Airgap-Bundle deaktiviert (K3s lädt beim 1. Boot online).'
                    );
                  }}
                  className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    K3s Airgap-Bundle mitliefern
                  </strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    k3s-Binary + Container-Images (<span className="font-mono">.tar.zst</span>) für Offline-First-Boot (~+0,65 GB)
                  </span>
                </span>
              </label>
            </div>
          </div>

          {/* First-Run Assistant & ISO In-Place Upgrade Panel */}
          {(() => {
            const autoFirstRun = iso.autoLaunchFirstRun !== false;
            const inPlaceEnabled = iso.enableInPlaceUpgrade !== false;
            const verMatch = String(iso.isoVersion || '2.71.3')
              .trim()
              .replace(/^v/i, '')
              .match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
            const maj = verMatch ? Number(verMatch[1]) : 2;
            const min = verMatch ? Number(verMatch[2]) : 71;
            const isoBase = `${maj}.${min}`;
            const prevBase = `${maj}.${Math.max(0, min - 1)}`;
            const nextBase = `${maj}.${min + 1}`;
            return (
              <div className="mt-2 p-4 rounded-xl border border-slate-200 dark:border-white/[0.11] bg-slate-50/70 dark:bg-[#050505] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Erstinstallation (First-Run Assistant) &amp; ISO In-Place-Update
                    </span>
                  </div>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/25 dark:border-[#4CC2FF]/25">
                    ISO Base v{isoBase} (≥ Bestands-Base)
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Bei einer <strong className="text-slate-800 dark:text-slate-200">Erstinstallation</strong> wird automatisch ein Erststart-Marker gesetzt, sodass der 5-Schritt WebUI First-Run Assistant sofort startet. Erkennt das ISO eine bestehende ArctisOS-Installation, bietet es ein <strong className="text-slate-800 dark:text-slate-200">In-Place-Upgrade</strong> an (inkl. Pre-Upgrade Rollback-Snapshot) — strikt gesperrt gegen Downgrades auf ältere Basisversionen.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoFirstRun}
                      onChange={(e) => {
                        onUpdateIsoConfig({ ...iso, autoLaunchFirstRun: e.target.checked });
                        onNotify(
                          e.target.checked
                            ? 'First-Run Assistant startet nach jeder Erstinstallation automatisch beim 1. WebUI-Aufruf.'
                            : 'Automatischer First-Run-Start bei Erstinstallation deaktiviert.'
                        );
                      }}
                      className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>
                      <strong className="font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                        First-Run Assistant bei Erstinstallation starten
                      </strong>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Schreibt <span className="font-mono">/etc/arctis-release</span> &amp; Erststart-Marker für Sprache, Admin-Passwort, Netzwerk &amp; Pool-Setup.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inPlaceEnabled}
                      onChange={(e) => {
                        onUpdateIsoConfig({ ...iso, enableInPlaceUpgrade: e.target.checked });
                        onNotify(
                          e.target.checked
                            ? 'ISO In-Place-Update aktiviert: Bestehende Installationen werden erkannt und können sicher überführt werden.'
                            : 'ISO In-Place-Update deaktiviert: Installer führt ausschließlich saubere Neuinstallationen aus.'
                        );
                      }}
                      className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>
                      <strong className="font-medium text-slate-900 dark:text-slate-100">
                        ISO In-Place-Update-fähig machen
                      </strong>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Fragt bei Bestands-Erkennung: „Möchtest du die Installation in die neue Version überführen?“ (Daten-Pools &amp; Konfig bleiben erhalten).
                      </span>
                    </span>
                  </label>
                </div>
                {inPlaceEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] font-mono">
                    <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300">
                      Base {prevBase}.x → {isoBase}: Zulässig (Upgrade)
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300">
                      Base {isoBase}.x → {isoBase}: Zulässig (Selbe Base)
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-800 dark:text-rose-300">
                      Base {nextBase}.x → {isoBase}: Gesperrt (Downgrade)
                    </div>
                  </div>
                )}

                {/* Rescue-ISO-Builder: Failback Boot-Environment Auto-Detect & Auto-Boot bei Fehler */}
                {(() => {
                  const fbAutodetect = iso.rescueFailbackAutodetect !== false;
                  const fbAutoOnErr = iso.autoBootFailbackOnInplaceError !== false;
                  const fbCountdown = Math.max(
                    3,
                    Math.min(60, Math.round(Number(iso.rescueFailbackCountdownSec ?? 10) || 10))
                  );
                  const fbMethod = iso.rescueFailbackBootMethod || 'auto';
                  return (
                    <div className="pt-3 mt-1 border-t border-slate-200/80 dark:border-white/[0.08] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Rescue-ISO Failback-Boot-Environment (Auto-Detect &amp; Fehler-Autoboot)
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {fbAutodetect && fbAutoOnErr
                            ? `Auto-Detect + Auto-Boot (${fbCountdown}s · ${fbMethod})`
                            : fbAutodetect
                            ? 'Auto-Detect Vorschlag aktiv'
                            : 'Nur manuelles Rescue'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fbAutodetect}
                            onChange={(e) => {
                              onUpdateIsoConfig({
                                ...iso,
                                rescueFailbackAutodetect: e.target.checked,
                              });
                              onNotify(
                                e.target.checked
                                  ? 'Rescue-Auto-Detect aktiviert: Das letzte stabile Failback-Boot-Environment wird beim In-Place-Update direkt erkannt & vorgeschlagen.'
                                  : 'Rescue-Auto-Detect im In-Place-Dialog deaktiviert.'
                              );
                            }}
                            className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                          />
                          <span>
                            <strong className="font-medium text-slate-900 dark:text-slate-100">
                              Letztes stabiles Failback-BE automatisch erkennen
                            </strong>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              Liest <span className="font-mono">boot-failback.json</span>, Btrfs <span className="font-mono">@snapshots/*</span> &amp; OpenZFS <span className="font-mono">zroot/ROOT/*</span> schreibgeschützt aus und schlägt das letzte stabile Boot-Environment direkt im In-Place-Dialog vor.
                            </span>
                          </span>
                        </label>

                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fbAutoOnErr}
                            onChange={(e) => {
                              onUpdateIsoConfig({
                                ...iso,
                                autoBootFailbackOnInplaceError: e.target.checked,
                              });
                              onNotify(
                                e.target.checked
                                  ? 'Auto-Boot bei In-Place-Fehler aktiviert (kexec-Direktstart + GRUB Slot-42 One-Shot-Guard nach Reboot).'
                                  : 'Automatischer Failback-Boot bei In-Place-Fehler deaktiviert.'
                              );
                            }}
                            className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                          />
                          <span>
                            <strong className="font-medium text-slate-900 dark:text-slate-100">
                              Bei In-Place-Fehler automatisch ins Failback booten
                            </strong>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              Sichert vor <span className="font-mono">pacman -Syu</span> Kernel + Snapshot, bootet bei Installer-Abbruch nach Countdown automatisch ins Failback und schaltet GRUB Slot 42 für den 1. Neustart scharf.
                            </span>
                          </span>
                        </label>
                      </div>

                      {(fbAutodetect || fbAutoOnErr) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-0.5">
                          <div>
                            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                              Standard-Bootverfahren für Rescue-Failback
                            </label>
                            <select
                              value={fbMethod}
                              onChange={(e) =>
                                onUpdateIsoConfig({
                                  ...iso,
                                  rescueFailbackBootMethod: e.target.value as IsoBuilderConfig['rescueFailbackBootMethod'],
                                })
                              }
                              className="w-full px-2.5 py-1.5 font-mono text-[11px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                            >
                              <option value="auto">Auto: Direkt-Boot via kexec (GRUB Slot-42 Fallback)</option>
                              <option value="kexec">kexec Direkt-Boot erzwingen (umgeht GRUB)</option>
                              <option value="grub">GRUB Slot 42 reparieren &amp; Neustart (Secure Boot)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                              Auto-Failback Countdown bei In-Place-Fehler (mit „s“ abbrechbar)
                            </label>
                            <select
                              value={fbCountdown}
                              onChange={(e) =>
                                onUpdateIsoConfig({
                                  ...iso,
                                  rescueFailbackCountdownSec: Number(e.target.value),
                                })
                              }
                              className="w-full px-2.5 py-1.5 font-mono text-[11px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                            >
                              <option value={5}>5 Sekunden (Schnell-Recovery)</option>
                              <option value={10}>10 Sekunden (Standard)</option>
                              <option value={15}>15 Sekunden</option>
                              <option value={30}>30 Sekunden (Erweiterte Diagnosezeit)</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })()}
        </section>

        {/* Build Command Quickstart Card */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  ISO lokal oder per Docker bauen
                </h3>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#141414] p-0.5 rounded-lg border border-slate-200 dark:border-white/[0.09] text-[11px]">
                <button
                  type="button"
                  onClick={() => setBuildOs('windows')}
                  className={`px-2 py-1 rounded-md font-medium transition-colors ${
                    buildOs === 'windows'
                      ? 'bg-white dark:bg-[#222222] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Windows (PS)
                </button>
                <button
                  type="button"
                  onClick={() => setBuildOs('linux')}
                  className={`px-2 py-1 rounded-md font-medium transition-colors ${
                    buildOs === 'linux'
                      ? 'bg-white dark:bg-[#222222] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Linux / macOS
                </button>
              </div>
            </div>

            <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <li>
                <span className="font-semibold text-slate-900 dark:text-slate-100">1.</span> Laden Sie das komplette Archiso-Paket (<span className="font-mono">.tar</span>) oben rechts herunter.
              </li>
              <li>
                <span className="font-semibold text-slate-900 dark:text-slate-100">2.</span>{' '}
                {buildOs === 'windows' ? (
                  <>
                    Öffnen Sie PowerShell im Downloads-Ordner (Docker Desktop gestartet) und starten Sie <span className="font-mono">build-iso.ps1</span> (kompatibel mit PowerShell 5.1 &amp; 7):
                  </>
                ) : (
                  <>
                    Entpacken und starten Sie <span className="font-mono">build-iso.sh</span> — läuft nativ auf Arch Linux (<span className="font-mono">mkarchiso</span>) oder automatisch per Docker:
                  </>
                )}
              </li>
            </ol>

            <div className="relative">
              <pre className="p-3.5 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1]">
                {activeBuildCmd}
              </pre>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Das fertige, bootfähige Image liegt danach unter{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200">
                out/{iso.isoName}-{iso.isoVersion}-x86_64.iso
              </span>{' '}
              und kann direkt per USB (<span className="font-mono">{buildOs === 'windows' ? 'Rufus / Ventoy' : 'dd / Ventoy'}</span>) oder PXE-Server gebootet werden.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(activeBuildCmd);
              onNotify(
                buildOs === 'windows'
                  ? 'Windows PowerShell ISO-Build-Befehl kopiert.'
                  : 'Linux/macOS ISO-Build-Befehl kopiert.'
              );
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
          >
            <Copy className="w-3.5 h-3.5" />
            {buildOs === 'windows' ? 'PowerShell-Befehl kopieren' : 'Bash-Befehl kopieren'}
          </button>
        </section>
      </div>

      {/* Integrated SHA256 Checksum Generator & Live GPG Signing Panel */}
      <IsoIntegritySigningPanel
        iso={iso}
        onUpdateIsoConfig={onUpdateIsoConfig}
        onNotify={onNotify}
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        lastTarHash={lastTarHash}
      />

      {/* Interactive Archiso File Tree Explorer & Code Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-4 max-h-[620px] overflow-y-auto">
          <div className="flex items-center gap-2 px-2 pb-2 border-b border-slate-100 dark:border-white/[0.09]">
            <FolderTree className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-50">
              Archiso Dateistruktur ({projectFiles.length} Dateien)
            </h3>
          </div>

          {CATEGORIES.map((category) => {
            const catFiles = projectFiles.filter((f) => f.category === category);
            return (
              <div key={category} className="space-y-1">
                <div className="px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  {category}
                </div>
                {catFiles.map((file) => {
                  const shortPath = file.path.replace(`${iso.isoName}-archiso/`, '');
                  const active = selectedFile?.path === file.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex items-center gap-2 ${
                        active
                          ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      <span className="font-mono truncate">{shortPath}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </section>

        <section className="lg:col-span-8 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col">
          {selectedFile && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 mb-4 border-b border-slate-100 dark:border-white/[0.09]">
                <div>
                  <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {selectedFile.path}
                    {selectedFile.executable && (
                      <span className="ml-2 font-normal text-emerald-700 dark:text-emerald-400">
                        chmod +x (0755)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedFile.description}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(selectedFile.content);
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? 'Kopiert' : 'Kopieren'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleFile(selectedFile)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Datei laden
                  </button>
                </div>
              </div>

              <pre className="flex-1 p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto border border-white/[0.1] max-h-[500px]">
                {selectedFile.content}
              </pre>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
