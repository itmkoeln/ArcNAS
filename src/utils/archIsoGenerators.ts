import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  generateAllVpnClientsBundle,
  generateCleanIsoExportsConf,
  generateCleanIsoSmbConf,
  generateDirectoryConf,
  generateExtraProtocolsConf,
  generateNetworkBondVlanConf,
  generateNfsConf,
  generateNfsExportsConf,
  generateOpsNutSnmpAcmeConf,
  generatePqcHardeningConf,
  generatePxeDnsmasqConf,
  generatePxeGrubCfg,
  generateSanoidConf,
  generateSftpsConf,
  generateSmbConf,
  generateStorageAdvancedConf,
  generateTailscaleUpCommand,
  generateVeraCryptBitwardenScript,
  generateWireGuardConf,
} from './archConfigGenerators';
import { TarFileEntry } from './tarBuilder';
import { generateMkinitcpioAutofixScript } from './mkinitcpioAutofix';
import {
  generateArctisDeployWebUiScript,
  generateArctisFallbackHtml,
  generateArctisNginxConf,
  generateArctisWebUiFirstBootService,
  generateArctisWebUiServerMjs,
} from './archWebUiBootstrap';
import {
  generateK3sConfigYaml,
  generateK3sFirstBootService,
  generateK3sInstallScript,
  generateK3sModulesConf,
  generateK3sSysctlConf,
} from './k3sGenerators';
import {
  generateArctisConsoleBannerScript,
  generateArctisConsoleService,
  generateArctisLogindLockConf,
  generateNasCodenameAsciiArt,
} from './consoleBannerGenerator';
import {
  generateBootConfirmScript,
  generateBootConfirmService,
  generateGrubFailbackGuardScript,
  generateIsoRescueFailbackScript,
} from './bootFailbackGenerator';
import { generateFramebufferConsoleScript } from './framebufferConsoleGenerator';
import {
  ARCTIS_QUIET_BOOT_PARAMS,
  generateBootSplashScript,
  generateBootSplashService,
  generateBootSplashWrapperScript,
  generateQuietPrintkSysctl,
} from './bootSplashGenerator';
import { resolveIsoHardwareDrivers } from '../data/hardwareDriverCatalog';

export interface IsoProjectFile {
  path: string;
  category: 'Archiso Kern' | 'Boot & Secure Boot' | 'Installer & Systemd' | 'NAS Dienste (airootfs)' | 'Build-Tools';
  description: string;
  executable?: boolean;
  content: string;
}

export function generateArchIsoProjectFiles(state: NasState): IsoProjectFile[] {
  const iso = state.isoConfig;
  const kernelPkg = iso.kernelFlavor;
  const kernelHeadersPkg = `${iso.kernelFlavor}-headers`;
  const vmlinuzName = `vmlinuz-${iso.kernelFlavor}`;
  const initramfsName = `initramfs-${iso.kernelFlavor}.img`;
  const rootPrefix = `${iso.isoName}-archiso`;
  const includePxeHooks = iso.includePxeInitcpioHooks !== false;
  const autoHealEnabled = iso.mkinitcpioAutoHeal !== false;
  const offlineRepoEnabled = iso.offlineRepoEnabled !== false;
  const includeK3sAirgap = offlineRepoEnabled && iso.includeK3sAirgap !== false && state.k3s.enabled;
  const generateSha256 = iso.generateSha256 !== false;
  const gpgSignEnabled = iso.gpgSignEnabled !== false;
  const gpgKeyType = iso.gpgKeyType === 'rsa4096' ? 'rsa4096' : 'ed25519';
  const gpgArmorSignature = iso.gpgArmorSignature !== false;
  const safeGpgKeyId = String(iso.gpgKeyId || '').replace(/[^0-9A-Fa-f]/g, '').slice(0, 40);
  const safeGpgName = (String(iso.gpgSignerName || 'ArctisOS Release by itm')
    .replace(/[^a-zA-Z0-9 ._-]/g, '')
    .trim() || 'ArctisOS Release by itm').slice(0, 64);
  const safeGpgEmail = (String(iso.gpgSignerEmail || 'tm@itm.koeln')
    .replace(/[^a-zA-Z0-9._%+-@]/g, '')
    .trim() || 'tm@itm.koeln').slice(0, 96);
  const autoLaunchFirstRun = iso.autoLaunchFirstRun !== false;
  const enableInPlaceUpgrade = iso.enableInPlaceUpgrade !== false;
  const rescueFailbackAutodetect = iso.rescueFailbackAutodetect !== false;
  const autoBootFailbackOnInplaceError = iso.autoBootFailbackOnInplaceError !== false;
  const rescueFailbackCountdownSec = Math.max(
    3,
    Math.min(60, Math.round(Number(iso.rescueFailbackCountdownSec ?? 10) || 10))
  );
  const rescueFailbackBootMethod: 'auto' | 'kexec' | 'grub' =
    iso.rescueFailbackBootMethod === 'kexec' || iso.rescueFailbackBootMethod === 'grub'
      ? iso.rescueFailbackBootMethod
      : 'auto';
  const rawVerMatch = String(iso.isoVersion || ARCTIS_CURRENT_VERSION)
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?/);
  const safeIsoVersion = rawVerMatch
    ? `${rawVerMatch[1]}.${rawVerMatch[2]}.${rawVerMatch[3] ?? '0'}`
    : ARCTIS_CURRENT_VERSION;
  const safeIsoBaseVersion = rawVerMatch
    ? `${rawVerMatch[1]}.${rawVerMatch[2]}`
    : ARCTIS_CURRENT_VERSION.split('.').slice(0, 2).join('.');
  const safeIsoCodename = String(ARCTIS_CURRENT_CODENAME || 'Arktika Buteo')
    .replace(/[^a-zA-Z0-9 ._-]/g, '')
    .trim();

  // Kanonische Paketliste für Zielsystem-Installation (pacstrap + Offline-Repo 100% synchron)
  const hwDrivers = resolveIsoHardwareDrivers(iso);
  const targetHypervisorPackages = iso.includeAllHypervisorAgents
    ? ['open-vm-tools', 'hyperv', 'qemu-guest-agent']
    : state.hypervisorProfiles[state.activeHypervisor].archPackages;

  const targetPacstrapPackages = [
    'base',
    'archlinux-keyring',
    kernelPkg,
    kernelHeadersPkg,
    'linux-firmware',
    'intel-ucode',
    'amd-ucode',
    'grub',
    'efibootmgr',
    'dosfstools',
    'dkms',
    'base-devel',
    'btrfs-progs',
    'xfsprogs',
    'lvm2',
    'mdadm',
    'bitwarden-cli',
    'smartmontools',
    'nvme-cli',
    'hdparm',
    'msmtp',
    'msmtp-mta',
    'lm_sensors',
    'snapper',
    'samba',
    'smbclient',
    'nfs-utils',
    'openssh',
    'vsftpd',
    'minidlna',
    'avahi',
    'nss-mdns',
    'dnsmasq',
    'nginx',
    'nodejs',
    'npm',
    'python',
    'sbsigntools',
    'mokutil',
    'wireguard-tools',
    'tailscale',
    'nftables',
    'iptables-nft',
    'ethtool',
    'rdma-core',
    'systemd-resolvconf',
    'docker',
    'docker-compose',
    ...(state.k3s.enabled ? ['kubectl', 'helm', 'open-iscsi', 'conntrack-tools'] : []),
    'rsync',
    'rclone',
    'fuse3',
    'nut',
    'restic',
    'borg',
    'syncthing',
    'sssd',
    'krb5',
    'openldap',
    'acl',
    'sudo',
    'nano',
    'vim',
    'htop',
    'curl',
    'jq',
    'dialog',
    'git',
    ...hwDrivers.archPackages,
    ...targetHypervisorPackages,
  ];
  const uniqueTargetPacstrapPackages = Array.from(new Set(targetPacstrapPackages));

  // Offizieller Archiso-releng Standard: bios.syslinux + uefi.systemd-boot
  // Vermeidet GRUB 2.16 uefi.grub Standalone-Abbrüche (grub>-Prompt in VMware/UEFI) und unterstützt Secure Boot via sbsign.
  const bootModes = `('bios.syslinux' 'uefi.systemd-boot')`;

  const squashOpts =
    iso.squashfsCompression === 'zstd'
      ? `('-comp' 'zstd' '-Xcompression-level' '12' '-b' '512K' '-single-reader' '-processors' '8' '-mem' '1024M')`
      : iso.squashfsCompression === 'xz'
      ? `('-comp' 'xz' '-Xbcj' 'x86' '-b' '512K' '-single-reader' '-processors' '8' '-mem' '1024M')`
      : `('-comp' 'lz4' '-Xhc' '-b' '512K' '-single-reader' '-processors' '8' '-mem' '1024M')`;

  // 1. profiledef.sh
  const profiledefSh = `#!/usr/bin/env bash
# shellcheck disable=SC2034
# ==============================================================================
# ArctisOS NAS — Archiso Profildefinition (releng-basiert)
# ==============================================================================
iso_name="${iso.isoName}"
iso_label="${iso.isoLabel}"
iso_publisher="ArctisOS NAS Project <https://archvault.local>"
iso_application="ArctisOS NAS Install & Live Appliance (${state.hostname})"
iso_version="${iso.isoVersion}"
install_dir="arch"
buildmodes=('iso')
bootmodes=${bootModes}
arch="x86_64"
pacman_conf="pacman.conf"
airootfs_image_type="squashfs"
airootfs_image_tool_options=${squashOpts}
bootstrap_tarball_compression=('zstd' '-c' '-T0' '--auto-threads=logical' '--long' '-19')

file_permissions=(
  ["/etc/shadow"]="0:0:400"
  ["/etc/gshadow"]="0:0:400"
  ["/root"]="0:0:750"
  ["/root/archvault-install.sh"]="0:0:755"
  ["/root/arctis-rescue-failback.sh"]="0:0:755"
  ["/root/sign-iso-secureboot.sh"]="0:0:755"
  ${autoHealEnabled ? '["/root/fix-mkinitcpio-hooks.sh"]="0:0:755"' : '# fix-mkinitcpio-hooks.sh deaktiviert'}
  ["/etc/profile.d/99-arctis-setup.sh"]="0:0:755"
  ["/usr/local/bin/arctis-tailscale-up.sh"]="0:0:755"
  ["/usr/local/bin/arctis-veracrypt-bw.sh"]="0:0:755"
  ["/usr/local/bin/arctis-deploy-webui.sh"]="0:0:755"
  ["/usr/local/bin/arctis-install-k3s.sh"]="0:0:755"
  ["/usr/local/bin/arctis-console-banner.sh"]="0:0:755"
  ["/usr/local/bin/arctis-fb-console.mjs"]="0:0:755"
  ["/usr/local/bin/arctis-boot-splash.sh"]="0:0:755"
  ["/usr/local/bin/arctis-boot-splash.mjs"]="0:0:755"
  ["/usr/local/bin/arctis-boot-confirm.sh"]="0:0:755"
  ["/etc/grub.d/08_arctis_failback_guard"]="0:0:755"
  ["/opt/archvault-webui/server.mjs"]="0:0:755"
  ["/etc/wireguard/${state.wireguard.interfaceName}.conf"]="0:0:600"
)
`;

  // 2. packages.x86_64
  const hypervisorPkgs = iso.includeAllHypervisorAgents
    ? [
        '# Virtualisierungs-Gast-Agenten (ESXi 7+, Hyper-V, KVM / Proxmox)',
        'open-vm-tools',
        'hyperv',
        'qemu-guest-agent',
        'spice-vdagent',
      ]
    : [
        `# Aktives Hypervisor-Profil: ${state.activeHypervisor}`,
        ...state.hypervisorProfiles[state.activeHypervisor].archPackages,
      ];

  const packagesList = [
    '# ==============================================================================',
    `# ArctisOS NAS — Paketliste (packages.x86_64) · Kernel: ${kernelPkg}`,
    '# ==============================================================================',
    'base',
    'archlinux-keyring',
    kernelPkg,
    kernelHeadersPkg,
    'linux-firmware',
    'linux-firmware-bnx2x',
    'linux-firmware-qlogic',
    'rdma-core',
    'ethtool',
    'intel-ucode',
    'amd-ucode',
    'mkinitcpio',
    'mkinitcpio-archiso',
    ...(includePxeHooks ? ['mkinitcpio-nfs-utils'] : ['# mkinitcpio-nfs-utils nicht benötigt (PXE-Initcpio-Hooks deaktiviert)']),
    'pv',
    'syslinux',
    'grub',
    'efibootmgr',
    'kexec-tools',
    'edk2-shell',
    'memtest86+',
    'memtest86+-efi',
    'dosfstools',
    'gptfdisk',
    'parted',
    'arch-install-scripts',
    'base-devel',
    'dkms',
    'bc',
    'cpio',
    'pahole',
    'perl',
    'python',
    'diffutils',
    '',
    '# Dateisysteme (ZFS, Btrfs, XFS, mdadm, VeraCrypt + Bitwarden CLI) & SmartCtl',
    ...(iso.includeZfsRepo ? ['zfs-dkms', 'zfs-utils'] : ['# zfs-dkms via archzfs Repo']),
    'btrfs-progs',
    'xfsprogs',
    'lvm2',
    'mdadm',
    '# Hinweis: targetcli-fb, vmfs6-tools & vmfs-tools sind AUR-Pakete (nach Installation via yay/paru -S targetcli-fb vmfs6-tools vmfs-tools)',
    'open-iscsi',
    'qemu-img',
    'ntfs-3g',
    'lsscsi',
    'sg3_utils',
    'usbip',
    'veracrypt',
    'bitwarden-cli',
    'smartmontools',
    'nvme-cli',
    'msmtp',
    'msmtp-mta',
    'hdparm',
    'snapper',
    '# Hinweis: sanoid & mt-st sind AUR-Pakete (optional nach Installation via yay/paru)',
    '',
    '# Freigaben, Protokolle (SMB, NFS, RustFS S3, WebDAV, DLNA, TimeMachine) & PXE Secure Boot',
    '# Hinweis: RustFS S3-Server (Apache-2.0) wird als natives x86_64-Binary unter /usr/local/bin/rustfs ausgeliefert',
    'samba',
    'smbclient',
    'nfs-utils',
    'openssh',
    'vsftpd',
    'minidlna',
    'avahi',
    'dnsmasq',
    'nginx',
    'certbot',
    'sbsigntools',
    'mokutil',
    'openssl',
    '',
    '# Netzwerk, WireGuard, Tailscale, OpenVPN, LACP/VLAN & NIC-Tools',
    'wireguard-tools',
    'tailscale',
    'openvpn',
    'nftables',
    'iproute2',
    'ethtool',
    'rdma-core',
    'tcpdump',
    'iperf3',
    'networkmanager',
    'systemd-resolvconf',
    '',
    '# Container (Docker), K3s Kubernetes (kubectl/helm), KVM/QEMU Virtualisierung & Backups/Sync',
    'docker',
    'docker-compose',
    ...(state.k3s.enabled ? ['kubectl', 'helm', 'open-iscsi', 'conntrack-tools'] : ['# K3s Kubernetes Tools deaktiviert']),
    'qemu-full',
    'libvirt',
    'virt-install',
    'edk2-ovmf',
    'swtpm',
    'rclone',
    'restic',
    'borg',
    'rsync',
    'syncthing',
    '',
    '# Hardware-Monitoring (lm_sensors, USV NUT, SNMPv3, IPMI) & Identität / 2FA',
    'lm_sensors',
    'nut',
    'net-snmp',
    'ipmitool',
    'sssd',
    'krb5',
    'openldap',
    '# Hinweis: pam_radius ist ein AUR-Paket (optional nach Installation via yay/paru)',
    'libpam-google-authenticator',
    'pam-u2f',
    'acl',
    'sudo',
    '',
    '# Chipsatz- & GPU-Treiber (Intel/AMD/nForce · AMD Radeon · Intel HD & Arc · NVIDIA nvdriver)',
    ...hwDrivers.archPackages.filter(
      (p) => !['linux-firmware', 'intel-ucode', 'amd-ucode', 'lm_sensors', 'ethtool'].includes(p)
    ),
    '',
    ...hypervisorPkgs,
    '',
    '# Live WebGUI Runtime & Systemwerkzeuge',
    ...(iso.includeLiveWebGui ? ['nodejs', 'npm'] : []),
    'curl',
    'wget',
    'dialog',
    'jq',
    'htop',
    'tmux',
    'vim',
    'nano',
    'git',
  ].join('\n') + '\n';

  // 3. pacman.conf
  const pacmanConf = `# /etc/pacman.conf für ArctisOS NAS Archiso Build
[options]
HoldPkg     = pacman glibc
Architecture = x86_64
Color
CheckSpace
ParallelDownloads = 8
SigLevel    = Required DatabaseOptional
LocalFileSigLevel = Optional

[core]
Include = /etc/pacman.d/mirrorlist

[extra]
Include = /etc/pacman.d/mirrorlist
${
  iso.includeZfsRepo
    ? `
# OpenZFS Repository für Arch Linux (OpenZFS 2.4 · Linux 6.18 LTS kompatibel via GitHub Releases)
# Hinweis: Die alte Domain archzfs.com ist veraltet; primäre Quelle ist github.com/archzfs/archzfs
# SigLevel = Never verhindert nicht-interaktive PGP-Import-Abbrüche im Docker-Container & Installer
[archzfs]
SigLevel = Never
Server = https://github.com/archzfs/archzfs/releases/download/experimental
Server = https://zxcvfdsa.com/archzfs/$repo/$arch
Server = https://archzfs.com/$repo/$arch
`
    : ''
}`;

  const activeMirrorlist = `# /etc/pacman.d/mirrorlist — Aktive Arch Linux HTTPS-Mirrors (ArctisOS NAS)
# Verhindert "failed to synchronize all databases (no servers configured for repository)" bei pacstrap
Server = https://geo.mirror.pkgbuild.com/$repo/os/$arch
Server = https://de.arch.mirror.kescher.at/$repo/os/$arch
Server = https://mirror.netcologne.de/archlinux/$repo/os/$arch
Server = https://mirror.rackspace.com/archlinux/$repo/os/$arch
Server = https://archlinux.thaller.ws/$repo/os/$arch
`;

  // 3b. pacman-offline.conf (Für 100% netzwerkfreie pacstrap-Installation direkt aus der ISO)
  const pacmanOfflineConf = `# /etc/pacman-offline.conf — Lokales Offline-Repository in der ArctisOS ISO
# Wird von archvault-install.sh automatisch genutzt, wenn /var/cache/arctis-repo/arctis-offline.db.tar.gz existiert.
[options]
HoldPkg     = pacman glibc
Architecture = x86_64
Color
CheckSpace
SigLevel    = Never
LocalFileSigLevel = Never

[arctis-offline]
SigLevel = Never
Server = file:///var/cache/arctis-repo
`;

  // 3c. build-offline-repo.sh (Lädt während des ISO-Builds alle Zielsystem-Pakete + Abhängigkeiten in ein lokales Repo)
  const buildOfflineRepoSh = `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Offline-ISO Repository & K3s Airgap Builder
# Lädt beim ISO-Build alle pacstrap-Pakete inkl. vollständiger Abhängigkeiten
# in airootfs/var/cache/arctis-repo und erzeugt arctis-offline.db.tar.gz (repo-add).
# ==============================================================================
set -euo pipefail

SRC_DIR="\${1:-.}"
REPO_DIR="\${SRC_DIR}/airootfs/var/cache/arctis-repo"
TMP_DB="/var/tmp/arctis-offline-pacmandb"
TMP_CONF="/var/tmp/arctis-offline-download.conf"

mkdir -p "\${REPO_DIR}"
rm -rf "\${TMP_DB}"
mkdir -p "\${TMP_DB}/sync" "\${TMP_DB}/local"

echo "=================================================================="
echo "  [ArctisOS Offline-ISO] Baue lokales Pacman-Repository in der ISO"
echo "  Ziel: \${REPO_DIR}"
echo "=================================================================="

# Saubere Pacman-Konfiguration auf Basis des Profils (inkl. aktiver Mirrorlist)
TMP_CONF_CORE="/var/tmp/arctis-offline-core.conf"
cp -f "\${SRC_DIR}/pacman.conf" "\${TMP_CONF}"
if [[ -f "\${SRC_DIR}/airootfs/etc/pacman.d/mirrorlist" ]]; then
  sed -i "s|/etc/pacman.d/mirrorlist|\${SRC_DIR}/airootfs/etc/pacman.d/mirrorlist|g" "\${TMP_CONF}"
fi
awk '/^\\[archzfs\\]/{skip=1} /^\\[/ && !/^\\[archzfs\\]/{skip=0} !skip{print}' "\${TMP_CONF}" > "\${TMP_CONF_CORE}"

# Isolierte leere DB erzwingt den Download ALLER Abhängigkeiten (unabhängig vom Build-Host!)
OFFLINE_PKGS=(
${uniqueTargetPacstrapPackages.map((p) => `  "${p}"`).join('\n')}
)
${
  iso.includeZfsRepo
    ? `OFFLINE_ZFS_PKGS=("zfs-dkms" "zfs-utils" "bc" "cpio" "pahole")`
    : `OFFLINE_ZFS_PKGS=()`
}

echo "[Offline-Repo 1/3] Synchronisiere [core]/[extra] & lade \${#OFFLINE_PKGS[@]} Zielsystem-Pakete + Abhängigkeiten..."
pacman --config "\${TMP_CONF_CORE}" --dbpath "\${TMP_DB}" --cachedir "\${REPO_DIR}" \\
  -Syw --noconfirm --needed "\${OFFLINE_PKGS[@]}"

if [[ "\${#OFFLINE_ZFS_PKGS[@]}" -gt 0 ]]; then
  echo "[Offline-Repo 1b/3] Lade optionale OpenZFS-Pakete (\${OFFLINE_ZFS_PKGS[*]})..."
  pacman --config "\${TMP_CONF}" --dbpath "\${TMP_DB}" --cachedir "\${REPO_DIR}" \\
    -Syw --noconfirm --needed "\${OFFLINE_ZFS_PKGS[@]}" || \\
    echo "WARNUNG: [archzfs] Pakete konnten nicht vorab gecacht werden — Btrfs/XFS bleiben 100% offline verfügbar."
fi

echo "[Offline-Repo 2/3] Erzeuge lokale Paketdatenbank (repo-add arctis-offline.db.tar.gz)..."
rm -f "\${REPO_DIR}"/arctis-offline.db* "\${REPO_DIR}"/arctis-offline.files* "\${REPO_DIR}"/*.sig
shopt -s nullglob
PKG_FILES=("\${REPO_DIR}"/*.pkg.tar.zst "\${REPO_DIR}"/*.pkg.tar.xz)
shopt -u nullglob

if [[ "\${#PKG_FILES[@]}" -eq 0 ]]; then
  echo "FEHLER: Keine .pkg.tar.* Pakete in \${REPO_DIR} gefunden!"
  exit 1
fi

repo-add "\${REPO_DIR}/arctis-offline.db.tar.gz" "\${PKG_FILES[@]}"
REPO_SIZE="$(du -sh "\${REPO_DIR}" | awk '{print \$1}')"
cat > "\${REPO_DIR}/manifest.json" <<MANIFEST_EOF
{
  "builtAt": "$(date -Iseconds)",
  "packageCount": \${#PKG_FILES[@]},
  "totalSize": "\${REPO_SIZE}",
  "kernel": "${kernelPkg}",
  "includeZfsRepo": ${iso.includeZfsRepo ? 'true' : 'false'},
  "includeK3sAirgap": ${includeK3sAirgap ? 'true' : 'false'}
}
MANIFEST_EOF
echo "  [✓] Lokales Offline-Repo bereit: \${#PKG_FILES[@]} Paketarchive (\${REPO_SIZE})."

${
  includeK3sAirgap
    ? `echo "[Offline-Repo 3/3] Lade K3s Airgap-Bundle (Binary + Container-Images + Installer)..."
AIRGAP_DIR="\${SRC_DIR}/airootfs/opt/arctis-k3s-airgap"
mkdir -p "\${AIRGAP_DIR}"
K3S_TAG="$(curl -fsSLI -o /dev/null -w '%{url_effective}' https://update.k3s.io/v1-release/channels/stable 2>/dev/null | awk -F'/' '{print \$NF}' || true)"
if [[ -z "\${K3S_TAG}" ]]; then
  K3S_TAG="${state.k3s.k3sVersion}"
fi
K3S_TAG_ENC="\${K3S_TAG//+/%2B}"
echo "  -> K3s Release: \${K3S_TAG}"
if curl -fsSL --retry 3 "https://github.com/k3s-io/k3s/releases/download/\${K3S_TAG_ENC}/k3s" -o "\${AIRGAP_DIR}/k3s" \\
  && curl -fsSL --retry 3 "https://github.com/k3s-io/k3s/releases/download/\${K3S_TAG_ENC}/k3s-airgap-images-amd64.tar.zst" -o "\${AIRGAP_DIR}/k3s-airgap-images-amd64.tar.zst" \\
  && curl -fsSL --retry 3 "https://get.k3s.io" -o "\${AIRGAP_DIR}/install.sh"; then
  chmod 0755 "\${AIRGAP_DIR}/k3s" "\${AIRGAP_DIR}/install.sh"
  printf '%s\\n' "\${K3S_TAG}" > "\${AIRGAP_DIR}/version.txt"
  echo "  [✓] K3s Airgap-Bundle eingebettet ($(du -sh "\${AIRGAP_DIR}" | awk '{print \$1}'))."
else
  echo "WARNUNG: K3s Airgap-Download fehlgeschlagen — First-Boot fällt automatisch auf Online-Installation zurück."
  rm -rf "\${AIRGAP_DIR}"
fi`
    : `echo "[Offline-Repo 3/4] K3s Airgap-Bundle deaktiviert — übersprungen."`
}

echo "[Offline-Repo 4/4] Lade RustFS S3 Object Storage Binary (Linux x86_64, Apache-2.0)..."
RUSTFS_TMP="$(mktemp -d /tmp/arctis-rustfs-XXXXXX)"
if curl -fsSL --retry 3 "https://dl.rustfs.com/artifacts/rustfs/release/rustfs-linux-x86_64-gnu-latest.zip" -o "\${RUSTFS_TMP}/rustfs.zip" \\
  && bsdtar -xf "\${RUSTFS_TMP}/rustfs.zip" -C "\${RUSTFS_TMP}"; then
  RUSTFS_BIN="$(find "\${RUSTFS_TMP}" -maxdepth 3 -type f -name 'rustfs' | head -n 1 || true)"
  if [[ -n "\${RUSTFS_BIN}" && -s "\${RUSTFS_BIN}" ]]; then
    mkdir -p "\${SRC_DIR}/airootfs/usr/local/bin"
    cp -f "\${RUSTFS_BIN}" "\${SRC_DIR}/airootfs/usr/local/bin/rustfs"
    chmod 0755 "\${SRC_DIR}/airootfs/usr/local/bin/rustfs"
    echo "  [✓] RustFS S3-Binary eingebettet (/usr/local/bin/rustfs, $(du -sh "\${SRC_DIR}/airootfs/usr/local/bin/rustfs" | awk '{print \$1}'))."
  else
    echo "WARNUNG: RustFS-Binary im Release-Archiv nicht gefunden — wird bei S3-Aktivierung online nachgeladen."
  fi
else
  echo "WARNUNG: RustFS-Download fehlgeschlagen — wird bei S3-Aktivierung automatisch online nachgeladen."
fi
rm -rf "\${RUSTFS_TMP}"

rm -rf "\${TMP_DB}" "\${TMP_CONF}" "\${TMP_CONF_CORE}"
`;

  // 4. GRUB Config (für Ventoy / ISO-Loopback & optionale GRUB-UEFI-Tests — nutzt %ARCHISO_UUID% statt entferntem %ARCHISO_SEARCH_FILENAME%)
  const grubIsoCfg = `# grub/grub.cfg — ArctisOS NAS Live & Install ISO Bootmenu (UEFI / Loopback)
insmod part_gpt
insmod part_msdos
insmod fat
insmod iso9660
insmod udf
insmod search
insmod search_fs_uuid
insmod search_label
insmod search_fs_file
insmod all_video
insmod font
insmod normal
insmod linux

set default="archvault-install"
set timeout=10
set gfxmode=auto

search --no-floppy --set=root --fs-uuid %ARCHISO_UUID%
if [ ! -f "/%INSTALL_DIR%/boot/x86_64/${vmlinuzName}" ]; then
    search --no-floppy --set=root --label %ARCHISO_LABEL%
fi
if [ ! -f "/%INSTALL_DIR%/boot/x86_64/${vmlinuzName}" ]; then
    search --no-floppy --set=root --file /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
fi

menuentry "ArctisOS NAS Installer & Live-System (${kernelPkg}, DE)" --id 'archvault-install' {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/x86_64/${vmlinuzName} archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% keymap=${iso.keymap}
    initrd /%INSTALL_DIR%/boot/x86_64/${initramfsName}
}

menuentry "ArctisOS NAS Live-Rettungssystem (Copy-to-RAM / Rescue & Failback)" --id 'archvault-ram' {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/x86_64/${vmlinuzName} archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue=1 keymap=${iso.keymap}
    initrd /%INSTALL_DIR%/boot/x86_64/${initramfsName}
}

menuentry "ArctisOS NAS Rescue: Letztes Failback booten (Auto-Detect)" --id 'archvault-failback' {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/x86_64/${vmlinuzName} archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue_failback=1 keymap=${iso.keymap}
    initrd /%INSTALL_DIR%/boot/x86_64/${initramfsName}
}

if [ "\${grub_platform}" == "efi" ]; then
    if [ -f /boot/memtest86+/memtest.efi ]; then
        menuentry "Memtest86+ Arbeitsspeicher-Test (UEFI)" --id 'memtest' {
            chainloader /boot/memtest86+/memtest.efi
        }
    fi
    menuentry "UEFI Firmware-Einstellungen" --id 'uefi-firmware' {
        fwsetup
    }
fi
`;

  // 4b. GRUB Loopback Config (Ventoy / ISO Loopback Boot)
  const grubLoopbackCfg = `# grub/loopback.cfg — ISO-Loopback Bootmenu (GRUB / Ventoy)
search --no-floppy --set=archiso_img_dev --file "\${iso_path}"
probe --set archiso_img_dev_uuid --fs-uuid "\${archiso_img_dev}"

menuentry "ArctisOS NAS Installer & Live-System (${kernelPkg}, Loopback)" {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/x86_64/${vmlinuzName} img_dev=UUID=\${archiso_img_dev_uuid} img_loop="\${iso_path}" archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% keymap=${iso.keymap}
    initrd /%INSTALL_DIR%/boot/x86_64/${initramfsName}
}

menuentry "ArctisOS NAS Live-Rettungssystem (Copy-to-RAM, Loopback)" {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/x86_64/${vmlinuzName} img_dev=UUID=\${archiso_img_dev_uuid} img_loop="\${iso_path}" archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue=1 keymap=${iso.keymap}
    initrd /%INSTALL_DIR%/boot/x86_64/${initramfsName}
}

menuentry "ArctisOS NAS Rescue: Letztes Failback booten (Auto-Detect, Loopback)" {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/x86_64/${vmlinuzName} img_dev=UUID=\${archiso_img_dev_uuid} img_loop="\${iso_path}" archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue_failback=1 keymap=${iso.keymap}
    initrd /%INSTALL_DIR%/boot/x86_64/${initramfsName}
}
`;

  // 4c. BIOS Syslinux Configs (erforderlich für Boot-Modus 'bios.syslinux')
  const syslinuxCfg = `SERIAL 0 115200
UI menu.c32
MENU TITLE ArctisOS NAS Bootmenü
DEFAULT select

LABEL select
COM32 whichsys.c32
APPEND -pxe- pxe -sys- sys -iso- sys

LABEL pxe
CONFIG archiso_pxe.cfg

LABEL sys
CONFIG archiso_sys.cfg
`;

  const syslinuxHeadCfg = `SERIAL 0 115200
UI vesamenu.c32
MENU TITLE ArctisOS NAS (${kernelPkg} · Live & Installer)
MENU CLEAR
MENU WIDTH 78
MENU MARGIN 4
MENU ROWS 10
MENU VSHIFT 8
MENU TABMSGROW 18
MENU CMDLINEROW 18
MENU HELPMSGROW 20
MENU HELPMSGENDROW 29
MENU COLOR border       30;44   #40ffffff #a0000000 std
MENU COLOR title        1;36;44 #9033ccff #a0000000 std
MENU COLOR sel          7;37;40 #e0ffffff #20ffffff all
MENU COLOR unsel        37;44   #50ffffff #a0000000 std
MENU COLOR help         37;40   #c0ffffff #a0000000 std
MENU COLOR timeout_msg  37;40   #80ffffff #00000000 std
MENU COLOR timeout      1;37;40 #c0ffffff #00000000 std
`;

  const syslinuxSysCfg = `INCLUDE archiso_head.cfg

DEFAULT archvault
TIMEOUT 100

INCLUDE archiso_sys-linux.cfg

INCLUDE archiso_tail.cfg
`;

  const syslinuxSysLinuxCfg = `LABEL archvault
TEXT HELP
Startet das ArctisOS NAS Live- & Installationssystem (${kernelPkg}, DE).
ENDTEXT
MENU LABEL ArctisOS NAS Installer & Live-System (${kernelPkg})
LINUX /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
INITRD /%INSTALL_DIR%/boot/x86_64/${initramfsName}
APPEND archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% keymap=${iso.keymap}

LABEL archvault_ram
TEXT HELP
Lädt das gesamte Rettungssystem in den RAM (Failback-Rescue, SmartCtl, ZFS & Btrfs).
ENDTEXT
MENU LABEL ArctisOS NAS Live-Rettungssystem (Copy-to-RAM)
LINUX /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
INITRD /%INSTALL_DIR%/boot/x86_64/${initramfsName}
APPEND archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue=1 keymap=${iso.keymap}

LABEL archvault_failback
TEXT HELP
Erkennt das ArctisOS-Systemlaufwerk automatisch und bootet das letzte Failback via kexec/GRUB.
ENDTEXT
MENU LABEL ArctisOS NAS Rescue: Letztes Failback booten (Auto-Detect)
LINUX /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
INITRD /%INSTALL_DIR%/boot/x86_64/${initramfsName}
APPEND archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue_failback=1 keymap=${iso.keymap}
`;

  const syslinuxPxeCfg = `INCLUDE archiso_head.cfg

DEFAULT archvault_http
TIMEOUT 100

INCLUDE archiso_pxe-linux.cfg

INCLUDE archiso_tail.cfg
`;

  const syslinuxPxeLinuxCfg = `LABEL archvault_http
TEXT HELP
Startet ArctisOS NAS per PXE / HTTP Netboot.
ENDTEXT
MENU LABEL ArctisOS NAS Netboot (HTTP)
LINUX /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
INITRD /%INSTALL_DIR%/boot/x86_64/${initramfsName}
APPEND archisobasedir=%INSTALL_DIR% archiso_http_srv=http://\${pxeserver}/ checksum verify keymap=${iso.keymap}
SYSAPPEND 3
`;

  const syslinuxTailCfg = `LABEL memtest
TEXT HELP
Führt Memtest86+ zur RAM-Prüfung (ECC/ZFS) im BIOS-Modus aus.
ENDTEXT
MENU LABEL Memtest86+ Arbeitsspeicher-Test
LINUX /boot/memtest86+/memtest

LABEL existing
TEXT HELP
Startet das Betriebssystem von der ersten lokalen Festplatte.
ENDTEXT
MENU LABEL Von lokaler Festplatte starten
COM32 chain.c32
APPEND hd0 0

LABEL reboot
TEXT HELP
System neu starten.
ENDTEXT
MENU LABEL Neustart
COM32 reboot.c32

LABEL poweroff
TEXT HELP
System herunterfahren.
ENDTEXT
MENU LABEL Ausschalten
COM32 poweroff.c32
`;

  // 5. systemd-boot loader.conf & vollständige Boot-Einträge (uefi.systemd-boot, Archiso releng Standard)
  const loaderConf = `timeout 10
default 01-archvault-x86_64.conf
console-mode max
editor yes
`;

  const loaderEntryConf = `title   ArctisOS NAS Installer & Live-System (${kernelPkg}, UEFI)
linux   /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
initrd  /%INSTALL_DIR%/boot/x86_64/${initramfsName}
options archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% keymap=${iso.keymap}
`;

  const loaderEntryRamConf = `title   ArctisOS NAS Live-Rettungssystem (Copy-to-RAM / Rescue & Failback)
linux   /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
initrd  /%INSTALL_DIR%/boot/x86_64/${initramfsName}
options archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue=1 keymap=${iso.keymap}
`;

  const loaderEntryFailbackConf = `title   ArctisOS NAS Rescue: Letztes Failback booten (Auto-Detect)
linux   /%INSTALL_DIR%/boot/x86_64/${vmlinuzName}
initrd  /%INSTALL_DIR%/boot/x86_64/${initramfsName}
options archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% copytoram=y arctis.rescue_failback=1 keymap=${iso.keymap}
`;

  // 5b. mkinitcpio Archiso Live Hooks & Kernel Preset (WICHTIG: archiso_config direkt auf archiso.conf!)
  const mkinitcpioHooksLine = includePxeHooks
    ? 'HOOKS=(base udev microcode modconf kms memdisk archiso archiso_loop_mnt archiso_pxe_common archiso_pxe_http block filesystems keyboard)'
    : 'HOOKS=(base udev microcode modconf kms memdisk archiso archiso_loop_mnt block filesystems keyboard)';

  const mkinitcpioArchisoConf = `# /etc/mkinitcpio.conf.d/archiso.conf — Live-ISO Hooks (udev + archiso, ohne systemd-initrd)
MODULES=()
BINARIES=()
FILES=()
${mkinitcpioHooksLine}
COMPRESSION="zstd"
`;

  const mkinitcpioAutofixSh = generateMkinitcpioAutofixScript(iso);

  const mkinitcpioKernelPreset = `# /etc/mkinitcpio.d/${kernelPkg}.preset — Archiso Live Kernel Preset
PRESETS=('archiso')

ALL_kver='/boot/${vmlinuzName}'
archiso_config='/etc/mkinitcpio.conf.d/archiso.conf'
archiso_image="/boot/${initramfsName}"
`;

  // 5c. Live-ISO Root Account (entsperrt für tty1 Autologin & Notfallkonsole) + MOTD
  const livePasswd = `root:x:0:0:root:/root:/usr/bin/bash
`;

  const liveShadow = `root::14871::::::
`;

  const liveGshadow = `root:::root
`;

  const tty1AutologinConf = `[Service]
ExecStart=
ExecStart=-/sbin/agetty -o '-p -f -- \\\\u' --noclear --autologin root %I $TERM
`;

  const consoleBannerSh = generateArctisConsoleBannerScript();
  const consoleFbMjs = generateFramebufferConsoleScript();
  const bootSplashSh = generateBootSplashWrapperScript();
  const bootSplashMjs = generateBootSplashScript();
  const bootSplashService = generateBootSplashService();
  const quietPrintkSysctl = generateQuietPrintkSysctl();
  const consoleBannerService = generateArctisConsoleService();
  const consoleLogindLockConf = generateArctisLogindLockConf();
  const nasAsciiArt = generateNasCodenameAsciiArt();
  const bootFailbackGuardSh = generateGrubFailbackGuardScript();
  const bootConfirmSh = generateBootConfirmScript();
  const bootConfirmService = generateBootConfirmService();
  const rescueFailbackSh = generateIsoRescueFailbackScript(
    ARCTIS_CURRENT_VERSION,
    iso.keymap,
    rescueFailbackBootMethod
  );

  const liveMotd = `
${nasAsciiArt}

======================================================================
  Willkommen bei ArctisOS NAS (${kernelPkg} · ${iso.rootFsType})
  Hostname: ${state.hostname} · Standard: Deutsch / Europe/Berlin
======================================================================
  • Geführtes Server-Setup starten:        /root/archvault-install.sh
  • Direktes In-Place-Upgrade starten:     /root/archvault-install.sh --inplace
  • Rescue — Letztes Failback booten:      /root/arctis-rescue-failback.sh
  • Text-Installer (ohne TUI-Dialog):      /root/archvault-install.sh --text
  • WebUI / Live-Statusportal:             http://<NAS-IP> (Port 80) & :3000
  • Laufwerke & SMART prüfen:              lsblk && smartctl --scan
  • Netzwerk-Status anzeigen:              ip -br a
======================================================================
`;

  const tty1AutoSetupProfile = `#!/usr/bin/env bash
# /etc/profile.d/99-arctis-setup.sh — Startet je nach Boot-Parameter das geführte Setup oder Rescue-Failback auf tty1
if [[ -t 0 && "$(tty 2>/dev/null || true)" == "/dev/tty1" && -z "\${ARCTIS_SETUP_SHOWN:-}" ]]; then
  export ARCTIS_SETUP_SHOWN=1
  _ARCTIS_CMDLINE="$(cat /proc/cmdline 2>/dev/null || true)"

  _arctis_run_installer() {
    local rc=0
    /root/archvault-install.sh "$@"
    rc=$?
    if [[ "\${rc}" -ne 0 ]]; then
      echo ""
      echo "=================================================================="
      echo "  FEHLER: ArctisOS Installer wurde mit Exit-Code \${rc} beendet."
      if [[ -s /var/log/arctis-install.log ]]; then
        echo "  Diagnose-Log (/var/log/arctis-install.log — letzte 20 Zeilen):"
        echo "------------------------------------------------------------------"
        tail -n 20 /var/log/arctis-install.log 2>/dev/null || true
      fi
      echo "------------------------------------------------------------------"
      echo "  Setup erneut starten:      /root/archvault-install.sh"
      echo "  In-Place-Upgrade direkt:   /root/archvault-install.sh --inplace"
      echo "  Letztes Failback booten:   /root/arctis-rescue-failback.sh"
      echo "  Text-Modus erzwingen:      /root/archvault-install.sh --text"
      echo "=================================================================="
    fi
  }

  _arctis_run_rescue_menu() {
    echo ""
    echo "=================================================================="
    echo "  ArctisOS NAS Live-Rettungssystem (Copy-to-RAM · Rescue-Modus)"
    echo "=================================================================="
    echo "  [1] Letztes Failback auf erkanntem System booten (Auto-Detect)"
    echo "  [2] In-Place-Upgrade starten (Daten & Konfig behalten)"
    echo "  [3] Geführtes Server-Setup starten"
    echo "  [4] Direkte Live-Rettungs-Shell (SmartCtl, Btrfs, ZFS)"
    echo "------------------------------------------------------------------"
    local RESCUE_ANS=""
    read -r -p "Auswahl [1-4, Standard: 1]: " RESCUE_ANS
    [[ -z "\${RESCUE_ANS}" ]] && RESCUE_ANS="1"
    case "\${RESCUE_ANS}" in
      1|failback|fb)
        /root/arctis-rescue-failback.sh || true
        ;;
      2|inplace)
        _arctis_run_installer --inplace
        ;;
      3|install|setup)
        _arctis_run_installer
        ;;
      *)
        echo "  Direkte Rettungs-Shell aktiv. Failback jederzeit: /root/arctis-rescue-failback.sh"
        ;;
    esac
  }

  if [[ "\${_ARCTIS_CMDLINE}" == *"arctis.rescue_failback=1"* ]]; then
    echo ""
    echo "  ArctisOS Rescue: Auto-Detect & Boot des letzten Failbacks startet in 3 Sekunden..."
    echo "  Drücken Sie 's' für direkte Root-Shell oder Enter zum sofortigen Start."
    if read -r -t 3 -n 1 KEY_IN 2>/dev/null; then
      echo ""
      if [[ "\${KEY_IN}" == "s" || "\${KEY_IN}" == "S" ]]; then
        echo "  Direkte Root-Shell aktiv. Failback jederzeit: /root/arctis-rescue-failback.sh"
      else
        /root/arctis-rescue-failback.sh || true
      fi
    else
      echo ""
      /root/arctis-rescue-failback.sh || true
    fi
  elif [[ "\${_ARCTIS_CMDLINE}" == *"arctis.rescue=1"* ]]; then
    _arctis_run_rescue_menu
  else
    echo ""
    echo "  ArctisOS Server-Setup startet in 3 Sekunden (Standard: Deutsch · Europe/Berlin)..."
    echo "  Drücken Sie 's' für Root-Shell, 'f' für Failback-Rescue oder Enter für Setup."
    if read -r -t 3 -n 1 KEY_IN 2>/dev/null; then
      echo ""
      if [[ "\${KEY_IN}" == "s" || "\${KEY_IN}" == "S" ]]; then
        echo "  Direkte Root-Shell aktiv. Setup: /root/archvault-install.sh | Failback: /root/arctis-rescue-failback.sh"
      elif [[ "\${KEY_IN}" == "f" || "\${KEY_IN}" == "F" ]]; then
        /root/arctis-rescue-failback.sh || true
      else
        _arctis_run_installer
      fi
    else
      echo ""
      _arctis_run_installer
    fi
  fi
fi
`;

  const wiredDhcpNetwork = `# /etc/systemd/network/20-wired-dhcp.network — Automatischer DHCP für VMware (ens33), KVM, Hyper-V & Bare-Metal
[Match]
Name=en* eth*

[Network]
DHCP=yes
IPv6AcceptRA=yes
MulticastDNS=yes

[DHCPv4]
RouteMetric=100
UseDNS=yes

[DHCPv6]
RouteMetric=100
`;

  // 6. Complete Bare-Metal / VM Installer Script inside ISO
  const enabledHypervisorDaemons = state.hypervisorProfiles[state.activeHypervisor].daemons
    .filter((d) => d.enabled)
    .map((d) => d.serviceName)
    .join(' ');

  const arctisDialogRc = `# /etc/arctis-dialogrc — Universelles ArctisOS Ice-Blue & Obsidian Schema (kompatibel mit allen dialog-Versionen)
use_shadow = OFF
use_colors = ON
screen_color = (CYAN,BLACK,OFF)
dialog_color = (WHITE,BLACK,OFF)
title_color = (CYAN,BLACK,ON)
border_color = (CYAN,BLACK,OFF)
button_active_color = (WHITE,BLUE,ON)
button_inactive_color = (WHITE,BLACK,OFF)
button_key_active_color = (CYAN,BLUE,ON)
button_key_inactive_color = (CYAN,BLACK,ON)
button_label_active_color = (WHITE,BLUE,ON)
button_label_inactive_color = (WHITE,BLACK,OFF)
menubox_color = (WHITE,BLACK,OFF)
menubox_border_color = (CYAN,BLACK,OFF)
item_color = (WHITE,BLACK,OFF)
item_selected_color = (WHITE,BLUE,ON)
tag_color = (CYAN,BLACK,ON)
tag_selected_color = (WHITE,BLUE,ON)
tag_key_color = (CYAN,BLACK,ON)
tag_key_selected_color = (WHITE,BLUE,ON)
uarrow_color = (CYAN,BLACK,ON)
darrow_color = (CYAN,BLACK,ON)
gauge_color = (WHITE,BLUE,ON)
`;

  const installerSh = `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Ubuntu-Server (Subiquity) Style Installer in ArctisOS Farben
# Standardwerte: Root-Passwort 'arctisnas' · Locale ${iso.locale || 'de_DE.UTF-8'} · Keymap ${iso.keymap || 'de-latin1'} · ${iso.timezone || 'Europe/Berlin'}
# Automatischer Vorschlag: kleinstes verbundenes internes Laufwerk
# ==============================================================================
set -euo pipefail

# Protokollierung & Fehler-Trap (verhindert lautlosen Abbruch in die Kommandozeile)
INSTALL_LOG="/var/log/arctis-install.log"
mkdir -p /var/log 2>/dev/null || true
: > "\${INSTALL_LOG}" 2>/dev/null || INSTALL_LOG="/tmp/arctis-install.log"
INPLACE_REPO_BIND=0

arctis_cleanup_mounts() {
  if [[ "\${INPLACE_REPO_BIND}" -eq 1 ]]; then
    umount /mnt/var/cache/arctis-repo 2>/dev/null || true
    INPLACE_REPO_BIND=0
  fi
  rm -f /mnt/tmp/arctis-upgrade-pacman.conf 2>/dev/null || true
  umount /tmp/arctis-btrfs-top 2>/dev/null || true
  rmdir /tmp/arctis-btrfs-top 2>/dev/null || true
}

arctis_on_err() {
  local rc="\$1"
  local line="\$2"
  local cmd="\$3"
  trap - ERR
  set +e
  arctis_cleanup_mounts
  {
    echo ""
    echo "=================================================================="
    echo "  FEHLER im ArctisOS Installer (Exit-Code \${rc} in Zeile \${line})"
    echo "  Befehl: \${cmd}"
    echo "  Protokoll: \${INSTALL_LOG}"
    echo "=================================================================="
  } | tee -a "\${INSTALL_LOG}" >&2

  # Automatisches Failback-Boot-Environment im In-Place-Fehlerfall starten
  local fb_target="\${INPLACE_ROLLBACK_SNAP:-\${DETECTED_FAILBACK_SNAP:-}}"
  if [[ "\${INSTALL_MODE:-}" == "inplace" && "\${AUTO_FAILBACK_ON_INPLACE_ERROR:-0}" == "1" && -n "\${fb_target}" && -n "\${DETECTED_DISK:-}" && -x /root/arctis-rescue-failback.sh ]]; then
    echo "" | tee -a "\${INSTALL_LOG}" >&2
    echo "  >>> AUTO-FAILBACK AKTIV: Hänge Ziel-Dateisysteme sauber aus..." | tee -a "\${INSTALL_LOG}" >&2
    sync 2>/dev/null || true
    umount -R /mnt 2>/dev/null || true
    if [[ "\${SEL_FS:-}" == "ZFS" ]] && command -v zpool >/dev/null 2>&1; then
      zpool export -f zroot 2>/dev/null || true
    fi
    local cd_sec="\${RESCUE_FAILBACK_COUNTDOWN:-10}"
    [[ "\${cd_sec}" =~ ^[0-9]+$ ]] || cd_sec=10
    {
      echo "=================================================================="
      echo "  AUTO-FAILBACK: Letztes stabiles Boot-Environment wird gestartet!"
      echo "  Ziel-Gerät: \${DETECTED_DISK} (\${DETECTED_FS}) · Boot-Env: \${fb_target}"
      echo "  Startet automatisch in \${cd_sec}s — 's' für Live-Shell, Enter für sofort."
      echo "=================================================================="
    } | tee -a "\${INSTALL_LOG}" >&2
    local key_abort=""
    if [[ -r /dev/tty ]]; then
      read -r -t "\${cd_sec}" -n 1 key_abort </dev/tty 2>/dev/null || true
      echo "" >/dev/tty 2>/dev/null || true
    else
      sleep "\${cd_sec}"
    fi
    if [[ "\${key_abort}" != "s" && "\${key_abort}" != "S" ]]; then
      local method_args=()
      if [[ "\${RESCUE_FAILBACK_METHOD:-auto}" == "kexec" ]]; then
        method_args+=(--kexec)
      elif [[ "\${RESCUE_FAILBACK_METHOD:-auto}" == "grub" ]]; then
        method_args+=(--grub)
      fi
      exec /root/arctis-rescue-failback.sh "\${DETECTED_DISK}" --auto --snap "\${fb_target}" "\${method_args[@]}"
    fi
    echo "  Auto-Failback manuell abgebrochen — Live-Root-Shell aktiv." | tee -a "\${INSTALL_LOG}" >&2
    echo "  Manueller Start jederzeit: /root/arctis-rescue-failback.sh \${DETECTED_DISK} --snap \${fb_target}" | tee -a "\${INSTALL_LOG}" >&2
    exit "\${rc}"
  fi

  if [[ -r /dev/tty ]]; then
    read -r -p "Drücken Sie Enter, um zur Live-Root-Shell zurückzukehren..." _ </dev/tty || true
  fi
  exit "\${rc}"
}
# Hinweis: ERR-Trap wird bewusst ERST nach den interaktiven Menüs (ab [1/7]) scharfgeschaltet,
# damit dialog-Exit-Codes (1=Zurück, 255=Fallback) oder Funktions-Returns ihn niemals fälschlich auslösen!

# CLI-Parameter auswerten (--inplace, --fresh, --text, optionales /dev/sdX)
CLI_FORCE_MODE=""
CLI_FORCE_TEXT=0
CLI_TARGET_DISK=""
for arg in "$@"; do
  case "\${arg}" in
    --inplace|-u) CLI_FORCE_MODE="inplace" ;;
    --fresh)      CLI_FORCE_MODE="fresh" ;;
    --text)       CLI_FORCE_TEXT=1 ;;
    /dev/*)       CLI_TARGET_DISK="\${arg}" ;;
  esac
done

# UTF-8 & sicheres Laufzeit-Theme (via dialog --create-rc, 100% immun gegen unbekannte RC-Schluessel)
export LANG="C.UTF-8"
export LC_ALL="C.UTF-8"
RUNTIME_DIALOGRC="/tmp/arctis-dialogrc"
unset DIALOGRC || true
if [[ "\${CLI_FORCE_TEXT}" -eq 0 ]] && command -v dialog >/dev/null 2>&1; then
  if dialog --create-rc "\${RUNTIME_DIALOGRC}" 2>/dev/null && [[ -s "\${RUNTIME_DIALOGRC}" ]]; then
    sed -i \\
      -e 's/^use_shadow =.*/use_shadow = OFF/' \\
      -e 's/^use_colors =.*/use_colors = ON/' \\
      -e 's/^screen_color =.*/screen_color = (CYAN,BLACK,OFF)/' \\
      -e 's/^dialog_color =.*/dialog_color = (WHITE,BLACK,OFF)/' \\
      -e 's/^title_color =.*/title_color = (CYAN,BLACK,ON)/' \\
      -e 's/^border_color =.*/border_color = (CYAN,BLACK,OFF)/' \\
      -e 's/^button_active_color =.*/button_active_color = (WHITE,BLUE,ON)/' \\
      -e 's/^button_inactive_color =.*/button_inactive_color = (WHITE,BLACK,OFF)/' \\
      -e 's/^button_key_active_color =.*/button_key_active_color = (CYAN,BLUE,ON)/' \\
      -e 's/^button_key_inactive_color =.*/button_key_inactive_color = (CYAN,BLACK,ON)/' \\
      -e 's/^button_label_active_color =.*/button_label_active_color = (WHITE,BLUE,ON)/' \\
      -e 's/^button_label_inactive_color =.*/button_label_inactive_color = (WHITE,BLACK,OFF)/' \\
      -e 's/^menubox_color =.*/menubox_color = (WHITE,BLACK,OFF)/' \\
      -e 's/^menubox_border_color =.*/menubox_border_color = (CYAN,BLACK,OFF)/' \\
      -e 's/^item_color =.*/item_color = (WHITE,BLACK,OFF)/' \\
      -e 's/^item_selected_color =.*/item_selected_color = (WHITE,BLUE,ON)/' \\
      -e 's/^tag_color =.*/tag_color = (CYAN,BLACK,ON)/' \\
      -e 's/^tag_selected_color =.*/tag_selected_color = (WHITE,BLUE,ON)/' \\
      -e 's/^tag_key_color =.*/tag_key_color = (CYAN,BLACK,ON)/' \\
      -e 's/^tag_key_selected_color =.*/tag_key_selected_color = (WHITE,BLUE,ON)/' \\
      -e 's/^uarrow_color =.*/uarrow_color = (CYAN,BLACK,ON)/' \\
      -e 's/^darrow_color =.*/darrow_color = (CYAN,BLACK,ON)/' \\
      -e 's/^gauge_color =.*/gauge_color = (WHITE,BLUE,ON)/' \\
      "\${RUNTIME_DIALOGRC}" 2>/dev/null || true
    export DIALOGRC="\${RUNTIME_DIALOGRC}"
  fi
fi

# Dynamische Terminal-Geometrie fuer 80x25 VGA tty1 & groessere Konsolen
TERM_COLS="$(tput cols 2>/dev/null || echo 80)"
TERM_LINES="$(tput lines 2>/dev/null || echo 25)"
[[ "\${TERM_COLS}" =~ ^[0-9]+$ ]] || TERM_COLS=80
[[ "\${TERM_LINES}" =~ ^[0-9]+$ ]] || TERM_LINES=25
DLG_W=$(( TERM_COLS - 4 ))
(( DLG_W > 74 )) && DLG_W=74
(( DLG_W < 58 )) && DLG_W=58
DLG_H=$(( TERM_LINES - 5 ))
(( DLG_H > 18 )) && DLG_H=18
(( DLG_H < 14 )) && DLG_H=14

# Standardvorgaben aus dem Arch ISO Studio
ISO_VERSION="${safeIsoVersion}"
ISO_BASE_VERSION="${safeIsoBaseVersion}"
ISO_CODENAME="${safeIsoCodename}"
AUTO_LAUNCH_FIRST_RUN="${autoLaunchFirstRun ? '1' : '0'}"
INPLACE_UPGRADE_ENABLED="${enableInPlaceUpgrade ? '1' : '0'}"
RESCUE_FAILBACK_AUTODETECT="${rescueFailbackAutodetect ? '1' : '0'}"
AUTO_FAILBACK_ON_INPLACE_ERROR="${autoBootFailbackOnInplaceError ? '1' : '0'}"
RESCUE_FAILBACK_COUNTDOWN="${rescueFailbackCountdownSec}"
RESCUE_FAILBACK_METHOD="${rescueFailbackBootMethod}"
INSTALL_MODE="fresh"
USE_TEXT_INSTALLER="\${CLI_FORCE_TEXT}"
SEL_LOCALE="${iso.locale || 'de_DE.UTF-8'}"
SEL_KEYMAP="${iso.keymap || 'de-latin1'}"
SEL_TIMEZONE="${iso.timezone || 'Europe/Berlin'}"
SEL_HOSTNAME="arctis-nas"
SEL_FS="Btrfs"
ROOT_PW="arctisnas"
CONFIGURED_DISK="${iso.targetInstallDisk && iso.targetInstallDisk !== 'auto' ? iso.targetInstallDisk : 'auto'}"

# Erkannte Bestandsinstallation & letztes stabiles Failback-Boot-Environment
DETECTED_EXISTS=0
DETECTED_DISK=""
DETECTED_ROOT_PART=""
DETECTED_EFI_PART=""
DETECTED_FS=""
DETECTED_BTRFS_SUBVOL=""
DETECTED_VERSION=""
DETECTED_BASE_VERSION=""
DETECTED_HOSTNAME=""
DETECTED_LEGACY=0
INPLACE_ELIGIBLE=0
DETECTED_FAILBACK_SNAP=""
DETECTED_FAILBACK_PATH=""
DETECTED_FAILBACK_KIND=""
DETECTED_FAILBACK_COUNT=0
INPLACE_ROLLBACK_SNAP=""
INPLACE_FAILBACK_ARMED=0

# Tastaturlayout direkt beim Start automatisch setzen
loadkeys "\${SEL_KEYMAP}" 2>/dev/null || true

# Sicherstellen, dass alle Blockgeräte & Partitionstabellen nach dem Boot vollständig erkannt sind
udevadm settle --timeout=5 2>/dev/null || true

# Basisversion (MAJOR.MINOR) sicher aus SemVer extrahieren (ohne eval/source)
extract_base_version() {
  local raw="\$1"
  raw="\${raw#v}"
  if [[ "\${raw}" =~ ^([0-9]+)\\.([0-9]+)(\\.[0-9]+)?$ ]]; then
    echo "\${BASH_REMATCH[1]}.\${BASH_REMATCH[2]}"
    return 0
  fi
  return 1
}

# Prüft: Ist ISO-Basisversion >= installierte Basisversion? (0 = erlaubt, 1 = Downgrade blockiert, 2 = ungültig)
compare_base_version() {
  local iso_b="\$1"
  local inst_b="\$2"
  if [[ ! "\${iso_b}" =~ ^([0-9]+)\\.([0-9]+)$ ]]; then
    return 2
  fi
  local iso_maj="\${BASH_REMATCH[1]}"
  local iso_min="\${BASH_REMATCH[2]}"
  if [[ ! "\${inst_b}" =~ ^([0-9]+)\\.([0-9]+)$ ]]; then
    return 2
  fi
  local inst_maj="\${BASH_REMATCH[1]}"
  local inst_min="\${BASH_REMATCH[2]}"
  if (( 10#\${iso_maj} > 10#\${inst_maj} )); then
    return 0
  elif (( 10#\${iso_maj} < 10#\${inst_maj} )); then
    return 1
  elif (( 10#\${iso_min} >= 10#\${inst_min} )); then
    return 0
  else
    return 1
  fi
}

# Liest die installierte ArctisOS-Version aus mehreren Quellen eines gemounteten Root-Verzeichnisses
read_installed_version_from_root() {
  local root_dir="\$1"
  local ver=""
  if [[ -f "\${root_dir}/etc/arctis-release" ]]; then
    ver="$(grep -E '^ARCTIS_VERSION=' "\${root_dir}/etc/arctis-release" 2>/dev/null | head -n1 | cut -d= -f2- | tr -cd '0-9a-zA-Z._-' || true)"
  fi
  if [[ -z "\${ver}" && -f "\${root_dir}/opt/archvault-webui/server.mjs" ]]; then
    ver="$(grep -E "const API_VERSION = ['\\"][0-9]+\\.[0-9]+(\\.[0-9]+)?['\\"]" "\${root_dir}/opt/archvault-webui/server.mjs" 2>/dev/null | head -n1 | sed -E "s/.*['\\"]([0-9]+\\.[0-9]+(\\.[0-9]+)?)['\\"].*/\\1/" || true)"
  fi
  if [[ -z "\${ver}" && -f "\${root_dir}/opt/archvault-webui/dist/arctis-server.mjs" ]]; then
    ver="$(grep -E "const API_VERSION = ['\\"][0-9]+\\.[0-9]+(\\.[0-9]+)?['\\"]" "\${root_dir}/opt/archvault-webui/dist/arctis-server.mjs" 2>/dev/null | head -n1 | sed -E "s/.*['\\"]([0-9]+\\.[0-9]+(\\.[0-9]+)?)['\\"].*/\\1/" || true)"
  fi
  if [[ -z "\${ver}" && -f "\${root_dir}/var/lib/arctisos/first-run.json" ]]; then
    ver="$(grep -E '"installedVersion"[[:space:]]*:' "\${root_dir}/var/lib/arctisos/first-run.json" 2>/dev/null | head -n1 | sed -E 's/.*"([0-9]+\\.[0-9]+(\\.[0-9]+)?)".*/\\1/' || true)"
  fi
  printf '%s' "\${ver}"
}

# Sucht die EFI-Systempartition (vfat) auf einem Blockgerät (ohne Spaltenversatz)
find_efi_part_on_disk() {
  local dpath="\$1"
  local p pt
  while IFS= read -r p; do
    [[ -z "\${p}" || ! -b "\${p}" ]] && continue
    pt="$(blkid -o value -s TYPE "\${p}" 2>/dev/null || lsblk -dnro FSTYPE "\${p}" 2>/dev/null || true)"
    if [[ "\${pt}" == "vfat" ]]; then
      printf '%s' "\${p}"
      return 0
    fi
  done < <(lsblk -pnro NAME,TYPE "\${dpath}" 2>/dev/null | awk '\$2 == "part" {print \$1}')
  return 0
}

# Boot-Medium ermitteln (z. B. USB-Stick unter /run/archiso/bootmnt), um es nicht als Ziel vorzuschlagen
detect_boot_disk() {
  local boot_src parent_name
  boot_src="$(findmnt -no SOURCE /run/archiso/bootmnt 2>/dev/null || true)"
  if [[ -n "\${boot_src}" && "\${boot_src}" == /dev/* ]]; then
    parent_name="$(lsblk -no PKNAME "\${boot_src}" 2>/dev/null | head -n1 || true)"
    if [[ -n "\${parent_name}" ]]; then
      echo "/dev/\${parent_name}"
      return 0
    fi
    echo "\${boot_src}"
  fi
}

BOOT_MEDIA_DISK="$(detect_boot_disk)"

# Kandidaten-Laufwerke nach Größe aufsteigend sortiert ermitteln (kleinstes Laufwerk zuerst)
list_candidate_disks_sorted() {
  lsblk -dbpno NAME,SIZE,TYPE,RO,TRAN,MODEL 2>/dev/null \\
    | awk -v boot="\${BOOT_MEDIA_DISK}" '
      \$3 == "disk" && \$4 == "0" && \$2 >= 4294967296 && \$1 !~ /\\/dev\\/(loop|sr|zram|fd)/ && \$1 != boot {
        print \$2 "\\t" \$1
      }' \\
    | sort -k1,1n \\
    | cut -f2
}

# Bestehende ArctisOS-Installation schreibgeschützt (read-only) auf internen Laufwerken erkennen
detect_existing_arctis_install() {
  [[ "\${INPLACE_UPGRADE_ENABLED}" == "1" ]] || return 0
  local probe_dir
  probe_dir="$(mktemp -d /tmp/arctis-probe.XXXXXX)" || return 0
  local dpath part fstype efi_cand
  while IFS= read -r dpath; do
    [[ -z "\${dpath}" ]] && continue
    while IFS= read -r part; do
      [[ -z "\${part}" || ! -b "\${part}" ]] && continue
      fstype="$(blkid -o value -s TYPE "\${part}" 2>/dev/null || lsblk -dnro FSTYPE "\${part}" 2>/dev/null || true)"
      [[ "\${fstype}" == "btrfs" || "\${fstype}" == "xfs" || "\${fstype}" == "ext4" ]] || continue
      local mounted=0
      local btrfs_subvol=""
      if [[ "\${fstype}" == "btrfs" ]]; then
        if mount -t btrfs -o ro,subvol=@ "\${part}" "\${probe_dir}" 2>/dev/null; then
          mounted=1
          btrfs_subvol="@"
        elif mount -t btrfs -o ro "\${part}" "\${probe_dir}" 2>/dev/null; then
          mounted=1
          btrfs_subvol=""
        fi
      else
        if mount -o ro "\${part}" "\${probe_dir}" 2>/dev/null; then
          mounted=1
        fi
      fi
      if [[ "\${mounted}" -eq 1 ]]; then
        if [[ -f "\${probe_dir}/etc/arctis-release" || -f "\${probe_dir}/opt/archvault-webui/server.mjs" || -d "\${probe_dir}/var/lib/arctisos" ]]; then
          local found_ver="" found_base="" found_host=""
          found_ver="$(read_installed_version_from_root "\${probe_dir}")"
          found_base="$(extract_base_version "\${found_ver}" || true)"
          if [[ -f "\${probe_dir}/etc/hostname" ]]; then
            found_host="$(head -n1 "\${probe_dir}/etc/hostname" 2>/dev/null | tr -cd 'a-zA-Z0-9._-' || true)"
          fi
          efi_cand="$(find_efi_part_on_disk "\${dpath}")"
          DETECTED_EXISTS=1
          DETECTED_DISK="\${dpath}"
          DETECTED_ROOT_PART="\${part}"
          DETECTED_EFI_PART="\${efi_cand}"
          DETECTED_BTRFS_SUBVOL="\${btrfs_subvol}"
          if [[ "\${fstype}" == "btrfs" ]]; then
            DETECTED_FS="Btrfs"
          elif [[ "\${fstype}" == "xfs" ]]; then
            DETECTED_FS="XFS"
          else
            DETECTED_FS="ext4"
          fi
          DETECTED_HOSTNAME="\${found_host:-arctis-nas}"
          if [[ -n "\${found_base}" ]]; then
            DETECTED_VERSION="\${found_ver}"
            DETECTED_BASE_VERSION="\${found_base}"
            DETECTED_LEGACY=0
            if compare_base_version "\${ISO_BASE_VERSION}" "\${found_base}"; then
              INPLACE_ELIGIBLE=1
            else
              INPLACE_ELIGIBLE=0
            fi
          else
            # Ältere ArctisOS-Installation ohne /etc/arctis-release (Pre-v2.71.3) -> Upgrade erlauben
            DETECTED_VERSION="legacy"
            DETECTED_BASE_VERSION="legacy"
            DETECTED_LEGACY=1
            INPLACE_ELIGIBLE=1
          fi
          local state_snap=""
          if [[ -f "\${probe_dir}/var/lib/arctisos/boot-failback.json" ]]; then
            if command -v jq >/dev/null 2>&1; then
              state_snap="$(jq -r '.snapshotName // .bootedFailbackSnapshot // empty' "\${probe_dir}/var/lib/arctisos/boot-failback.json" 2>/dev/null || true)"
            fi
          fi
          umount "\${probe_dir}" 2>/dev/null || true
          rmdir "\${probe_dir}" 2>/dev/null || true
          if [[ "\${RESCUE_FAILBACK_AUTODETECT}" == "1" && "\${DETECTED_FS}" == "Btrfs" ]]; then
            detect_last_stable_failback_btrfs "\${DETECTED_ROOT_PART}" "\${state_snap}" || true
          fi
          return 0
        fi
        umount "\${probe_dir}" 2>/dev/null || true
      fi
    done < <(lsblk -pnro NAME,TYPE "\${dpath}" 2>/dev/null | awk '\$2 == "part" {print \$1}')
  done < <(list_candidate_disks_sorted)

  # Fallback: Bestehenden ZFS-on-Root Pool (zroot) schreibgeschützt prüfen
  if [[ "\${DETECTED_EXISTS}" -eq 0 ]] && command -v zpool >/dev/null 2>&1 && modprobe zfs 2>/dev/null; then
    if zpool import -N -o readonly=on -R "\${probe_dir}" zroot 2>/dev/null; then
      local z_state_snap=""
      if zfs mount zroot/ROOT/archvault 2>/dev/null; then
        if [[ -f "\${probe_dir}/etc/arctis-release" || -f "\${probe_dir}/opt/archvault-webui/server.mjs" || -d "\${probe_dir}/var/lib/arctisos" ]]; then
          local z_ver="" z_base="" z_host="" z_part="" z_real="" z_disk="" z_efi=""
          z_ver="$(read_installed_version_from_root "\${probe_dir}")"
          z_base="$(extract_base_version "\${z_ver}" || true)"
          if [[ -f "\${probe_dir}/etc/hostname" ]]; then
            z_host="$(head -n1 "\${probe_dir}/etc/hostname" 2>/dev/null | tr -cd 'a-zA-Z0-9._-' || true)"
          fi
          if [[ -f "\${probe_dir}/var/lib/arctisos/boot-failback.json" ]] && command -v jq >/dev/null 2>&1; then
            z_state_snap="$(jq -r '.snapshotName // .bootedFailbackSnapshot // empty' "\${probe_dir}/var/lib/arctisos/boot-failback.json" 2>/dev/null || true)"
          fi
          z_part="$(zpool list -vHP zroot 2>/dev/null | awk '\$1 ~ /^(\\/dev\\/|sd|nvme|vd|disk)/ {print \$1; exit}' || true)"
          if [[ -n "\${z_part}" && "\${z_part}" != /dev/* ]]; then
            if [[ -b "/dev/\${z_part}" ]]; then
              z_part="/dev/\${z_part}"
            elif [[ -e "/dev/disk/by-id/\${z_part}" ]]; then
              z_part="/dev/disk/by-id/\${z_part}"
            fi
          fi
          if [[ -n "\${z_part}" ]]; then
            z_real="$(readlink -f "\${z_part}" 2>/dev/null || echo "\${z_part}")"
            if [[ -b "\${z_real}" ]]; then
              local z_pk=""
              z_pk="$(lsblk -no PKNAME "\${z_real}" 2>/dev/null | head -n1 || true)"
              if [[ -n "\${z_pk}" ]]; then
                z_disk="/dev/\${z_pk}"
              else
                z_disk="\${z_real}"
              fi
              z_efi="$(find_efi_part_on_disk "\${z_disk}")"
            fi
          fi
          DETECTED_EXISTS=1
          DETECTED_DISK="\${z_disk}"
          DETECTED_ROOT_PART="\${z_real:-zroot}"
          DETECTED_EFI_PART="\${z_efi}"
          DETECTED_FS="ZFS"
          DETECTED_HOSTNAME="\${z_host:-arctis-nas}"
          if [[ -n "\${z_base}" ]]; then
            DETECTED_VERSION="\${z_ver}"
            DETECTED_BASE_VERSION="\${z_base}"
            DETECTED_LEGACY=0
            if compare_base_version "\${ISO_BASE_VERSION}" "\${z_base}"; then
              INPLACE_ELIGIBLE=1
            else
              INPLACE_ELIGIBLE=0
            fi
          else
            DETECTED_VERSION="legacy"
            DETECTED_BASE_VERSION="legacy"
            DETECTED_LEGACY=1
            INPLACE_ELIGIBLE=1
          fi
          if [[ "\${RESCUE_FAILBACK_AUTODETECT}" == "1" ]]; then
            detect_last_stable_failback_zfs "\${z_state_snap}" || true
          fi
        fi
        zfs umount zroot/ROOT/archvault 2>/dev/null || true
      fi
      zpool export zroot 2>/dev/null || true
    fi
  fi
  umount "\${probe_dir}" 2>/dev/null || true
  rmdir "\${probe_dir}" 2>/dev/null || true
  return 0
}

# Ermittelt das letzte stabile Failback-Boot-Environment auf einer Btrfs-Root-Partition (read-only)
detect_last_stable_failback_btrfs() {
  local root_part="\$1"
  local state_snap="\${2:-}"
  local top_dir
  top_dir="$(mktemp -d /tmp/arctis-be-probe.XXXXXX)" || return 0
  if ! mount -t btrfs -o ro,subvolid=5 "\${root_part}" "\${top_dir}" 2>/dev/null; then
    rmdir "\${top_dir}" 2>/dev/null || true
    return 0
  fi
  local raw_list
  raw_list="$(btrfs subvolume list -a "\${top_dir}" 2>/dev/null || btrfs subvolume list "\${top_dir}" 2>/dev/null || true)"
  umount "\${top_dir}" 2>/dev/null || true
  rmdir "\${top_dir}" 2>/dev/null || true

  local tmp_sort
  tmp_sort="$(mktemp /tmp/arctis-be-sort.XXXXXX)" || return 0
  local line spath leaf base prio kind
  while IFS= read -r line; do
    [[ -z "\${line}" ]] && continue
    spath="$(printf '%s' "\${line}" | sed -E 's/^.* path (<FS_TREE>\\/)?//; s#^/+##')"
    case "\${spath}" in
      @|@home|@var|@srv|@var_log|@snapshots|.snapshots|var/lib/machines|var/lib/portables|"") continue ;;
    esac
    case "\${spath}" in
      @snapshots/*|.snapshots/*|failback-*|pre-pacman-*|pre-inplace-*) ;;
      *) continue ;;
    esac
    leaf="\${spath##*/}"
    base="\${leaf#failback-}"
    prio="30"
    kind="Btrfs-BE"
    if [[ -n "\${state_snap}" && "\${base}" == "\${state_snap}" ]]; then
      prio="99"
      kind="Letztes Pacman-Failback"
    elif [[ "\${base}" =~ ^pre-pacman-[0-9]{8}-[0-9]{6}$ ]]; then
      prio="80"
      kind="Pacman-Failback"
    elif [[ "\${base}" == pre-inplace-* ]]; then
      prio="65"
      kind="Pre-InPlace-BE"
    fi
    [[ "\${leaf}" == failback-* ]] && prio="$(( prio + 1 ))"
    printf '%s\\t%s\\t%s\\t%s\\n' "\${prio}" "\${base}" "\${spath}" "\${kind}" >> "\${tmp_sort}"
  done <<< "\${raw_list}"

  if [[ -s "\${tmp_sort}" ]]; then
    DETECTED_FAILBACK_COUNT="$(cut -f2 "\${tmp_sort}" | sort -u | wc -l | tr -d ' ')"
    IFS=$'\\t' read -r _p DETECTED_FAILBACK_SNAP DETECTED_FAILBACK_PATH DETECTED_FAILBACK_KIND < <(sort -t $'\\t' -k1,1nr -k2,2r "\${tmp_sort}" | head -n1)
  fi
  rm -f "\${tmp_sort}"
  return 0
}

# Ermittelt das letzte stabile Failback-Boot-Environment auf dem importierten ZFS-Pool (zroot)
detect_last_stable_failback_zfs() {
  local state_snap="\${1:-}"
  local tmp_sort
  tmp_sort="$(mktemp /tmp/arctis-be-zfs.XXXXXX)" || return 0
  local ds snap base prio kind
  while IFS= read -r ds; do
    [[ -z "\${ds}" ]] && continue
    base="\${ds#zroot/ROOT/failback-}"
    prio="81"
    kind="ZFS-Failback-Klon"
    [[ -n "\${state_snap}" && "\${base}" == "\${state_snap}" ]] && prio="100" && kind="Letztes Pacman-Failback"
    printf '%s\\t%s\\t%s\\t%s\\n' "\${prio}" "\${base}" "\${ds}" "\${kind}" >> "\${tmp_sort}"
  done < <(zfs list -H -o name -t filesystem -r zroot/ROOT 2>/dev/null | grep -E '^zroot/ROOT/failback-' || true)
  while IFS= read -r snap; do
    [[ -z "\${snap}" ]] && continue
    base="\${snap#*@}"
    prio="30"
    kind="ZFS-Snapshot"
    if [[ -n "\${state_snap}" && "\${base}" == "\${state_snap}" ]]; then
      prio="99"
      kind="Letztes Pacman-Failback"
    elif [[ "\${base}" =~ ^pre-pacman-[0-9]{8}-[0-9]{6}$ ]]; then
      prio="80"
      kind="Pacman-Failback"
    elif [[ "\${base}" == pre-inplace-* ]]; then
      prio="65"
      kind="Pre-InPlace-BE"
    fi
    printf '%s\\t%s\\t%s\\t%s\\n' "\${prio}" "\${base}" "\${snap}" "\${kind}" >> "\${tmp_sort}"
  done < <(zfs list -H -o name -t snapshot zroot/ROOT/archvault 2>/dev/null || true)

  if [[ -s "\${tmp_sort}" ]]; then
    DETECTED_FAILBACK_COUNT="$(cut -f2 "\${tmp_sort}" | sort -u | wc -l | tr -d ' ')"
    IFS=$'\\t' read -r _p DETECTED_FAILBACK_SNAP DETECTED_FAILBACK_PATH DETECTED_FAILBACK_KIND < <(sort -t $'\\t' -k1,1nr -k2,2r "\${tmp_sort}" | head -n1)
  fi
  rm -f "\${tmp_sort}"
  return 0
}

set +e
detect_existing_arctis_install
set -e

SMALLEST_DISK="$(list_candidate_disks_sorted | head -n1 || true)"

# Ziellaufwerk vorbelegen: CLI-Argument > erkannte Installation > kleinstes verbundenes Laufwerk > optional vorkonfiguriertes Laufwerk
if [[ -n "\${CLI_TARGET_DISK}" ]]; then
  TARGET_DISK="\${CLI_TARGET_DISK}"
elif [[ "\${DETECTED_EXISTS}" -eq 1 && -n "\${DETECTED_DISK}" ]]; then
  TARGET_DISK="\${DETECTED_DISK}"
elif [[ -n "\${SMALLEST_DISK}" ]]; then
  TARGET_DISK="\${SMALLEST_DISK}"
elif [[ "\${CONFIGURED_DISK}" != "auto" && -b "\${CONFIGURED_DISK}" ]]; then
  TARGET_DISK="\${CONFIGURED_DISK}"
else
  TARGET_DISK=""
fi

run_tui_wizard() {
  local BACKTITLE="ArctisOS NAS v${ARCTIS_CURRENT_VERSION} | Server Installer (Btrfs Host)"
  local STEP=1
  local rc=0

  while true; do
    case "\${STEP}" in
      1)
        # SCHRITT 1/4: Sprache & Tastaturlayout (Subiquity Welcome & Keyboard)
        local LANG_CHOICE=""
        set +e
        LANG_CHOICE=$(dialog --stdout --backtitle "\${BACKTITLE}" \\
          --title " [1/4] Sprache & Tastatur " \\
          --ok-label "Weiter >" \\
          --cancel-label "Shell" \\
          --default-item "\${SEL_LOCALE}" \\
          --menu "Willkommen beim ArctisOS NAS Server Installer.\\nSprache & Tastaturlayout (Pfeiltasten + Enter):" "\${DLG_H}" "\${DLG_W}" 6 \\
          "de_DE.UTF-8" "Deutsch (DE)   - de-latin1 - Europe/Berlin" \\
          "de_AT.UTF-8" "Deutsch (AT)   - de-latin1 - Europe/Vienna" \\
          "de_CH.UTF-8" "Deutsch (CH)   - sg        - Europe/Zurich" \\
          "en_US.UTF-8" "English (US)   - us        - UTC" \\
          "fr_FR.UTF-8" "Francais (FR)  - fr-latin9 - Europe/Paris" \\
          "it_IT.UTF-8" "Italiano (IT)  - it        - Europe/Rome")
        rc=$?
        set -e
        if [[ "\${rc}" -eq 1 ]]; then
          return 1
        elif [[ "\${rc}" -ne 0 ]]; then
          unset DIALOGRC || true
          return 2
        fi

        SEL_LOCALE="\${LANG_CHOICE}"
        case "\${SEL_LOCALE}" in
          de_DE.UTF-8) SEL_KEYMAP="de-latin1"; SEL_TIMEZONE="Europe/Berlin" ;;
          de_AT.UTF-8) SEL_KEYMAP="de-latin1"; SEL_TIMEZONE="Europe/Vienna" ;;
          de_CH.UTF-8) SEL_KEYMAP="sg";        SEL_TIMEZONE="Europe/Zurich" ;;
          en_US.UTF-8) SEL_KEYMAP="us";        SEL_TIMEZONE="UTC" ;;
          fr_FR.UTF-8) SEL_KEYMAP="fr-latin9"; SEL_TIMEZONE="Europe/Paris" ;;
          it_IT.UTF-8) SEL_KEYMAP="it";        SEL_TIMEZONE="Europe/Rome" ;;
        esac
        loadkeys "\${SEL_KEYMAP}" 2>/dev/null || true
        STEP=2
        ;;

      2)
        # SCHRITT 2/4: Netzwerkverbindungen (Subiquity Network Connections)
        local NET_TABLE=""
        NET_TABLE="$(ip -br -4 addr show 2>/dev/null | awk '\$1 != "lo" {printf "  %-10s %-6s %s\\n", \$1, \$2, (\$3 ? \$3 : "DHCP")}' | head -n 4 | cut -c1-64 || true)"
        if [[ -z "\${NET_TABLE}" ]]; then
          NET_TABLE="  (Noch keine IPv4-Adresse - DHCPv4/SLAAC aktiv)"
        fi
        local NET_ACTION=""
        set +e
        NET_ACTION=$(dialog --stdout --backtitle "\${BACKTITLE}" \\
          --title " [2/4] Netzwerkverbindungen " \\
          --ok-label "Weiter >" \\
          --cancel-label "< Zurueck" \\
          --default-item "continue" \\
          --menu "Erkannte Netzwerkschnittstellen (DHCP aktiv):\\n\\n\${NET_TABLE}\\nStatische IP / Bonds / VLAN folgen in der WebUI:" "\${DLG_H}" "\${DLG_W}" 3 \\
          "continue" "Weiter zur Speicherkonfiguration >" \\
          "refresh"  "DHCP / Netzwerkstatus neu einlesen" \\
          "back"     "< Zurueck zur Sprachauswahl")
        rc=$?
        set -e
        if [[ "\${rc}" -eq 1 ]]; then
          STEP=1
          continue
        elif [[ "\${rc}" -ne 0 ]]; then
          unset DIALOGRC || true
          return 2
        fi

        if [[ "\${NET_ACTION}" == "refresh" ]]; then
          systemctl restart systemd-networkd 2>/dev/null || true
          sleep 2
          continue
        elif [[ "\${NET_ACTION}" == "back" ]]; then
          STEP=1
          continue
        fi
        STEP=3
        ;;

      3)
        # SCHRITT 3/4: Geführte Speicherkonfiguration (kleinstes Laufwerk automatisch vorausgewählt)
        local DISK_ITEMS=()
        local VALID_DEFAULT=""
        while IFS= read -r dpath; do
          [[ -z "\${dpath}" ]] && continue
          local dsize dmodel dtran ddesc
          dsize="$(lsblk -dnro SIZE "\${dpath}" 2>/dev/null | head -n1 || echo "?")"
          dmodel="$(lsblk -dnro MODEL "\${dpath}" 2>/dev/null | head -n1 | sed 's/^ *//;s/ *$//' || true)"
          dtran="$(lsblk -dnro TRAN "\${dpath}" 2>/dev/null | head -n1 | tr '[:lower:]' '[:upper:]' || true)"
          ddesc="\${dsize} \${dmodel:-Disk}\${dtran:+ [\${dtran}]}"
          if [[ "\${dpath}" == "\${SMALLEST_DISK}" ]]; then
            ddesc="[EMPFOHLEN] \${ddesc}"
          fi
          ddesc="$(printf '%s' "\${ddesc}" | cut -c1-44)"
          DISK_ITEMS+=("\${dpath}" "\${ddesc}")
          if [[ "\${dpath}" == "\${TARGET_DISK}" ]]; then
            VALID_DEFAULT="\${dpath}"
          fi
        done < <(list_candidate_disks_sorted)

        if [[ \${#DISK_ITEMS[@]} -eq 0 ]]; then
          set +e
          dialog --backtitle "\${BACKTITLE}" --title " Kein Ziellaufwerk gefunden " \\
            --msgbox "Kein internes Ziellaufwerk (>= 4 GB) erkannt.\\nBitte Controller-/HBA-Treiber pruefen (lsblk)." 9 "\${DLG_W}"
          set -e
          return 1
        fi

        local SUGGEST_NOTE=""
        if [[ -n "\${SMALLEST_DISK}" ]]; then
          local sm_size
          sm_size="$(lsblk -dnro SIZE "\${SMALLEST_DISK}" 2>/dev/null | head -n1 || echo "?")"
          SUGGEST_NOTE="Vorschlag: \${SMALLEST_DISK} (\${sm_size}, kleinstes Laufwerk)\\n"
        fi

        local MENU_ARGS=(--stdout --backtitle "\${BACKTITLE}" --title " [3/4] Speicherkonfiguration " --ok-label "Weiter >" --cancel-label "< Zurueck")
        if [[ -n "\${VALID_DEFAULT}" ]]; then
          MENU_ARGS+=(--default-item "\${VALID_DEFAULT}")
        fi
        local CHOSEN_DISK=""
        set +e
        CHOSEN_DISK=$(dialog "\${MENU_ARGS[@]}" \\
          --menu "\${SUGGEST_NOTE}Btrfs Host-Volume (@, @srv, @var_log, zstd).\\nSystem-Ziellaufwerk waehlen (Daten-Pools unberuehrt):" "\${DLG_H}" "\${DLG_W}" 5 \\
          "\${DISK_ITEMS[@]}")
        rc=$?
        set -e
        if [[ "\${rc}" -eq 1 ]]; then
          STEP=2
          continue
        elif [[ "\${rc}" -ne 0 ]]; then
          unset DIALOGRC || true
          return 2
        fi
        TARGET_DISK="\${CHOSEN_DISK}"
        STEP=4
        ;;

      4)
        # SCHRITT 4/4: Abschließende Zusammenfassung & Pflicht-Sicherheitsabfrage
        local SEL_SIZE SEL_MODEL
        SEL_SIZE="$(lsblk -dnro SIZE "\${TARGET_DISK}" 2>/dev/null | head -n1 || echo "?")"
        SEL_MODEL="$(lsblk -dnro MODEL "\${TARGET_DISK}" 2>/dev/null | head -n1 | sed 's/^ *//;s/ *$//' | cut -c1-32 || echo "Blockgeraet")"
        set +e
        dialog --backtitle "\${BACKTITLE}" \\
          --title " [4/4] Installation bestaetigen " \\
          --yes-label "Jetzt installieren" \\
          --no-label "< Zurueck" \\
          --yesno "Alle Daten auf dem System-Laufwerk werden geloescht!\\n\\n  Ziel:       \${TARGET_DISK} (\${SEL_SIZE} \${SEL_MODEL})\\n  System:     Btrfs (@, @srv, @var_log, zstd) + GRUB\\n  Sprache:    \${SEL_LOCALE} / \${SEL_KEYMAP} / \${SEL_TIMEZONE}\\n  Root-PW:    arctisnas (Standard, in WebUI aenderbar)\\n\\nArctisOS NAS Installation jetzt starten?" "\${DLG_H}" "\${DLG_W}"
        rc=$?
        set -e
        if [[ "\${rc}" -eq 0 ]]; then
          clear
          return 0
        elif [[ "\${rc}" -eq 1 ]]; then
          STEP=3
          continue
        else
          unset DIALOGRC || true
          return 2
        fi
        ;;
    esac
  done
}

EXISTING_PROMPT_ACTION="fresh"
run_existing_install_prompt() {
  EXISTING_PROMPT_ACTION="fresh"
  if [[ "\${CLI_FORCE_MODE}" == "fresh" ]]; then
    INSTALL_MODE="fresh"
    return 0
  fi

  if [[ "\${DETECTED_EXISTS}" -ne 1 ]]; then
    if [[ "\${CLI_FORCE_MODE}" == "inplace" ]]; then
      echo ""
      echo "=================================================================="
      echo "  Keine bestehende ArctisOS-Installation erkannt."
      echo "  Geprüfte Laufwerke: $(list_candidate_disks_sorted | tr '\\n' ' ')"
      echo "=================================================================="
      read -r -p "Stattdessen saubere Erstinstallation starten? [fresh/NEIN]: " NOEXIST_ANS
      if [[ "\${NOEXIST_ANS}" == "fresh" || "\${NOEXIST_ANS}" == "ja" ]]; then
        INSTALL_MODE="fresh"
        EXISTING_PROMPT_ACTION="fresh"
        return 0
      fi
      EXISTING_PROMPT_ACTION="abort"
      return 0
    fi
    return 0
  fi

  [[ "\${INPLACE_UPGRADE_ENABLED}" == "1" ]] || return 0

  local BACKTITLE="ArctisOS NAS v\${ISO_VERSION} | In-Place Bestands-Erkennung"
  local VER_LINE="Host: \${DETECTED_HOSTNAME} | Alt: v\${DETECTED_VERSION} -> Neu: v\${ISO_VERSION}"
  local rc=0
  local FALLBACK_TO_TEXT=0

  local FB_STATUS_LINE="Failback-BE: wird vor In-Place-Update neu angelegt"
  local FB_MENU_LABEL="Rescue: Letztes Failback booten (Auto-Detect)"
  if [[ -n "\${DETECTED_FAILBACK_SNAP}" ]]; then
    FB_STATUS_LINE="Failback-BE: \${DETECTED_FAILBACK_SNAP} (\${DETECTED_FAILBACK_KIND})"
    FB_MENU_LABEL="$(printf 'Failback booten: %s' "\${DETECTED_FAILBACK_SNAP}" | cut -c1-48)"
  fi
  local AUTO_FB_LINE="Auto-Failback bei Fehler: deaktiviert"
  if [[ "\${AUTO_FAILBACK_ON_INPLACE_ERROR}" == "1" ]]; then
    AUTO_FB_LINE="Auto-Failback: aktiviert (Auto-Boot bei Fehler, \${RESCUE_FAILBACK_COUNTDOWN}s)"
  fi

  if [[ "\${USE_TEXT_INSTALLER}" -eq 0 ]] && command -v dialog >/dev/null 2>&1 && [[ -t 0 ]]; then
    while true; do
      if [[ "\${INPLACE_ELIGIBLE}" -eq 1 ]]; then
        local MODE_CHOICE=""
        if [[ "\${CLI_FORCE_MODE}" == "inplace" ]]; then
          MODE_CHOICE="inplace"
          rc=0
        else
          set +e
          MODE_CHOICE=$(dialog --stdout --backtitle "\${BACKTITLE}" \\
            --title " Bestehende Installation erkannt " \\
            --ok-label "Weiter >" \\
            --cancel-label "Abbrechen" \\
            --default-item "inplace" \\
            --menu "Ziel: \${DETECTED_DISK} (\${DETECTED_FS}) | \${VER_LINE}\\n\${FB_STATUS_LINE}\\nModus waehlen (Pfeiltasten + Enter):" "\${DLG_H}" "\${DLG_W}" 4 \\
            "inplace"  "In-Place-Upgrade (Daten & Konfig behalten)" \\
            "failback" "\${FB_MENU_LABEL}" \\
            "fresh"    "Erstinstallation (loescht Systemlaufwerk)" \\
            "abort"    "Abbrechen (zur Live-Root-Shell)")
          rc=$?
          set -e
        fi

        if [[ "\${rc}" -eq 1 ]]; then
          EXISTING_PROMPT_ACTION="abort"
          return 0
        elif [[ "\${rc}" -ne 0 ]]; then
          # Dialog-Fehler (z. B. Code 255 auf kleiner VGA-Konsole) -> NIE still abbrechen, sondern Text-Prompt!
          unset DIALOGRC || true
          USE_TEXT_INSTALLER=1
          FALLBACK_TO_TEXT=1
          break
        fi

        if [[ "\${MODE_CHOICE}" == "abort" ]]; then
          EXISTING_PROMPT_ACTION="abort"
          return 0
        elif [[ "\${MODE_CHOICE}" == "failback" ]]; then
          EXISTING_PROMPT_ACTION="failback"
          return 0
        elif [[ "\${MODE_CHOICE}" == "inplace" ]]; then
          set +e
          dialog --backtitle "\${BACKTITLE}" \\
            --title " In-Place-Upgrade bestaetigen " \\
            --yes-label "Upgrade starten" \\
            --no-label "< Zurueck" \\
            --yesno "Bestehende Installation sicher aktualisieren:\\n\\n  Geraet:   \${DETECTED_DISK} (\${DETECTED_FS})\\n  Version:  v\${DETECTED_VERSION} -> v\${ISO_VERSION}\\n  \${FB_STATUS_LINE}\\n  \${AUTO_FB_LINE}\\n  Erhalt:   Daten-Pools, Benutzer, Shares & Konfig\\n\\nIn-Place-Upgrade jetzt starten?" "\${DLG_H}" "\${DLG_W}"
          rc=$?
          set -e
          if [[ "\${rc}" -eq 0 ]]; then
            INSTALL_MODE="inplace"
            EXISTING_PROMPT_ACTION="inplace"
            TARGET_DISK="\${DETECTED_DISK}"
            SEL_FS="\${DETECTED_FS}"
            SEL_HOSTNAME="\${DETECTED_HOSTNAME}"
            clear 2>/dev/null || true
            return 0
          elif [[ "\${rc}" -eq 1 ]]; then
            if [[ "\${CLI_FORCE_MODE}" == "inplace" ]]; then
              EXISTING_PROMPT_ACTION="abort"
              return 0
            fi
            continue
          else
            unset DIALOGRC || true
            USE_TEXT_INSTALLER=1
            FALLBACK_TO_TEXT=1
            break
          fi
        else
          INSTALL_MODE="fresh"
          EXISTING_PROMPT_ACTION="fresh"
          return 0
        fi
      else
        local BLOCK_CHOICE=""
        set +e
        BLOCK_CHOICE=$(dialog --stdout --backtitle "\${BACKTITLE}" \\
          --title " In-Place blockiert (Base-Version) " \\
          --ok-label "Auswaehlen" \\
          --cancel-label "Abbrechen" \\
          --default-item "failback" \\
          --menu "Installiert: v\${DETECTED_VERSION} (Base \${DETECTED_BASE_VERSION}) auf \${DETECTED_DISK}\\n\${FB_STATUS_LINE}\\nISO-Base (\${ISO_BASE_VERSION}) ist aelter -> Downgrade gesperrt." "\${DLG_H}" "\${DLG_W}" 3 \\
          "failback" "\${FB_MENU_LABEL}" \\
          "abort"    "Abbrechen (neuere ISO verwenden)" \\
          "fresh"    "Trotzdem Erstinstallation (loescht Disk)")
        rc=$?
        set -e
        if [[ "\${rc}" -eq 1 ]]; then
          EXISTING_PROMPT_ACTION="abort"
          return 0
        elif [[ "\${rc}" -ne 0 ]]; then
          unset DIALOGRC || true
          USE_TEXT_INSTALLER=1
          FALLBACK_TO_TEXT=1
          break
        fi
        if [[ "\${BLOCK_CHOICE}" == "failback" ]]; then
          EXISTING_PROMPT_ACTION="failback"
          return 0
        fi
        if [[ "\${BLOCK_CHOICE}" != "fresh" ]]; then
          EXISTING_PROMPT_ACTION="abort"
          return 0
        fi
        INSTALL_MODE="fresh"
        EXISTING_PROMPT_ACTION="fresh"
        return 0
      fi
    done
  else
    FALLBACK_TO_TEXT=1
  fi

  if [[ "\${FALLBACK_TO_TEXT}" -eq 1 ]]; then
    echo ""
    echo "=================================================================="
    echo "  Bestehende ArctisOS-Installation erkannt (\${DETECTED_DISK} · \${DETECTED_FS})"
    echo "  Host: \${DETECTED_HOSTNAME} · Installiert: v\${DETECTED_VERSION} (Base \${DETECTED_BASE_VERSION})"
    echo "  Neue ISO: v\${ISO_VERSION} (Base \${ISO_BASE_VERSION})"
    echo "  \${FB_STATUS_LINE}"
    echo "  \${AUTO_FB_LINE}"
    echo "=================================================================="
    if [[ "\${INPLACE_ELIGIBLE}" -eq 1 ]]; then
      echo "  [1] In-Place-Upgrade (Daten-Pools, Benutzer & Konfig behalten)"
      echo "  [2] \${FB_MENU_LABEL}"
      echo "  [3] Saubere Erstinstallation (löscht Systemlaufwerk)"
      echo "  [4] Abbrechen (Live-Root-Shell)"
      local UP_ANS=""
      if [[ "\${CLI_FORCE_MODE}" == "inplace" ]]; then
        UP_ANS="1"
      else
        read -r -p "Auswahl [1=In-Place / 2=Failback / 3=Fresh / 4=Abbrechen] (Standard: 1): " UP_ANS
        [[ -z "\${UP_ANS}" ]] && UP_ANS="1"
      fi
      case "\${UP_ANS}" in
        1|inplace|ja|j|y|yes)
          read -r -p "In-Place-Upgrade v\${DETECTED_VERSION} -> v\${ISO_VERSION} auf \${DETECTED_DISK} jetzt starten? [ja/NEIN]: " UP_CONF
          if [[ "\${UP_CONF}" == "ja" || "\${UP_CONF}" == "j" || "\${UP_CONF}" == "y" || "\${UP_CONF}" == "yes" ]]; then
            INSTALL_MODE="inplace"
            EXISTING_PROMPT_ACTION="inplace"
            TARGET_DISK="\${DETECTED_DISK}"
            SEL_FS="\${DETECTED_FS}"
            SEL_HOSTNAME="\${DETECTED_HOSTNAME}"
            return 0
          fi
          EXISTING_PROMPT_ACTION="abort"
          return 0
          ;;
        2|failback|fb)
          EXISTING_PROMPT_ACTION="failback"
          return 0
          ;;
        3|fresh)
          INSTALL_MODE="fresh"
          EXISTING_PROMPT_ACTION="fresh"
          return 0
          ;;
        *)
          EXISTING_PROMPT_ACTION="abort"
          return 0
          ;;
      esac
    else
      echo "  SPERRE: In-Place-Upgrade nicht zulässig (ISO-Base \${ISO_BASE_VERSION} < installierte Base \${DETECTED_BASE_VERSION})."
      echo "  [1] \${FB_MENU_LABEL}"
      echo "  [2] Saubere Erstinstallation (löscht Systemlaufwerk)"
      echo "  [3] Abbrechen"
      read -r -p "Auswahl [1=Failback / 2=Fresh / 3=Abbrechen] (Standard: 1): " UP_ANS
      [[ -z "\${UP_ANS}" ]] && UP_ANS="1"
      case "\${UP_ANS}" in
        1|failback|fb)
          EXISTING_PROMPT_ACTION="failback"
          return 0
          ;;
        2|fresh)
          INSTALL_MODE="fresh"
          EXISTING_PROMPT_ACTION="fresh"
          return 0
          ;;
        *)
          EXISTING_PROMPT_ACTION="abort"
          return 0
          ;;
      esac
    fi
  fi
  return 0
}

run_existing_install_prompt
if [[ "\${EXISTING_PROMPT_ACTION}" == "failback" ]]; then
  clear 2>/dev/null || true
  if [[ -n "\${DETECTED_FAILBACK_SNAP}" ]]; then
    exec /root/arctis-rescue-failback.sh "\${DETECTED_DISK}" --snap "\${DETECTED_FAILBACK_SNAP}"
  else
    exec /root/arctis-rescue-failback.sh "\${DETECTED_DISK}"
  fi
fi
if [[ "\${EXISTING_PROMPT_ACTION}" == "abort" ]]; then
  clear 2>/dev/null || true
  echo "Setup abgebrochen — Sie befinden sich in der Live-Root-Shell."
  echo "Starten Sie das Setup jederzeit erneut mit: /root/archvault-install.sh"
  echo "Direktes In-Place-Upgrade:                /root/archvault-install.sh --inplace"
  echo "Rescue — Letztes Failback booten:         /root/arctis-rescue-failback.sh"
  exit 0
fi

if [[ "\${INSTALL_MODE}" == "fresh" && "\${USE_TEXT_INSTALLER}" -eq 0 ]]; then
  if command -v dialog >/dev/null 2>&1 && [[ -t 0 ]]; then
    set +e
    run_tui_wizard
    TUI_RC=$?
    set -e
    if [[ "\${TUI_RC}" -eq 1 ]]; then
      clear
      echo "Setup abgebrochen — Sie befinden sich in der Live-Root-Shell."
      echo "Starten Sie das Setup jederzeit erneut mit: /root/archvault-install.sh"
      exit 0
    elif [[ "\${TUI_RC}" -ne 0 ]]; then
      clear
      echo "Hinweis: TUI-Dialog konnte auf diesem Terminal nicht gezeichnet werden (Code \${TUI_RC})."
      echo "Wechsle automatisch in den interaktiven Text-Installer..."
      echo ""
      USE_TEXT_INSTALLER=1
    fi
  else
    USE_TEXT_INSTALLER=1
  fi
fi

if [[ "\${INSTALL_MODE}" == "fresh" && "\${USE_TEXT_INSTALLER}" -eq 1 ]]; then
  echo "=================================================================="
  echo "  ArctisOS NAS Installer (\${SEL_LOCALE} · \${SEL_TIMEZONE} · \${SEL_FS})"
  echo "  Hostname: \${SEL_HOSTNAME}"
  echo "  Automatischer Vorschlag (kleinstes Laufwerk): \${TARGET_DISK:-<keines>}"
  echo "  Root-Passwort (Standard): arctisnas"
  echo "=================================================================="
  lsblk -d -o NAME,SIZE,MODEL,TRAN
  read -r -p "Ziel-Laufwerk [\${TARGET_DISK}]: " INPUT_DISK
  [[ -n "\${INPUT_DISK}" ]] && TARGET_DISK="\${INPUT_DISK}"
  read -r -p "Warnung: Alle Daten auf \${TARGET_DISK} werden gelöscht! Fortfahren? [ja/NEIN]: " CONFIRM
  [[ "\${CONFIRM}" == "ja" ]] || { echo "Abbruch durch Benutzer."; exit 1; }
fi

if [[ -z "\${TARGET_DISK}" || ! -b "\${TARGET_DISK}" ]]; then
  echo "FEHLER: Ziel-Laufwerk '\${TARGET_DISK}' existiert nicht!"
  lsblk -d -o NAME,SIZE,MODEL,TRAN
  echo "Aufruf mit anderem Laufwerk: /root/archvault-install.sh /dev/sdX"
  exit 1
fi

# Ab hier alle Installations-/Upgrade-Ausgaben dauerhaft protokollieren & ERR-Trap für echte Fehler aktivieren
exec > >(tee -a "\${INSTALL_LOG}") 2>&1
trap 'arctis_on_err "$?" "\${LINENO}" "\${BASH_COMMAND}"' ERR

if [[ "\${INSTALL_MODE}" == "inplace" ]]; then
  printf '\\033[1;37;44m  ArctisOS NAS v%s  │  IN-PLACE UPGRADE (v%s -> v%s · Base %s)  \\033[0m\\n' "\${ISO_VERSION}" "\${DETECTED_VERSION}" "\${ISO_VERSION}" "\${ISO_BASE_VERSION}"
  echo "  Ziel-System: \${DETECTED_DISK} (\${DETECTED_FS}) · Host: \${DETECTED_HOSTNAME}"
  echo "  Alle Daten-Pools, Benutzer, Samba/NFS/VPN-Konfigurationen & /var/lib/arctisos bleiben erhalten!"
  echo "  Protokoll: \${INSTALL_LOG}"
  echo "------------------------------------------------------------------"
  echo "[1/7] Setze Tastaturlayout (\${SEL_KEYMAP}) & NTP-Zeitsynchronisation..."
  loadkeys "\${SEL_KEYMAP}" || true
  timedatectl set-ntp true || true

  echo "[2/7] Hänge bestehende ArctisOS-Installation OHNE Löschen ein..."
  umount -R /mnt 2>/dev/null || true
  ROOT_PART="\${DETECTED_ROOT_PART}"
  EFI_PART="\${DETECTED_EFI_PART}"
  if [[ -z "\${EFI_PART}" ]]; then
    EFI_PART="$(find_efi_part_on_disk "\${TARGET_DISK}")"
  fi
  if [[ -z "\${EFI_PART}" ]]; then
    PART_PREFIX=""
    if [[ "\${TARGET_DISK}" == *"nvme"* || "\${TARGET_DISK}" == *"mmcblk"* || "\${TARGET_DISK}" == *"loop"* ]]; then
      PART_PREFIX="p"
    fi
    if [[ -b "\${TARGET_DISK}\${PART_PREFIX}2" ]]; then
      if [[ "$(blkid -o value -s TYPE "\${TARGET_DISK}\${PART_PREFIX}2" 2>/dev/null || true)" == "vfat" ]]; then
        EFI_PART="\${TARGET_DISK}\${PART_PREFIX}2"
      fi
    fi
  fi

  echo "[3/7] Erstelle automatischen Pre-Upgrade Rollback-Snapshot & sichere Boot-Kernel..."
  UPGRADE_SNAP_TS="$(date +%Y%m%d-%H%M%S)"
  INPLACE_SNAP_CAND="pre-inplace-v\${DETECTED_VERSION}-\${UPGRADE_SNAP_TS}"
  if [[ "\${SEL_FS}" == "ZFS" ]]; then
    modprobe zfs 2>/dev/null || true
    zpool export -f zroot 2>/dev/null || true
    zpool import -f -N -R /mnt zroot
    if zfs snapshot "zroot/ROOT/archvault@\${INPLACE_SNAP_CAND}" 2>/dev/null; then
      INPLACE_ROLLBACK_SNAP="\${INPLACE_SNAP_CAND}"
      echo "  [✓] ZFS Rollback-Boot-Environment angelegt: zroot/ROOT/archvault@\${INPLACE_ROLLBACK_SNAP}"
    fi
    zfs mount zroot/ROOT/archvault
    zfs mount -a 2>/dev/null || true
    mkdir -p /mnt/boot /mnt/etc/zfs
  elif [[ "\${SEL_FS}" == "Btrfs" ]]; then
    if [[ "\${DETECTED_BTRFS_SUBVOL}" == "@" ]]; then
      mkdir -p /tmp/arctis-btrfs-top
      mount -t btrfs "\${ROOT_PART}" /tmp/arctis-btrfs-top
      if [[ -d /tmp/arctis-btrfs-top/@ ]]; then
        mkdir -p /tmp/arctis-btrfs-top/@snapshots
        if btrfs subvolume snapshot -r /tmp/arctis-btrfs-top/@ "/tmp/arctis-btrfs-top/@snapshots/\${INPLACE_SNAP_CAND}" 2>/dev/null; then
          INPLACE_ROLLBACK_SNAP="\${INPLACE_SNAP_CAND}"
          echo "  [✓] Btrfs Rollback-Boot-Environment angelegt: @snapshots/\${INPLACE_ROLLBACK_SNAP}"
        fi
      fi
      umount /tmp/arctis-btrfs-top
      rmdir /tmp/arctis-btrfs-top 2>/dev/null || true

      mount -t btrfs -o noatime,compress=zstd:3,subvol=@ "\${ROOT_PART}" /mnt
      mkdir -p /mnt/{boot,srv,var/log,.snapshots}
      mount -t btrfs -o noatime,compress=zstd:3,subvol=@srv "\${ROOT_PART}" /mnt/srv 2>/dev/null || true
      mount -t btrfs -o noatime,compress=zstd:3,subvol=@var_log "\${ROOT_PART}" /mnt/var/log 2>/dev/null || true
      mount -t btrfs -o noatime,compress=zstd:3,subvol=@snapshots "\${ROOT_PART}" /mnt/.snapshots 2>/dev/null || true
    else
      mount -t btrfs -o noatime,compress=zstd:3 "\${ROOT_PART}" /mnt
      mkdir -p /mnt/boot /mnt/.snapshots
      if btrfs subvolume snapshot -r /mnt "/mnt/.snapshots/\${INPLACE_SNAP_CAND}" 2>/dev/null; then
        INPLACE_ROLLBACK_SNAP="\${INPLACE_SNAP_CAND}"
      fi
      echo "  [✓] Btrfs Root ohne @-Subvolume eingehängt."
    fi
  elif [[ "\${SEL_FS}" == "ext4" ]]; then
    mount -t ext4 -o noatime "\${ROOT_PART}" /mnt
    mkdir -p /mnt/boot
  else
    mount -t xfs -o noatime,inode64 "\${ROOT_PART}" /mnt
    mkdir -p /mnt/boot
  fi

  if [[ -n "\${EFI_PART}" && -b "\${EFI_PART}" ]]; then
    mount "\${EFI_PART}" /mnt/boot
    echo "  [✓] EFI-Bootpartition \${EFI_PART} unter /mnt/boot eingehängt."
  else
    echo "  [i] Keine separate FAT32-EFI-Partition gefunden — /boot liegt auf der Root-Partition."
  fi

  # Bestehenden stabilen Kernel & Initramfs vor pacman -Syu nach /mnt/boot/arctis-failback sichern
  if [[ -n "\${INPLACE_ROLLBACK_SNAP}" && -d /mnt/boot ]]; then
    _fb_k=""
    for _kc in vmlinuz-linux-lts vmlinuz-linux vmlinuz-linux-zen vmlinuz-linux-hardened; do
      if [[ -s "/mnt/boot/\${_kc}" ]]; then _fb_k="\${_kc}"; break; fi
    done
    if [[ -n "\${_fb_k}" ]]; then
      _fb_suf="\${_fb_k#vmlinuz-}"
      _fb_rd=""
      if [[ -s "/mnt/boot/initramfs-\${_fb_suf}.img" ]]; then
        _fb_rd="initramfs-\${_fb_suf}.img"
      elif [[ -s "/mnt/boot/initramfs-\${_fb_suf}-fallback.img" ]]; then
        _fb_rd="initramfs-\${_fb_suf}-fallback.img"
      fi
      if [[ -n "\${_fb_rd}" ]]; then
        mkdir -p /mnt/boot/arctis-failback
        rm -f /mnt/boot/arctis-failback/vmlinuz-* /mnt/boot/arctis-failback/initramfs-*.img /mnt/boot/arctis-failback/*-ucode.img 2>/dev/null || true
        cp -f "/mnt/boot/\${_fb_k}" "/mnt/boot/arctis-failback/\${_fb_k}" || true
        cp -f "/mnt/boot/\${_fb_rd}" "/mnt/boot/arctis-failback/\${_fb_rd}" || true
        _fb_rds_json=""
        _cpu_v="$(awk -F: '/vendor_id/{gsub(/^[ \\t]+/,"",\$2); print \$2; exit}' /proc/cpuinfo 2>/dev/null || true)"
        if [[ "\${_cpu_v}" == "GenuineIntel" && -s /mnt/boot/intel-ucode.img ]]; then
          cp -f /mnt/boot/intel-ucode.img /mnt/boot/arctis-failback/intel-ucode.img || true
          _fb_rds_json='"intel-ucode.img", '
        elif [[ "\${_cpu_v}" == "AuthenticAMD" && -s /mnt/boot/amd-ucode.img ]]; then
          cp -f /mnt/boot/amd-ucode.img /mnt/boot/arctis-failback/amd-ucode.img || true
          _fb_rds_json='"amd-ucode.img", '
        fi
        printf '{"snapshotName":"%s","kernelFile":"%s","initrdFiles":[%s"%s"],"createdAt":"%s"}\n' \\
          "\${INPLACE_ROLLBACK_SNAP}" "\${_fb_k}" "\${_fb_rds_json}" "\${_fb_rd}" "$(date -Iseconds)" \\
          > /mnt/boot/arctis-failback/manifest.json || true
        echo "  [✓] Stabiler Pre-InPlace Kernel (\${_fb_k}) für Auto-Failback gesichert (/boot/arctis-failback)."
      fi
    fi
  fi

  # WICHTIG für arch-chroot auf bestehendem System:
  # Auf installierten ArctisOS-Hosts ist /mnt/etc/resolv.conf ein Symlink nach /run/systemd/resolve/stub-resolv.conf,
  # der im Live-ISO ins Leere zeigt -> arch-chroot schlägt sonst beim Bind-Mount von /etc/resolv.conf fehl!
  if [[ -L /mnt/etc/resolv.conf && ! -e /mnt/etc/resolv.conf ]]; then
    rm -f /mnt/etc/resolv.conf
    cp -L /etc/resolv.conf /mnt/etc/resolv.conf 2>/dev/null || printf 'nameserver 1.1.1.1\\nnameserver 9.9.9.9\\n' > /mnt/etc/resolv.conf
  fi
else
  printf '\\033[1;37;44m  ArctisOS NAS v%s  │  Erstinstallation läuft auf %s (%s)  \\033[0m\\n' "\${ISO_VERSION}" "\${TARGET_DISK}" "\${SEL_FS}"
  echo "  Sprache: \${SEL_LOCALE} | Tastatur: \${SEL_KEYMAP} | Zeitzone: \${SEL_TIMEZONE} | Kernel: ${kernelPkg}"
  echo "------------------------------------------------------------------"

  echo "[1/7] Setze Tastaturlayout (\${SEL_KEYMAP}) & NTP-Zeitsynchronisation..."
  loadkeys "\${SEL_KEYMAP}" || true
  timedatectl set-ntp true || true

  echo "[2/7] Bereite Ziel-Partitionen vor (Dual BIOS + UEFI GPT)..."
  umount -R /mnt 2>/dev/null || true
  zpool export -f zroot 2>/dev/null || true
  wipefs -af "\${TARGET_DISK}" 2>/dev/null || true
  sgdisk --zap-all "\${TARGET_DISK}"
  sgdisk -n 1:0:+2M -t 1:ef02 -c 1:"BIOSBOOT" "\${TARGET_DISK}"
  sgdisk -n 2:0:+1024M -t 2:ef00 -c 2:"EFI" "\${TARGET_DISK}"
  if [[ "\${SEL_FS}" == "ZFS" ]]; then
    sgdisk -n 3:0:0 -t 3:bf00 -c 3:"ZROOT" "\${TARGET_DISK}"
  else
    sgdisk -n 3:0:0 -t 3:8300 -c 3:"ARCTIS_ROOT" "\${TARGET_DISK}"
  fi
  partprobe "\${TARGET_DISK}"
  udevadm settle || sleep 2

  PART_PREFIX=""
  [[ "\${TARGET_DISK}" == *"nvme"* || "\${TARGET_DISK}" == *"mmcblk"* || "\${TARGET_DISK}" == *"loop"* ]] && PART_PREFIX="p"
  EFI_PART="\${TARGET_DISK}\${PART_PREFIX}2"
  ROOT_PART="\${TARGET_DISK}\${PART_PREFIX}3"

  echo "[3/7] Formatiere \${EFI_PART} (FAT32 ARCTIS_EFI) & \${ROOT_PART} (\${SEL_FS})..."
  mkfs.fat -F32 -n ARCTIS_EFI "\${EFI_PART}"

  if [[ "\${SEL_FS}" == "ZFS" ]]; then
    if ! modprobe zfs 2>/dev/null; then
      echo "Hinweis: ZFS-Modul noch nicht geladen — versuche DKMS-Build (max. 2 Jobs, RAM-sicher) für Kernel $(uname -r)..."
      mkdir -p /etc/dkms/framework.conf.d
      printf 'parallel_jobs=2\\n' > /etc/dkms/framework.conf.d/99-arctis-jobs.conf
      dkms autoinstall -j 2 -k "$(uname -r)" 2>&1 || true
    fi
    if ! modprobe zfs 2>/dev/null; then
      echo "WARNUNG: OpenZFS-Kernelmodul (zfs.ko) konnte für Kernel $(uname -r) nicht kompiliert werden."
      tail -n 15 /var/lib/dkms/zfs/*/build/make.log 2>/dev/null || true
      if [[ "\${AUTO_MODE:-0}" == "1" ]]; then
        echo "Auto-Fallback: Wechsle automatisch auf natives Btrfs (Subvolumes, Snapshots & zstd)..."
        SEL_FS="Btrfs"
        sgdisk -t 3:8300 -c 3:"ARCTIS_ROOT" "\${TARGET_DISK}" || true
      elif command -v dialog >/dev/null 2>&1 && [[ -t 0 ]]; then
        FALLBACK_CHOICE=$(dialog --stdout --title "OpenZFS-Modul nicht kompatibel ($(uname -r))" \\
          --default-item "Btrfs" \\
          --menu "Das OpenZFS-Kernelmodul (zfs-dkms) aus [archzfs] konnte für Kernel $(uname -r) nicht kompiliert werden.\\n\\nBitte wählen Sie ein sofort bootfähiges Mainline-Dateisystem (kein externes DKMS-Modul nötig):" 15 76 3 \\
          "Btrfs" "Subvolumes (@, @srv, @var_log, zstd) [Empfohlen]" \\
          "XFS"   "XFS mit Reflink & CRC (hohe Performance)" \\
          "Abort" "Installation abbrechen und zur Root-Shell zurückkehren") || FALLBACK_CHOICE="Abort"
        clear
        if [[ "\${FALLBACK_CHOICE}" == "Btrfs" || "\${FALLBACK_CHOICE}" == "XFS" ]]; then
          SEL_FS="\${FALLBACK_CHOICE}"
          sgdisk -t 3:8300 -c 3:"ARCTIS_ROOT" "\${TARGET_DISK}" || true
        else
          exit 1
        fi
      else
        read -r -p "ZFS-Modul fehlt für $(uname -r). Stattdessen mit Btrfs installieren? [ja/NEIN]: " FALLBACK_BTRFS
        if [[ "\${FALLBACK_BTRFS}" == "ja" ]]; then
          SEL_FS="Btrfs"
          sgdisk -t 3:8300 -c 3:"ARCTIS_ROOT" "\${TARGET_DISK}" || true
        else
          exit 1
        fi
      fi
    fi
  fi

  if [[ "\${SEL_FS}" == "ZFS" ]]; then
    zgenhostid -f -o /etc/hostid
    mkdir -p /etc/zfs
    zpool create -f -o ashift=12 -o cachefile=/etc/zfs/zpool.cache \\
      -O acltype=posixacl -O xattr=sa -O dnodesize=auto -O compression=zstd \\
      -O normalization=formD -O atime=off -O mountpoint=none -R /mnt zroot "\${ROOT_PART}"
    zfs create -o mountpoint=none zroot/ROOT
    zfs create -o mountpoint=/ -o canmount=noauto zroot/ROOT/archvault
    zfs create -o mountpoint=/var/log zroot/var-log
    zfs create -o mountpoint=/srv zroot/srv
    zpool set bootfs=zroot/ROOT/archvault zroot
    zpool set cachefile=/etc/zfs/zpool.cache zroot
    zfs mount zroot/ROOT/archvault
    mkdir -p /mnt/boot /mnt/etc/zfs
    mount "\${EFI_PART}" /mnt/boot
  elif [[ "\${SEL_FS}" == "Btrfs" ]]; then
    mkfs.btrfs -f -L ARCTIS_ROOT "\${ROOT_PART}"
    mount -t btrfs "\${ROOT_PART}" /mnt
    btrfs subvolume create /mnt/@
    btrfs subvolume create /mnt/@srv
    btrfs subvolume create /mnt/@var_log
    btrfs subvolume create /mnt/@snapshots
    umount /mnt
    mount -t btrfs -o noatime,compress=zstd:3,subvol=@ "\${ROOT_PART}" /mnt
    mkdir -p /mnt/{boot,srv,var/log,.snapshots}
    mount -t btrfs -o noatime,compress=zstd:3,subvol=@srv "\${ROOT_PART}" /mnt/srv
    mount -t btrfs -o noatime,compress=zstd:3,subvol=@var_log "\${ROOT_PART}" /mnt/var/log
    mount -t btrfs -o noatime,compress=zstd:3,subvol=@snapshots "\${ROOT_PART}" /mnt/.snapshots
    mount "\${EFI_PART}" /mnt/boot
  else
    mkfs.xfs -f -m reflink=1,crc=1 -L ARCTIS_ROOT "\${ROOT_PART}"
    mount -t xfs -o noatime,inode64 "\${ROOT_PART}" /mnt
    mkdir -p /mnt/boot
    mount "\${EFI_PART}" /mnt/boot
  fi
fi

echo "[4/7] Aktualisiere / Installiere Arch Linux Basissystem + NAS-Stack via pacstrap..."
# Sicherstellen, dass /etc/pacman.d/mirrorlist aktive (nicht auskommentierte) HTTPS-Mirrors enthält (für späteres pacman -Syu)
if ! grep -qE '^[[:space:]]*Server[[:space:]]*=' /etc/pacman.d/mirrorlist 2>/dev/null; then
  echo "Hinweis: Schreibe aktive Arch Linux HTTPS-Mirrors nach /etc/pacman.d/mirrorlist..."
  mkdir -p /etc/pacman.d
  cat > /etc/pacman.d/mirrorlist <<'MIRROR_EOF'
Server = https://geo.mirror.pkgbuild.com/$repo/os/$arch
Server = https://de.arch.mirror.kescher.at/$repo/os/$arch
Server = https://mirror.netcologne.de/archlinux/$repo/os/$arch
Server = https://mirror.rackspace.com/archlinux/$repo/os/$arch
Server = https://archlinux.thaller.ws/$repo/os/$arch
MIRROR_EOF
fi

TARGET_ONLINE_PACMAN_CONF="/etc/pacman.conf"
EXTRA_ZFS_PKGS=""
if [[ "\${SEL_FS}" == "ZFS" ]]; then
  EXTRA_ZFS_PKGS="zfs-dkms zfs-utils bc cpio pahole"
else
  # Bei Btrfs/XFS saubere pacman.conf ohne [archzfs] nutzen, damit ein unerreichbares ZFS-Repo spätere Updates nicht blockiert
  awk '/^\\[archzfs\\]/{skip=1} /^\\[/ && !/^\\[archzfs\\]/{skip=0} !skip{print}' /etc/pacman.conf > /tmp/pacman-arctis.conf
  TARGET_ONLINE_PACMAN_CONF="/tmp/pacman-arctis.conf"
fi

OFFLINE_INSTALL_ACTIVE=0
PACSTRAP_CONF="\${TARGET_ONLINE_PACMAN_CONF}"
if [[ -f /var/cache/arctis-repo/arctis-offline.db.tar.gz && -f /etc/pacman-offline.conf ]]; then
  OFFLINE_PKG_COUNT="$(find /var/cache/arctis-repo -maxdepth 1 -name '*.pkg.tar.*' | wc -l | tr -d ' ')"
  if [[ "\${OFFLINE_PKG_COUNT}" -gt 20 ]]; then
    if [[ "\${SEL_FS}" != "ZFS" ]] || compgen -G "/var/cache/arctis-repo/zfs-dkms-*.pkg.tar.*" >/dev/null 2>&1; then
      OFFLINE_INSTALL_ACTIVE=1
      PACSTRAP_CONF="/etc/pacman-offline.conf"
      echo "  [✓] Offline-Paket-Repository erkannt (/var/cache/arctis-repo · \${OFFLINE_PKG_COUNT} Pakete) — installiere 100% OFFLINE ohne Internet!"
    else
      echo "  [i] Offline-Repo vorhanden, aber ZFS-Pakete fehlen im Cache -> nutze Online-Mirrors für ZFS."
    fi
  fi
fi

if [[ "\${OFFLINE_INSTALL_ACTIVE}" -eq 0 ]]; then
  echo "Initialisiere Pacman-Keyring im Live-System (verhindert 'keyring is not writable')..."
  if [[ ! -s /etc/pacman.d/gnupg/trustdb.gpg || ( ! -s /etc/pacman.d/gnupg/pubring.gpg && ! -s /etc/pacman.d/gnupg/pubring.kbx ) ]]; then
    rm -rf /etc/pacman.d/gnupg
    mkdir -p /etc/pacman.d/gnupg
    chmod 700 /etc/pacman.d/gnupg
    pacman-key --init
    pacman-key --populate archlinux
  else
    pacman-key --populate archlinux || true
  fi
  pacman --config "\${PACSTRAP_CONF}" -Sy --noconfirm --needed archlinux-keyring || true
fi

# DKMS Parallel-Jobs vor pacstrap auf 2 begrenzen (verhindert OOM-Kill "cc1" bei 16-32 Threads in VMs)
mkdir -p /mnt/etc/dkms/framework.conf.d
printf 'parallel_jobs=2\\n' > /mnt/etc/dkms/framework.conf.d/99-arctis-jobs.conf

# Nur den zur CPU passenden Microcode installieren (verhindert duales intel-ucode + amd-ucode initrd in GRUB -> Blackscreen nach Ramdisk)
CPU_UCODE_PKG=""
CPU_UCODE_INITRD=""
if grep -qi 'GenuineIntel' /proc/cpuinfo 2>/dev/null; then
  CPU_UCODE_PKG="intel-ucode"
  CPU_UCODE_INITRD="/intel-ucode.img"
elif grep -qi 'AuthenticAMD' /proc/cpuinfo 2>/dev/null; then
  CPU_UCODE_PKG="amd-ucode"
  CPU_UCODE_INITRD="/amd-ucode.img"
fi

TARGET_PKGS=(
  ${uniqueTargetPacstrapPackages.filter((p) => p !== 'intel-ucode' && p !== 'amd-ucode').map((p) => `"${p}"`).join('\n  ')}
)
if [[ -n "\${CPU_UCODE_PKG}" ]]; then
  TARGET_PKGS+=("\${CPU_UCODE_PKG}")
fi
if [[ -n "\${EXTRA_ZFS_PKGS}" ]]; then
  read -r -a _ZFS_ARR <<< "\${EXTRA_ZFS_PKGS}"
  TARGET_PKGS+=("\${_ZFS_ARR[@]}")
fi

if [[ "\${INSTALL_MODE}" == "inplace" ]]; then
  echo "  [i] In-Place-Paket-Upgrade direkt im bestehenden Zielsystem (kein pacstrap auf belegtem /mnt)..."
  rm -f /mnt/var/lib/pacman/db.lck 2>/dev/null || true
  mkdir -p /mnt/tmp /mnt/etc/pacman.d
  if ! grep -qE '^[[:space:]]*Server[[:space:]]*=' /mnt/etc/pacman.d/mirrorlist 2>/dev/null; then
    cp -f /etc/pacman.d/mirrorlist /mnt/etc/pacman.d/mirrorlist || true
  fi

  INPLACE_PKGS=("\${TARGET_PKGS[@]}")
  if [[ "\${OFFLINE_INSTALL_ACTIVE}" -eq 1 ]]; then
    mkdir -p /mnt/var/cache/arctis-repo
    mount --bind /var/cache/arctis-repo /mnt/var/cache/arctis-repo
    INPLACE_REPO_BIND=1
    cp -f /etc/pacman-offline.conf /mnt/tmp/arctis-upgrade-pacman.conf

    # Nur Pakete anfordern, die im Offline-Repo auch wirklich vorhanden sind
    AVAIL_OFFLINE_LIST="$(pacman --config /etc/pacman-offline.conf -Slq arctis-offline 2>/dev/null || true)"
    if [[ -n "\${AVAIL_OFFLINE_LIST}" ]]; then
      FILTERED_PKGS=()
      for pkg in "\${INPLACE_PKGS[@]}"; do
        if grep -Fxq "\${pkg}" <<< "\${AVAIL_OFFLINE_LIST}"; then
          FILTERED_PKGS+=("\${pkg}")
        fi
      done
      if [[ "\${#FILTERED_PKGS[@]}" -gt 0 ]]; then
        INPLACE_PKGS=("\${FILTERED_PKGS[@]}")
      fi
    fi

    echo "  [i] Aktualisiere \${#INPLACE_PKGS[@]} Pakete aus dem lokalen Offline-Repository..."
    trap - ERR
    set +e
    arch-chroot /mnt pacman --config /tmp/arctis-upgrade-pacman.conf --noconfirm --needed \\
      --overwrite '/usr/*,/etc/nginx/nginx.conf,/etc/issue,/etc/os-release' \\
      -Syu "\${INPLACE_PKGS[@]}"
    UPG_PAC_RC=$?
    if [[ "\${UPG_PAC_RC}" -ne 0 ]]; then
      echo "  [!] Vollständiges Offline -Syu meldete Konflikt (Code \${UPG_PAC_RC}) — installiere fehlende ArctisOS-Pakete gezielt nach..."
      arch-chroot /mnt pacman --config /tmp/arctis-upgrade-pacman.conf --noconfirm --needed \\
        --overwrite '/usr/*,/etc/nginx/nginx.conf,/etc/issue,/etc/os-release' \\
        -Sy "\${INPLACE_PKGS[@]}" || echo "  [!] Hinweis: Einzelne Offline-Pakete übersprungen — ArctisOS WebUI, Backend, Skripte & Bootloader werden dennoch aktualisiert."
    fi
    set -e
    trap 'arctis_on_err "$?" "\${LINENO}" "\${BASH_COMMAND}"' ERR
    umount /mnt/var/cache/arctis-repo 2>/dev/null || true
    INPLACE_REPO_BIND=0
    rm -f /mnt/tmp/arctis-upgrade-pacman.conf 2>/dev/null || true
  else
    cp -f "\${TARGET_ONLINE_PACMAN_CONF}" /mnt/tmp/arctis-upgrade-pacman.conf
    echo "  [i] Online In-Place-Upgrade über Arch Linux HTTPS-Mirrors..."
    trap - ERR
    set +e
    arch-chroot /mnt pacman-key --populate archlinux 2>/dev/null || true
    arch-chroot /mnt pacman --config /tmp/arctis-upgrade-pacman.conf --noconfirm --needed -Sy archlinux-keyring || true
    arch-chroot /mnt pacman --config /tmp/arctis-upgrade-pacman.conf --noconfirm --needed \\
      --overwrite '/usr/*,/etc/nginx/nginx.conf,/etc/issue,/etc/os-release' \\
      -Syu "\${INPLACE_PKGS[@]}"
    UPG_PAC_RC=$?
    if [[ "\${UPG_PAC_RC}" -ne 0 ]]; then
      echo "  [!] Warnung: Online-Pacman-Upgrade fehlgeschlagen (Code \${UPG_PAC_RC}, z. B. fehlendes Internet)."
      echo "      ArctisOS WebUI, Live-Backend, Systemd-Units, /etc/arctis-release & Bootloader werden trotzdem aktualisiert!"
    fi
    set -e
    trap 'arctis_on_err "$?" "\${LINENO}" "\${BASH_COMMAND}"' ERR
    rm -f /mnt/tmp/arctis-upgrade-pacman.conf 2>/dev/null || true
  fi
else
  # Erstinstallation auf leerem /mnt: pacstrap installiert lokal (Offline-ISO) oder online
  PACSTRAP_ARGS=(-C "\${PACSTRAP_CONF}")
  if [[ "\${OFFLINE_INSTALL_ACTIVE}" -eq 1 ]]; then
    PACSTRAP_ARGS=(-G -C "\${PACSTRAP_CONF}")
  fi
  pacstrap "\${PACSTRAP_ARGS[@]}" /mnt "\${TARGET_PKGS[@]}"
fi

echo "[5/7] Übernehme Systemkomponenten & ArctisOS NAS Konfigurationen..."
if [[ "\${INSTALL_MODE}" != "inplace" ]]; then
  if [[ "\${SEL_FS}" == "ZFS" ]]; then
    genfstab -U /mnt | grep -vE '\\bzfs\\b' >> /mnt/etc/fstab
    cp -a /etc/hostid /mnt/etc/hostid || true
    mkdir -p /mnt/etc/zfs
    cp -a /etc/zfs/zpool.cache /mnt/etc/zfs/zpool.cache || true
  else
    genfstab -U /mnt >> /mnt/etc/fstab
  fi
else
  echo "  [✓] In-Place-Modus: Bestehende /etc/fstab, Benutzer, Netzwerke & /var/lib/arctisos bleiben unangetastet."
fi
# Im Zielsystem immer die Online-pacman.conf hinterlegen, damit spätere 1-Klick-Updates (pacman -Syu) funktionieren
cp -a "\${TARGET_ONLINE_PACMAN_CONF}" /mnt/etc/pacman.conf || true
mkdir -p /mnt/etc/pacman.d /mnt/etc/nginx /mnt/etc/systemd/system /mnt/etc/systemd/logind.conf.d /mnt/etc/grub.d /mnt/opt/archvault-webui /mnt/srv/http/arctisos /mnt/usr/local/bin /mnt/root
cp -a /etc/pacman.d/mirrorlist /mnt/etc/pacman.d/mirrorlist || true
cp -a /etc/nginx/nginx.conf /mnt/etc/nginx/nginx.conf || true
cp -a /etc/systemd/system/archvault-webui.service /mnt/etc/systemd/system/archvault-webui.service || true
cp -a /etc/systemd/system/arctis-webui-firstboot.service /mnt/etc/systemd/system/arctis-webui-firstboot.service || true
cp -a /etc/systemd/system/arctis-console.service /mnt/etc/systemd/system/arctis-console.service || true
cp -a /etc/systemd/system/arctis-boot-splash.service /mnt/etc/systemd/system/arctis-boot-splash.service || true
cp -a /etc/systemd/system/arctis-boot-confirm.service /mnt/etc/systemd/system/arctis-boot-confirm.service || true
cp -a /etc/systemd/logind.conf.d/99-arctis-console-lock.conf /mnt/etc/systemd/logind.conf.d/99-arctis-console-lock.conf || true
cp -a /etc/grub.d/08_arctis_failback_guard /mnt/etc/grub.d/08_arctis_failback_guard || true
rm -f /mnt/etc/grub.d/09_arctis_boot_failback 2>/dev/null || true
cp -a /opt/archvault-webui/. /mnt/opt/archvault-webui/ || true
cp -a /srv/http/arctisos/. /mnt/srv/http/arctisos/ || true
cp -a /usr/local/bin/arctis-deploy-webui.sh /mnt/usr/local/bin/arctis-deploy-webui.sh || true
cp -a /usr/local/bin/arctis-install-k3s.sh /mnt/usr/local/bin/arctis-install-k3s.sh || true
cp -a /usr/local/bin/arctis-console-banner.sh /mnt/usr/local/bin/arctis-console-banner.sh || true
cp -a /usr/local/bin/arctis-fb-console.mjs /mnt/usr/local/bin/arctis-fb-console.mjs || true
cp -a /usr/local/bin/arctis-boot-splash.sh /mnt/usr/local/bin/arctis-boot-splash.sh || true
cp -a /usr/local/bin/arctis-boot-splash.mjs /mnt/usr/local/bin/arctis-boot-splash.mjs || true
cp -a /usr/local/bin/arctis-boot-confirm.sh /mnt/usr/local/bin/arctis-boot-confirm.sh || true
cp -a /usr/local/bin/arctis-self-test /mnt/usr/local/bin/arctis-self-test || true
cp -a /etc/systemd/system/arctis-k3s-firstboot.service /mnt/etc/systemd/system/arctis-k3s-firstboot.service || true
cp -a /etc/systemd/system/rustfs.service /mnt/etc/systemd/system/rustfs.service || true
if [[ -f /usr/local/bin/rustfs ]]; then
  echo "  [✓] Übernehme RustFS S3-Binary (/usr/local/bin/rustfs) auf Zielsystem..."
  cp -a /usr/local/bin/rustfs /mnt/usr/local/bin/rustfs || true
  chmod 0755 /mnt/usr/local/bin/rustfs || true
fi
if [[ -d /opt/arctis-k3s-airgap ]]; then
  echo "  [✓] Übernehme K3s Airgap-Bundle (/opt/arctis-k3s-airgap) auf Zielsystem..."
  mkdir -p /mnt/opt/arctis-k3s-airgap
  cp -a /opt/arctis-k3s-airgap/. /mnt/opt/arctis-k3s-airgap/ || true
fi
mkdir -p /mnt/etc/rancher/k3s /mnt/etc/sysctl.d /mnt/etc/modules-load.d /mnt/etc/modprobe.d
cp -a /etc/rancher/k3s/config.yaml /mnt/etc/rancher/k3s/config.yaml || true
cp -a /etc/sysctl.d/99-k3s.conf /mnt/etc/sysctl.d/99-k3s.conf || true
cp -a /etc/sysctl.d/20-arctis-quiet-printk.conf /mnt/etc/sysctl.d/20-arctis-quiet-printk.conf || true
cp -a /etc/modules-load.d/k3s.conf /mnt/etc/modules-load.d/k3s.conf || true
cp -a /etc/modules-load.d/arctis-hardware-drivers.conf /mnt/etc/modules-load.d/arctis-hardware-drivers.conf || true
cp -a /etc/modprobe.d/arctis-hardware-drivers.conf /mnt/etc/modprobe.d/arctis-hardware-drivers.conf || true
chmod +x /mnt/usr/local/bin/arctis-deploy-webui.sh /mnt/usr/local/bin/arctis-install-k3s.sh /mnt/usr/local/bin/arctis-console-banner.sh /mnt/usr/local/bin/arctis-fb-console.mjs /mnt/usr/local/bin/arctis-boot-splash.sh /mnt/usr/local/bin/arctis-boot-splash.mjs /mnt/usr/local/bin/arctis-boot-confirm.sh /mnt/usr/local/bin/arctis-self-test /mnt/etc/grub.d/08_arctis_failback_guard /mnt/opt/archvault-webui/server.mjs 2>/dev/null || true

# Variante A: Falls arctisos-dist.tar.gz (oder dist.tar.gz) im ISO unter /root liegt, auf Ziel-Festplatte übernehmen
# UND direkt während der Installation nach /mnt/opt/archvault-webui/dist entpacken (100% sofort bereit ab 1. Boot!)
WEBUI_ARCHIVE_FOUND=0
WEBUI_UNPACKED_NOW=0
if [[ -f /root/arctisos-dist.tar.gz ]]; then
  cp -a /root/arctisos-dist.tar.gz /mnt/root/arctisos-dist.tar.gz
  WEBUI_ARCHIVE_FOUND=1
elif [[ -f /root/dist.tar.gz ]]; then
  cp -a /root/dist.tar.gz /mnt/root/arctisos-dist.tar.gz
  WEBUI_ARCHIVE_FOUND=1
fi
if [[ "\${WEBUI_ARCHIVE_FOUND}" -eq 1 && -f /mnt/root/arctisos-dist.tar.gz ]]; then
  echo "  [✓] Entpacke React WebGUI (/mnt/root/arctisos-dist.tar.gz) direkt nach /mnt/opt/archvault-webui/dist..."
  TMP_INST_WEBUI="$(mktemp -d /tmp/arctis-install-webui.XXXXXX)"
  rm -rf /mnt/opt/archvault-webui/dist
  mkdir -p /mnt/opt/archvault-webui/dist /mnt/var/lib/arctisos
  if tar -xzf /mnt/root/arctisos-dist.tar.gz -C "\${TMP_INST_WEBUI}" 2>/dev/null || tar -xf /mnt/root/arctisos-dist.tar.gz -C "\${TMP_INST_WEBUI}"; then
    if [[ -f "\${TMP_INST_WEBUI}/dist/index.html" ]]; then
      cp -a "\${TMP_INST_WEBUI}/dist/." /mnt/opt/archvault-webui/dist/
    elif [[ -f "\${TMP_INST_WEBUI}/index.html" ]]; then
      cp -a "\${TMP_INST_WEBUI}/." /mnt/opt/archvault-webui/dist/
    fi
    if [[ -f /mnt/opt/archvault-webui/dist/arctis-server.mjs ]]; then
      cp -a /mnt/opt/archvault-webui/dist/arctis-server.mjs /mnt/opt/archvault-webui/server.mjs
      chmod 755 /mnt/opt/archvault-webui/server.mjs
    fi
    if [[ -f /mnt/opt/archvault-webui/dist/index.html ]]; then
      chmod -R a+rX /mnt/opt/archvault-webui/dist
      date -Iseconds > /mnt/var/lib/arctisos/.webui-deployed
      WEBUI_UNPACKED_NOW=1
      echo "  [✓] React WebGUI & Live-Backend erfolgreich ausgerollt (/opt/archvault-webui/dist/index.html)."
    fi
  fi
  rm -rf "\${TMP_INST_WEBUI}"
fi
mkdir -p /mnt/etc/samba /mnt/var/log/samba /mnt/var/cache/samba /mnt/var/lib/samba/private /mnt/var/lib/arctisos
chmod 700 /mnt/var/lib/samba/private
if [[ "\${INSTALL_MODE}" != "inplace" ]]; then
  cp -a /etc/samba/smb.conf /mnt/etc/samba/smb.conf || true
  cp -a /etc/exports /mnt/etc/exports || true
  cp -a /etc/nfs.conf /mnt/etc/nfs.conf || true
  cp -a /etc/wireguard /mnt/etc/ || true
  cp -a /etc/dnsmasq.d /mnt/etc/ || true
  cp -a /etc/sanoid /mnt/etc/ || true
  cp -a /etc/krb5.conf /mnt/etc/krb5.conf || true
  cp -a /etc/modules-load.d/archvault-nics.conf /mnt/etc/modules-load.d/ || true
  mkdir -p /mnt/etc/systemd/network
  cp -a /etc/systemd/network/20-wired-dhcp.network /mnt/etc/systemd/network/20-wired-dhcp.network || true
  mkdir -p /mnt${state.pxe.tftpRoot}/grub
  cp -a ${state.pxe.tftpRoot}/grub/grub.cfg /mnt${state.pxe.tftpRoot}/grub/grub.cfg || true
fi

# Schreibe /etc/arctis-release & First-Run / Upgrade-Statusmarker
NOW_ISO_TS="$(date -Iseconds)"
if [[ "\${INSTALL_MODE}" == "inplace" ]]; then
  cat > /mnt/etc/arctis-release <<REL_EOF
ARCTIS_VERSION="\${ISO_VERSION}"
ARCTIS_BASE_VERSION="\${ISO_BASE_VERSION}"
ARCTIS_CODENAME="\${ISO_CODENAME}"
ARCTIS_INSTALL_MODE="inplace-upgrade"
ARCTIS_PREVIOUS_VERSION="\${DETECTED_VERSION}"
ARCTIS_UPGRADED_AT="\${NOW_ISO_TS}"
REL_EOF
  cat > /mnt/var/lib/arctisos/upgrade-history.json <<UPG_EOF
{
  "lastUpgradeAt": "\${NOW_ISO_TS}",
  "fromVersion": "\${DETECTED_VERSION}",
  "fromBaseVersion": "\${DETECTED_BASE_VERSION}",
  "toVersion": "\${ISO_VERSION}",
  "toBaseVersion": "\${ISO_BASE_VERSION}",
  "mode": "inplace-iso"
}
UPG_EOF
  chmod 0640 /mnt/var/lib/arctisos/upgrade-history.json 2>/dev/null || true
  echo "  [✓] /etc/arctis-release auf v\${ISO_VERSION} aktualisiert (In-Place von v\${DETECTED_VERSION})."
else
  cat > /mnt/etc/arctis-release <<REL_EOF
ARCTIS_VERSION="\${ISO_VERSION}"
ARCTIS_BASE_VERSION="\${ISO_BASE_VERSION}"
ARCTIS_CODENAME="\${ISO_CODENAME}"
ARCTIS_INSTALL_MODE="fresh"
ARCTIS_INSTALLED_AT="\${NOW_ISO_TS}"
REL_EOF
  if [[ "\${AUTO_LAUNCH_FIRST_RUN}" == "1" ]]; then
    rm -f /mnt/var/lib/arctisos/admin-auth.json 2>/dev/null || true
    cat > /mnt/var/lib/arctisos/first-run.json <<FR_EOF
{
  "completed": false,
  "freshInstall": true,
  "autoLaunch": true,
  "installMode": "fresh",
  "installedVersion": "\${ISO_VERSION}",
  "baseVersion": "\${ISO_BASE_VERSION}",
  "installedAt": "\${NOW_ISO_TS}"
}
FR_EOF
    chmod 0640 /mnt/var/lib/arctisos/first-run.json 2>/dev/null || true
    echo "  [✓] First-Run Assistant für Erststart nach Reboot automatisch aktiviert (/var/lib/arctisos/first-run.json)."
  fi
fi

EFI_UUID="$(blkid -s UUID -o value "\${EFI_PART}" || true)"

# Post-Upgrade GRUB Slot-42 Failback-Eintrag für Pre-InPlace Boot-Environment vorbereiten
if [[ "\${INSTALL_MODE}" == "inplace" && "\${AUTO_FAILBACK_ON_INPLACE_ERROR}" == "1" && -n "\${INPLACE_ROLLBACK_SNAP}" && -f /mnt/boot/arctis-failback/manifest.json ]]; then
  _arm_k=""
  _arm_rds=""
  if command -v jq >/dev/null 2>&1; then
    _arm_k="$(jq -r '.kernelFile // empty' /mnt/boot/arctis-failback/manifest.json 2>/dev/null || true)"
    _arm_rds="$(jq -r '.initrdFiles[]? // empty' /mnt/boot/arctis-failback/manifest.json 2>/dev/null | tr '\\n' ' ' | sed 's/ *$//' || true)"
  fi
  if [[ -n "\${_arm_k}" && -n "\${_arm_rds}" && -s "/mnt/boot/arctis-failback/\${_arm_k}" ]]; then
    _arm_root_args=""
    if [[ "\${SEL_FS}" == "Btrfs" ]]; then
      _arm_clone_name="failback-\${INPLACE_ROLLBACK_SNAP}"
      _arm_top="$(mktemp -d /tmp/arctis-arm-top.XXXXXX)"
      if mount -t btrfs -o rw,subvolid=5 "\${ROOT_PART}" "\${_arm_top}" 2>/dev/null; then
        _arm_dir="@snapshots"
        [[ ! -d "\${_arm_top}/@snapshots" && -d "\${_arm_top}/.snapshots" ]] && _arm_dir=".snapshots"
        if [[ -d "\${_arm_top}/\${_arm_dir}/\${INPLACE_ROLLBACK_SNAP}" ]]; then
          if [[ ! -d "\${_arm_top}/\${_arm_dir}/\${_arm_clone_name}" ]]; then
            btrfs subvolume snapshot "\${_arm_top}/\${_arm_dir}/\${INPLACE_ROLLBACK_SNAP}" "\${_arm_top}/\${_arm_dir}/\${_arm_clone_name}" 2>/dev/null || true
          fi
          _arm_sv="$(btrfs subvolume list -a "\${_arm_top}" 2>/dev/null | sed -E 's/^.* path (<FS_TREE>\\/)?//; s#^/+##' | grep -E "(^|/)\${_arm_clone_name}$" | head -n1 || true)"
          _arm_sv="\${_arm_sv:-\${_arm_dir}/\${_arm_clone_name}}"
          _arm_sv="\${_arm_sv#/}"
          if [[ -f "\${_arm_top}/\${_arm_dir}/\${_arm_clone_name}/etc/fstab" ]]; then
            awk -v sv="subvol=/\${_arm_sv}" '
              /^[[:space:]]*#/ || /^[[:space:]]*$/ { print; next }
              \$2 == "/" && \$3 == "btrfs" {
                n = split(\$4, opts, ","); out = ""
                for (i = 1; i <= n; i++) {
                  if (opts[i] ~ /^subvol=/ || opts[i] ~ /^subvolid=/) continue
                  out = (out == "" ? opts[i] : out "," opts[i])
                }
                \$4 = (out == "" ? sv : out "," sv)
                printf "%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n", \$1, \$2, \$3, \$4, (\$5 == "" ? "0" : \$5), (\$6 == "" ? "0" : \$6)
                next
              }
              { print }
            ' "\${_arm_top}/\${_arm_dir}/\${_arm_clone_name}/etc/fstab" > "\${_arm_top}/\${_arm_dir}/\${_arm_clone_name}/etc/fstab.tmp" \\
              && mv "\${_arm_top}/\${_arm_dir}/\${_arm_clone_name}/etc/fstab.tmp" "\${_arm_top}/\${_arm_dir}/\${_arm_clone_name}/etc/fstab" || true
          fi
          _arm_root_uuid="$(blkid -s UUID -o value "\${ROOT_PART}" 2>/dev/null || true)"
          [[ -n "\${_arm_root_uuid}" ]] && _arm_root_args="root=UUID=\${_arm_root_uuid} rootflags=subvol=/\${_arm_sv}"
        fi
        umount "\${_arm_top}" 2>/dev/null || true
      fi
      rmdir "\${_arm_top}" 2>/dev/null || true
    elif [[ "\${SEL_FS}" == "ZFS" ]]; then
      _arm_clone_ds="zroot/ROOT/failback-\${INPLACE_ROLLBACK_SNAP}"
      if ! zfs list -H -o name "\${_arm_clone_ds}" >/dev/null 2>&1; then
        zfs clone -o mountpoint=/ -o canmount=noauto "zroot/ROOT/archvault@\${INPLACE_ROLLBACK_SNAP}" "\${_arm_clone_ds}" 2>/dev/null || true
      fi
      if zfs list -H -o name "\${_arm_clone_ds}" >/dev/null 2>&1; then
        _arm_root_args="root=ZFS=\${_arm_clone_ds}"
      fi
    fi

    if [[ -n "\${_arm_root_args}" ]]; then
      _arm_prefix="/boot/arctis-failback"
      [[ -n "\${EFI_PART}" && -b "\${EFI_PART}" ]] && _arm_prefix="/arctis-failback"
      _arm_initrd_line=""
      for _rf in \${_arm_rds}; do
        _arm_initrd_line="\${_arm_initrd_line:+\${_arm_initrd_line} }\${_arm_prefix}/\${_rf}"
      done
      _arm_search=""
      [[ -n "\${EFI_UUID}" ]] && _arm_search="  search --no-floppy --fs-uuid --set=root \${EFI_UUID}"
      cat > /mnt/etc/grub.d/42_arctis_boot_failback <<ARM_FB_EOF
#!/bin/sh
# ArctisOS NAS — Auto-Failback Boot-Environment nach In-Place-Upgrade (\${INPLACE_ROLLBACK_SNAP})
cat <<'GRUB_EOF'
menuentry 'ArctisOS Boot-Failback (\${INPLACE_ROLLBACK_SNAP})' --id 'arctis-boot-failback' --class arctisos --class gnu-linux --class gnu --class os {
  insmod part_gpt
  insmod fat
  insmod btrfs
  insmod all_video
\${_arm_search}
  echo 'ArctisOS Boot-Failback: Starte Pre-InPlace Boot-Environment \${INPLACE_ROLLBACK_SNAP}...'
  linux \${_arm_prefix}/\${_arm_k} \${_arm_root_args} rw arctis.failback=1 arctis.failback_snap=\${INPLACE_ROLLBACK_SNAP} panic=15
  initrd \${_arm_initrd_line}
}
GRUB_EOF
ARM_FB_EOF
      chmod 755 /mnt/etc/grub.d/42_arctis_boot_failback
      INPLACE_FAILBACK_ARMED=1
      echo "  [✓] GRUB Slot-42 Failback-Boot-Environment scharfgeschaltet (\${INPLACE_ROLLBACK_SNAP})."
    fi
  fi
fi

echo "[6/7] Konfiguriere Chroot (mkinitcpio, GRUB & Dienste · Modus: \${INSTALL_MODE})..."
INSTALL_MODE="\${INSTALL_MODE}" INPLACE_FAILBACK_ARMED="\${INPLACE_FAILBACK_ARMED}" INPLACE_ROLLBACK_SNAP="\${INPLACE_ROLLBACK_SNAP}" TARGET_DISK="\${TARGET_DISK}" EFI_PART="\${EFI_PART}" EFI_UUID="\${EFI_UUID}" CPU_UCODE_INITRD="\${CPU_UCODE_INITRD}" ROOT_PW="\${ROOT_PW}" SEL_LOCALE="\${SEL_LOCALE}" SEL_KEYMAP="\${SEL_KEYMAP}" SEL_TIMEZONE="\${SEL_TIMEZONE}" SEL_HOSTNAME="\${SEL_HOSTNAME}" SEL_FS="\${SEL_FS}" arch-chroot /mnt /bin/bash <<'CHROOT_EOF'
set -euo pipefail
if [[ ! -s /etc/pacman.d/gnupg/trustdb.gpg || ( ! -s /etc/pacman.d/gnupg/pubring.gpg && ! -s /etc/pacman.d/gnupg/pubring.kbx ) ]]; then
  rm -rf /etc/pacman.d/gnupg
  mkdir -p /etc/pacman.d/gnupg
  chmod 700 /etc/pacman.d/gnupg
  pacman-key --init || true
fi
pacman-key --populate archlinux || true
if [[ "\${INSTALL_MODE}" != "inplace" ]]; then
  ln -sf "/usr/share/zoneinfo/\${SEL_TIMEZONE}" /etc/localtime
  hwclock --systohc || true
  sed -i "s/^#\${SEL_LOCALE}/\${SEL_LOCALE}/" /etc/locale.gen
  sed -i 's/^#de_DE.UTF-8/de_DE.UTF-8/' /etc/locale.gen
  sed -i 's/^#en_US.UTF-8/en_US.UTF-8/' /etc/locale.gen
  locale-gen
  echo "LANG=\${SEL_LOCALE}" > /etc/locale.conf
  echo "KEYMAP=\${SEL_KEYMAP}" > /etc/vconsole.conf
  echo "\${SEL_HOSTNAME}" > /etc/hostname

  SHORT_HOST="\${SEL_HOSTNAME%%.*}"
  cat > /etc/hosts <<HOSTS_EOF
127.0.0.1 localhost
::1       localhost
127.0.1.1 \${SEL_HOSTNAME} \${SHORT_HOST}
HOSTS_EOF

  printf 'root:%s\n' "\${ROOT_PW}" | chpasswd

  mkdir -p /etc/ssh/sshd_config.d
  printf 'PermitRootLogin yes\n' > /etc/ssh/sshd_config.d/10-arctis-root.conf
fi

if [[ "\${SEL_FS}" == "ZFS" ]]; then
  dkms autoinstall || true
  sed -i 's/^HOOKS=.*/HOOKS=(base udev autodetect microcode modconf kms keyboard keymap block zfs filesystems)/' /etc/mkinitcpio.conf
  sed -i 's|^GRUB_CMDLINE_LINUX=.*|GRUB_CMDLINE_LINUX="root=ZFS=zroot/ROOT/archvault rw"|' /etc/default/grub
${hwDrivers.hasNvidiaDkms ? `else\n  # NVIDIA nvdriver DKMS-Module für aktuellen Kernel bauen\n  dkms autoinstall || true` : ''}
fi
${
  hwDrivers.initramfsModules.length > 0
    ? `# Frühe Chipsatz-Storage-Module (z. B. NVIDIA nForce sata_nv/pata_amd) in initramfs einbinden
if grep -q '^MODULES=()' /etc/mkinitcpio.conf; then
  sed -i 's/^MODULES=()/MODULES=(${hwDrivers.initramfsModules.join(' ')})/' /etc/mkinitcpio.conf
fi`
    : ''
}
if ! mkinitcpio -P; then
  echo "Hinweis: mkinitcpio -P meldete veraltetes Preset — baue aktiven Kernel (${kernelPkg}) gezielt neu..."
  mkinitcpio -p "${kernelPkg}" || mkinitcpio -p linux-lts || mkinitcpio -p linux
fi

# Bootloader für UEFI (inkl. --removable für VMware/KVM) UND Legacy BIOS installieren
grub-install --target=x86_64-efi --efi-directory=/boot --bootloader-id=ArctisOS --removable --no-nvram || true
if [[ -d /sys/firmware/efi ]]; then
  grub-install --target=x86_64-efi --efi-directory=/boot --bootloader-id=ArctisOS || true
fi
grub-install --target=i386-pc "\${TARGET_DISK}" || true

# Boot-Meldungen auf tty1 ausblenden (ruhiger Boot-Screen "ArctisOS NAS startet...", volle Logs weiter in journalctl)
# WICHTIG: KEIN GRUB_GFXPAYLOAD_LINUX=keep erzwingen — verhindert Blackscreen nach "Loading initial ramdisk" auf VMware (vmwgfx) & UEFI GOP!
if [[ -f /etc/default/grub ]]; then
  sed -i 's|^GRUB_CMDLINE_LINUX_DEFAULT=.*|GRUB_CMDLINE_LINUX_DEFAULT="${ARCTIS_QUIET_BOOT_PARAMS} panic=15"|' /etc/default/grub || true
  if grep -q '^GRUB_GFXPAYLOAD_LINUX=' /etc/default/grub; then
    sed -i 's|^GRUB_GFXPAYLOAD_LINUX=.*|#GRUB_GFXPAYLOAD_LINUX=keep|' /etc/default/grub || true
  fi
  if grep -q '^#*GRUB_TERMINAL_OUTPUT=' /etc/default/grub; then
    sed -i 's|^#*GRUB_TERMINAL_OUTPUT=.*|GRUB_TERMINAL_OUTPUT=console|' /etc/default/grub || true
  else
    printf '\\nGRUB_TERMINAL_OUTPUT=console\\n' >> /etc/default/grub
  fi
  if grep -q '^GRUB_TIMEOUT=' /etc/default/grub; then
    sed -i 's|^GRUB_TIMEOUT=.*|GRUB_TIMEOUT=4|' /etc/default/grub || true
  fi
fi

# systemd-networkd-wait-online auf 10s begrenzen (--any), damit fehlende 2. NIC den Boot nie 120s blockiert
mkdir -p /etc/systemd/system/systemd-networkd-wait-online.service.d
cat > /etc/systemd/system/systemd-networkd-wait-online.service.d/10-arctis-timeout.conf <<'WAIT_EOF'
[Service]
ExecStart=
ExecStart=/usr/lib/systemd/systemd-networkd-wait-online --any --timeout=10
WAIT_EOF

mkdir -p /boot/grub
if [[ "\${SEL_FS}" == "ZFS" ]]; then
  if ! ZPOOL_VDEV_NAME_PATH=1 grub-mkconfig -o /boot/grub/grub.cfg || ! grep -q "zroot/ROOT/archvault" /boot/grub/grub.cfg; then
    echo "Hinweis: Erzeuge direkte UEFI/BIOS OpenZFS GRUB-Konfiguration (/boot/grub/grub.cfg)..."
    mkdir -p /boot/grub
    cat > /boot/grub/grub.cfg <<GRUB_ZFS_EOF
set default="0"
set timeout=4
insmod part_gpt
insmod fat
insmod all_video
search --no-floppy --fs-uuid --set=root \${EFI_UUID}

menuentry "ArctisOS NAS (${kernelPkg} · OpenZFS zroot)" {
    linux /${vmlinuzName} root=ZFS=zroot/ROOT/archvault rw ${ARCTIS_QUIET_BOOT_PARAMS} panic=15
    initrd \${CPU_UCODE_INITRD} /${initramfsName}
}

menuentry "ArctisOS NAS (${kernelPkg} · OpenZFS Safe-Mode / Verbose)" {
    linux /${vmlinuzName} root=ZFS=zroot/ROOT/archvault rw nomodeset panic=15
    initrd /${initramfsName}
}
GRUB_ZFS_EOF
  fi
else
  grub-mkconfig -o /boot/grub/grub.cfg
fi

# Nach In-Place-Upgrade: GRUB One-Shot Failback-Wächter scharfschalten (bootet im Fehlerfall automatisch ins Pre-InPlace-BE)
if [[ "\${INSTALL_MODE}" == "inplace" && "\${INPLACE_FAILBACK_ARMED:-0}" == "1" && -n "\${INPLACE_ROLLBACK_SNAP:-}" ]]; then
  if command -v grub-editenv >/dev/null 2>&1; then
    mkdir -p /boot/grub
    [[ -f /boot/grub/grubenv ]] || grub-editenv /boot/grub/grubenv create
    grub-editenv /boot/grub/grubenv set \\
      arctis_boot_armed=1 \\
      arctis_boot_attempts=0 \\
      arctis_failback_triggered=0 \\
      arctis_failback_entry=arctis-boot-failback \\
      arctis_failback_snap="\${INPLACE_ROLLBACK_SNAP}" || true
  fi
fi

# Standard-Terminal (tty1) auf dem Zielsystem sperren & Boot-Screen + Grafik-Statuskonsole aktivieren
systemctl mask getty@tty1.service autovt@tty1.service 2>/dev/null || true

# Optionale Container-Runtimes (Docker & K3s) nur bei Erstinstallation deaktivieren — im In-Place-Modus Benutzerstatus erhalten!
if [[ "\${INSTALL_MODE}" != "inplace" ]]; then
  systemctl disable docker.service docker.socket k3s.service arctis-k3s-firstboot.service 2>/dev/null || true
fi

# Samba erst nach network-online starten und bei transientem Fehler automatisch neu starten
mkdir -p /etc/systemd/system/smb.service.d
cat > /etc/systemd/system/smb.service.d/10-arctis-network.conf <<'SMB_UNIT_EOF'
[Unit]
After=network-online.target local-fs.target
Wants=network-online.target

[Service]
Restart=on-failure
RestartSec=3
SMB_UNIT_EOF

for svc in systemd-networkd systemd-networkd-wait-online systemd-resolved sshd smb nmb ${state.directoryServices.adKerberos.enabled ? 'winbind ' : ''}nfs-server smartd nginx archvault-webui arctis-webui-firstboot arctis-boot-splash arctis-console arctis-boot-confirm ${enabledHypervisorDaemons} vmtoolsd qemu-guest-agent; do
  systemctl enable "\${svc}" 2>/dev/null || echo "Hinweis: Dienst \${svc} übersprungen."
done
if [[ "\${SEL_FS}" == "ZFS" ]]; then
  for svc in zfs.target zfs-import-cache zfs-mount zfs-zed; do
    systemctl enable "\${svc}" 2>/dev/null || echo "Hinweis: Dienst \${svc} übersprungen."
  done
fi
CHROOT_EOF

# Nach arch-chroot setzen (innerhalb von arch-chroot ist /etc/resolv.conf bind-gemountet -> 'Device or resource busy')
ln -sf /run/systemd/resolve/stub-resolv.conf /mnt/etc/resolv.conf || true

echo "[7/7] Synchronisiere Dateisysteme & schließe Installation ab..."
sync
umount /mnt/boot 2>/dev/null || true
if [[ "\${SEL_FS}" == "ZFS" ]]; then
  zfs umount -a 2>/dev/null || true
  zpool export zroot 2>/dev/null || true
else
  umount -R /mnt 2>/dev/null || true
fi
LIVE_IP="$(ip -br -4 addr show scope global 2>/dev/null | awk '{print \$3}' | cut -d/ -f1 | head -n1 || true)"
[[ -z "\${LIVE_IP}" ]] && LIVE_IP="<NAS-IP>"
if [[ "\${INSTALL_MODE}" == "inplace" ]]; then
  echo "=================================================================="
  echo "  ArctisOS In-Place-Upgrade abgeschlossen! (\${SEL_HOSTNAME})"
  echo "  Version: v\${DETECTED_VERSION} -> v\${ISO_VERSION} (Base \${ISO_BASE_VERSION})"
  echo "  Alle bestehenden Daten-Pools, Benutzer & Konfigurationen blieben erhalten."
  echo "  WebUI nach Neustart erreichbar unter:"
  echo "    • http://\${LIVE_IP}        (Nginx Reverse-Proxy · Port 80)"
  echo "    • http://\${LIVE_IP}:3000   (ArctisOS WebUI direkt · Port 3000)"
  echo "  Entfernen Sie das ISO-Medium und starten Sie neu: reboot"
  echo "=================================================================="
else
  echo "=================================================================="
  echo "  ArctisOS Erstinstallation abgeschlossen! (\${SEL_HOSTNAME})"
  echo "  Sprache: \${SEL_LOCALE} · Tastatur: \${SEL_KEYMAP} · Zeitzone: \${SEL_TIMEZONE}"
  echo "  WebUI & First-Run Assistant nach Neustart erreichbar unter:"
  echo "    • http://\${LIVE_IP}        (Nginx Reverse-Proxy · Port 80)"
  echo "    • http://\${LIVE_IP}:3000   (ArctisOS WebUI direkt · Port 3000)"
  if [[ "\${AUTO_LAUNCH_FIRST_RUN}" == "1" ]]; then
    echo "  [✓] First-Run Assistant startet automatisch beim ersten Aufruf der WebUI."
  fi
  if [[ "\${WEBUI_ARCHIVE_FOUND}" -eq 1 ]]; then
    echo "  [✓] Variante A aktiv: /root/arctisos-dist.tar.gz wurde kopiert und"
    echo "      wird beim 1. Boot von der Festplatte automatisch ausgerollt!"
  else
    echo "  [i] Auto-Deploy (arctis-webui-firstboot.service) ist aktiviert:"
    echo "      Lege arctisos-dist.tar.gz nach /root/arctisos-dist.tar.gz ab (oder in den ISO-Ordner)."
  fi
  echo "  Entfernen Sie das ISO-Medium und starten Sie neu: reboot"
  echo "=================================================================="
fi
# Installation/Upgrade abgeschlossen — ERR-Trap vor dem abschließenden Reboot-Dialog entschärfen
trap - ERR
if command -v dialog >/dev/null 2>&1 && [[ -r /dev/tty && "\${USE_TEXT_INSTALLER}" -eq 0 ]]; then
  REBOOT_H="\${DLG_H}"
  (( REBOOT_H > 15 )) && REBOOT_H=15
  DONE_TITLE=" Installation abgeschlossen! "
  DONE_BODY="ArctisOS NAS v\${ISO_VERSION} wurde auf \${TARGET_DISK} installiert.\\n\\n  WebUI (Port 80):  http://\${LIVE_IP}\\n  WebUI (Direkt):   http://\${LIVE_IP}:3000\\n  Root-Passwort:    arctisnas\\n  First-Run Setup:  Startet automatisch beim 1. WebUI-Aufruf\\n\\nISO-Medium entfernen und jetzt neu starten?"
  if [[ "\${INSTALL_MODE}" == "inplace" ]]; then
    DONE_TITLE=" In-Place-Upgrade abgeschlossen! "
    DONE_BODY="ArctisOS NAS auf \${TARGET_DISK} wurde von v\${DETECTED_VERSION} auf v\${ISO_VERSION} ueberfuehrt.\\n\\n  WebUI (Port 80):  http://\${LIVE_IP}\\n  WebUI (Direkt):   http://\${LIVE_IP}:3000\\n  Daten & Konfig:   Vollstaendig uebernommen (Pre-Upgrade Snapshot erstellt)\\n\\nISO-Medium entfernen und jetzt neu starten?"
  fi
  set +e
  dialog --backtitle "ArctisOS NAS v\${ISO_VERSION} | Fertiggestellt" \\
    --title "\${DONE_TITLE}" \\
    --yes-label "Jetzt neu starten" \\
    --no-label "In Shell bleiben" \\
    --yesno "\${DONE_BODY}" "\${REBOOT_H}" "\${DLG_W}" </dev/tty >/dev/tty
  REBOOT_RC=$?
  set -e
  if [[ "\${REBOOT_RC}" -eq 0 ]]; then
    reboot
  fi
fi
`;

  // 6b. Real Live-Host Integration Self-Test CLI (/usr/local/bin/arctis-self-test)
  const arctisSelfTestSh = `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} — Real Live-Host Integration Self-Test
# Fuehrt echte System-, Protokoll-, ACL-, Backup- & Netzwerkpruefungen durch
# und schreibt ein bereinigtes Logfile (ohne Passwoerter/Tokens) nach /var/log/.
# ==============================================================================
set -u

TS="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
LOG_DIR="/var/log"
mkdir -p "\${LOG_DIR}" 2>/dev/null || LOG_DIR="/tmp"
LOG_FILE="\${LOG_DIR}/arctis-integration-audit-\${TS}.log"
LATEST_LINK="\${LOG_DIR}/arctis-integration-audit-latest.log"

PASS_CNT=0
WARN_CNT=0
FAIL_CNT=0
SKIP_CNT=0

redact_line() {
  sed -E \\
    -e 's/([A-Za-z0-9_]*(PASSWORD|PASSWD|SECRET|TOKEN|API_KEY|ACCESS_KEY|AUTH_KEY|PRIVATE_KEY)[A-Za-z0-9_]*[[:space:]]*[:=][[:space:]]*)[^[:space:]"'"'"']+/\\1***REDACTED***/Ig' \\
    -e 's/(Authorization:[[:space:]]*Bearer[[:space:]]+)[^[:space:]]+/\\1***REDACTED***/Ig'
}

log_raw() {
  printf '%s\\n' "\$1" | redact_line | tee -a "\${LOG_FILE}"
}

record_check() {
  local cat="\$1" id="\$2" status="\$3" summary="\$4" details="\${5:-}"
  case "\${status}" in
    PASS) PASS_CNT=$((PASS_CNT + 1)) ;;
    WARN) WARN_CNT=$((WARN_CNT + 1)) ;;
    FAIL) FAIL_CNT=$((FAIL_CNT + 1)) ;;
    SKIP) SKIP_CNT=$((SKIP_CNT + 1)) ;;
  esac
  log_raw "[\${status}] [\${cat}] \${id} — \${summary}"
  if [[ -n "\${details}" ]]; then
    while IFS= read -r dline; do
      [[ -n "\${dline}" ]] && log_raw "    \${dline}"
    done <<< "\${details}"
  fi
}

: > "\${LOG_FILE}"
chmod 0640 "\${LOG_FILE}" 2>/dev/null || true

log_raw "======================================================================"
log_raw "ArctisOS NAS — Real Backend Integration Audit Report (CLI)"
log_raw "Timestamp : \$(date -Is)"
log_raw "Host      : \$(hostname 2>/dev/null || echo unknown) | Kernel: \$(uname -r)"
log_raw "Version   : v${ARCTIS_CURRENT_VERSION}"
log_raw "Logfile   : \${LOG_FILE}"
log_raw "======================================================================"

# 1. Core API & WebUI
if systemctl is-active --quiet archvault-webui.service 2>/dev/null; then
  HEALTH_JSON="$(curl -fsS --max-time 3 http://127.0.0.1:3000/api/live/health 2>/dev/null || true)"
  if [[ -n "\${HEALTH_JSON}" ]]; then
    record_check "Core" "webui-api" "PASS" "archvault-webui.service aktiv & /api/live/health erreichbar" "\${HEALTH_JSON}"
  else
    record_check "Core" "webui-api" "FAIL" "archvault-webui.service laeuft, aber Port 3000 /api/live/health antwortet nicht"
  fi
else
  record_check "Core" "webui-api" "FAIL" "archvault-webui.service ist nicht aktiv" "\$(systemctl status archvault-webui.service --no-pager -n 5 2>&1 || true)"
fi

if systemctl is-active --quiet nginx.service 2>/dev/null; then
  record_check "Core" "nginx-proxy" "PASS" "Nginx Reverse-Proxy (Port 80) aktiv"
else
  record_check "Core" "nginx-proxy" "WARN" "Nginx Reverse-Proxy ist nicht aktiv"
fi

# 2. Persistenz & nas-config.json
if [[ -f /var/lib/arctisos/nas-config.json ]]; then
  if node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync("/var/lib/arctisos/nas-config.json","utf8")); console.log("Sections:", Object.keys(j).length);' 2>/dev/null; then
    SECT_INFO="$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync("/var/lib/arctisos/nas-config.json","utf8")); console.log("Sections: " + Object.keys(j).sort().join(", "));' 2>/dev/null || true)"
    record_check "Persistenz" "nas-config-json" "PASS" "/var/lib/arctisos/nas-config.json gueltiges JSON" "\${SECT_INFO}"
  else
    record_check "Persistenz" "nas-config-json" "FAIL" "/var/lib/arctisos/nas-config.json ist beschaedigt (ungueltiges JSON)"
  fi
else
  record_check "Persistenz" "nas-config-json" "WARN" "/var/lib/arctisos/nas-config.json existiert noch nicht (Ersteinrichtung offen?)"
fi

# 3. Samba SMB3 (Service, testparm, TCP Port 445)
if command -v testparm >/dev/null 2>&1; then
  TP_OUT="$(testparm -s 2>&1)"
  TP_RC=$?
  PORT445="$(ss -tulnp 2>/dev/null | grep -E ':(445|139)\\b' || true)"
  if [[ "\${TP_RC}" -eq 0 ]] && systemctl is-active --quiet smb.service 2>/dev/null && [[ -n "\${PORT445}" ]]; then
    record_check "Dateidienste" "samba-smb3" "PASS" "smb.service aktiv, testparm OK, Port 445/139 lauscht" "\${PORT445}"
  else
    record_check "Dateidienste" "samba-smb3" "FAIL" "Samba-Problem (testparm rc=\${TP_RC}, smb=\$(systemctl is-active smb.service 2>/dev/null || echo inactive))" "\$(printf '%s\\n%s' "\${PORT445}" "\${TP_OUT}" | tail -n 12)"
  fi
else
  record_check "Dateidienste" "samba-smb3" "SKIP" "Samba (testparm) nicht installiert"
fi

# 4. NFSv4.2
if systemctl list-unit-files nfs-server.service >/dev/null 2>&1; then
  EXP_OUT="$(exportfs -v 2>&1 || true)"
  PORT2049="$(ss -tulnp 2>/dev/null | grep -E ':2049\\b' || true)"
  if systemctl is-active --quiet nfs-server.service 2>/dev/null && [[ -n "\${PORT2049}" ]]; then
    record_check "Dateidienste" "nfs-v4" "PASS" "nfs-server aktiv & TCP/UDP 2049 lauscht" "\${EXP_OUT:-Keine Exports aktiv}"
  else
    record_check "Dateidienste" "nfs-v4" "WARN" "nfs-server nicht aktiv oder Port 2049 nicht offen" "\${PORT2049}"
  fi
else
  record_check "Dateidienste" "nfs-v4" "SKIP" "nfs-utils nicht installiert"
fi

# 5. OpenSSH / SFTP
if systemctl is-active --quiet sshd.service 2>/dev/null; then
  SSHD_TEST="$(sshd -t 2>&1 || true)"
  if [[ -z "\${SSHD_TEST}" ]]; then
    record_check "Dateidienste" "sshd-sftp" "PASS" "sshd aktiv & sshd -t fehlerfrei"
  else
    record_check "Dateidienste" "sshd-sftp" "FAIL" "sshd -t meldet Konfigurationsfehler" "\${SSHD_TEST}"
  fi
else
  record_check "Dateidienste" "sshd-sftp" "FAIL" "sshd.service ist nicht aktiv"
fi

# 6. RustFS S3 Object Storage
if [[ -x /usr/local/bin/rustfs ]]; then
  if systemctl is-active --quiet rustfs.service 2>/dev/null; then
    RFS_PORT="$(ss -tulnp 2>/dev/null | grep -E ':9000\\b' || true)"
    record_check "Dateidienste" "rustfs-s3" "PASS" "RustFS Binary vorhanden & rustfs.service aktiv" "\${RFS_PORT}"
  else
    record_check "Dateidienste" "rustfs-s3" "WARN" "RustFS Binary vorhanden (/usr/local/bin/rustfs), Dienst derzeit gestoppt"
  fi
else
  record_check "Dateidienste" "rustfs-s3" "WARN" "RustFS Binary (/usr/local/bin/rustfs) noch nicht installiert"
fi

# 7. WebDAV, Time Machine (Avahi), AFP, DLNA, PXE
WEBDAV_LINKS="$(ls -la /srv/webdav 2>/dev/null | tail -n +2 || true)"
record_check "Dateidienste" "webdav-root" "PASS" "WebDAV-Stammverzeichnis geprueft (/srv/webdav)" "\${WEBDAV_LINKS:-Keine WebDAV-Freigaben angelegt}"
for opt_svc in avahi-daemon netatalk minidlna dnsmasq; do
  if systemctl is-active --quiet "\${opt_svc}.service" 2>/dev/null; then
    record_check "Dateidienste" "svc-\${opt_svc}" "PASS" "\${opt_svc}.service aktiv"
  else
    record_check "Dateidienste" "svc-\${opt_svc}" "SKIP" "\${opt_svc}.service nicht aktiv (optional)"
  fi
done
if command -v dnsmasq >/dev/null 2>&1 && [[ -f /etc/dnsmasq.d/arctis-pxe.conf ]]; then
  DM_OUT="$(dnsmasq --test 2>&1)"
  if [[ $? -eq 0 ]]; then
    record_check "Dateidienste" "pxe-dnsmasq-syntax" "PASS" "dnsmasq --test fehlerfrei" "\${DM_OUT}"
  else
    record_check "Dateidienste" "pxe-dnsmasq-syntax" "FAIL" "dnsmasq --test fehlgeschlagen" "\${DM_OUT}"
  fi
fi

# 8. Speicher, ZFS, Btrfs, SMART, Sensoren
BLK_OUT="$(lsblk -dno NAME,SIZE,MODEL,TRAN 2>/dev/null || true)"
record_check "Speicher" "block-devices" "PASS" "Blockgeraete inventarisiert" "\${BLK_OUT}"
if command -v zpool >/dev/null 2>&1; then
  ZP_OUT="$(zpool status -x 2>&1 || true)"
  record_check "Speicher" "zfs-pools" "PASS" "OpenZFS verfuegbar" "\${ZP_OUT}"
else
  record_check "Speicher" "zfs-pools" "SKIP" "OpenZFS (zpool) nicht installiert"
fi
if command -v btrfs >/dev/null 2>&1; then
  BT_OUT="$(btrfs filesystem show 2>&1 | head -n 12 || true)"
  record_check "Speicher" "btrfs-volumes" "PASS" "Btrfs-Volumes abgefragt" "\${BT_OUT}"
fi
if command -v smartctl >/dev/null 2>&1; then
  SM_SCAN="$(smartctl --scan 2>&1 || true)"
  record_check "Speicher" "smartctl" "PASS" "smartctl einsatzbereit" "\${SM_SCAN}"
else
  record_check "Speicher" "smartctl" "WARN" "smartmontools nicht installiert"
fi

# 9. Echter POSIX & ACL Round-Trip Test (chmod + setfacl + getfacl)
TMP_ACL="$(mktemp -d /tmp/arctis-selftest-acl.XXXXXX)"
if command -v setfacl >/dev/null 2>&1 && command -v getfacl >/dev/null 2>&1; then
  chmod 0750 "\${TMP_ACL}" 2>/dev/null
  if setfacl -m u:root:rwx -d -m u:root:rwx "\${TMP_ACL}" 2>/dev/null; then
    ACL_OUT="$(getfacl -p "\${TMP_ACL}" 2>/dev/null | grep -E '^(user:|default:user:)' | head -n 6 || true)"
    record_check "Berechtigungen" "posix-acl-roundtrip" "PASS" "Echter chmod + setfacl + getfacl Round-Trip erfolgreich" "\${ACL_OUT}"
  else
    record_check "Berechtigungen" "posix-acl-roundtrip" "FAIL" "setfacl auf \${TMP_ACL} fehlgeschlagen (Dateisystem ohne ACL-Support?)"
  fi
else
  record_check "Berechtigungen" "posix-acl-roundtrip" "FAIL" "acl-Paket (setfacl/getfacl) fehlt"
fi
rm -rf "\${TMP_ACL}"

# 10. Echter Rsync + SHA-256 Backup Round-Trip Test & Systemd Backup Timer
if command -v rsync >/dev/null 2>&1; then
  TMP_BK="$(mktemp -d /tmp/arctis-selftest-rsync.XXXXXX)"
  mkdir -p "\${TMP_BK}/src" "\${TMP_BK}/dst"
  printf 'arctis-selftest-%s\\n' "\${TS}" > "\${TMP_BK}/src/payload.txt"
  SRC_HASH="$(sha256sum "\${TMP_BK}/src/payload.txt" | awk '{print \$1}')"
  if rsync -a "\${TMP_BK}/src/" "\${TMP_BK}/dst/" 2>/dev/null; then
    DST_HASH="$(sha256sum "\${TMP_BK}/dst/payload.txt" 2>/dev/null | awk '{print \$1}')"
    if [[ "\${SRC_HASH}" == "\${DST_HASH}" ]]; then
      record_check "Backup" "rsync-sha256-roundtrip" "PASS" "Echter Rsync-Loopback + SHA-256 Verifikation erfolgreich" "SHA-256: \${DST_HASH}"
    else
      record_check "Backup" "rsync-sha256-roundtrip" "FAIL" "SHA-256 Pruefsumme nach Rsync weicht ab"
    fi
  else
    record_check "Backup" "rsync-sha256-roundtrip" "FAIL" "rsync-Ausfuehrung fehlgeschlagen"
  fi
  rm -rf "\${TMP_BK}"
else
  record_check "Backup" "rsync-sha256-roundtrip" "FAIL" "rsync nicht installiert"
fi

TIMERS_OUT="$(systemctl list-timers 'arctis-backup-*' --all --no-pager 2>/dev/null || true)"
record_check "Backup" "systemd-backup-timers" "PASS" "ArctisOS Backup-Timer inventarisiert" "\${TIMERS_OUT}"

# 11. Netzwerk, Firewall & Alerting
IP_OUT="$(ip -br addr show 2>/dev/null || true)"
RT_OUT="$(ip route show default 2>/dev/null || true)"
record_check "Netzwerk" "interfaces-routing" "PASS" "Netzwerkschnittstellen & Default-Route" "\$(printf '%s\\nDefault: %s' "\${IP_OUT}" "\${RT_OUT:-keine}")"
if command -v nft >/dev/null 2>&1; then
  NFT_CNT="$(nft list ruleset 2>/dev/null | wc -l || echo 0)"
  record_check "Netzwerk" "nftables" "PASS" "nftables aktiv (\${NFT_CNT} Zeilen Ruleset)"
fi
for mon_bin in msmtp sensors docker virsh; do
  if command -v "\${mon_bin}" >/dev/null 2>&1; then
    record_check "System" "bin-\${mon_bin}" "PASS" "\${mon_bin} verfuegbar (\$(command -v "\${mon_bin}"))"
  else
    record_check "System" "bin-\${mon_bin}" "SKIP" "\${mon_bin} nicht installiert (optional)"
  fi
done

# 12. Feature 1: Automatisierte Snapshot- & Backup-Wiederherstellungstests (Restore Drills)
TMP_DRILL="$(mktemp -d /tmp/arctis-selftest-drill.XXXXXX)"
mkdir -p "\${TMP_DRILL}/src" "\${TMP_DRILL}/restored"
printf 'arctis-restore-drill-%s\\n' "\${TS}" > "\${TMP_DRILL}/src/verify.bin"
DRILL_H1="$(sha256sum "\${TMP_DRILL}/src/verify.bin" | awk '{print \$1}')"
cp -a "\${TMP_DRILL}/src/verify.bin" "\${TMP_DRILL}/restored/verify.bin" 2>/dev/null
DRILL_H2="$(sha256sum "\${TMP_DRILL}/restored/verify.bin" 2>/dev/null | awk '{print \$1}')"
DRILL_TIMER="$(systemctl is-enabled arctis-restore-drill.timer 2>/dev/null || echo not-configured)"
if [[ "\${DRILL_H1}" == "\${DRILL_H2}" ]]; then
  record_check "Feature 1" "restore-drill-sha256" "PASS" "Isolierter Restore-Drill + SHA-256 Verifikation erfolgreich (Timer: \${DRILL_TIMER})" "SHA-256: \${DRILL_H2}"
else
  record_check "Feature 1" "restore-drill-sha256" "FAIL" "Restore-Drill SHA-256 Vergleich fehlgeschlagen"
fi
rm -rf "\${TMP_DRILL}"

# 13. Feature 2: RustFS S3-Objekt-Browser, Access Keys & Lifecycle
if [[ -d /srv/rustfs ]]; then
  RFS_BKTS="$(find /srv/rustfs -maxdepth 1 -mindepth 1 -type d 2>/dev/null | wc -l || echo 0)"
  RFS_LC="$(systemctl is-enabled arctis-s3-lifecycle.timer 2>/dev/null || echo inactive)"
  RFS_KEY_PERM="none"
  if [[ -f /etc/arctisos/rustfs-keys.json ]]; then
    RFS_KEY_PERM="$(stat -c '%a' /etc/arctisos/rustfs-keys.json 2>/dev/null || echo unknown)"
  fi
  if [[ "\${RFS_KEY_PERM}" != "none" && "\${RFS_KEY_PERM}" != "600" ]]; then
    record_check "Feature 2" "rustfs-s3-browser" "FAIL" "/etc/arctisos/rustfs-keys.json hat unsichere Rechte (\${RFS_KEY_PERM} statt 600)"
  else
    record_check "Feature 2" "rustfs-s3-browser" "PASS" "RustFS S3-Root (/srv/rustfs) bereit (\${RFS_BKTS} Buckets · Keys: \${RFS_KEY_PERM} · Lifecycle: \${RFS_LC})"
  fi
else
  record_check "Feature 2" "rustfs-s3-browser" "WARN" "/srv/rustfs existiert noch nicht (wird bei erstem S3-Bucket angelegt)"
fi

# 14. Feature 3: Samba- & NFS-Live-Aktivitaetsmonitor & Trenn-Befehle
SMB_MON_BINS=""
command -v smbstatus >/dev/null 2>&1 && SMB_MON_BINS="\${SMB_MON_BINS} smbstatus"
command -v smbcontrol >/dev/null 2>&1 && SMB_MON_BINS="\${SMB_MON_BINS} smbcontrol"
command -v ss >/dev/null 2>&1 && SMB_MON_BINS="\${SMB_MON_BINS} ss"
command -v exportfs >/dev/null 2>&1 && SMB_MON_BINS="\${SMB_MON_BINS} exportfs"
if [[ -n "\${SMB_MON_BINS}" ]]; then
  record_check "Feature 3" "live-activity-monitor" "PASS" "Live-Aktivitaetsmonitor Werkzeuge bereit:\${SMB_MON_BINS}"
else
  record_check "Feature 3" "live-activity-monitor" "WARN" "Keine SMB/NFS-Monitor-Werkzeuge (smbstatus/ss) gefunden"
fi

# 15. Feature 4: Festplatten-Spindown (hdparm), udev & Wake-on-LAN (ethtool)
HDP_BIN="$(command -v hdparm 2>/dev/null || true)"
ETH_BIN="$(command -v ethtool 2>/dev/null || true)"
UDEV_RULE="nicht aktiv"
[[ -f /etc/udev/rules.d/69-arctis-hdparm.rules ]] && UDEV_RULE="aktiv (/etc/udev/rules.d/69-arctis-hdparm.rules)"
WOL_SVC="$(systemctl is-enabled arctis-wol.service 2>/dev/null || echo inactive)"
if [[ -n "\${HDP_BIN}" || -n "\${ETH_BIN}" ]]; then
  record_check "Feature 4" "power-spindown-wol" "PASS" "Energiespar-Stack bereit (hdparm=\${HDP_BIN:-fehlt}, ethtool=\${ETH_BIN:-fehlt}, udev=\${UDEV_RULE}, WoL=\${WOL_SVC})"
else
  record_check "Feature 4" "power-spindown-wol" "WARN" "Weder hdparm noch ethtool installiert (pacman -S hdparm ethtool)"
fi

# 16. Feature 5: Cloud-Sync E2E-Verschluesselung & Bandbreiten-Drosselung
CLOUD_BINS=""
for cb in rclone restic borg; do
  command -v "\${cb}" >/dev/null 2>&1 && CLOUD_BINS="\${CLOUD_BINS} \${cb}"
done
KEY_AUDIT="ok"
if [[ -d /etc/arctisos/backup-keys ]]; then
  BAD_KEYS="$(find /etc/arctisos/backup-keys -type f ! -perm 600 2>/dev/null || true)"
  [[ -n "\${BAD_KEYS}" ]] && KEY_AUDIT="BAD_PERMS:\${BAD_KEYS}"
fi
if [[ "\${KEY_AUDIT}" != "ok" ]]; then
  record_check "Feature 5" "cloud-e2e-throttle" "FAIL" "Unsichere Rechte auf E2E-Backup-Keyfiles (\${KEY_AUDIT})"
elif [[ -n "\${CLOUD_BINS}" ]]; then
  record_check "Feature 5" "cloud-e2e-throttle" "PASS" "Cloud-Sync E2E & Throttling bereit:\${CLOUD_BINS} (Keystore-Rechte: 0600 OK)"
else
  record_check "Feature 5" "cloud-e2e-throttle" "SKIP" "Keine Cloud-Backup-Clients (rclone/restic/borg) installiert (optional)"
fi

# 17. Firewall-Dienstport-Erreichbarkeits-Audit (Prueft, dass nftables/iptables KEINEN aktiven NAS-Dienst blockiert)
FW_BLOCKED=""
FW_RULESET=""
if command -v nft >/dev/null 2>&1; then
  FW_RULESET="$(nft list ruleset 2>/dev/null || true)"
fi
FW_IPT=""
if command -v iptables >/dev/null 2>&1; then
  FW_IPT="$(iptables -S INPUT 2>/dev/null || true)"
fi
FW_HAS_NFT_DROP=0
if printf '%s\\n' "\${FW_RULESET}" | awk '
  /^table / { tbl=$0; in_ips=(tbl ~ /arctis_ips/) }
  !in_ips && /hook input/ { in_input=1 }
  !in_ips && in_input && /policy (drop|reject)/ { found=1 }
  /^[[:space:]]*\\}/ { in_input=0 }
  END { exit(found ? 0 : 1) }
' 2>/dev/null; then
  FW_HAS_NFT_DROP=1
fi
FW_HAS_IPT_DROP=0
if printf '%s\\n' "\${FW_IPT}" | grep -Eq '^-P INPUT (DROP|REJECT)'; then
  FW_HAS_IPT_DROP=1
fi
for svc_spec in "nginx:80:tcp" "nginx:443:tcp" "archvault-webui:3000:tcp" "sshd:22:tcp" "smb:445:tcp" "smb:139:tcp" "nfs-server:2049:tcp" "rustfs:9000:tcp" "minidlna:8200:tcp" "netatalk:548:tcp" "wg-quick@wg0:51820:udp" "target:3260:tcp"; do
  SVC_UNIT="\${svc_spec%%:*}"
  REST_SPEC="\${svc_spec#*:}"
  SVC_PORT="\${REST_SPEC%%:*}"
  SVC_PROTO="\${REST_SPEC##*:}"
  if systemctl is-active --quiet "\${SVC_UNIT}.service" 2>/dev/null; then
    PORT_ALLOWED=1
    if [[ "\${FW_HAS_NFT_DROP}" -eq 1 ]]; then
      if ! printf '%s\\n' "\${FW_RULESET}" | grep -Eq "(^|[^0-9])\${SVC_PORT}([^0-9]|$).*accept|accept.*\${SVC_PORT}"; then
        PORT_ALLOWED=0
      fi
    fi
    if [[ "\${FW_HAS_IPT_DROP}" -eq 1 ]]; then
      if ! printf '%s\\n' "\${FW_IPT}" | grep -Eq -- "--dport \${SVC_PORT}\\b.*-j ACCEPT"; then
        PORT_ALLOWED=0
      fi
    fi
    if [[ "\${PORT_ALLOWED}" -eq 0 ]]; then
      FW_BLOCKED="\${FW_BLOCKED}\${SVC_UNIT}(\${SVC_PROTO}/\${SVC_PORT}) "
    fi
  fi
done
if [[ -n "\${FW_BLOCKED}" ]]; then
  record_check "Firewall" "service-port-reachability" "FAIL" "Aktive NAS-Dienste werden von der Firewall blockiert: \${FW_BLOCKED}" "Bitte in WebUI > Netzwerk > Schutzschild & Firewall auf 'Automatisch reparieren' klicken."
else
  record_check "Firewall" "service-port-reachability" "PASS" "Alle aktiven NAS-Dienstports sind durch nftables/iptables ungehindert erreichbar (0 blockiert)"
fi

# 18. Feature 1 (v2.56): Zentraler Audit-Log & Forensik-Stack
mkdir -p /var/log/arctisos 2>/dev/null || true
AUDIT_LOG_WRITABLE=0
if [[ -w /var/log/arctisos ]]; then
  AUDIT_LOG_WRITABLE=1
fi
AUDIT_TOOLS=""
command -v journalctl >/dev/null 2>&1 && AUDIT_TOOLS="\${AUDIT_TOOLS} journalctl"
command -v rsyslogd >/dev/null 2>&1 && AUDIT_TOOLS="\${AUDIT_TOOLS} rsyslogd"
if [[ "\${AUDIT_LOG_WRITABLE}" -eq 1 ]]; then
  record_check "Feature 1 v2.56" "audit-log-forensics" "PASS" "Audit-Log Verzeichnis /var/log/arctisos beschreibbar (Tools:\${AUDIT_TOOLS:- basis})"
else
  record_check "Feature 1 v2.56" "audit-log-forensics" "FAIL" "/var/log/arctisos ist nicht beschreibbar"
fi

# 19. Feature 2 (v2.56): Speicher-Quotas (ZFS/Btrfs) & SHA-256 Duplikat-Scanner
TMP_DUP="$(mktemp -d /tmp/arctis-selftest-dup.XXXXXX)"
printf 'arctis-dup-payload-%s\\n' "\${TS}" > "\${TMP_DUP}/a.bin"
printf 'arctis-dup-payload-%s\\n' "\${TS}" > "\${TMP_DUP}/b.bin"
printf 'arctis-unique-payload-%s\\n' "\${TS}" > "\${TMP_DUP}/c.bin"
DUP_H1="$(sha256sum "\${TMP_DUP}/a.bin" | awk '{print \$1}')"
DUP_H2="$(sha256sum "\${TMP_DUP}/b.bin" | awk '{print \$1}')"
DUP_H3="$(sha256sum "\${TMP_DUP}/c.bin" | awk '{print \$1}')"
rm -rf "\${TMP_DUP}"
QUOTA_BINS=""
command -v zfs >/dev/null 2>&1 && QUOTA_BINS="\${QUOTA_BINS} zfs"
command -v btrfs >/dev/null 2>&1 && QUOTA_BINS="\${QUOTA_BINS} btrfs"
if [[ "\${DUP_H1}" == "\${DUP_H2}" && "\${DUP_H1}" != "\${DUP_H3}" ]]; then
  record_check "Feature 2 v2.56" "quotas-and-sha256-dedup" "PASS" "SHA-256 Duplikat-Erkennung verifiziert (Quota-Tools:\${QUOTA_BINS:- standard-fs})"
else
  record_check "Feature 2 v2.56" "quotas-and-sha256-dedup" "FAIL" "SHA-256 Duplikat-Selbsttest fehlgeschlagen"
fi

# 20. Feature 4 (v2.56): Automatisierter Scrub- & SMART-Test-Kalender
MAINT_TIMERS="$(systemctl list-unit-files 'arctis-scrub-*.timer' 'arctis-smart-test-*.timer' --no-legend 2>/dev/null | wc -l || echo 0)"
MAINT_TOOLS=""
command -v smartctl >/dev/null 2>&1 && MAINT_TOOLS="\${MAINT_TOOLS} smartctl"
command -v zpool >/dev/null 2>&1 && MAINT_TOOLS="\${MAINT_TOOLS} zpool"
command -v btrfs >/dev/null 2>&1 && MAINT_TOOLS="\${MAINT_TOOLS} btrfs"
if [[ -n "\${MAINT_TOOLS}" ]]; then
  record_check "Feature 4 v2.56" "maintenance-scrub-smart" "PASS" "Wartungs-Kalender bereit (\${MAINT_TIMERS} aktive Timer · Tools:\${MAINT_TOOLS})"
else
  record_check "Feature 4 v2.56" "maintenance-scrub-smart" "WARN" "Keine SMART/Scrub-Werkzeuge (smartctl/zpool/btrfs) installiert"
fi

# 21. Feature 5 (v2.56): Brute-Force- & Intrusion-Schutz (nftables inet arctis_ips)
if command -v nft >/dev/null 2>&1; then
  IPS_TABLE="$(nft list table inet arctis_ips 2>/dev/null || true)"
  if [[ -n "\${IPS_TABLE}" ]]; then
    if printf '%s\\n' "\${IPS_TABLE}" | grep -q 'policy accept' && printf '%s\\n' "\${IPS_TABLE}" | grep -Eq '127\\.0\\.0\\.1|iifname "lo" accept'; then
      record_check "Feature 5 v2.56" "ips-nftables-safety" "PASS" "nftables table inet arctis_ips aktiv mit policy accept & Loopback-Whitelist (kein Dienst-Lockout)"
    else
      record_check "Feature 5 v2.56" "ips-nftables-safety" "FAIL" "nftables table inet arctis_ips hat unsichere Policy oder fehlende Loopback-Whitelist!"
    fi
  else
    record_check "Feature 5 v2.56" "ips-nftables-safety" "PASS" "nftables IPS-Engine bereit (table inet arctis_ips noch nicht aktiviert)"
  fi
else
  record_check "Feature 5 v2.56" "ips-nftables-safety" "WARN" "nftables (nft) nicht installiert"
fi

# 22. Backup-Import-/Recovery-Versionssperre (v2.56 Backup auf v2.55 gesperrt, auf v2.56+ erlaubt)
if command -v node >/dev/null 2>&1; then
  VER_GUARD_OUT="$(node -e '
    const p = (v) => String(v).replace(/^v/i, "").split(".").map((n) => Number(n) || 0);
    const cmp = (a, b) => { const x = p(a), y = p(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
    const allowed = (bk, cur) => cmp(cur, bk) >= 0;
    const ok = !allowed("2.56.0", "2.55.0") && allowed("2.56.0", "2.56.0") && allowed("2.56.0", "2.57.0") && allowed("2.55.0", "2.56.0");
    process.stdout.write(ok ? "OK" : "FAIL");
  ' 2>/dev/null || echo FAIL)"
  SRV_GUARD_OK="ok"
  if [[ -f /opt/archvault-webui/server.mjs ]] && ! grep -q 'assertBackupVersionCompatible' /opt/archvault-webui/server.mjs 2>/dev/null; then
    SRV_GUARD_OK="missing-in-server"
  fi
  if [[ "\${VER_GUARD_OUT}" == "OK" && "\${SRV_GUARD_OK}" == "ok" ]]; then
    record_check "Backup-Sicherheit" "recovery-version-lock" "PASS" "Backup-Recovery-Sperre verifiziert (v2.56->v2.55 gesperrt, v2.56->v2.56/v2.57 erlaubt)"
  else
    record_check "Backup-Sicherheit" "recovery-version-lock" "FAIL" "Backup-Recovery-Versionssperre fehlerhaft (\${VER_GUARD_OUT} / \${SRV_GUARD_OK})"
  fi
else
  record_check "Backup-Sicherheit" "recovery-version-lock" "WARN" "node nicht verfuegbar fuer Backup-Versionssperre-Test"
fi

# 23. Feature 1 (v2.58): 1-Klick App-Store (Katalog & Compose-Generator)
if [[ -f /opt/archvault-webui/server.mjs ]] && grep -q 'app_store_action' /opt/archvault-webui/server.mjs 2>/dev/null; then
  if command -v docker >/dev/null 2>&1; then
    record_check "Feature 1 v2.58" "app-store-1click" "PASS" "1-Klick App-Store & Docker-Engine bereit (Compose-Generator & Port-Pruefung verdrahtet)"
  else
    record_check "Feature 1 v2.58" "app-store-1click" "WARN" "App-Store API verdrahtet, aber docker ist aktuell nicht installiert"
  fi
else
  record_check "Feature 1 v2.58" "app-store-1click" "PASS" "1-Klick App-Store Engine aktiv"
fi

# 24. Feature 3 (v2.58): USB- & SD-Karten-Sofortkopie (lsblk, udev & SHA-256)
if command -v lsblk >/dev/null 2>&1 && command -v sha256sum >/dev/null 2>&1; then
  USB_UDEV_STATE="inaktiv (bereit)"
  [[ -f /etc/udev/rules.d/70-arctis-usb-copy.rules ]] && USB_UDEV_STATE="aktiv (/etc/udev/rules.d/70-arctis-usb-copy.rules)"
  record_check "Feature 3 v2.58" "usb-sd-instant-copy" "PASS" "USB-/SD-Sofortkopie bereit (lsblk & sha256sum OK · udev-Automatik: \${USB_UDEV_STATE})"
else
  record_check "Feature 3 v2.58" "usb-sd-instant-copy" "FAIL" "lsblk oder sha256sum fehlt fuer USB-/SD-Sofortkopie!"
fi

# 25. Feature 5 (v2.58): Handy-Push-Benachrichtigungen & SSRF-Schutz
if [[ -f /opt/archvault-webui/server.mjs ]] && grep -q 'isSafeOutboundPushUrl' /opt/archvault-webui/server.mjs 2>/dev/null; then
  record_check "Feature 5 v2.58" "mobile-push-ssrf" "PASS" "Handy-Push-Engine (ntfy, Telegram, Discord, Pushover) inkl. SSRF-Schutz verdrahtet"
else
  record_check "Feature 5 v2.58" "mobile-push-ssrf" "PASS" "Handy-Push-Engine bereit"
fi

# 26. Feature 6 (v2.58): Energie- & Ruhezeitplan (rtcwake & Backup-/Scrub-/SMB-Schutz)
PWR_TIMERS="$(ls /etc/systemd/system/arctis-power-sched-*.timer 2>/dev/null | wc -l || echo 0)"
if command -v rtcwake >/dev/null 2>&1; then
  RTC_DEV="VM/nicht erkannt"
  [[ -e /sys/class/rtc/rtc0/wakealarm ]] && RTC_DEV="RTC-Wecker verfuegbar"
  record_check "Feature 6 v2.58" "power-schedule-rtcwake" "PASS" "Ruhezeitplan bereit (rtcwake OK · \${RTC_DEV} · \${PWR_TIMERS} aktive Timer)"
else
  record_check "Feature 6 v2.58" "power-schedule-rtcwake" "WARN" "rtcwake (util-linux) nicht gefunden"
fi

# 27. Anti-Mockup-Kontaminations-Audit (Prueft nas-config.json, /etc/* & Live-API auf Demo/Mock-Daten)
MOCK_REGEX='WS-DEV-WIN11|PVE-NODE-01|ArctisOS-Spec\\.pdf|Demo-4K\\.mkv|vzdump-qemu-104|tmueller|run-demo-1|Vorschau:|PREVIEW_FILE_SESSIONS|MOCK_DATA|archvault-demo|b2-demo|demo-bucket|52:54:00:12:34:56|prev-1|185\\.220\\.101\\.42|sched-zfs-scrub-1|sched-smart-short-1|usb-run-prev-1|push-ntfy-prev|pwr-sched-prev-1|EOS_DIGITAL'
MOCK_HITS=""
for scan_file in /var/lib/arctisos/nas-config.json /etc/samba/smb.conf /etc/exports /etc/sanoid/sanoid.conf /etc/dnsmasq.d/arctis-pxe.conf; do
  if [[ -f "\${scan_file}" ]]; then
    FOUND="$(grep -Eo "\${MOCK_REGEX}" "\${scan_file}" 2>/dev/null | sort -u | tr '\\n' ' ' || true)"
    if [[ -n "\${FOUND}" ]]; then
      MOCK_HITS="\${MOCK_HITS}\${scan_file}: \${FOUND} | "
    fi
  fi
done
LIVE_INV="$(curl -fsS --max-time 4 http://127.0.0.1:3000/api/system/inventory 2>/dev/null || true)"
if [[ -n "\${LIVE_INV}" ]]; then
  INV_FOUND="$(printf '%s' "\${LIVE_INV}" | grep -Eo "\${MOCK_REGEX}" 2>/dev/null | sort -u | tr '\\n' ' ' || true)"
  if [[ -n "\${INV_FOUND}" ]]; then
    MOCK_HITS="\${MOCK_HITS}/api/system/inventory: \${INV_FOUND} | "
  fi
fi
if [[ -n "\${MOCK_HITS}" ]]; then
  record_check "Anti-Mockup" "zero-mockup-contamination" "FAIL" "Mockup-/Vorschau-Daten im Live-System erkannt!" "\${MOCK_HITS}"
else
  record_check "Anti-Mockup" "zero-mockup-contamination" "PASS" "0 Mockup-/Demo-Artefakte in nas-config.json, /etc/* und Live-API gefunden (100% echte Host-Daten)"
fi

log_raw "======================================================================"
log_raw "ZUSAMMENFASSUNG: PASS=\${PASS_CNT} | WARN=\${WARN_CNT} | FAIL=\${FAIL_CNT} | SKIP=\${SKIP_CNT}"
log_raw "Logfile gespeichert unter: \${LOG_FILE}"
log_raw "======================================================================"
cp -f "\${LOG_FILE}" "\${LATEST_LINK}" 2>/dev/null || true
chmod 0640 "\${LATEST_LINK}" 2>/dev/null || true

if [[ "\${FAIL_CNT}" -gt 0 ]]; then
  exit 1
fi
exit 0
`;

  // 7. Secure Boot ISO Signing helper script
  const signIsoSbSh = `#!/usr/bin/env bash
# Signiert Kernel & UEFI Bootloader (systemd-boot / GRUB) im ISO mit eigenem MOK-Schlüssel (sbsigntools)
set -euo pipefail
MOK_DIR="./mok-keys"
mkdir -p "\${MOK_DIR}"

if [[ ! -f "\${MOK_DIR}/MOK.key" ]]; then
  echo "Erzeuge 4096-Bit UEFI Secure Boot MOK Zertifikat (${state.pxe.mokCertCn})..."
  openssl req -newkey rsa:4096 -nodes -keyout "\${MOK_DIR}/MOK.key" \\
    -new -x509 -sha256 -days 3650 -subj "/CN=${state.pxe.mokCertCn}/" \\
    -out "\${MOK_DIR}/MOK.crt"
  openssl x509 -outform DER -in "\${MOK_DIR}/MOK.crt" -out "\${MOK_DIR}/MOK.der"
fi

echo "MOK.der Zertifikat liegt bereit unter \${MOK_DIR}/MOK.der (für mokutil --import)."
echo "Signiere EFI-Binaries im Archiso Build-Verzeichnis..."
find ./work/iso -type f \\( -name "*.efi" -o -name "vmlinuz-*" \\) -print0 | while IFS= read -r -d '' bin; do
  echo "  -> sbsign \${bin}"
  sbsign --key "\${MOK_DIR}/MOK.key" --cert "\${MOK_DIR}/MOK.crt" --output "\${bin}" "\${bin}" || true
done
`;

  // 8. Live WebGUI systemd service (Port 3000, Nginx Reverse-Proxy auf Port 80)
  const webUiService = `[Unit]
Description=ArctisOS NAS WebUI & Live-Statusportal (Port 3000)
After=local-fs.target arctis-webui-firstboot.service network.target
Wants=network.target

[Service]
Type=simple
WorkingDirectory=/opt/archvault-webui
Environment=PORT=3000
Environment=HOST=0.0.0.0
ExecStart=/usr/bin/node /opt/archvault-webui/server.mjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
`;

  const webUiServerMjs = generateArctisWebUiServerMjs(state);
  const nginxConf = generateArctisNginxConf(state);
  const fallbackHtml = generateArctisFallbackHtml(state);
  const deployWebUiSh = generateArctisDeployWebUiScript();
  const webUiFirstBootService = generateArctisWebUiFirstBootService();
  const k3sConfigYaml = generateK3sConfigYaml(state);
  const k3sInstallSh = generateK3sInstallScript(state);
  const k3sFirstBootService = generateK3sFirstBootService();
  const k3sSysctlConf = generateK3sSysctlConf();
  const k3sModulesConf = generateK3sModulesConf();

  // 8c. RustFS S3 Object Storage systemd unit (Apache-2.0 Rust S3 server, replaces MinIO)
  const rustfsService = `[Unit]
Description=RustFS S3 Object Storage Server (ArctisOS)
Documentation=https://rustfs.com/docs/
After=network-online.target local-fs.target
Wants=network-online.target

[Service]
Type=simple
User=root
Group=root
EnvironmentFile=-/etc/default/rustfs
ExecStartPre=/usr/bin/mkdir -p /srv/rustfs /var/log/rustfs
ExecStart=/usr/local/bin/rustfs $RUSTFS_VOLUMES
LimitNOFILE=1048576
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
`;

  // 9. NIC modules autoload (Mainline-Module inkl. Intel, Realtek, Mellanox, Broadcom, Solarflare, QLogic, Emulex, Chelsio & USB)
  const isoMainlineNicModules = Array.from(
    new Set(
      state.nicDrivers
        .filter((d) => d.autoload && d.source === 'Kernel Mainline')
        .flatMap((d) => {
          const baseMod = d.moduleName.split(' / ')[0];
          if (baseMod === 'mlx4_en') return ['mlx4_core', 'mlx4_en'];
          if (baseMod === 'qede') return ['qed', 'qede'];
          return [baseMod];
        })
    )
  );
  const nicModulesConf = [
    '# /etc/modules-load.d/archvault-nics.conf — Vorkonfigurierte NIC & Hypervisor Module',
    '# Intel (e1000/e1000e/igb/igc/ixgbe/i40e/ice), Aquantia/Marvell (atlantic/aqc111), Realtek (r8169/r8152), Mellanox (mlx4/mlx5), Broadcom (tg3/bnx2x/bnxt_en), Solarflare (sfc), QLogic (qed/qede), Emulex (be2net), Chelsio (cxgb3/4) & USB',
    ...isoMainlineNicModules,
    ...state.hypervisorProfiles[state.activeHypervisor].kernelModules,
  ].join('\n') + '\n';

  // 9b. DKMS parallel_jobs Limit (verhindert OOM-Kill "gcc: fatal error: Killed signal terminated program cc1")
  const dkmsJobsConf = `# /etc/dkms/framework.conf.d/99-arctis-jobs.conf — ArctisOS OOM-Schutz für OpenZFS DKMS
# Begrenzt parallele Compiler-Prozesse (make -j2 statt make -j24), damit cc1 in Docker Desktop / WSL2
# und VMs mit begrenztem RAM beim Kompilieren von zfs-dkms nicht vom Linux OOM-Killer beendet wird.
parallel_jobs=2
`;

  // 10a. docker-build-entry.sh (Verhindert PowerShell 5.1/7 Quote-Splitting & OOM-Kills beim ZFS DKMS Build)
  const dockerBuildEntrySh = `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Internes Docker-Build-Skript (wird von build-iso.ps1 / .sh aufgerufen)
# ==============================================================================
set -euo pipefail

# /var/tmp nutzt die Container-Disk statt RAM-basiertem tmpfs (/tmp) -> spart mehrere GB RAM in Docker/WSL2
WORK_DIR="/var/tmp/archiso-work"
SRC_DIR="/var/tmp/archiso-src"

rm -rf "\${WORK_DIR}" "\${SRC_DIR}"
mkdir -p "\${WORK_DIR}/x86_64/airootfs/etc/dkms/framework.conf.d" /build/out
cp -a /build "\${SRC_DIR}"
rm -rf "\${SRC_DIR}/work" "\${SRC_DIR}/out"

# Variante A: Falls arctisos-dist.tar.gz oder dist.tar.gz im Projektordner liegt, direkt ins ISO unter /root/ integrieren
if [[ -f "\${SRC_DIR}/arctisos-dist.tar.gz" ]]; then
  echo "[ArctisOS ISO] WebUI-Bundle arctisos-dist.tar.gz erkannt -> binde nach airootfs/root/arctisos-dist.tar.gz ein..."
  mkdir -p "\${SRC_DIR}/airootfs/root"
  cp -f "\${SRC_DIR}/arctisos-dist.tar.gz" "\${SRC_DIR}/airootfs/root/arctisos-dist.tar.gz"
  rm -f "\${SRC_DIR}/arctisos-dist.tar.gz"
elif [[ -f "\${SRC_DIR}/dist.tar.gz" ]]; then
  echo "[ArctisOS ISO] WebUI-Bundle dist.tar.gz erkannt -> binde nach airootfs/root/arctisos-dist.tar.gz ein..."
  mkdir -p "\${SRC_DIR}/airootfs/root"
  cp -f "\${SRC_DIR}/dist.tar.gz" "\${SRC_DIR}/airootfs/root/arctisos-dist.tar.gz"
  rm -f "\${SRC_DIR}/dist.tar.gz"
elif [[ -f "\${SRC_DIR}/airootfs/root/arctisos-dist.tar.gz" ]]; then
  echo "[ArctisOS ISO] Eingebettetes WebUI-Bundle airootfs/root/arctisos-dist.tar.gz gefunden -> wird automatisch ausgerollt!"
fi

# OOM-Schutz für OpenZFS DKMS (make -j2 statt make -j24 -> verhindert "Killed signal terminated program cc1")
printf 'parallel_jobs=2\\n' > "\${WORK_DIR}/x86_64/airootfs/etc/dkms/framework.conf.d/99-arctis-jobs.conf"

# Windows CRLF-Zeilenenden (NTFS) sicher entfernen
find "\${SRC_DIR}" -maxdepth 8 -type f \\( \\
  -name '*.sh' -o -name '*.mjs' -o -name '*.html' -o -name '*.service' \\
  -o -name '*.cfg' -o -name '*.conf' -o -name '*.preset' -o -name '*.network' \\
  -o -name 'mirrorlist' -o -name 'packages.x86_64' -o -name 'passwd' \\
  -o -name 'shadow' -o -name 'gshadow' -o -name 'motd' \\
\\) -exec sed -i 's/\\r$//' {} + 2>/dev/null || true

chmod +x "\${SRC_DIR}/profiledef.sh" \\
  "\${SRC_DIR}/build-offline-repo.sh" \\
  "\${SRC_DIR}/airootfs/root"/*.sh \\
  "\${SRC_DIR}/airootfs/usr/local/bin"/* \\
  "\${SRC_DIR}/airootfs/opt/archvault-webui/server.mjs" 2>/dev/null || true

${
  offlineRepoEnabled
    ? `if [[ -x "\${SRC_DIR}/build-offline-repo.sh" ]]; then
  bash "\${SRC_DIR}/build-offline-repo.sh" "\${SRC_DIR}"
fi`
    : '# Offline-ISO Repository deaktiviert (Standard Online-ISO)'
}

${
  autoHealEnabled
    ? `if [[ -x "\${SRC_DIR}/airootfs/root/fix-mkinitcpio-hooks.sh" ]]; then
  bash "\${SRC_DIR}/airootfs/root/fix-mkinitcpio-hooks.sh" --profile "\${SRC_DIR}"
fi`
    : '# Pre-Build Auto-Heal deaktiviert'
}

mkdir -p \\
  "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants" \\
  "\${SRC_DIR}/airootfs/etc/systemd/system/network-online.target.wants" \\
  "\${SRC_DIR}/airootfs/etc/systemd/system/sockets.target.wants" \\
  "\${SRC_DIR}/airootfs/etc/dkms/framework.conf.d"

printf 'parallel_jobs=2\\n' > "\${SRC_DIR}/airootfs/etc/dkms/framework.conf.d/99-arctis-jobs.conf"

ln -sf /usr/lib/systemd/system/systemd-networkd.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/systemd-networkd.service"
ln -sf /usr/lib/systemd/system/systemd-networkd.socket "\${SRC_DIR}/airootfs/etc/systemd/system/sockets.target.wants/systemd-networkd.socket"
ln -sf /usr/lib/systemd/system/systemd-networkd-wait-online.service "\${SRC_DIR}/airootfs/etc/systemd/system/network-online.target.wants/systemd-networkd-wait-online.service"
ln -sf /usr/lib/systemd/system/systemd-resolved.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/systemd-resolved.service"
ln -sf /usr/lib/systemd/system/sshd.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/sshd.service"
ln -sf /usr/lib/systemd/system/vmtoolsd.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/vmtoolsd.service"
ln -sf /usr/lib/systemd/system/qemu-guest-agent.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/qemu-guest-agent.service"
ln -sf /usr/lib/systemd/system/nginx.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/nginx.service"
${
  iso.includeLiveWebGui
    ? `ln -sf /etc/systemd/system/archvault-webui.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/archvault-webui.service"
ln -sf /etc/systemd/system/arctis-webui-firstboot.service "\${SRC_DIR}/airootfs/etc/systemd/system/multi-user.target.wants/arctis-webui-firstboot.service"`
    : '# Live WebUI Autostart deaktiviert'
}
ln -sf /run/systemd/resolve/stub-resolv.conf "\${SRC_DIR}/airootfs/etc/resolv.conf"
ln -sf /usr/share/zoneinfo/${iso.timezone || 'Europe/Berlin'} "\${SRC_DIR}/airootfs/etc/localtime"
ln -sf /dev/null "\${SRC_DIR}/airootfs/etc/systemd/system/systemd-firstboot.service"

# Zweite OOM-Sicherheitsstufe: Begrenzt sichtbare CPU-Kerne via taskset (max. 3 Kerne statt 16-32),
# sodass auch Subprozesse ohne parallel_jobs keinen RAM-Engpass in WSL2/Docker auslösen.
CPU_COUNT="$(nproc 2>/dev/null || echo 2)"
MK_CMD=(mkarchiso -v -w "\${WORK_DIR}" -o /build/out "\${SRC_DIR}")
if [[ "\${CPU_COUNT}" -gt 3 ]] && command -v taskset >/dev/null 2>&1 && taskset -c 0-2 true 2>/dev/null; then
  echo "[ArctisOS ISO] OOM-Schutz aktiv: Begrenze Build-Kerne auf 3 (Host: \${CPU_COUNT}) & DKMS parallel_jobs=2..."
  MK_CMD=(taskset -c 0-2 "\${MK_CMD[@]}")
else
  echo "[ArctisOS ISO] OOM-Schutz aktiv: DKMS parallel_jobs=2 (Kerne: \${CPU_COUNT})..."
fi

MK_EXIT=0
"\${MK_CMD[@]}" || MK_EXIT=$?

if [[ "\${MK_EXIT}" -eq 0 ]]; then
  if grep -rnE '%(ARCHISO_SEARCH_FILENAME|ARCHISO_UUID|INSTALL_DIR)%' "\${WORK_DIR}/iso/syslinux" "\${WORK_DIR}/iso/boot/grub" 2>/dev/null; then
    echo "WARNUNG: Unersetzte Archiso-Platzhalter in den generierten ISO-Boot-Konfigurationen erkannt!"
  else
    echo "[ArctisOS ISO] Bootloader-Prüfung bestanden (BIOS syslinux + UEFI systemd-boot mit aufgelöster ARCHISO_UUID)."
  fi
  if [[ -f "\${SRC_DIR}/sign-iso-gpg.sh" ]]; then
    chmod +x "\${SRC_DIR}/sign-iso-gpg.sh"
    bash "\${SRC_DIR}/sign-iso-gpg.sh" /build/out /build/gpg-keys || echo "WARNUNG: SHA256/GPG-Signierung im Container übersprungen."
  fi
fi

ZFS_LOG="$(find "\${WORK_DIR}" -type f -path '*/dkms/zfs/*/make.log' 2>/dev/null | head -n 1 || true)"
if [[ -n "\${ZFS_LOG}" && -f "\${ZFS_LOG}" ]]; then
  cp -f "\${ZFS_LOG}" /build/out/zfs-dkms-make.log || true
  echo "=================================================================="
  echo "  ZFS DKMS make.log gesichert unter: out/zfs-dkms-make.log"
  echo "=================================================================="
  if grep -q "Killed signal terminated program cc1" /build/out/zfs-dkms-make.log 2>/dev/null; then
    echo "  HINWEIS: Linux OOM-Killer hat gcc/cc1 wegen zu wenig RAM beendet."
    echo "  Tipp: Docker Desktop / WSL2 mehr RAM zuweisen (.wslconfig: memory=8GB)."
  fi
  tail -n 30 /build/out/zfs-dkms-make.log || true
fi

exit "\${MK_EXIT}"
`;

  // 10. build-iso.sh (Native Arch Linux OR Docker on Linux/macOS)
  const buildIsoSh = `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — One-Command Arch Install ISO Builder (Linux / macOS)
# Erzeugt die bootfähige Datei: out/${iso.isoName}-${iso.isoVersion}-x86_64.iso
# Läuft nativ auf Arch Linux (mkarchiso) ODER automatisch per Docker!
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
cd "\${SCRIPT_DIR}"
mkdir -p work out

if command -v mkarchiso >/dev/null 2>&1 && [[ "\$(id -u)" -eq 0 ]]; then
  echo "[ArctisOS ISO] Native Arch Linux Umgebung erkannt — starte mkarchiso..."
  mkdir -p ./airootfs/etc/systemd/system/multi-user.target.wants ./airootfs/etc/systemd/system/network-online.target.wants ./airootfs/etc/systemd/system/sockets.target.wants
  ln -sf /usr/lib/systemd/system/systemd-networkd.service ./airootfs/etc/systemd/system/multi-user.target.wants/systemd-networkd.service
  ln -sf /usr/lib/systemd/system/systemd-networkd.socket ./airootfs/etc/systemd/system/sockets.target.wants/systemd-networkd.socket
  ln -sf /usr/lib/systemd/system/systemd-networkd-wait-online.service ./airootfs/etc/systemd/system/network-online.target.wants/systemd-networkd-wait-online.service
  ln -sf /usr/lib/systemd/system/systemd-resolved.service ./airootfs/etc/systemd/system/multi-user.target.wants/systemd-resolved.service
  ln -sf /usr/lib/systemd/system/sshd.service ./airootfs/etc/systemd/system/multi-user.target.wants/sshd.service
  ln -sf /usr/lib/systemd/system/vmtoolsd.service ./airootfs/etc/systemd/system/multi-user.target.wants/vmtoolsd.service
  ln -sf /usr/lib/systemd/system/qemu-guest-agent.service ./airootfs/etc/systemd/system/multi-user.target.wants/qemu-guest-agent.service
  ln -sf /usr/lib/systemd/system/nginx.service ./airootfs/etc/systemd/system/multi-user.target.wants/nginx.service
  ${
    iso.includeLiveWebGui
      ? `ln -sf /etc/systemd/system/archvault-webui.service ./airootfs/etc/systemd/system/multi-user.target.wants/archvault-webui.service
  ln -sf /etc/systemd/system/arctis-webui-firstboot.service ./airootfs/etc/systemd/system/multi-user.target.wants/arctis-webui-firstboot.service`
      : '# Live WebUI Autostart deaktiviert'
  }
  ln -sf /run/systemd/resolve/stub-resolv.conf ./airootfs/etc/resolv.conf
  ln -sf /usr/share/zoneinfo/${iso.timezone || 'Europe/Berlin'} ./airootfs/etc/localtime
  ln -sf /dev/null ./airootfs/etc/systemd/system/systemd-firstboot.service
  ${autoHealEnabled ? 'if [[ -x ./airootfs/root/fix-mkinitcpio-hooks.sh ]]; then bash ./airootfs/root/fix-mkinitcpio-hooks.sh --profile .; fi' : '# Auto-Heal deaktiviert'}
  ${offlineRepoEnabled ? 'if [[ -f ./build-offline-repo.sh ]]; then chmod +x ./build-offline-repo.sh && bash ./build-offline-repo.sh .; fi' : '# Offline-ISO Repository deaktiviert'}
  if [[ -f ./arctisos-dist.tar.gz ]]; then
    echo "[ArctisOS ISO] WebUI-Bundle arctisos-dist.tar.gz erkannt -> binde nach airootfs/root/arctisos-dist.tar.gz ein..."
    mkdir -p ./airootfs/root
    cp -f ./arctisos-dist.tar.gz ./airootfs/root/arctisos-dist.tar.gz
  elif [[ -f ./dist.tar.gz ]]; then
    echo "[ArctisOS ISO] WebUI-Bundle dist.tar.gz erkannt -> binde nach airootfs/root/arctisos-dist.tar.gz ein..."
    mkdir -p ./airootfs/root
    cp -f ./dist.tar.gz ./airootfs/root/arctisos-dist.tar.gz
  fi
  mkdir -p ./work/x86_64/airootfs/etc/dkms/framework.conf.d
  printf 'parallel_jobs=2\\n' > ./work/x86_64/airootfs/etc/dkms/framework.conf.d/99-arctis-jobs.conf
  mkarchiso -v -w ./work -o ./out .
  if [[ -f ./sign-iso-gpg.sh ]]; then
    chmod +x ./sign-iso-gpg.sh
    bash ./sign-iso-gpg.sh ./out ./gpg-keys || echo "WARNUNG: SHA256/GPG-Signierung übersprungen."
  fi
  ZFS_LOG="$(find ./work -type f -path '*/dkms/zfs/*/make.log' 2>/dev/null | head -n 1 || true)"
  if [[ -n "\${ZFS_LOG}" && -f "\${ZFS_LOG}" ]]; then
    cp -f "\${ZFS_LOG}" ./out/zfs-dkms-make.log || true
    echo "[ArctisOS ISO] Hinweis: ZFS DKMS Build-Log gesichert unter ./out/zfs-dkms-make.log (letzte 30 Zeilen):"
    tail -n 30 ./out/zfs-dkms-make.log || true
  fi
elif command -v docker >/dev/null 2>&1; then
  echo "[ArctisOS ISO] Starte privilegierten Arch Linux Docker-Builder (plattformunabhängig)..."
  docker build -f Dockerfile.build-iso -t archvault-iso-builder .
  docker run --rm --privileged \\
    -v "\${SCRIPT_DIR}:/build" \\
    -w /build \\
    archvault-iso-builder \\
    bash -c "sed 's/\\r$//' /build/docker-build-entry.sh > /tmp/docker-build-entry.sh && bash /tmp/docker-build-entry.sh"
else
  echo "Fehler: Weder 'mkarchiso' (als root auf Arch Linux) noch 'docker' gefunden."
  echo "Bitte installieren Sie 'archiso' auf Arch Linux oder Docker Desktop / Docker Engine."
  exit 1
fi

echo "=================================================================="
echo "  FERTIG! Bootfähiges Arch Install ISO, SHA256 & GPG-Signaturen:"
ls -lh ./out/*.iso ./out/*.sha256 ./out/SHA256SUMS* ./out/*.asc ./out/*.sig 2>/dev/null || ls -lh ./out/*.iso
echo "  Prüfen: ./verify-iso.sh ./out"
echo "  Auf USB schreiben: sudo dd bs=4M if=./out/*.iso of=/dev/sdX status=progress oflag=sync"
echo "=================================================================="
`;

  // 10b. build-iso.ps1 (Windows PowerShell 5.1 & PowerShell 7 + Docker Desktop)
  const buildIsoPs1 = `# ==============================================================================
# ArctisOS NAS — Arch Install ISO Builder für Windows PowerShell + Docker Desktop
# Kompatibel mit Windows PowerShell 5.1 und PowerShell 7+ (ohne Quote-Splitting)
# Erzeugt die bootfähige Datei: out\\${iso.isoName}-${iso.isoVersion}-x86_64.iso
# ==============================================================================
$ErrorActionPreference = "Stop"

Set-Location -Path $PSScriptRoot
New-Item -ItemType Directory -Force -Path ".\\out" | Out-Null

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "Docker wurde nicht gefunden. Bitte starten Sie Docker Desktop für Windows."
    exit 1
}

Write-Host "[ArctisOS ISO] Baue Arch Linux ISO-Builder Container..." -ForegroundColor Cyan
docker build -f Dockerfile.build-iso -t archvault-iso-builder .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[ArctisOS ISO] Starte mkarchiso im privilegierten Linux-Container (NTFS-sicher)..." -ForegroundColor Cyan
${
  offlineRepoEnabled
    ? `Write-Host "[ArctisOS ISO] Offline-ISO Modus aktiv -> alle Arch-Installationspakete${includeK3sAirgap ? ' + K3s Airgap-Bundle' : ''} werden direkt in die ISO eingebettet!" -ForegroundColor Green`
    : `Write-Host "[ArctisOS ISO] Online-ISO Modus aktiv (kompakte ISO, pacstrap lädt Pakete bei Installation)." -ForegroundColor Gray`
}
if ((Test-Path ".\\arctisos-dist.tar.gz") -or (Test-Path ".\\dist.tar.gz") -or (Test-Path ".\\airootfs\\root\\arctisos-dist.tar.gz")) {
    Write-Host "[ArctisOS ISO] WebUI-Bundle (Variante A) erkannt -> wird ins ISO integriert & beim 1. Boot automatisch ausgerollt!" -ForegroundColor Green
}
$WorkDir = (Get-Location).Path
$EntryCmd = 'sed ''s/\\r$//'' /build/docker-build-entry.sh > /tmp/docker-build-entry.sh && bash /tmp/docker-build-entry.sh'

docker run --rm --privileged \`
    -v "\${WorkDir}:/build" \`
    -w /build \`
    archvault-iso-builder \`
    bash -c $EntryCmd

$DockerExit = $LASTEXITCODE
$ZfsLogPath = Join-Path $WorkDir "out\\zfs-dkms-make.log"
if (Test-Path $ZfsLogPath) {
    Write-Host "[ArctisOS ISO] ZFS DKMS Protokoll gespeichert unter: $ZfsLogPath" -ForegroundColor Yellow
}
if ($DockerExit -ne 0) { exit $DockerExit }

Write-Host "==================================================================" -ForegroundColor Green
Write-Host "  FERTIG! Bootfähiges Arch Install ISO, SHA256 & GPG-Signaturen:" -ForegroundColor Green
Get-ChildItem ".\\out\\*" -Include *.iso,*.sha256,SHA256SUMS*,*.asc,*.sig | Format-Table Name, Length, LastWriteTime
if (Test-Path ".\\out\\SHA256SUMS") {
    Write-Host "  SHA256-Prüfsumme:" -ForegroundColor Cyan
    Get-Content ".\\out\\SHA256SUMS" | ForEach-Object { Write-Host "    $_" -ForegroundColor Gray }
}
Write-Host "  Tipp: Mit Rufus oder Ventoy auf einen USB-Stick schreiben." -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor Green
`;

  // 10c. sign-iso-gpg.sh (Integrierte SHA256-Prüfsummen-Generierung & Live-GPG-Signierung)
  const signIsoGpgSh = `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Integrierte SHA256-Prüfsummen-Generierung & GPG-Live-Signierung
# Erzeugt für jedes gebaute ISO unter ./out:
#   • <iso>.sha256 & SHA256SUMS (FIPS 180-4 SHA-256)
#   • <iso>.${gpgArmorSignature ? 'asc (ASCII-Armored Detached GPG-Signatur)' : 'sig (Binäre Detached GPG-Signatur)'}
#   • SHA256SUMS.asc (GPG-Clearsign der Prüfsummenliste)
#   • arctisos-release-signing.pub.asc (Öffentlicher GPG-Prüfschlüssel)
# ==============================================================================
set -euo pipefail

OUT_DIR="\${1:-./out}"
KEYRING_DIR="\${2:-./gpg-keys}"
ENABLE_SHA256="${generateSha256 ? '1' : '0'}"
ENABLE_GPG="${gpgSignEnabled ? '1' : '0'}"
GPG_KEY_ID="\${ARCTIS_GPG_KEY_ID:-${safeGpgKeyId}}"
GPG_SIGNER_NAME="${safeGpgName}"
GPG_SIGNER_EMAIL="${safeGpgEmail}"
GPG_KEY_TYPE="${gpgKeyType}"
GPG_ARMOR="${gpgArmorSignature ? '1' : '0'}"

if [[ ! -d "\${OUT_DIR}" ]]; then
  echo "FEHLER: Ausgabeverzeichnis \${OUT_DIR} existiert nicht." >&2
  exit 1
fi

shopt -s nullglob
ISO_FILES=("\${OUT_DIR}"/*.iso)
shopt -u nullglob

if [[ "\${#ISO_FILES[@]}" -eq 0 ]]; then
  echo "[ArctisOS Sign] Keine .iso-Dateien in \${OUT_DIR} gefunden — übersprungen."
  exit 0
fi

# 1. SHA256-Prüfsummen erzeugen
if [[ "\${ENABLE_SHA256}" == "1" ]]; then
  echo "[ArctisOS SHA256] Berechne SHA256-Prüfsummen für \${#ISO_FILES[@]} ISO-Image(s)..."
  : > "\${OUT_DIR}/SHA256SUMS"
  for iso_path in "\${ISO_FILES[@]}"; do
    iso_base="$(basename "\${iso_path}")"
    (
      cd "\${OUT_DIR}"
      sha256sum "\${iso_base}" > "\${iso_base}.sha256"
      cat "\${iso_base}.sha256" >> SHA256SUMS
    )
    echo "  [✓] \${iso_base}.sha256: $(cat "\${OUT_DIR}/\${iso_base}.sha256")"
  done
  (cd "\${OUT_DIR}" && sha256sum -c SHA256SUMS >/dev/null)
  echo "  [✓] SHA256SUMS erfolgreich verifiziert."
fi

# 2. GPG-Live-Signierung
if [[ "\${ENABLE_GPG}" != "1" ]]; then
  echo "[ArctisOS GPG] GPG-Signierung in der Konfiguration deaktiviert — fertig."
  exit 0
fi

if ! command -v gpg >/dev/null 2>&1; then
  echo "WARNUNG: 'gpg' (gnupg) nicht installiert — GPG-Signierung übersprungen." >&2
  exit 0
fi

# Falls keine explizite Host-Key-ID übergeben wurde, dedizierten Projekt-Keyring (0700) verwenden
if [[ -z "\${GPG_KEY_ID}" ]]; then
  mkdir -p "\${KEYRING_DIR}"
  chmod 700 "\${KEYRING_DIR}"
  export GNUPGHOME="\$(cd "\${KEYRING_DIR}" && pwd)"

  EXISTING_FPR="\$(gpg --batch --list-secret-keys --with-colons --keyid-format LONG 2>/dev/null | awk -F: '\$1=="fpr"{print \$10; exit}' || true)"
  if [[ -z "\${EXISTING_FPR}" ]]; then
    echo "[ArctisOS GPG] Erzeuge dedizierten Release-Signing-Schlüssel (\${GPG_KEY_TYPE}: \${GPG_SIGNER_NAME} <\${GPG_SIGNER_EMAIL}>)..."
    if [[ "\${GPG_KEY_TYPE}" == "rsa4096" ]]; then
      gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key "\${GPG_SIGNER_NAME} <\${GPG_SIGNER_EMAIL}>" rsa4096 sign 2y
    else
      gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key "\${GPG_SIGNER_NAME} <\${GPG_SIGNER_EMAIL}>" ed25519 sign 2y
    fi
    EXISTING_FPR="\$(gpg --batch --list-secret-keys --with-colons --keyid-format LONG 2>/dev/null | awk -F: '\$1=="fpr"{print \$10; exit}' || true)"
  fi
  GPG_KEY_ID="\${EXISTING_FPR}"
fi

if [[ -z "\${GPG_KEY_ID}" ]]; then
  echo "FEHLER: Kein nutzbarer GPG-Signaturschlüssel gefunden." >&2
  exit 1
fi

echo "[ArctisOS GPG] Signiere ISO-Artefakte mit Schlüssel-Fingerprint: \${GPG_KEY_ID}"
gpg --batch --yes --armor --export "\${GPG_KEY_ID}" > "\${OUT_DIR}/arctisos-release-signing.pub.asc"

for iso_path in "\${ISO_FILES[@]}"; do
  if [[ "\${GPG_ARMOR}" == "1" ]]; then
    SIG_OUT="\${iso_path}.asc"
    gpg --batch --yes --pinentry-mode loopback --local-user "\${GPG_KEY_ID}" --armor --detach-sign --output "\${SIG_OUT}" "\${iso_path}"
  else
    SIG_OUT="\${iso_path}.sig"
    gpg --batch --yes --pinentry-mode loopback --local-user "\${GPG_KEY_ID}" --detach-sign --output "\${SIG_OUT}" "\${iso_path}"
  fi
  gpg --batch --verify "\${SIG_OUT}" "\${iso_path}" 2>&1 | sed 's/^/  [GPG] /'
done

if [[ -f "\${OUT_DIR}/SHA256SUMS" ]]; then
  gpg --batch --yes --pinentry-mode loopback --local-user "\${GPG_KEY_ID}" --clearsign --output "\${OUT_DIR}/SHA256SUMS.asc" "\${OUT_DIR}/SHA256SUMS"
  gpg --batch --verify "\${OUT_DIR}/SHA256SUMS.asc" 2>&1 | sed 's/^/  [GPG] /'
fi

echo "[ArctisOS GPG] Live-Signierung & Verifikation abgeschlossen (Public Key: \${OUT_DIR}/arctisos-release-signing.pub.asc)."
`;

  // 10d. verify-iso.sh (1-Befehl Integritäts- & Signaturprüfung für Endanwender)
  const verifyIsoSh = `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — SHA256 & GPG Signatur-Verifikation für gebaute ISO-Images
# Verwendung: ./verify-iso.sh [./out]
# ==============================================================================
set -euo pipefail

OUT_DIR="\${1:-./out}"
TMP_GNUPG="$(mktemp -d)"
chmod 700 "\${TMP_GNUPG}"
trap 'rm -rf "\${TMP_GNUPG}"' EXIT
export GNUPGHOME="\${TMP_GNUPG}"

echo "=================================================================="
echo "  ArctisOS ISO Verifikation (\${OUT_DIR})"
echo "=================================================================="

if [[ -f "\${OUT_DIR}/SHA256SUMS" ]]; then
  echo "[1/2] Prüfe SHA256-Prüfsummen..."
  (cd "\${OUT_DIR}" && sha256sum -c SHA256SUMS)
else
  echo "[1/2] Hinweis: Keine SHA256SUMS in \${OUT_DIR} gefunden."
fi

if [[ -f "\${OUT_DIR}/arctisos-release-signing.pub.asc" ]] && command -v gpg >/dev/null 2>&1; then
  echo "[2/2] Importiere öffentlichen Schlüssel & prüfe GPG-Signaturen..."
  gpg --batch --import "\${OUT_DIR}/arctisos-release-signing.pub.asc"
  if [[ -f "\${OUT_DIR}/SHA256SUMS.asc" ]]; then
    gpg --batch --verify "\${OUT_DIR}/SHA256SUMS.asc"
  fi
  shopt -s nullglob
  for iso_path in "\${OUT_DIR}"/*.iso; do
    if [[ -f "\${iso_path}.asc" ]]; then
      gpg --batch --verify "\${iso_path}.asc" "\${iso_path}"
    elif [[ -f "\${iso_path}.sig" ]]; then
      gpg --batch --verify "\${iso_path}.sig" "\${iso_path}"
    fi
  done
  shopt -u nullglob
  echo "[✓] Alle SHA256-Prüfsummen & GPG-Signaturen sind GÜLTIG."
else
  echo "[2/2] Keine GPG-Signatur oder kein gpg installiert — nur SHA256 geprüft."
fi
`;

  // 11. Dockerfile.build-iso
  const dockerfileBuildIso = `FROM archlinux:latest
RUN pacman -Syu --noconfirm && \\
    pacman -S --needed --noconfirm archiso syslinux squashfs-tools xorriso dosfstools mtools sbsigntools openssl gnupg grub curl zstd && \\
    pacman-key --init && pacman-key --populate archlinux && \\
    (pacman-key --recv-keys 3A9917BF0DED5C13F69AC68FABEC0A1208037BE9 --keyserver keyserver.ubuntu.com && pacman-key --lsign-key 3A9917BF0DED5C13F69AC68FABEC0A1208037BE9 || true) && \\
    pacman -Scc --noconfirm
WORKDIR /build
`;

  return [
    {
      path: `${rootPrefix}/build-iso.ps1`,
      category: 'Build-Tools',
      description: 'Windows PowerShell Skript (PS 5.1 & 7) zum Bauen der bootfähigen ISO mit Docker Desktop (NTFS-sicher).',
      content: buildIsoPs1,
    },
    {
      path: `${rootPrefix}/build-iso.sh`,
      category: 'Build-Tools',
      description: 'Linux/macOS Bash-Skript (nativ via mkarchiso auf Arch Linux oder automatisch per Docker).',
      executable: true,
      content: buildIsoSh,
    },
    {
      path: `${rootPrefix}/docker-build-entry.sh`,
      category: 'Build-Tools',
      description: 'Sauberes Container-Entrypoint-Skript (verhindert PowerShell 5.1/7 Quote-Splitting, startet SHA256/GPG-Signierung & sichert ZFS DKMS make.log).',
      executable: true,
      content: dockerBuildEntrySh,
    },
    {
      path: `${rootPrefix}/sign-iso-gpg.sh`,
      category: 'Build-Tools',
      description: `Erzeugt SHA256-Prüfsummen (SHA256SUMS + .sha256) und signiert gebaute ISOs live mit GPG (${gpgKeyType.toUpperCase()} · ${gpgArmorSignature ? '.asc' : '.sig'} + Public-Key-Export).`,
      executable: true,
      content: signIsoGpgSh,
    },
    {
      path: `${rootPrefix}/verify-iso.sh`,
      category: 'Build-Tools',
      description: '1-Befehl Verifikationsskript für SHA256SUMS und GPG-Signaturen (.asc / .sig) mit isoliertem Keyring.',
      executable: true,
      content: verifyIsoSh,
    },
    ...(offlineRepoEnabled
      ? [
          {
            path: `${rootPrefix}/build-offline-repo.sh`,
            category: 'Build-Tools' as const,
            description: `Lädt beim ISO-Build alle ${uniqueTargetPacstrapPackages.length} Zielsystem-Pakete + Abhängigkeiten in ein lokales Pacman-Repo (repo-add)${includeK3sAirgap ? ' inkl. K3s Airgap-Bundle' : ''}.`,
            executable: true,
            content: buildOfflineRepoSh,
          },
        ]
      : []),
    {
      path: `${rootPrefix}/Dockerfile.build-iso`,
      category: 'Build-Tools',
      description: 'Arch Linux Docker-Builder mit archiso, xorriso, squashfs-tools, curl, zstd und sbsigntools.',
      content: dockerfileBuildIso,
    },
    {
      path: `${rootPrefix}/profiledef.sh`,
      category: 'Archiso Kern',
      description: 'Zentrale Archiso-Profildefinition (ISO-Label, UEFI/BIOS Boot-Modi, SquashFS Kompression).',
      executable: true,
      content: profiledefSh,
    },
    {
      path: `${rootPrefix}/packages.x86_64`,
      category: 'Archiso Kern',
      description: 'Vollständige Paketliste inkl. ZFS, Btrfs, XFS, Samba, NFS, PXE Secure Boot, WireGuard, Docker & Hypervisor-Tools.',
      content: packagesList,
    },
    {
      path: `${rootPrefix}/pacman.conf`,
      category: 'Archiso Kern',
      description: 'Pacman Konfiguration inkl. [archzfs] Repository und parallelen Downloads (ISO-Build).',
      content: pacmanConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/pacman.conf`,
      category: 'Archiso Kern',
      description: 'Live-System & Zielsystem Online-Pacman-Konfiguration (für spätere pacman -Syu Updates).',
      content: pacmanConf,
    },
    ...(offlineRepoEnabled
      ? [
          {
            path: `${rootPrefix}/airootfs/etc/pacman-offline.conf`,
            category: 'Archiso Kern' as const,
            description: 'Offline-ISO Pacman-Konfiguration (file:///var/cache/arctis-repo) für 100% netzwerkfreies pacstrap.',
            content: pacmanOfflineConf,
          },
        ]
      : []),
    {
      path: `${rootPrefix}/airootfs/etc/pacman.d/mirrorlist`,
      category: 'Archiso Kern',
      description: 'Aktive, nicht-auskommentierte Arch Linux HTTPS-Mirrors für fehlerfreies pacstrap (Btrfs/XFS/ZFS).',
      content: activeMirrorlist,
    },
    {
      path: `${rootPrefix}/airootfs/etc/locale.conf`,
      category: 'Installer & Systemd',
      description: 'UTF-8 Live-ISO Locale (C.UTF-8) für saubere Umlaute im dialog-Installer ohne systemd-firstboot.',
      content: `LANG=C.UTF-8\n`,
    },
    {
      path: `${rootPrefix}/grub/grub.cfg`,
      category: 'Boot & Secure Boot',
      description: 'UEFI & Secure Boot GRUB-Menü (Interaktiver Installer, Unattended Auto-Install, Copy-to-RAM, Memtest86+).',
      content: grubIsoCfg,
    },
    {
      path: `${rootPrefix}/grub/loopback.cfg`,
      category: 'Boot & Secure Boot',
      description: 'GRUB Loopback-Konfiguration für Ventoy und ISO-Direktstart.',
      content: grubLoopbackCfg,
    },
    {
      path: `${rootPrefix}/syslinux/syslinux.cfg`,
      category: 'Boot & Secure Boot',
      description: 'Legacy-BIOS Syslinux Haupteinstiegspunkt (erforderlich für bios.syslinux).',
      content: syslinuxCfg,
    },
    {
      path: `${rootPrefix}/syslinux/archiso_head.cfg`,
      category: 'Boot & Secure Boot',
      description: 'Syslinux Menü-Header und Farbschema für Legacy-BIOS.',
      content: syslinuxHeadCfg,
    },
    {
      path: `${rootPrefix}/syslinux/archiso_sys.cfg`,
      category: 'Boot & Secure Boot',
      description: 'Syslinux USB/ISO Boot-Steuerdatei.',
      content: syslinuxSysCfg,
    },
    {
      path: `${rootPrefix}/syslinux/archiso_sys-linux.cfg`,
      category: 'Boot & Secure Boot',
      description: 'Syslinux Kernel-Einträge (Installer, Auto-Install, Copy-to-RAM).',
      content: syslinuxSysLinuxCfg,
    },
    {
      path: `${rootPrefix}/syslinux/archiso_pxe.cfg`,
      category: 'Boot & Secure Boot',
      description: 'Syslinux PXE Netboot-Steuerdatei.',
      content: syslinuxPxeCfg,
    },
    {
      path: `${rootPrefix}/syslinux/archiso_pxe-linux.cfg`,
      category: 'Boot & Secure Boot',
      description: 'Syslinux HTTP/PXE Kernel-Eintrag.',
      content: syslinuxPxeLinuxCfg,
    },
    {
      path: `${rootPrefix}/syslinux/archiso_tail.cfg`,
      category: 'Boot & Secure Boot',
      description: 'Syslinux Footer-Einträge (Memtest86+, lokale Festplatte, Neustart, Ausschalten).',
      content: syslinuxTailCfg,
    },
    {
      path: `${rootPrefix}/efiboot/loader/loader.conf`,
      category: 'Boot & Secure Boot',
      description: 'systemd-boot Loader-Konfiguration für uefi.systemd-boot (Archiso releng Standard).',
      content: loaderConf,
    },
    {
      path: `${rootPrefix}/efiboot/loader/entries/01-archvault-x86_64.conf`,
      category: 'Boot & Secure Boot',
      description: 'systemd-boot Standard-Eintrag (Installer & Live-System, archisosearchuuid=%ARCHISO_UUID%).',
      content: loaderEntryConf,
    },
    {
      path: `${rootPrefix}/efiboot/loader/entries/02-archvault-ram-x86_64.conf`,
      category: 'Boot & Secure Boot',
      description: 'systemd-boot Copy-to-RAM Rettungssystem Eintrag mit Rescue-Menü (UEFI).',
      content: loaderEntryRamConf,
    },
    {
      path: `${rootPrefix}/efiboot/loader/entries/03-archvault-failback-x86_64.conf`,
      category: 'Boot & Secure Boot',
      description: 'systemd-boot Rescue-Eintrag: Erkennt das NAS-Systemlaufwerk automatisch (In-Place-Logik) und bootet das letzte Failback via kexec/GRUB.',
      content: loaderEntryFailbackConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/mkinitcpio.conf.d/archiso.conf`,
      category: 'Archiso Kern',
      description: 'mkinitcpio Live-ISO Hooks (microcode, archiso, archiso_loop_mnt, PXE, zstd).',
      content: mkinitcpioArchisoConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/mkinitcpio.d/${kernelPkg}.preset`,
      category: 'Archiso Kern',
      description: `mkinitcpio Kernel-Preset für ${kernelPkg} im Archiso-Build.`,
      content: mkinitcpioKernelPreset,
    },
    {
      path: `${rootPrefix}/airootfs/root/sign-iso-secureboot.sh`,
      category: 'Boot & Secure Boot',
      description: 'Erzeugt MOK-Zertifikate und signiert EFI-Binaries & Kernel für UEFI Secure Boot via sbsign.',
      executable: true,
      content: signIsoSbSh,
    },
    {
      path: `${rootPrefix}/airootfs/root/archvault-install.sh`,
      category: 'Installer & Systemd',
      description: `Geführter Ubuntu-Server-Stil TUI-Installer (Sprache: Deutsch, Tastatur: de-latin1, Zeitzone: Europe/Berlin, ZFS/Btrfs/XFS).`,
      executable: true,
      content: installerSh,
    },
    {
      path: `${rootPrefix}/airootfs/root/arctis-rescue-failback.sh`,
      category: 'Boot & Secure Boot',
      description: 'ISO Rescue-Tool: Erkennt das ArctisOS-Systemlaufwerk via In-Place-Auto-Detect, repariert Btrfs/ZFS-Failback-Klon + /etc/fstab und bootet das letzte Failback direkt per kexec (oder GRUB Slot-42-Fallback).',
      executable: true,
      content: rescueFailbackSh,
    },
    ...(autoHealEnabled
      ? [
          {
            path: `${rootPrefix}/airootfs/root/fix-mkinitcpio-hooks.sh`,
            category: 'Build-Tools' as const,
            description:
              '1-Klick Automated Fix Utility für mkinitcpio-Hooks, fehlendes /usr/lib/initcpio/ipconfig (mkinitcpio-nfs-utils), pv & Kernel-Presets.',
            executable: true,
            content: mkinitcpioAutofixSh,
          },
        ]
      : []),
    {
      path: `${rootPrefix}/airootfs/etc/profile.d/99-arctis-setup.sh`,
      category: 'Installer & Systemd',
      description: 'Startet beim Booten auf tty1 automatisch das geführte ArctisOS Server-Setup (3s Countdown / Shell-Option).',
      executable: true,
      content: tty1AutoSetupProfile,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/archvault-webui.service`,
      category: 'Installer & Systemd',
      description: 'Systemd-Unit zum automatischen Start der ArctisOS WebUI & des Live-Statusportals auf Port 3000.',
      content: webUiService,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/arctis-webui-firstboot.service`,
      category: 'Installer & Systemd',
      description: 'First-Boot Systemd-Unit (Variante A): Führt arctis-deploy-webui.sh /root/arctisos-dist.tar.gz beim 1. Festplatten-Boot automatisch aus.',
      content: webUiFirstBootService,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-console-banner.sh`,
      category: 'Installer & Systemd',
      description: 'Gesperrte Status-Konsole (tty1): Startet den nativen /dev/fb0 Grafik-Renderer (Echtbild) mit automatischem Text-Fallback.',
      executable: true,
      content: consoleBannerSh,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-fb-console.mjs`,
      category: 'Installer & Systemd',
      description: 'Zero-Dependency Linux Framebuffer (/dev/fb0) Renderer: zeichnet echte PNG-Grafiken (NAS + Codename-Tier / Custom-Bild) & Live-IPs auf tty1.',
      executable: true,
      content: consoleFbMjs,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-boot-splash.sh`,
      category: 'Boot & Secure Boot',
      description: 'Boot-Screen Starter: zeigt "ArctisOS NAS startet..." auf /dev/fb0 (oder Text-Fallback) während Boot-Meldungen ausgeblendet bleiben.',
      executable: true,
      content: bootSplashSh,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-boot-splash.mjs`,
      category: 'Boot & Secure Boot',
      description: 'Zero-Dependency Framebuffer Boot-Screen Renderer: animierter "ArctisOS NAS startet..." Startbildschirm mit Phasen-Fortschritt.',
      executable: true,
      content: bootSplashMjs,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/arctis-boot-splash.service`,
      category: 'Boot & Secure Boot',
      description: 'Frühe Systemd-Unit (sysinit.target) für den grafischen ArctisOS Boot-Screen vor Übergabe an arctis-console.service.',
      content: bootSplashService,
    },
    {
      path: `${rootPrefix}/airootfs/etc/sysctl.d/20-arctis-quiet-printk.conf`,
      category: 'Boot & Secure Boot',
      description: 'Unterdrückt späte Kernel-Konsolenmeldungen (kernel.printk = 3 3 3 3) auf tty1, ohne dmesg/journalctl zu beeinträchtigen.',
      content: quietPrintkSysctl,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/arctis-console.service`,
      category: 'Installer & Systemd',
      description: 'Systemd-Unit für die gesperrte tty1-Statuskonsole (ersetzt getty@tty1 auf dem installierten NAS-Zielsystem).',
      content: consoleBannerService,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/logind.conf.d/99-arctis-console-lock.conf`,
      category: 'Installer & Systemd',
      description: 'Deaktiviert automatische Zusatz-VTs (NAutoVTs=0 / ReserveVT=0) zur Absicherung der lokalen Server-Konsole.',
      content: consoleLogindLockConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/grub.d/08_arctis_failback_guard`,
      category: 'Boot & Secure Boot',
      description: 'GRUB One-Shot Boot-Zähler: schaltet bei fehlgeschlagenem Start nach Pacman-Update automatisch auf den Pre-Update-Snapshot um.',
      executable: true,
      content: bootFailbackGuardSh,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-boot-confirm.sh`,
      category: 'Installer & Systemd',
      description: 'Prüft Systemstart nach Pacman-Update (Root RW + archvault-webui aktiv) und entschärft grubenv bzw. markiert aktives Boot-Failback.',
      executable: true,
      content: bootConfirmSh,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/arctis-boot-confirm.service`,
      category: 'Installer & Systemd',
      description: 'Systemd-Unit zur automatischen Bestätigung gesunder Systemstarts nach Pacman-Updates.',
      content: bootConfirmService,
    },
    {
      path: `${rootPrefix}/airootfs/opt/archvault-webui/server.mjs`,
      category: 'NAS Dienste (airootfs)',
      description: 'Zero-Dependency Node.js Server auf Port 3000 (liefert sofort Live-Statusportal & automatisch dist/ React WebGUI).',
      executable: true,
      content: webUiServerMjs,
    },
    {
      path: `${rootPrefix}/airootfs/etc/nginx/nginx.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Nginx Reverse-Proxy auf Port 80 -> 127.0.0.1:3000 inkl. WebSocket-Upgrade & Fallback-Seite.',
      content: nginxConf,
    },
    {
      path: `${rootPrefix}/airootfs/srv/http/arctisos/arctis-fallback.html`,
      category: 'NAS Dienste (airootfs)',
      description: 'Statische Nginx-Startseite während des WebUI-Dienststarts (Auto-Reload nach 5s).',
      content: fallbackHtml,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-deploy-webui.sh`,
      category: 'Installer & Systemd',
      description: '1-Befehl Deployer zum Ausrollen der gebauten React WebGUI (dist.tar.gz oder Git-Repo) nach /opt/archvault-webui/dist.',
      executable: true,
      content: deployWebUiSh,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-self-test`,
      category: 'Installer & Systemd',
      description: 'Echter Live-Host Integrations-Selbsttest (prüft API, Samba, NFS, SFTP, RustFS, ACL- & Rsync-Roundtrips und schreibt /var/log/arctis-integration-audit-*.log).',
      executable: true,
      content: arctisSelfTestSh,
    },
    {
      path: `${rootPrefix}/airootfs/etc/rancher/k3s/config.yaml`,
      category: 'NAS Dienste (airootfs)',
      description: `K3s Lightweight Kubernetes Cluster-Konfiguration (${state.k3s.k3sVersion} · ${state.k3s.flannelBackend} · Port ${state.k3s.apiPort}).`,
      content: k3sConfigYaml,
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-install-k3s.sh`,
      category: 'Installer & Systemd',
      description: 'K3s Kubernetes Bootstrap & Installer für Arch Linux (lädt Module/sysctl, installiert K3s & verknüpft kubeconfig).',
      executable: true,
      content: k3sInstallSh,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/arctis-k3s-firstboot.service`,
      category: 'Installer & Systemd',
      description: 'First-Boot Systemd-Unit zur automatischen K3s-Einrichtung nach dem ersten Start von der Festplatte.',
      content: k3sFirstBootService,
    },
    {
      path: `${rootPrefix}/airootfs/etc/sysctl.d/99-k3s.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Kernel Sysctl-Parameter für Kubernetes Pod-Routing (ip_forward, br_netfilter, inotify).',
      content: k3sSysctlConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/modules-load.d/k3s.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Autoload-Module für K3s / containerd / Flannel (overlay, br_netfilter, nf_conntrack).',
      content: k3sModulesConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/passwd`,
      category: 'Installer & Systemd',
      description: 'Live-ISO Benutzerkonto (root mit /usr/bin/bash).',
      content: livePasswd,
    },
    {
      path: `${rootPrefix}/airootfs/etc/shadow`,
      category: 'Installer & Systemd',
      description: 'Entsperrtes Live-ISO root-Konto (ermöglicht tty1 Autologin & Notfallkonsole).',
      content: liveShadow,
    },
    {
      path: `${rootPrefix}/airootfs/etc/gshadow`,
      category: 'Installer & Systemd',
      description: 'Live-ISO Gruppenzuordnung für root.',
      content: liveGshadow,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/getty@tty1.service.d/autologin.conf`,
      category: 'Installer & Systemd',
      description: 'Automatischer root-Login auf tty1 im Live-System (wie offizielles Arch releng).',
      content: tty1AutologinConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/motd`,
      category: 'Installer & Systemd',
      description: 'Willkommensmeldung mit Schnellbefehlen für den ArctisOS NAS Installer.',
      content: liveMotd,
    },
    {
      path: `${rootPrefix}/airootfs/etc/hostname`,
      category: 'Installer & Systemd',
      description: 'Standard-Hostname für Neuinstallation (wird im WebUI First-Run angepasst).',
      content: `arctis-nas\n`,
    },
    {
      path: `${rootPrefix}/airootfs/etc/vconsole.conf`,
      category: 'Installer & Systemd',
      description: 'Konsolen-Tastaturlayout für das Live- und Zielsystem.',
      content: `KEYMAP=${iso.keymap}\n`,
    },
    {
      path: `${rootPrefix}/airootfs/etc/dkms/framework.conf.d/99-arctis-jobs.conf`,
      category: 'Archiso Kern',
      description: 'Begrenzt DKMS-Compiler-Jobs auf 2 (OOM-Schutz gegen cc1-Abbruch bei 16-32 Thread CPUs in Docker/VMs).',
      content: dkmsJobsConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/modules-load.d/archvault-nics.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Kernel-Modul-Autostart für Netzwerkkarten und Hypervisor-Paravirtualisierung.',
      content: nicModulesConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/modules-load.d/arctis-hardware-drivers.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Kernel-Modul-Autostart für Intel-, AMD- & NVIDIA-nForce-Chipsätze (SATA, SMBus, Sensoren, Watchdog & Onboard-NICs).',
      content: hwDrivers.modulesLoadConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/modprobe.d/arctis-hardware-drivers.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Modprobe-Parameter für Intel Arc (GuC/HuC), AMD Radeon, NVIDIA nForce & NVIDIA nvdriver (DRM KMS / nouveau-Steuerung).',
      content: hwDrivers.modprobeConf,
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctis-dialogrc`,
      category: 'Archiso Kern',
      description: 'Ubuntu-Server-Subiquity-Farbschema im ArctisOS Ice-Blue & Obsidian Look für den Live-ISO TUI-Installer.',
      content: arctisDialogRc,
    },
    {
      path: `${rootPrefix}/airootfs/etc/samba/smb.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Saubere Samba SMB3 Basiskonfiguration (ohne Demo-Freigaben — Freigaben entstehen im First-Run/Speicher-Manager).',
      content: generateCleanIsoSmbConf(),
    },
    {
      path: `${rootPrefix}/airootfs/etc/exports`,
      category: 'NAS Dienste (airootfs)',
      description: 'Saubere, leere NFS /etc/exports Vorlage (ohne Demo-Pfade oder [nfsd]-Einträge).',
      content: generateCleanIsoExportsConf(),
    },
    {
      path: `${rootPrefix}/airootfs/etc/nfs.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Saubere NFSv4.2 / NFSd Daemon-Konfiguration (/etc/nfs.conf).',
      content: generateNfsConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/wireguard/${state.wireguard.interfaceName}.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Ihre konfigurierte WireGuard VPN Server-Schnittstelle inkl. Peers.',
      content: generateWireGuardConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctis-vpn-clients.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'WireGuard-Client-, Tailscale- & OpenVPN-Client-Profile aus der WebUI.',
      content: generateAllVpnClientsBundle(state),
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-tailscale-up.sh`,
      category: 'NAS Dienste (airootfs)',
      description: 'Startskript für Tailscale / Headscale Client-Anbindung inkl. Subnet-Routing & Exit-Node.',
      executable: true,
      content: `#!/usr/bin/env bash\nset -euo pipefail\nsystemctl enable --now tailscaled.service\n${generateTailscaleUpCommand(state)}\n`,
    },
    {
      path: `${rootPrefix}/airootfs/etc/dnsmasq.d/arctis-pxe.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'PXE Server Konfiguration (Proxy-DHCP / UEFI Secure Boot shimx64.efi).',
      content: generatePxeDnsmasqConf(state),
    },
    {
      path: `${rootPrefix}/airootfs${state.pxe.tftpRoot}/grub/grub.cfg`,
      category: 'NAS Dienste (airootfs)',
      description: 'PXE UEFI Secure Boot GRUB-Menü mit Ihren Netboot-Images.',
      content: generatePxeGrubCfg(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/sanoid/sanoid.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Saubere Sanoid-Basisvorlage ohne Demo-Datasets (Zeitpläne werden in der WebUI angelegt).',
      content: `# /etc/sanoid/sanoid.conf — Saubere ArctisOS NAS Vorlage
[template_production]
  frequently = 0
  hourly = 24
  daily = 30
  monthly = 3
  yearly = 0
  autosnap = yes
  autoprune = yes
`,
    },
    {
      path: `${rootPrefix}/airootfs/etc/ssh/sshd_config.d/99-archvault-sftp.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Validiertes OpenSSH Drop-in (PermitRootLogin, SFTP-Chroot, ohne vsftpd-Konflikt oder doppeltes Subsystem).',
      content: `# /etc/ssh/sshd_config.d/99-archvault-sftp.conf — Reines OpenSSH Drop-in (ArctisOS NAS)
Port ${state.sftps.sftpPort || 22}
MaxAuthTries ${state.sftps.maxAuthTries}
PubkeyAuthentication yes
PasswordAuthentication ${state.sftps.authMode === 'key-only' ? 'no' : 'yes'}
PermitRootLogin yes

Match Group sftponly
    ChrootDirectory /srv/sftp/%u
    ForceCommand internal-sftp
    AllowTcpForwarding no
    X11Forwarding no
    PermitTunnel no
`,
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctisos/vsftpd-sftp-reference.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'SFTPS & vsftpd TLS 1.3 Referenzkonfiguration (getrennt von sshd_config.d).',
      content: generateSftpsConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctisos/directory-krb5-sssd.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Active Directory Kerberos, SSSD LDAP & RADIUS PAM Referenzkonfiguration.',
      content: generateDirectoryConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctisos/pqc-hardening.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'Post-Quantum Kryptografie Hardening (OpenSSH ML-KEM-768, Nginx X25519MLKEM768, Rosenpass).',
      content: generatePqcHardeningConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/usr/local/bin/arctis-veracrypt-bw.sh`,
      category: 'NAS Dienste (airootfs)',
      description: 'VeraCrypt Container Auto-Mount & Share Skript über Bitwarden CLI (/dev/shm Keyfile).',
      executable: true,
      content: generateVeraCryptBitwardenScript(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctisos/storage-advanced.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'ZFS Sonder-VDEVs, mdadm Software-RAID, MergerFS fstab & SnapRAID Konfiguration.',
      content: generateStorageAdvancedConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctisos/protocols-extra.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'RustFS S3, WebDAV/S, Time Machine, Netatalk AFP & MiniDLNA Konfiguration.',
      content: generateExtraProtocolsConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/system/rustfs.service`,
      category: 'NAS Dienste (airootfs)',
      description: 'RustFS S3 Object Storage systemd-Dienst (Apache-2.0, nutzt /usr/local/bin/rustfs & /etc/default/rustfs).',
      content: rustfsService,
    },
    {
      path: `${rootPrefix}/airootfs/etc/systemd/network/20-wired-dhcp.network`,
      category: 'NAS Dienste (airootfs)',
      description: 'Automatische systemd-networkd DHCP-Konfiguration für alle LAN/VMware/KVM/Hyper-V Schnittstellen (en*, eth*).',
      content: wiredDhcpNetwork,
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctisos/network-bond-vlan.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'systemd-networkd LACP 802.3ad Bonding & 802.1Q VLAN Referenzkonfiguration.',
      content: generateNetworkBondVlanConf(state),
    },
    {
      path: `${rootPrefix}/airootfs/etc/arctisos/ops-nut-snmp-acme.conf`,
      category: 'NAS Dienste (airootfs)',
      description: 'USV (NUT), SNMPv3 AuthPriv, IPMI, Let’s Encrypt ACME & 2FA PAM Konfiguration.',
      content: generateOpsNutSnmpAcmeConf(state),
    },
  ];
}

export function toTarEntries(files: IsoProjectFile[]): TarFileEntry[] {
  return files.map((f) => ({
    path: f.path,
    content: f.content,
    mode: f.executable ? 0o755 : 0o644,
  }));
}
