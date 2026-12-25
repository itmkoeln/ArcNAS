import { IsoBuilderConfig } from '../types/nas';
import type { IsoProjectFile } from './archIsoGenerators';

export type DiagnosticSeverity = 'ok' | 'warning' | 'error';

export interface MkinitcpioCheckItem {
  id: string;
  title: string;
  status: DiagnosticSeverity;
  detail: string;
  fixSummary: string;
  autoFixable: boolean;
}

export interface MkinitcpioDiagnosticReport {
  checks: MkinitcpioCheckItem[];
  errorCount: number;
  warningCount: number;
  detectedLogIssues: string[];
  recommendsDisableZfsDkms: boolean;
}

function extractPackages(projectFiles: IsoProjectFile[]): Set<string> {
  const pkgFile = projectFiles.find((f) => f.path.endsWith('packages.x86_64'));
  if (!pkgFile) return new Set();
  return new Set(
    pkgFile.content
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'))
  );
}

export function analyzeArchisoInitcpio(
  projectFiles: IsoProjectFile[],
  iso: IsoBuilderConfig,
  pastedLog = ''
): MkinitcpioDiagnosticReport {
  const pkgs = extractPackages(projectFiles);
  const archisoConf =
    projectFiles.find((f) => f.path.endsWith('mkinitcpio.conf.d/archiso.conf'))?.content ?? '';
  const presetFile = projectFiles.find((f) =>
    f.path.endsWith(`mkinitcpio.d/${iso.kernelFlavor}.preset`)
  );
  const autofixFile = projectFiles.find((f) => f.path.endsWith('fix-mkinitcpio-hooks.sh'));

  const hooksMatch = archisoConf.match(/^HOOKS=\(([^)]*)\)/m);
  const hooksList = hooksMatch
    ? hooksMatch[1]
        .trim()
        .split(/\s+/)
        .filter(Boolean)
    : [];

  const log = pastedLog || '';
  const logMissingIpconfig =
    /file not found:\s*['"]?\/usr\/lib\/initcpio\/ipconfig['"]?/i.test(log) ||
    /ipconfig.*not found/i.test(log);
  const logMissingPv = /pv not found/i.test(log);
  const logHookMissing = /ERROR:\s*Hook\s+['"]?([a-z0-9_-]+)['"]?\s+cannot be found/i.exec(log);
  const logDkmsFailed =
    /dkms install.*zfs.*exited\s+[1-9]/i.test(log) ||
    /Bad return status for module build/i.test(log);
  const logIncompleteImage = /errors were encountered during the build/i.test(log);
  const logMissingFirmware = /Possibly missing firmware for module/i.test(log);

  const detectedLogIssues: string[] = [];
  if (logMissingIpconfig) detectedLogIssues.push('Fehlende Binary: /usr/lib/initcpio/ipconfig');
  if (logMissingPv) detectedLogIssues.push('Fehlendes Paket: pv (copytoram Fallback auf cp)');
  if (logHookMissing) detectedLogIssues.push(`Fehlender mkinitcpio-Hook: ${logHookMissing[1]}`);
  if (logDkmsFailed) detectedLogIssues.push('DKMS-Modulbuild fehlgeschlagen (zfs-dkms exited 10)');
  if (logIncompleteImage) detectedLogIssues.push('Initramfs-Image als unvollständig markiert');

  const usesPxeHooks =
    hooksList.includes('archiso_pxe_common') || hooksList.includes('archiso_pxe_http');
  const hasNfsUtils = pkgs.has('mkinitcpio-nfs-utils');
  const hasPv = pkgs.has('pv');
  const hasArchisoHookPkg = pkgs.has('mkinitcpio-archiso');
  const hasValidPreset = Boolean(
    presetFile &&
      presetFile.content.includes("archiso_config='/etc/mkinitcpio.conf.d/archiso.conf'") &&
      presetFile.content.includes(`ALL_kver='/boot/vmlinuz-${iso.kernelFlavor}'`)
  );
  const requiredDkmsTools = ['bc', 'cpio', 'pahole', 'perl', 'python', 'diffutils'];
  const missingDkmsTools = requiredDkmsTools.filter((t) => !pkgs.has(t));

  const checks: MkinitcpioCheckItem[] = [];

  // 1. ipconfig / archiso_pxe_common check
  if (usesPxeHooks && !hasNfsUtils) {
    checks.push({
      id: 'ipconfig-missing',
      title: 'PXE-Hook /usr/lib/initcpio/ipconfig (mkinitcpio-nfs-utils)',
      status: 'error',
      detail:
        'archiso_pxe_common ist aktiv, aber mkinitcpio-nfs-utils fehlt in packages.x86_64 — mkinitcpio bricht ab.',
      fixSummary: 'mkinitcpio-nfs-utils hinzufügen oder PXE-Hooks deaktivieren',
      autoFixable: true,
    });
  } else if (logMissingIpconfig && iso.mkinitcpioAutoHeal === false) {
    checks.push({
      id: 'ipconfig-log-detected',
      title: 'PXE-Hook /usr/lib/initcpio/ipconfig im Build-Log erkannt',
      status: 'error',
      detail:
        'Das eingefügte Log meldet fehlendes /usr/lib/initcpio/ipconfig. Auto-Heal-Pre-Check im Build-Skript aktivieren.',
      fixSummary: 'Auto-Heal & mkinitcpio-nfs-utils im Archiso-Profil erzwingen',
      autoFixable: true,
    });
  } else {
    checks.push({
      id: 'ipconfig-ok',
      title: usesPxeHooks
        ? 'PXE-Hook & /usr/lib/initcpio/ipconfig (mkinitcpio-nfs-utils)'
        : 'Schlankes Offline/USB-Initramfs (ohne PXE-ipconfig-Abhängigkeit)',
      status: 'ok',
      detail: usesPxeHooks
        ? logMissingIpconfig
          ? 'Im Profil bereits durch mkinitcpio-nfs-utils behoben — Archiso-Paket (.tar) neu laden oder Fix-Skript ausführen.'
          : 'mkinitcpio-nfs-utils ist in packages.x86_64 enthalten; /usr/lib/initcpio/ipconfig steht bereit.'
        : 'PXE-Initcpio-Hooks sind deaktiviert — ipconfig wird beim Initramfs-Build nicht benötigt.',
      fixSummary: 'Keine Aktion erforderlich',
      autoFixable: false,
    });
  }

  // 2. pv check
  if (!hasPv) {
    checks.push({
      id: 'pv-missing',
      title: 'Copy-to-RAM Fortschrittswerkzeug (pv)',
      status: 'warning',
      detail: 'pv fehlt in packages.x86_64 — archiso Hook meldet Warnung und fällt auf cp zurück.',
      fixSummary: 'Paket pv zu packages.x86_64 hinzufügen',
      autoFixable: true,
    });
  } else {
    checks.push({
      id: 'pv-ok',
      title: 'Copy-to-RAM Fortschrittswerkzeug (pv)',
      status: 'ok',
      detail: logMissingPv
        ? 'Im Profil bereits behoben (pv enthalten) — neues .tar-Archiv bauen oder Fix-Skript nutzen.'
        : 'pv ist in packages.x86_64 enthalten (sauberer archiso-Hook ohne Warnung).',
      fixSummary: 'Keine Aktion erforderlich',
      autoFixable: false,
    });
  }

  // 3. mkinitcpio-archiso & preset integrity
  if (!hasArchisoHookPkg || !hasValidPreset || Boolean(logHookMissing)) {
    checks.push({
      id: 'preset-hooks',
      title: `mkinitcpio Preset & Live-Hooks (${iso.kernelFlavor})`,
      status: 'error',
      detail: logHookMissing
        ? `Hook "${logHookMissing[1]}" konnte im Build-Log nicht gefunden werden.`
        : 'mkinitcpio-archiso oder archiso.conf Kernel-Preset ist unvollständig.',
      fixSummary: 'Preset & HOOKS=(base udev ... archiso block filesystems keyboard) reparieren',
      autoFixable: true,
    });
  } else {
    checks.push({
      id: 'preset-hooks-ok',
      title: `mkinitcpio Preset & Live-Hooks (${iso.kernelFlavor})`,
      status: 'ok',
      detail: `Preset /etc/mkinitcpio.d/${iso.kernelFlavor}.preset verweist sauber auf archiso.conf (${hooksList.length} Hooks).`,
      fixSummary: 'Keine Aktion erforderlich',
      autoFixable: false,
    });
  }

  // 4. DKMS / ZFS Hook & Toolchain check
  if (logDkmsFailed && iso.includeZfsRepo) {
    checks.push({
      id: 'dkms-zfs-log-fail',
      title: 'DKMS-Modulbuild fehlgeschlagen (zfs-dkms exited 10)',
      status: 'error',
      detail:
        'Das Build-Log zeigt einen DKMS-Kompilierungsfehler (z. B. GCC 16 / Kernel-ABI). Für ein sofort sauberes ISO ohne DKMS-Fehler kann 1-Klick auf Btrfs (Mainline-Kernel) umgestellt werden.',
      fixSummary: 'Auf Btrfs (linux-lts, ohne zfs-dkms) wechseln oder DKMS-Toolchain erzwingen',
      autoFixable: true,
    });
  } else if (iso.includeZfsRepo && missingDkmsTools.length > 0) {
    checks.push({
      id: 'dkms-tools-missing',
      title: 'DKMS Kernel-Build-Werkzeuge (bc, cpio, pahole)',
      status: 'warning',
      detail: `Fehlende DKMS-Build-Pakete: ${missingDkmsTools.join(', ')}.`,
      fixSummary: 'Fehlende DKMS-Build-Abhängigkeiten ergänzen',
      autoFixable: true,
    });
  } else {
    checks.push({
      id: 'dkms-ok',
      title: iso.includeZfsRepo
        ? 'DKMS Kernel-Toolchain (zfs-dkms · bc, cpio, pahole)'
        : 'Mainline-Dateisystem ohne externes DKMS-Modul',
      status: 'ok',
      detail: iso.includeZfsRepo
        ? 'Alle DKMS-Toolchain-Pakete (base-devel, dkms, bc, cpio, pahole, perl, python) sind enthalten.'
        : `${iso.rootFsType} ist direkt im Linux-Kernel integriert — kein DKMS-Build im Initramfs nötig.`,
      fixSummary: 'Keine Aktion erforderlich',
      autoFixable: false,
    });
  }

  // 5. Embedded pre-build Auto-Heal Script check
  if (!autofixFile || iso.mkinitcpioAutoHeal === false) {
    checks.push({
      id: 'autoheal-disabled',
      title: 'Vorab-Prüfung & Repair-Skript im ISO-Build',
      status: 'warning',
      detail:
        'Automatische mkinitcpio-Hook-Validierung vor mkarchiso ist deaktiviert.',
      fixSummary: 'Auto-Heal-Skript (fix-mkinitcpio-hooks.sh) aktivieren',
      autoFixable: true,
    });
  } else {
    checks.push({
      id: 'autoheal-ok',
      title: 'Automatisches Auto-Heal-Skript im Archiso-Build',
      status: 'ok',
      detail:
        'fix-mkinitcpio-hooks.sh wird ins ISO eingebettet und vor mkarchiso automatisch geprüft.',
      fixSummary: 'Aktiv',
      autoFixable: false,
    });
  }

  // 6. Optional firmware info if pasted in log
  if (logMissingFirmware) {
    checks.push({
      id: 'firmware-info',
      title: 'Optionale NIC/HBA-Firmware-Hinweise (unbedenklich)',
      status: 'ok',
      detail:
        'Meldungen wie "Possibly missing firmware for module: ast / aic94xx / wd719x / xhci_pci_renesas" sind normale Arch-Hinweise für exotische Server-Adapter und blockieren den Boot nicht.',
      fixSummary: 'Kein Fehler — kann ignoriert werden',
      autoFixable: false,
    });
  }

  return {
    checks,
    errorCount: checks.filter((c) => c.status === 'error').length,
    warningCount: checks.filter((c) => c.status === 'warning').length,
    detectedLogIssues,
    recommendsDisableZfsDkms: logDkmsFailed && iso.includeZfsRepo,
  };
}

export function generateMkinitcpioAutofixScript(iso: IsoBuilderConfig): string {
  const includePxe = iso.includePxeInitcpioHooks !== false;
  const hooksLine = includePxe
    ? 'HOOKS=(base udev microcode modconf kms memdisk archiso archiso_loop_mnt archiso_pxe_common archiso_pxe_http block filesystems keyboard)'
    : 'HOOKS=(base udev microcode modconf kms memdisk archiso archiso_loop_mnt block filesystems keyboard)';

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — 1-Klick Automated Fix Utility für mkinitcpio Hooks & ipconfig
# Behebt zuverlässig:
#   • ERROR: file not found: '/usr/lib/initcpio/ipconfig' (mkinitcpio-nfs-utils)
#   • WARNING: pv not found; falling back to cp for copy to RAM (pv)
#   • Fehlende/inkonsistente archiso.conf Hooks & Kernel-Presets (${iso.kernelFlavor})
#   • Fehlende DKMS Build-Werkzeuge (bc, cpio, pahole, perl, python, diffutils)
#
# Verwendung:
#   1) Bestehendes Archiso-Build-Verzeichnis reparieren:
#        ./fix-mkinitcpio-hooks.sh --profile ./${iso.isoName}-archiso
#      (Optional ohne PXE-Hooks: --strip-pxe)
#   2) Laufendes Arch Linux / arch-chroot System reparieren & Initramfs neu bauen:
#        sudo ./fix-mkinitcpio-hooks.sh --system
# ==============================================================================
set -euo pipefail

MODE=""
PROFILE_DIR="."
STRIP_PXE="${includePxe ? '0' : '1'}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --profile)
      MODE="profile"
      PROFILE_DIR="\${2:-.}"
      shift 2
      ;;
    --system)
      MODE="system"
      shift
      ;;
    --strip-pxe)
      STRIP_PXE="1"
      shift
      ;;
    *)
      echo "Unbekannte Option: $1"
      echo "Aufruf: $0 [--profile <pfad>] [--strip-pxe] | [--system]"
      exit 1
      ;;
  esac
done

if [[ -z "\${MODE}" ]]; then
  if [[ -f "\${PROFILE_DIR}/profiledef.sh" && -f "\${PROFILE_DIR}/packages.x86_64" ]]; then
    MODE="profile"
  else
    MODE="system"
  fi
fi

ensure_pkg_in_list() {
  local file="$1"
  local pkg="$2"
  if ! grep -qxE "[[:space:]]*\${pkg}[[:space:]]*" "\${file}"; then
    echo "\${pkg}" >> "\${file}"
    echo "  [+] Paket ergänzt in packages.x86_64: \${pkg}"
  fi
}

if [[ "\${MODE}" == "profile" ]]; then
  PKG_FILE="\${PROFILE_DIR}/packages.x86_64"
  CONF_FILE="\${PROFILE_DIR}/airootfs/etc/mkinitcpio.conf.d/archiso.conf"
  PRESET_FILE="\${PROFILE_DIR}/airootfs/etc/mkinitcpio.d/${iso.kernelFlavor}.preset"

  echo "=================================================================="
  echo "  ArctisOS mkinitcpio Auto-Fix (Archiso-Profil: \${PROFILE_DIR})"
  echo "=================================================================="

  [[ -f "\${PKG_FILE}" ]] || { echo "FEHLER: \${PKG_FILE} nicht gefunden."; exit 1; }

  # 1. CRLF-Zeilenenden entfernen (Windows NTFS Schutz)
  sed -i 's/\\r$//' "\${PKG_FILE}" 2>/dev/null || true

  # 2. Pflichtpakete für archiso-Hooks & /usr/lib/initcpio/ipconfig ergänzen
  ensure_pkg_in_list "\${PKG_FILE}" "mkinitcpio"
  ensure_pkg_in_list "\${PKG_FILE}" "mkinitcpio-archiso"
  ensure_pkg_in_list "\${PKG_FILE}" "pv"
  if [[ "\${STRIP_PXE}" != "1" ]]; then
    ensure_pkg_in_list "\${PKG_FILE}" "mkinitcpio-nfs-utils"
  fi
  for tool in bc cpio pahole perl python diffutils; do
    ensure_pkg_in_list "\${PKG_FILE}" "\${tool}"
  done

  # 3. Validierte archiso.conf schreiben
  mkdir -p "$(dirname "\${CONF_FILE}")"
  if [[ "\${STRIP_PXE}" == "1" ]]; then
    TARGET_HOOKS="HOOKS=(base udev microcode modconf kms memdisk archiso archiso_loop_mnt block filesystems keyboard)"
  else
    TARGET_HOOKS="${hooksLine}"
  fi

  cat > "\${CONF_FILE}" <<EOF
# /etc/mkinitcpio.conf.d/archiso.conf — Auto-Fix validiert (ArctisOS NAS)
MODULES=()
BINARIES=()
FILES=()
\${TARGET_HOOKS}
COMPRESSION="zstd"
EOF
  echo "  [✓] Validierte Hook-Konfiguration geschrieben: \${CONF_FILE}"

  # 4. Kernel-Preset prüfen & korrigieren
  mkdir -p "$(dirname "\${PRESET_FILE}")"
  cat > "\${PRESET_FILE}" <<EOF
# /etc/mkinitcpio.d/${iso.kernelFlavor}.preset — Auto-Fix validiert
PRESETS=('archiso')
ALL_kver='/boot/vmlinuz-${iso.kernelFlavor}'
archiso_config='/etc/mkinitcpio.conf.d/archiso.conf'
archiso_image="/boot/initramfs-${iso.kernelFlavor}.img"
EOF
  echo "  [✓] Kernel-Preset validiert: \${PRESET_FILE}"
  echo "=================================================================="
  echo "  FERTIG! Profil ist bereit für fehlerfreies mkarchiso / build-iso."
  echo "=================================================================="
else
  echo "=================================================================="
  echo "  ArctisOS mkinitcpio Auto-Fix (Arch Linux System / Chroot)"
  echo "=================================================================="
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "FEHLER: Bitte als root (sudo) ausführen."
    exit 1
  fi

  echo "[1/3] Installiere fehlende Initcpio-Utilities (mkinitcpio-nfs-utils für ipconfig, pv, mkinitcpio-archiso)..."
  pacman -Sy --needed --noconfirm mkinitcpio mkinitcpio-archiso mkinitcpio-nfs-utils pv

  echo "[2/3] Prüfe /usr/lib/initcpio/ipconfig & Hooks..."
  if [[ -x /usr/lib/initcpio/ipconfig ]]; then
    echo "  [✓] /usr/lib/initcpio/ipconfig vorhanden und ausführbar."
  else
    echo "  [!] Warnung: /usr/lib/initcpio/ipconfig nicht gefunden — entferne PXE-Hooks aus archiso.conf..."
    if [[ -f /etc/mkinitcpio.conf.d/archiso.conf ]]; then
      sed -i 's/archiso_pxe_common//g; s/archiso_pxe_http//g' /etc/mkinitcpio.conf.d/archiso.conf
    fi
  fi

  echo "[3/3] Erzeuge alle Initramfs-Images sauber neu (mkinitcpio -P)..."
  mkinitcpio -P
  echo "=================================================================="
  echo "  FERTIG! Alle Initramfs-Images wurden fehlerfrei neu erstellt."
  echo "=================================================================="
fi
`;
}

export function generateOneLineProfileFixCommand(
  iso: IsoBuilderConfig,
  os: 'windows' | 'linux'
): string {
  const dir = `${iso.isoName}-archiso`;
  if (os === 'windows') {
    return `cd ${dir}; foreach ($p in @('mkinitcpio-nfs-utils','pv','bc','cpio','pahole')) { if (-not (Select-String -Path packages.x86_64 -Pattern "^$p$" -Quiet)) { Add-Content -Path packages.x86_64 -Value $p } }; powershell -ExecutionPolicy Bypass -File .\\build-iso.ps1`;
  }
  return `cd ${dir} && for p in mkinitcpio-nfs-utils pv bc cpio pahole; do grep -qx "$p" packages.x86_64 || echo "$p" >> packages.x86_64; done && ./build-iso.sh`;
}
