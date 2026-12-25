/**
 * ArctisOS NAS — Automatic Pre-Update Snapshot Boot-Failback Generators (v2.38.0)
 *
 * Produces:
 * 1. `/etc/grub.d/08_arctis_failback_guard` — GRUB one-shot boot counter that
 *    automatically selects the preserved Pre-Update Snapshot entry when an
 *    updated Arch Linux kernel/system fails to reach a confirmed healthy boot.
 * 2. `/usr/local/bin/arctis-boot-confirm.sh` — Post-boot health verifier run by
 *    systemd after `multi-user.target` & `archvault-webui.service`.
 * 3. `/etc/systemd/system/arctis-boot-confirm.service` — Systemd oneshot unit.
 */

export function generateGrubFailbackGuardScript(): string {
  return `#!/bin/sh
# ==============================================================================
# ArctisOS NAS — Automatischer Boot-Failback-Wächter (GRUB One-Shot Counter)
# Prüft bei jedem Systemstart /boot/grub/grubenv:
#   - 1. Boot nach Pacman-Update (arctis_boot_armed=1, attempts=0):
#       Zählt attempts=1 hoch und bootet regulär das aktualisierte System.
#   - 2. Boot ohne vorherige systemd-Bestätigung (attempts=1):
#       Schaltet automatisch auf den Pre-Update-Snapshot-Eintrag um!
# ==============================================================================
cat <<'GRUB_EOF'
# ArctisOS Boot-Failback Guard
if [ -s $prefix/grubenv ]; then
  load_env
fi
if [ "\${arctis_boot_armed}" = "1" ]; then
  if [ "\${arctis_boot_attempts}" = "1" ]; then
    set arctis_failback_triggered="1"
    save_env arctis_failback_triggered
    if [ -n "\${arctis_failback_entry}" ]; then
      set default="\${arctis_failback_entry}"
      set timeout="3"
    fi
  else
    set arctis_boot_attempts="1"
    save_env arctis_boot_attempts
  fi
fi
GRUB_EOF
`;
}

export function generateBootConfirmScript(): string {
  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Boot-Gesundheitsprüfung & Failback-Bestätigung
# Wird von arctis-boot-confirm.service nach multi-user.target ausgeführt.
# ==============================================================================
set -euo pipefail

STATE_DIR="/var/lib/arctisos"
STATE_FILE="\${STATE_DIR}/boot-failback.json"
GRUBENV="/boot/grub/grubenv"
mkdir -p "\${STATE_DIR}"

CMDLINE="$(cat /proc/cmdline 2>/dev/null || true)"
NOW_ISO="$(date -Iseconds)"
KERNEL_REL="$(uname -r 2>/dev/null || echo 'unknown')"

update_state_json() {
  local mode="$1"
  local snap_hint="$2"
  local note="$3"
  if command -v node >/dev/null 2>&1; then
    node -e '
      const fs = require("node:fs");
      const [file, mode, snapHint, note, nowIso, kernelRel] = process.argv.slice(1);
      let data = {};
      try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
      data.status = mode;
      data.lastKernel = kernelRel;
      data.lastCheckedAt = nowIso;
      if (snapHint && !data.snapshotName) data.snapshotName = snapHint;
      if (mode === "confirmed") {
        data.armed = false;
        data.bootAttempts = 0;
        data.failbackTriggered = false;
        data.confirmedAt = nowIso;
        data.note = note;
      } else if (mode === "failback_active") {
        data.armed = true;
        data.failbackTriggered = true;
        data.failbackTriggeredAt = data.failbackTriggeredAt || nowIso;
        data.bootedFailbackSnapshot = snapHint || data.snapshotName || null;
        data.note = note;
      }
      fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\\n", { mode: 0o640 });
    ' "\${STATE_FILE}" "\${mode}" "\${snap_hint}" "\${note}" "\${NOW_ISO}" "\${KERNEL_REL}" || true
  fi
}

# Fall 1: System wurde über den GRUB Boot-Failback-Eintrag (Pre-Update Snapshot) gestartet!
if [[ "\${CMDLINE}" == *"arctis.failback=1"* ]]; then
  FAILBACK_SNAP=""
  for token in \${CMDLINE}; do
    case "\${token}" in
      arctis.failback_snap=*) FAILBACK_SNAP="\${token#arctis.failback_snap=}" ;;
    esac
  done
  echo "[ArctisOS Boot-Failback] WARNUNG: System läuft im automatischen Pre-Update-Snapshot-Failback (\${FAILBACK_SNAP:-unbekannt})."
  # Bewusst NICHT entschärfen, damit ein weiterer Neustart im stabilen Snapshot bleibt,
  # bis der Administrator in der WebUI den Failback übernimmt oder manuell entschärft.
  update_state_json "failback_active" "\${FAILBACK_SNAP}" "Automatisches Boot-Failback nach Startfehler ausgelöst — System läuft auf Pre-Update Snapshot."
  exit 0
fi

# Fall 2: Regulärer Boot — prüfen, ob Boot-Failback-Wächter scharfgeschaltet war
ARMED="0"
if [[ -f "\${GRUBENV}" ]] && command -v grub-editenv >/dev/null 2>&1; then
  ARMED="$(grub-editenv "\${GRUBENV}" list 2>/dev/null | awk -F= '$1=="arctis_boot_armed"{print $2; exit}' || echo '0')"
fi

if [[ "\${ARMED}" != "1" ]]; then
  exit 0
fi

# Gesundheit prüfen: Root beschreibbar gemountet & archvault-webui.service aktiv (bis zu 20s warten)
ROOT_RW="0"
if findmnt -n -o OPTIONS / 2>/dev/null | grep -qw "rw"; then
  ROOT_RW="1"
fi

WEBUI_OK="0"
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if systemctl is-active --quiet archvault-webui.service 2>/dev/null; then
    WEBUI_OK="1"
    break
  fi
  sleep 2
done

if [[ "\${ROOT_RW}" == "1" && "\${WEBUI_OK}" == "1" ]]; then
  if command -v grub-editenv >/dev/null 2>&1 && [[ -d /boot/grub ]]; then
    grub-editenv "\${GRUBENV}" set arctis_boot_armed=0 arctis_boot_attempts=0 arctis_failback_triggered=0
  fi
  update_state_json "confirmed" "" "Regulärer Systemstart nach Pacman-Update erfolgreich bestätigt (Root RW + archvault-webui aktiv)."
  echo "[ArctisOS Boot-Failback] Systemstart gesund bestätigt — Failback-Wächter entschärft."
  exit 0
fi

echo "[ArctisOS Boot-Failback] Gesundheitsprüfung nicht bestanden (ROOT_RW=\${ROOT_RW}, WEBUI_OK=\${WEBUI_OK}) — Failback-Wächter bleibt scharf!" >&2
exit 1
`;
}

export function generateBootConfirmService(): string {
  return `[Unit]
Description=ArctisOS Boot-Gesundheitsprüfung & Pre-Update-Snapshot Failback-Bestätigung
After=local-fs.target network-online.target multi-user.target archvault-webui.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/arctis-boot-confirm.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
`;
}

export function generateIsoRescueFailbackScript(
  isoVersion: string,
  defaultKeymap: string,
  defaultBootMethod: 'auto' | 'kexec' | 'grub' = 'auto'
): string {
  const safeDefaultMethod =
    defaultBootMethod === 'kexec' || defaultBootMethod === 'grub' ? defaultBootMethod : 'auto';
  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS v${isoVersion} — ISO Rescue: Letztes Failback booten (Auto-Detect)
# Nutzt dieselbe Laufwerks- & Bestands-Erkennung wie das In-Place-Upgrade,
# findet automatisch den neuesten Pacman-Failback-/Pre-Update-Snapshot auf dem
# erkannten Systemlaufwerk, repariert bei Bedarf Subvolume-Klon & /etc/fstab
# und startet das Failback direkt via kexec (mit GRUB-Reparatur-Fallback).
# ==============================================================================
set -euo pipefail

ISO_VERSION="${isoVersion}"
SEL_KEYMAP="${defaultKeymap}"
RESCUE_LOG="/var/log/arctis-rescue-failback.log"
mkdir -p /var/log /run/arctis-rescue-kexec 2>/dev/null || true

CLI_TARGET_DISK=""
CLI_TARGET_SNAP=""
CLI_AUTO=0
CLI_LIST_ONLY=0
CLI_USE_TEXT=0
CLI_BOOT_METHOD="${safeDefaultMethod}" # auto | kexec | grub

while [[ $# -gt 0 ]]; do
  arg="$1"
  shift
  case "\${arg}" in
    --auto|-y) CLI_AUTO=1 ;;
    --list|--dry-run) CLI_LIST_ONLY=1 ;;
    --text|--no-dialog) CLI_USE_TEXT=1 ;;
    --kexec) CLI_BOOT_METHOD="kexec" ;;
    --grub) CLI_BOOT_METHOD="grub" ;;
    --snap)
      if [[ $# -gt 0 ]]; then
        CLI_TARGET_SNAP="$1"
        shift
      fi
      ;;
    --snap=*) CLI_TARGET_SNAP="\${arg#--snap=}" ;;
    --help|-h)
      echo "Verwendung: $0 [/dev/sdX|/dev/nvme0n1] [--snap NAME] [--auto] [--kexec|--grub] [--list] [--text]"
      echo "  Ohne Argumente: Erkennt das ArctisOS-Systemlaufwerk automatisch (In-Place-Logik)"
      echo "                  und bootet den neuesten Failback-/Pre-Update-Snapshot."
      exit 0
      ;;
    /dev/*) CLI_TARGET_DISK="\${arg}" ;;
  esac
done

loadkeys "\${SEL_KEYMAP}" 2>/dev/null || true
udevadm settle --timeout=5 2>/dev/null || true

# Kompakte 80x25-VGA-sichere Dialog-Abmessungen
TERM_LINES="$(tput lines 2>/dev/null || echo 25)"
TERM_COLS="$(tput cols 2>/dev/null || echo 80)"
[[ "\${TERM_LINES}" =~ ^[0-9]+$ ]] || TERM_LINES=25
[[ "\${TERM_COLS}" =~ ^[0-9]+$ ]] || TERM_COLS=80
DLG_H=21
DLG_W=76
if (( TERM_LINES < 23 )); then DLG_H=$(( TERM_LINES > 14 ? TERM_LINES - 2 : 12 )); fi
if (( TERM_COLS < 78 )); then DLG_W=$(( TERM_COLS > 56 ? TERM_COLS - 2 : 54 )); fi

# Aufraeumen bei Abbruch
TOP_MNT=""
BOOT_MNT=""
CHROOT_MNT=""
ZFS_IMPORTED_BY_US=0

cleanup_mounts() {
  set +e
  if [[ -n "\${CHROOT_MNT}" ]] && mountpoint -q "\${CHROOT_MNT}" 2>/dev/null; then
    umount -R "\${CHROOT_MNT}" 2>/dev/null || true
  fi
  if [[ -n "\${BOOT_MNT}" ]] && mountpoint -q "\${BOOT_MNT}" 2>/dev/null; then
    umount "\${BOOT_MNT}" 2>/dev/null || true
  fi
  if [[ -n "\${TOP_MNT}" ]] && mountpoint -q "\${TOP_MNT}" 2>/dev/null; then
    umount "\${TOP_MNT}" 2>/dev/null || true
  fi
  if [[ "\${ZFS_IMPORTED_BY_US}" -eq 1 ]] && command -v zpool >/dev/null 2>&1; then
    zpool export zroot 2>/dev/null || true
    ZFS_IMPORTED_BY_US=0
  fi
  [[ -n "\${CHROOT_MNT}" ]] && rmdir "\${CHROOT_MNT}" 2>/dev/null || true
  [[ -n "\${BOOT_MNT}" ]] && rmdir "\${BOOT_MNT}" 2>/dev/null || true
  [[ -n "\${TOP_MNT}" ]] && rmdir "\${TOP_MNT}" 2>/dev/null || true
}
trap cleanup_mounts EXIT

# ==============================================================================
# 1. Identische Auto-Detect-Logik wie im In-Place-Upgrade (archvault-install.sh)
# ==============================================================================
detect_boot_disk() {
  local boot_src=""
  if findmnt -n -o SOURCE /run/archiso/bootmnt >/dev/null 2>&1; then
    boot_src="$(findmnt -n -o SOURCE /run/archiso/bootmnt 2>/dev/null | head -n1)"
  fi
  if [[ -n "\${boot_src}" && -b "\${boot_src}" ]]; then
    local pk=""
    pk="$(lsblk -no PKNAME "\${boot_src}" 2>/dev/null | head -n1 || true)"
    if [[ -n "\${pk}" ]]; then
      echo "/dev/\${pk}"
      return 0
    fi
    echo "\${boot_src}"
  fi
}

BOOT_MEDIA_DISK="$(detect_boot_disk || true)"

list_candidate_disks_sorted() {
  lsblk -dbpno NAME,SIZE,TYPE,RO,TRAN,MODEL 2>/dev/null \\
    | awk -v boot="\${BOOT_MEDIA_DISK}" '
      \$3 == "disk" && \$4 == "0" && \$2 >= 4294967296 && \$1 !~ /\\/dev\\/(loop|sr|zram|fd)/ && \$1 != boot {
        print \$2 "\\t" \$1
      }' \\
    | sort -k1,1n \\
    | cut -f2
}

find_efi_part_on_disk() {
  local disk="$1"
  local efi=""
  efi="$(lsblk -pnro NAME,PARTTYPE,FSTYPE "\${disk}" 2>/dev/null | awk 'tolower(\$2)=="c12a7328-f81f-11d2-ba4b-00a0c93ec93b" {print \$1; exit}' || true)"
  if [[ -z "\${efi}" ]]; then
    efi="$(lsblk -pnro NAME,FSTYPE "\${disk}" 2>/dev/null | awk 'tolower(\$2)=="vfat" || tolower(\$2)=="fat32" {print \$1; exit}' || true)"
  fi
  if [[ -z "\${efi}" ]]; then
    local p pfs
    while IFS= read -r p; do
      [[ -z "\${p}" || ! -b "\${p}" ]] && continue
      pfs="$(blkid -o value -s TYPE "\${p}" 2>/dev/null || true)"
      if [[ "\${pfs}" == "vfat" ]]; then
        efi="\${p}"
        break
      fi
    done < <(lsblk -pnro NAME,TYPE "\${disk}" 2>/dev/null | awk '\$2 == "part" {print \$1}')
  fi
  echo "\${efi}"
}

read_installed_version_from_root() {
  local root_dir="$1"
  local v=""
  if [[ -f "\${root_dir}/etc/arctis-release" ]]; then
    v="$(awk -F= '/^ARCTIS_VERSION=/{gsub(/"/, "", \$2); print \$2; exit}' "\${root_dir}/etc/arctis-release" 2>/dev/null || true)"
  fi
  if [[ -z "\${v}" && -f "\${root_dir}/opt/archvault-webui/server.mjs" ]]; then
    v="$(grep -m1 -oE "API_VERSION[[:space:]]*=[[:space:]]*['\\"][0-9]+\\.[0-9]+(\\.[0-9]+)?['\\"]" "\${root_dir}/opt/archvault-webui/server.mjs" 2>/dev/null | grep -oE '[0-9]+\\.[0-9]+(\\.[0-9]+)?' | head -n1 || true)"
  fi
  echo "\${v:-legacy}"
}

read_failback_state_snap() {
  local root_dir="$1"
  local state_file="\${root_dir}/var/lib/arctisos/boot-failback.json"
  if [[ -f "\${state_file}" ]]; then
    if command -v jq >/dev/null 2>&1; then
      jq -r '.snapshotName // .bootedFailbackSnapshot // empty' "\${state_file}" 2>/dev/null || true
    elif command -v node >/dev/null 2>&1; then
      node -e 'try{const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(d.snapshotName||d.bootedFailbackSnapshot||"");}catch{}' "\${state_file}" 2>/dev/null || true
    fi
  fi
}

DETECTED_EXISTS=0
DETECTED_DISK=""
DETECTED_ROOT_PART=""
DETECTED_ROOT_UUID=""
DETECTED_EFI_PART=""
DETECTED_FS=""
DETECTED_BTRFS_SUBVOL=""
DETECTED_VERSION=""
DETECTED_HOSTNAME=""
DETECTED_STATE_SNAP=""

probe_disk_for_arctis() {
  local dpath="$1"
  local probe_dir="$2"
  local part fstype efi_cand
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
        DETECTED_EXISTS=1
        DETECTED_DISK="\${dpath}"
        DETECTED_ROOT_PART="\${part}"
        DETECTED_ROOT_UUID="$(blkid -o value -s UUID "\${part}" 2>/dev/null || true)"
        efi_cand="$(find_efi_part_on_disk "\${dpath}")"
        DETECTED_EFI_PART="\${efi_cand}"
        DETECTED_BTRFS_SUBVOL="\${btrfs_subvol}"
        case "\${fstype}" in
          btrfs) DETECTED_FS="Btrfs" ;;
          xfs)   DETECTED_FS="XFS" ;;
          *)     DETECTED_FS="ext4" ;;
        esac
        DETECTED_VERSION="$(read_installed_version_from_root "\${probe_dir}")"
        if [[ -f "\${probe_dir}/etc/hostname" ]]; then
          DETECTED_HOSTNAME="$(head -n1 "\${probe_dir}/etc/hostname" 2>/dev/null | tr -cd 'a-zA-Z0-9._-' || true)"
        fi
        DETECTED_HOSTNAME="\${DETECTED_HOSTNAME:-arctis-nas}"
        DETECTED_STATE_SNAP="$(read_failback_state_snap "\${probe_dir}")"
        umount "\${probe_dir}" 2>/dev/null || true
        return 0
      fi
      umount "\${probe_dir}" 2>/dev/null || true
    fi
  done < <(lsblk -pnro NAME,TYPE "\${dpath}" 2>/dev/null | awk '\$2 == "part" {print \$1}')
  return 1
}

detect_existing_arctis_install() {
  local probe_dir
  probe_dir="$(mktemp -d /tmp/arctis-rescue-probe.XXXXXX)" || return 0
  if [[ -n "\${CLI_TARGET_DISK}" && -b "\${CLI_TARGET_DISK}" ]]; then
    if probe_disk_for_arctis "\${CLI_TARGET_DISK}" "\${probe_dir}"; then
      rmdir "\${probe_dir}" 2>/dev/null || true
      return 0
    fi
  fi
  local dpath
  while IFS= read -r dpath; do
    [[ -z "\${dpath}" ]] && continue
    [[ -n "\${CLI_TARGET_DISK}" && "\${dpath}" == "\${CLI_TARGET_DISK}" ]] && continue
    if probe_disk_for_arctis "\${dpath}" "\${probe_dir}"; then
      rmdir "\${probe_dir}" 2>/dev/null || true
      return 0
    fi
  done < <(list_candidate_disks_sorted)

  # Fallback: ZFS-on-Root Pool (zroot)
  if [[ "\${DETECTED_EXISTS}" -eq 0 ]] && command -v zpool >/dev/null 2>&1 && modprobe zfs 2>/dev/null; then
    if zpool import -N -o readonly=on -R "\${probe_dir}" zroot 2>/dev/null; then
      if zfs mount zroot/ROOT/archvault 2>/dev/null; then
        if [[ -f "\${probe_dir}/etc/arctis-release" || -f "\${probe_dir}/opt/archvault-webui/server.mjs" || -d "\${probe_dir}/var/lib/arctisos" ]]; then
          local z_part="" z_real="" z_disk="" z_efi=""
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
              z_disk="\${z_pk:+/dev/\${z_pk}}"
              z_disk="\${z_disk:-\${z_real}}"
              z_efi="$(find_efi_part_on_disk "\${z_disk}")"
            fi
          fi
          DETECTED_EXISTS=1
          DETECTED_DISK="\${z_disk:-zroot}"
          DETECTED_ROOT_PART="\${z_real:-zroot}"
          DETECTED_EFI_PART="\${z_efi}"
          DETECTED_FS="ZFS"
          DETECTED_VERSION="$(read_installed_version_from_root "\${probe_dir}")"
          if [[ -f "\${probe_dir}/etc/hostname" ]]; then
            DETECTED_HOSTNAME="$(head -n1 "\${probe_dir}/etc/hostname" 2>/dev/null | tr -cd 'a-zA-Z0-9._-' || true)"
          fi
          DETECTED_HOSTNAME="\${DETECTED_HOSTNAME:-arctis-nas}"
          DETECTED_STATE_SNAP="$(read_failback_state_snap "\${probe_dir}")"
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

echo ""
echo "=================================================================="
echo "  ArctisOS NAS v\${ISO_VERSION} — Rescue: Auto-Detect & Failback-Boot"
echo "=================================================================="
echo "  Suche bestehende ArctisOS-Installation (In-Place-Logik)..."

set +e
detect_existing_arctis_install
set -e

if [[ "\${DETECTED_EXISTS}" -ne 1 ]]; then
  echo ""
  echo "  FEHLER: Keine bestehende ArctisOS-Installation auf lokalen Laufwerken gefunden."
  echo "  Verfügbare Laufwerke:"
  lsblk -d -o NAME,SIZE,MODEL,TRAN
  echo ""
  echo "  Tipp: Manuell angeben mit: /root/arctis-rescue-failback.sh /dev/sdX"
  exit 1
fi

echo "  [✓] Gefunden: \${DETECTED_DISK} (\${DETECTED_FS}) · Host: \${DETECTED_HOSTNAME} · v\${DETECTED_VERSION}"
if [[ -n "\${DETECTED_EFI_PART}" ]]; then
  echo "  [✓] Boot-/EFI-Partition: \${DETECTED_EFI_PART}"
fi
if [[ -n "\${DETECTED_STATE_SNAP}" ]]; then
  echo "  [i] Letzter registrierter Failback-Snapshot (boot-failback.json): \${DETECTED_STATE_SNAP}"
fi

if [[ "\${DETECTED_FS}" != "Btrfs" && "\${DETECTED_FS}" != "ZFS" ]]; then
  echo ""
  echo "  HINWEIS: Failback-Snapshots erfordern Btrfs oder OpenZFS (erkannt: \${DETECTED_FS})."
  echo "  Für System-Reparatur nutzen Sie bitte: /root/archvault-install.sh --inplace"
  exit 2
fi

# ==============================================================================
# 2. Failback- & Pre-Update-Snapshots auf dem erkannten System ermitteln
# Format pro Eintrag: PRIORITY|BASE_NAME|SOURCE_PATH|IS_CLONE|LABEL
# ==============================================================================
declare -a SNAP_CANDIDATES=()

discover_btrfs_snapshots() {
  TOP_MNT="$(mktemp -d /tmp/arctis-fb-top.XXXXXX)"
  mount -t btrfs -o ro,subvolid=5 "\${DETECTED_ROOT_PART}" "\${TOP_MNT}"

  local raw_list=""
  raw_list="$(btrfs subvolume list -a "\${TOP_MNT}" 2>/dev/null || btrfs subvolume list "\${TOP_MNT}" 2>/dev/null || true)"

  declare -A BEST_PATH_FOR_BASE=()
  declare -A BEST_IS_CLONE_FOR_BASE=()

  local line spath leaf base is_clone
  while IFS= read -r line; do
    [[ -z "\${line}" ]] && continue
    spath="$(printf '%s' "\${line}" | sed -E 's/^.* path (<FS_TREE>\\/)?//; s#^/+##')"
    [[ -z "\${spath}" ]] && continue
    # Basis-Systemsubvolumes ignorieren
    case "\${spath}" in
      @|@home|@var|@snapshots|.snapshots|var/lib/machines|var/lib/portables) continue ;;
    esac
    # Nur Subvolumes unter @snapshots/* oder .snapshots/* oder failback-*/pre-*
    leaf="\${spath##*/}"
    case "\${spath}" in
      @snapshots/*|.snapshots/*|failback-*|pre-pacman-*|pre-inplace-*) ;;
      *) continue ;;
    esac
    if [[ "\${leaf}" == failback-* ]]; then
      base="\${leaf#failback-}"
      is_clone=1
    else
      base="\${leaf}"
      is_clone=0
    fi
    # Wenn sowohl Snapshot als auch Klon existieren, Klon bevorzugen (ist bereits bootbar)
    if [[ -z "\${BEST_PATH_FOR_BASE[\${base}]:-}" || "\${is_clone}" -eq 1 ]]; then
      BEST_PATH_FOR_BASE["\${base}"]="\${spath}"
      BEST_IS_CLONE_FOR_BASE["\${base}"]="\${is_clone}"
    fi
  done <<< "\${raw_list}"

  local tmp_sort
  tmp_sort="$(mktemp /tmp/arctis-fb-sort.XXXXXX)"
  for base in "\${!BEST_PATH_FOR_BASE[@]}"; do
    local sp="\${BEST_PATH_FOR_BASE[\${base}]}"
    local ic="\${BEST_IS_CLONE_FOR_BASE[\${base}]}"
    local prio="30"
    local kind="Btrfs-Snapshot"
    if [[ -n "\${DETECTED_STATE_SNAP}" && "\${base}" == "\${DETECTED_STATE_SNAP}" ]]; then
      prio="99"
      kind="Letztes Pacman-Failback"
    elif [[ "\${base}" =~ ^pre-pacman-[0-9]{8}-[0-9]{6}$ ]]; then
      prio="80"
      kind="Pre-Pacman Failback"
    elif [[ "\${base}" == pre-inplace-* ]]; then
      prio="60"
      kind="Pre-InPlace Snapshot"
    fi
    # Sortierschluessel: Prioritaet absteigend, dann Base-Name (Timestamp) absteigend
    printf '%s\\t%s\\t%s\\t%s\\t%s\\n' "\${prio}" "\${base}" "\${sp}" "\${ic}" "\${kind}" >> "\${tmp_sort}"
  done

  while IFS=$'\\t' read -r prio base sp ic kind; do
    [[ -z "\${base}" ]] && continue
    SNAP_CANDIDATES+=("\${prio}|\${base}|\${sp}|\${ic}|\${kind}")
  done < <(sort -t $'\\t' -k1,1nr -k2,2r "\${tmp_sort}")
  rm -f "\${tmp_sort}"
}

discover_zfs_snapshots() {
  modprobe zfs 2>/dev/null || true
  if ! zpool list -H zroot >/dev/null 2>&1; then
    zpool import -f -N -o readonly=on zroot
    ZFS_IMPORTED_BY_US=1
  fi

  declare -A BEST_PATH_FOR_BASE=()
  declare -A BEST_IS_CLONE_FOR_BASE=()

  local ds base
  while IFS= read -r ds; do
    [[ -z "\${ds}" ]] && continue
    base="\${ds#zroot/ROOT/failback-}"
    BEST_PATH_FOR_BASE["\${base}"]="\${ds}"
    BEST_IS_CLONE_FOR_BASE["\${base}"]=1
  done < <(zfs list -H -o name -t filesystem -r zroot/ROOT 2>/dev/null | grep -E '^zroot/ROOT/failback-' || true)

  local snap
  while IFS= read -r snap; do
    [[ -z "\${snap}" ]] && continue
    base="\${snap#*@}"
    if [[ -z "\${BEST_PATH_FOR_BASE[\${base}]:-}" ]]; then
      BEST_PATH_FOR_BASE["\${base}"]="\${snap}"
      BEST_IS_CLONE_FOR_BASE["\${base}"]=0
    fi
  done < <(zfs list -H -o name -t snapshot zroot/ROOT/archvault 2>/dev/null || true)

  local tmp_sort
  tmp_sort="$(mktemp /tmp/arctis-fb-sort.XXXXXX)"
  for base in "\${!BEST_PATH_FOR_BASE[@]}"; do
    local sp="\${BEST_PATH_FOR_BASE[\${base}]}"
    local ic="\${BEST_IS_CLONE_FOR_BASE[\${base}]}"
    local prio="30"
    local kind="ZFS-Snapshot"
    if [[ -n "\${DETECTED_STATE_SNAP}" && "\${base}" == "\${DETECTED_STATE_SNAP}" ]]; then
      prio="99"
      kind="Letztes Pacman-Failback"
    elif [[ "\${base}" =~ ^pre-pacman-[0-9]{8}-[0-9]{6}$ ]]; then
      prio="80"
      kind="Pre-Pacman Failback"
    elif [[ "\${base}" == pre-inplace-* ]]; then
      prio="60"
      kind="Pre-InPlace Snapshot"
    fi
    printf '%s\\t%s\\t%s\\t%s\\t%s\\n' "\${prio}" "\${base}" "\${sp}" "\${ic}" "\${kind}" >> "\${tmp_sort}"
  done

  while IFS=$'\\t' read -r prio base sp ic kind; do
    [[ -z "\${base}" ]] && continue
    SNAP_CANDIDATES+=("\${prio}|\${base}|\${sp}|\${ic}|\${kind}")
  done < <(sort -t $'\\t' -k1,1nr -k2,2r "\${tmp_sort}")
  rm -f "\${tmp_sort}"
}

if [[ "\${DETECTED_FS}" == "Btrfs" ]]; then
  discover_btrfs_snapshots
else
  discover_zfs_snapshots
fi

if [[ \${#SNAP_CANDIDATES[@]} -eq 0 ]]; then
  echo ""
  echo "  FEHLER: Keine Failback- oder Pre-Update-Snapshots auf \${DETECTED_DISK} (\${DETECTED_FS}) gefunden."
  echo "  Alternativen:"
  echo "    • In-Place-Upgrade / Systemreparatur: /root/archvault-install.sh --inplace"
  echo "    • Live-Rettungs-Shell:                btrfs subvolume list / zfs list -t snapshot"
  exit 3
fi

if [[ "\${CLI_LIST_ONLY}" -eq 1 ]]; then
  echo ""
  echo "  Gefundene Failback-Kandidaten auf \${DETECTED_DISK} (\${DETECTED_FS}):"
  idx=1
  for entry in "\${SNAP_CANDIDATES[@]}"; do
    IFS='|' read -r _p _b _s _ic _k <<< "\${entry}"
    local_state=" [wird geklont]"
    [[ "\${_ic}" -eq 1 ]] && local_state=" [Klon bereit]"
    echo "    [\${idx}] \${_b} (\${_k}) -> \${_s}\${local_state}"
    idx=$(( idx + 1 ))
  done
  exit 0
fi

# ==============================================================================
# 3. Auswahl des Failback-Snapshots & Boot-Verfahrens (TUI + Text-Fallback)
# ==============================================================================
SELECTED_IDX=0
if [[ -n "\${CLI_TARGET_SNAP}" ]]; then
  _want_base="\${CLI_TARGET_SNAP#failback-}"
  _match_i=0
  for entry in "\${SNAP_CANDIDATES[@]}"; do
    IFS='|' read -r _p _b _s _ic _k <<< "\${entry}"
    if [[ "\${_b}" == "\${_want_base}" || "\${_b}" == "\${CLI_TARGET_SNAP}" || "\${_s}" == *"\${CLI_TARGET_SNAP}" ]]; then
      SELECTED_IDX="\${_match_i}"
      echo "  [✓] Vorgeschlagenes Failback-Boot-Environment gewählt: \${_b} (\${_k})"
      break
    fi
    _match_i=$(( _match_i + 1 ))
  done
fi
BOOT_METHOD="\${CLI_BOOT_METHOD}"
[[ "\${BOOT_METHOD}" == "auto" ]] && BOOT_METHOD="kexec"

if [[ "\${CLI_AUTO}" -eq 0 ]]; then
  USE_DIALOG=0
  if [[ "\${CLI_USE_TEXT}" -eq 0 ]] && command -v dialog >/dev/null 2>&1 && [[ -t 0 ]]; then
    USE_DIALOG=1
  fi

  if [[ "\${USE_DIALOG}" -eq 1 ]]; then
    local_items=()
    idx=0
    for entry in "\${SNAP_CANDIDATES[@]}"; do
      IFS='|' read -r _p _b _s _ic _k <<< "\${entry}"
      local_tag="$(( idx + 1 ))"
      local_desc="\${_b} [\${_k}]"
      [[ "\${idx}" -eq 0 ]] && local_desc="[NEUESTES] \${local_desc}"
      local_desc="$(printf '%s' "\${local_desc}" | cut -c1-56)"
      local_items+=("\${local_tag}" "\${local_desc}")
      idx=$(( idx + 1 ))
      (( idx >= 12 )) && break
    done
    local_items+=("abort" "Abbrechen (zur Live-Rettungs-Shell)")

    set +e
    PICKED=$(dialog --stdout --backtitle "ArctisOS NAS v\${ISO_VERSION} | Rescue Failback-Boot" \\
      --title " Letztes Failback auswaehlen " \\
      --ok-label "Weiter >" \\
      --cancel-label "Abbrechen" \\
      --default-item "1" \\
      --menu "System: \${DETECTED_DISK} (\${DETECTED_FS}) | Host: \${DETECTED_HOSTNAME} (v\${DETECTED_VERSION})\\nSnapshot fuer Rescue-Boot waehlen:" "\${DLG_H}" "\${DLG_W}" 7 \\
      "\${local_items[@]}")
    rc=$?
    set -e
    if [[ "\${rc}" -eq 1 || "\${PICKED}" == "abort" ]]; then
      echo "Abbruch durch Benutzer — Live-Rettungs-Shell aktiv."
      exit 0
    elif [[ "\${rc}" -ne 0 ]]; then
      USE_DIALOG=0
    else
      SELECTED_IDX=$(( PICKED - 1 ))
    fi
  fi

  if [[ "\${USE_DIALOG}" -eq 1 && "\${CLI_BOOT_METHOD}" == "auto" ]]; then
    IFS='|' read -r _p SEL_BASE SEL_SRC SEL_IC SEL_KIND <<< "\${SNAP_CANDIDATES[\${SELECTED_IDX}]}"
    set +e
    BM_CHOICE=$(dialog --stdout --backtitle "ArctisOS NAS v\${ISO_VERSION} | Rescue Failback-Boot" \\
      --title " Boot-Verfahren waehlen " \\
      --ok-label "Failback starten" \\
      --cancel-label "Abbrechen" \\
      --default-item "kexec" \\
      --menu "Snapshot: \${SEL_BASE} (\${SEL_KIND})\\nGeraet:   \${DETECTED_DISK} (\${DETECTED_FS})\\n\\nWie soll das Failback gebootet werden?" "\${DLG_H}" "\${DLG_W}" 3 \\
      "kexec" "Direkt-Boot via kexec (sofort, umgeht defektes GRUB)" \\
      "grub"  "GRUB-Failback reparieren (Slot 42) & neu starten" \\
      "abort" "Abbrechen (Live-Rettungs-Shell)")
    rc=$?
    set -e
    if [[ "\${rc}" -eq 1 || "\${BM_CHOICE}" == "abort" ]]; then
      echo "Abbruch durch Benutzer — Live-Rettungs-Shell aktiv."
      exit 0
    elif [[ "\${rc}" -ne 0 ]]; then
      USE_DIALOG=0
    else
      BOOT_METHOD="\${BM_CHOICE}"
    fi
  fi

  if [[ "\${USE_DIALOG}" -eq 0 ]]; then
    echo ""
    echo "  Gefundene Failback-Snapshots auf \${DETECTED_DISK} (\${DETECTED_FS}):"
    idx=1
    for entry in "\${SNAP_CANDIDATES[@]}"; do
      IFS='|' read -r _p _b _s _ic _k <<< "\${entry}"
      local_mark=""
      [[ "\${idx}" -eq 1 ]] && local_mark=" [EMPFOHLEN / NEUESTES]"
      echo "    [\${idx}] \${_b} (\${_k})\${local_mark}"
      idx=$(( idx + 1 ))
      (( idx > 12 )) && break
    done
    echo "    [0] Abbrechen (Live-Rettungs-Shell)"
    read -r -p "Snapshot wählen [1-\${#SNAP_CANDIDATES[@]}, Standard: 1]: " PICK_TXT
    [[ -z "\${PICK_TXT}" ]] && PICK_TXT="1"
    if [[ "\${PICK_TXT}" == "0" || "\${PICK_TXT}" == "q" || "\${PICK_TXT}" == "abort" ]]; then
      echo "Abbruch durch Benutzer."
      exit 0
    fi
    if [[ "\${PICK_TXT}" =~ ^[0-9]+$ ]] && (( PICK_TXT >= 1 && PICK_TXT <= \${#SNAP_CANDIDATES[@]} )); then
      SELECTED_IDX=$(( PICK_TXT - 1 ))
    else
      SELECTED_IDX=0
    fi
    if [[ "\${CLI_BOOT_METHOD}" == "auto" ]]; then
      echo ""
      echo "  Boot-Verfahren:"
      echo "    [1] Direkt-Boot via kexec (Standard — sofort, umgeht defektes GRUB)"
      echo "    [2] GRUB-Failback reparieren (Slot 42) & neu starten (Secure-Boot-kompatibel)"
      echo "    [3] Abbrechen"
      read -r -p "Auswahl [1/2/3, Standard: 1]: " BM_TXT
      [[ -z "\${BM_TXT}" ]] && BM_TXT="1"
      case "\${BM_TXT}" in
        1|kexec) BOOT_METHOD="kexec" ;;
        2|grub)  BOOT_METHOD="grub" ;;
        *) echo "Abbruch durch Benutzer."; exit 0 ;;
      esac
    fi
  fi
fi

IFS='|' read -r _SEL_PRIO SEL_BASE SEL_SRC SEL_IS_CLONE SEL_KIND <<< "\${SNAP_CANDIDATES[\${SELECTED_IDX}]}"

exec > >(tee -a "\${RESCUE_LOG}") 2>&1
echo ""
echo "=================================================================="
echo "  Starte Rescue-Failback: \${SEL_BASE} (\${SEL_KIND})"
echo "  Ziel-System: \${DETECTED_DISK} (\${DETECTED_FS}) · Verfahren: \${BOOT_METHOD}"
echo "=================================================================="

# ==============================================================================
# 4. Beschreibbaren Failback-Klon vorbereiten & /etc/fstab im Klon reparieren
# ==============================================================================
patch_clone_fstab() {
  local fstab_file="$1"
  local clean_subvol="$2"
  [[ -f "\${fstab_file}" ]] || return 0
  awk -v sv="subvol=/\${clean_subvol}" '
    /^[[:space:]]*#/ || /^[[:space:]]*$/ { print; next }
    \$2 == "/" && \$3 == "btrfs" {
      n = split(\$4, opts, ",")
      out = ""
      for (i = 1; i <= n; i++) {
        if (opts[i] ~ /^subvol=/ || opts[i] ~ /^subvolid=/) continue
        out = (out == "" ? opts[i] : out "," opts[i])
      }
      out = (out == "" ? sv : out "," sv)
      \$4 = out
      printf "%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n", \$1, \$2, \$3, \$4, (\$5 == "" ? "0" : \$5), (\$6 == "" ? "0" : \$6)
      next
    }
    { print }
  ' "\${fstab_file}" > "\${fstab_file}.arctis.tmp" && mv "\${fstab_file}.arctis.tmp" "\${fstab_file}"
}

ROOT_KERNEL_ARGS=""
FINAL_SUBVOL_OR_DATASET=""
CLONE_FS_PATH=""

if [[ "\${DETECTED_FS}" == "Btrfs" ]]; then
  echo "[1/4] Bereite beschreibbaren Btrfs Failback-Klon vor..."
  umount "\${TOP_MNT}" 2>/dev/null || true
  mount -t btrfs -o rw,subvolid=5 "\${DETECTED_ROOT_PART}" "\${TOP_MNT}"

  CLONE_NAME="failback-\${SEL_BASE}"
  if [[ "\${SEL_IS_CLONE}" -eq 1 ]]; then
    FINAL_SUBVOL_OR_DATASET="\${SEL_SRC}"
    CLONE_FS_PATH="\${TOP_MNT}/\${SEL_SRC}"
    btrfs property set -ts "\${CLONE_FS_PATH}" ro false 2>/dev/null || true
  else
    SNAP_PARENT_DIR="@snapshots"
    if [[ ! -d "\${TOP_MNT}/@snapshots" && -d "\${TOP_MNT}/.snapshots" ]]; then
      SNAP_PARENT_DIR=".snapshots"
    fi
    mkdir -p "\${TOP_MNT}/\${SNAP_PARENT_DIR}"
    CLONE_REL="\${SNAP_PARENT_DIR}/\${CLONE_NAME}"
    CLONE_FS_PATH="\${TOP_MNT}/\${CLONE_REL}"
    if [[ ! -d "\${CLONE_FS_PATH}" ]]; then
      btrfs subvolume snapshot "\${TOP_MNT}/\${SEL_SRC}" "\${CLONE_FS_PATH}"
    else
      btrfs property set -ts "\${CLONE_FS_PATH}" ro false 2>/dev/null || true
    fi
    # Exakten Subvolume-Pfad aus btrfs subvolume list verifizieren
    RESOLVED_SV="$(btrfs subvolume list -a "\${TOP_MNT}" 2>/dev/null | sed -E 's/^.* path (<FS_TREE>\\/)?//; s#^/+##' | grep -E "(^|/)\${CLONE_NAME}$" | head -n1 || true)"
    FINAL_SUBVOL_OR_DATASET="\${RESOLVED_SV:-\${CLONE_REL}}"
  fi

  FINAL_SUBVOL_OR_DATASET="\${FINAL_SUBVOL_OR_DATASET#/}"
  echo "  [✓] Btrfs Failback-Subvolume: /\${FINAL_SUBVOL_OR_DATASET}"

  if [[ -f "\${CLONE_FS_PATH}/etc/fstab" ]]; then
    patch_clone_fstab "\${CLONE_FS_PATH}/etc/fstab" "\${FINAL_SUBVOL_OR_DATASET}"
    echo "  [✓] /etc/fstab im Failback-Klon auf subvol=/\${FINAL_SUBVOL_OR_DATASET} angepasst"
  fi
  # Veralteten defekten 09_-GRUB-Eintrag direkt bereinigen (falls vorhanden)
  rm -f "\${CLONE_FS_PATH}/etc/grub.d/09_arctis_boot_failback" "\${TOP_MNT}/@/etc/grub.d/09_arctis_boot_failback" 2>/dev/null || true

  if [[ -z "\${DETECTED_ROOT_UUID}" ]]; then
    DETECTED_ROOT_UUID="$(blkid -o value -s UUID "\${DETECTED_ROOT_PART}" 2>/dev/null || true)"
  fi
  ROOT_KERNEL_ARGS="root=UUID=\${DETECTED_ROOT_UUID} rootflags=subvol=/\${FINAL_SUBVOL_OR_DATASET}"
else
  echo "[1/4] Bereite beschreibbaren ZFS Failback-Klon vor..."
  if [[ "\${ZFS_IMPORTED_BY_US}" -eq 1 ]]; then
    zpool export zroot 2>/dev/null || true
    ZFS_IMPORTED_BY_US=0
  fi
  zpool import -f -N zroot
  ZFS_IMPORTED_BY_US=1
  if [[ "\${SEL_IS_CLONE}" -eq 1 ]]; then
    FINAL_SUBVOL_OR_DATASET="\${SEL_SRC}"
  else
    CLONE_DATASET="zroot/ROOT/failback-\${SEL_BASE}"
    if ! zfs list -H -o name "\${CLONE_DATASET}" >/dev/null 2>&1; then
      zfs clone -o mountpoint=/ -o canmount=noauto "\${SEL_SRC}" "\${CLONE_DATASET}"
    fi
    FINAL_SUBVOL_OR_DATASET="\${CLONE_DATASET}"
  fi
  echo "  [✓] ZFS Failback-Dataset: \${FINAL_SUBVOL_OR_DATASET}"
  ROOT_KERNEL_ARGS="root=ZFS=\${FINAL_SUBVOL_OR_DATASET}"
fi

# ==============================================================================
# 5. Passenden Kernel & Initramfs (bevorzugt /boot/arctis-failback) ermitteln
# ==============================================================================
echo "[2/4] Ermittle Kernel & Initramfs für das Failback..."
BOOT_IS_SEPARATE=0
BOOT_UUID=""
BOOT_SEARCH_DIR=""

if [[ -n "\${DETECTED_EFI_PART}" && -b "\${DETECTED_EFI_PART}" ]]; then
  BOOT_MNT="$(mktemp -d /tmp/arctis-fb-boot.XXXXXX)"
  mount -o ro "\${DETECTED_EFI_PART}" "\${BOOT_MNT}"
  BOOT_IS_SEPARATE=1
  BOOT_UUID="$(blkid -o value -s UUID "\${DETECTED_EFI_PART}" 2>/dev/null || true)"
  BOOT_SEARCH_DIR="\${BOOT_MNT}"
elif [[ -n "\${CLONE_FS_PATH}" && -d "\${CLONE_FS_PATH}/boot" ]]; then
  BOOT_SEARCH_DIR="\${CLONE_FS_PATH}/boot"
fi

KERNEL_SRC=""
KERNEL_BASENAME=""
ASSET_SUBDIR=""
declare -a INITRD_SRCS=()
declare -a INITRD_BASENAMES=()

resolve_boot_assets() {
  local base_dir="$1"
  local fb_dir="\${base_dir}/arctis-failback"
  if [[ -f "\${fb_dir}/manifest.json" ]]; then
    local kfile=""
    if command -v jq >/dev/null 2>&1; then
      kfile="$(jq -r '.kernelFile // empty' "\${fb_dir}/manifest.json" 2>/dev/null || true)"
    elif command -v node >/dev/null 2>&1; then
      kfile="$(node -e 'try{const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(d.kernelFile||"");}catch{}' "\${fb_dir}/manifest.json" 2>/dev/null || true)"
    fi
    if [[ -n "\${kfile}" && -s "\${fb_dir}/\${kfile}" ]]; then
      local -a found_rds=()
      local -a found_rd_names=()
      local rd
      while IFS= read -r rd; do
        [[ -z "\${rd}" ]] && continue
        if [[ -s "\${fb_dir}/\${rd}" ]]; then
          found_rds+=("\${fb_dir}/\${rd}")
          found_rd_names+=("\${rd}")
        fi
      done < <(
        if command -v jq >/dev/null 2>&1; then
          jq -r '.initrdFiles[]? // empty' "\${fb_dir}/manifest.json" 2>/dev/null || true
        elif command -v node >/dev/null 2>&1; then
          node -e 'try{const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));(d.initrdFiles||[]).forEach(x=>console.log(x));}catch{}' "\${fb_dir}/manifest.json" 2>/dev/null || true
        fi
      )
      if [[ \${#found_rds[@]} -gt 0 ]]; then
        KERNEL_SRC="\${fb_dir}/\${kfile}"
        KERNEL_BASENAME="\${kfile}"
        ASSET_SUBDIR="arctis-failback"
        INITRD_SRCS=("\${found_rds[@]}")
        INITRD_BASENAMES=("\${found_rd_names[@]}")
        return 0
      fi
    fi
  fi

  # Fallback: direkt aus /boot (vmlinuz-linux-lts -> vmlinuz-linux -> erster vmlinuz-*)
  local cand_k=""
  for kname in vmlinuz-linux-lts vmlinuz-linux vmlinuz-linux-zen vmlinuz-linux-hardened; do
    if [[ -s "\${base_dir}/\${kname}" ]]; then
      cand_k="\${kname}"
      break
    fi
  done
  if [[ -z "\${cand_k}" ]]; then
    cand_k="$(find "\${base_dir}" -maxdepth 1 -type f -name 'vmlinuz-*' -printf '%f\\n' 2>/dev/null | head -n1 || true)"
  fi
  [[ -n "\${cand_k}" ]] || return 1

  local suffix="\${cand_k#vmlinuz-}"
  local cand_rd=""
  if [[ -s "\${base_dir}/initramfs-\${suffix}.img" ]]; then
    cand_rd="initramfs-\${suffix}.img"
  elif [[ -s "\${base_dir}/initramfs-\${suffix}-fallback.img" ]]; then
    cand_rd="initramfs-\${suffix}-fallback.img"
  else
    cand_rd="$(find "\${base_dir}" -maxdepth 1 -type f -name 'initramfs-*.img' ! -name '*-fallback.img' -printf '%f\\n' 2>/dev/null | head -n1 || true)"
  fi
  [[ -n "\${cand_rd}" ]] || return 1

  KERNEL_SRC="\${base_dir}/\${cand_k}"
  KERNEL_BASENAME="\${cand_k}"
  ASSET_SUBDIR=""
  INITRD_SRCS=()
  INITRD_BASENAMES=()

  # Nur passenden CPU-Microcode laden
  local cpu_vendor=""
  cpu_vendor="$(awk -F: '/vendor_id/{gsub(/^[ \\t]+/,"",\$2); print \$2; exit}' /proc/cpuinfo 2>/dev/null || true)"
  if [[ "\${cpu_vendor}" == "GenuineIntel" && -s "\${base_dir}/intel-ucode.img" ]]; then
    INITRD_SRCS+=("\${base_dir}/intel-ucode.img")
    INITRD_BASENAMES+=("intel-ucode.img")
  elif [[ "\${cpu_vendor}" == "AuthenticAMD" && -s "\${base_dir}/amd-ucode.img" ]]; then
    INITRD_SRCS+=("\${base_dir}/amd-ucode.img")
    INITRD_BASENAMES+=("amd-ucode.img")
  fi
  INITRD_SRCS+=("\${base_dir}/\${cand_rd}")
  INITRD_BASENAMES+=("\${cand_rd}")
  return 0
}

if [[ -z "\${BOOT_SEARCH_DIR}" ]] || ! resolve_boot_assets "\${BOOT_SEARCH_DIR}"; then
  echo "  FEHLER: Konnte keinen bootbaren Kernel/Initramfs auf \${DETECTED_EFI_PART:-\${DETECTED_ROOT_PART}} finden."
  exit 4
fi

echo "  [✓] Kernel:   \${KERNEL_SRC}"
echo "  [✓] Initrd:   \${INITRD_BASENAMES[*]}"

KERNEL_CMDLINE="\${ROOT_KERNEL_ARGS} rw arctis.failback=1 arctis.failback_snap=\${SEL_BASE} panic=15"

# ==============================================================================
# 6. GRUB-Reparatur-Hilfsfunktion (wird fuer --grub oder als kexec-Fallback genutzt)
# ==============================================================================
repair_grub_and_reboot() {
  echo ""
  echo "[3/4] Repariere Host-GRUB Failback-Eintrag (Slot 42) & aktiviere One-Shot Failback..."
  CHROOT_MNT="$(mktemp -d /tmp/arctis-fb-chroot.XXXXXX)"
  if [[ "\${DETECTED_FS}" == "Btrfs" ]]; then
    if [[ -d "\${TOP_MNT}/@" ]]; then
      mount -t btrfs -o rw,subvol=@ "\${DETECTED_ROOT_PART}" "\${CHROOT_MNT}"
    else
      mount -t btrfs -o rw "\${DETECTED_ROOT_PART}" "\${CHROOT_MNT}"
    fi
  else
    if ! zpool list -H zroot >/dev/null 2>&1; then
      zpool import -f -N zroot
      ZFS_IMPORTED_BY_US=1
    fi
    zfs set mountpoint="\${CHROOT_MNT}" zroot/ROOT/archvault 2>/dev/null || true
    mount -t zfs zroot/ROOT/archvault "\${CHROOT_MNT}" 2>/dev/null || zfs mount zroot/ROOT/archvault
  fi

  if [[ "\${BOOT_IS_SEPARATE}" -eq 1 && -n "\${DETECTED_EFI_PART}" ]]; then
    umount "\${BOOT_MNT}" 2>/dev/null || true
    mkdir -p "\${CHROOT_MNT}/boot"
    mount -o rw "\${DETECTED_EFI_PART}" "\${CHROOT_MNT}/boot"
  fi

  rm -f "\${CHROOT_MNT}/etc/grub.d/09_arctis_boot_failback" 2>/dev/null || true
  if [[ -f /etc/grub.d/08_arctis_failback_guard ]]; then
    cp -a /etc/grub.d/08_arctis_failback_guard "\${CHROOT_MNT}/etc/grub.d/08_arctis_failback_guard"
    chmod 755 "\${CHROOT_MNT}/etc/grub.d/08_arctis_failback_guard"
  fi

  local grub_prefix=""
  if [[ "\${BOOT_IS_SEPARATE}" -eq 1 ]]; then
    grub_prefix="\${ASSET_SUBDIR:+/\${ASSET_SUBDIR}}"
  else
    grub_prefix="/boot\${ASSET_SUBDIR:+/\${ASSET_SUBDIR}}"
  fi
  local grub_initrd_line=""
  local rbn
  for rbn in "\${INITRD_BASENAMES[@]}"; do
    grub_initrd_line="\${grub_initrd_line:+\${grub_initrd_line} }\${grub_prefix}/\${rbn}"
  done
  local search_line=""
  [[ -n "\${BOOT_UUID}" ]] && search_line="  search --no-floppy --fs-uuid --set=root \${BOOT_UUID}"

  cat > "\${CHROOT_MNT}/etc/grub.d/42_arctis_boot_failback" <<GRUB_FB_SCRIPT
#!/bin/sh
# ArctisOS NAS — Reparierter Boot-Failback-Eintrag via ISO Rescue (\${SEL_BASE})
cat <<'GRUB_EOF'
menuentry 'ArctisOS Boot-Failback (\${SEL_BASE})' --id 'arctis-boot-failback' --class arctisos --class gnu-linux --class gnu --class os {
  insmod part_gpt
  insmod fat
  insmod btrfs
  insmod all_video
\${search_line}
  echo 'ArctisOS Boot-Failback: Starte Pre-Update-Snapshot \${SEL_BASE}...'
  linux \${grub_prefix}/\${KERNEL_BASENAME} \${KERNEL_CMDLINE}
  initrd \${grub_initrd_line}
}
GRUB_EOF
GRUB_FB_SCRIPT
  chmod 755 "\${CHROOT_MNT}/etc/grub.d/42_arctis_boot_failback"

  mount --bind /dev "\${CHROOT_MNT}/dev"
  mount --bind /proc "\${CHROOT_MNT}/proc"
  mount --bind /sys "\${CHROOT_MNT}/sys"
  mount --bind /run "\${CHROOT_MNT}/run" 2>/dev/null || true

  if [[ "\${DETECTED_FS}" == "ZFS" ]]; then
    chroot "\${CHROOT_MNT}" env ZPOOL_VDEV_NAME_PATH=1 grub-mkconfig -o /boot/grub/grub.cfg
  else
    chroot "\${CHROOT_MNT}" grub-mkconfig -o /boot/grub/grub.cfg
  fi

  mkdir -p "\${CHROOT_MNT}/boot/grub"
  if [[ ! -f "\${CHROOT_MNT}/boot/grub/grubenv" ]]; then
    chroot "\${CHROOT_MNT}" grub-editenv /boot/grub/grubenv create
  fi
  chroot "\${CHROOT_MNT}" grub-editenv /boot/grub/grubenv set \\
    arctis_boot_armed=1 \\
    arctis_boot_attempts=1 \\
    arctis_failback_triggered=1 \\
    arctis_failback_entry=arctis-boot-failback \\
    arctis_failback_snap="\${SEL_BASE}"

  sync
  cleanup_mounts
  echo "[4/4] GRUB-Failback repariert & scharfgeschaltet — starte System in 3 Sekunden neu..."
  echo "      (Bitte ggf. ISO-Medium beim Neustart trennen oder von lokaler Disk booten.)"
  sleep 3
  systemctl reboot || reboot -f
}

# ==============================================================================
# 7. Boot ausführen (Direkt-Boot via kexec oder GRUB-Reparatur + Reboot)
# ==============================================================================
if [[ "\${BOOT_METHOD}" == "grub" ]]; then
  repair_grub_and_reboot
  exit 0
fi

echo "[3/4] Kopiere Kernel & kombiniertes Initramfs in den RAM für Direkt-Boot (kexec)..."
cp -f "\${KERNEL_SRC}" /run/arctis-rescue-kexec/vmlinuz
rm -f /run/arctis-rescue-kexec/initramfs.img
cat "\${INITRD_SRCS[@]}" > /run/arctis-rescue-kexec/initramfs.img

sync
echo "[4/4] Hänge Ziel-Dateisysteme sauber aus & lade Failback-Kernel via kexec..."
cleanup_mounts

KEXEC_OK=0
if command -v kexec >/dev/null 2>&1; then
  if kexec -l /run/arctis-rescue-kexec/vmlinuz \\
       --initrd=/run/arctis-rescue-kexec/initramfs.img \\
       --command-line="\${KERNEL_CMDLINE}" 2>/tmp/arctis-kexec.err; then
    KEXEC_OK=1
  elif kexec -s -l /run/arctis-rescue-kexec/vmlinuz \\
       --initrd=/run/arctis-rescue-kexec/initramfs.img \\
       --command-line="\${KERNEL_CMDLINE}" 2>>/tmp/arctis-kexec.err; then
    KEXEC_OK=1
  fi
fi

if [[ "\${KEXEC_OK}" -eq 1 ]]; then
  echo ""
  echo "  [✓] Failback-Kernel geladen: \${SEL_BASE}"
  echo "      Cmdline: \${KERNEL_CMDLINE}"
  echo "  >>> Starte ArctisOS Failback jetzt direkt via kexec..."
  sleep 1
  systemctl kexec 2>/dev/null || kexec -e
  exit 0
fi

echo ""
echo "  WARNUNG: Direkt-Boot via kexec wurde blockiert (z. B. durch aktives UEFI Secure Boot / Kernel-Lockdown):"
cat /tmp/arctis-kexec.err 2>/dev/null || true
echo ""
if [[ "\${CLI_AUTO}" -eq 1 ]]; then
  echo "  Wechsle automatisch auf GRUB-Failback-Reparatur (Slot 42) & Neustart..."
  # TOP_MNT fuer GRUB-Reparatur wieder einhaengen (falls Btrfs)
  if [[ "\${DETECTED_FS}" == "Btrfs" ]]; then
    TOP_MNT="$(mktemp -d /tmp/arctis-fb-top.XXXXXX)"
    mount -t btrfs -o rw,subvolid=5 "\${DETECTED_ROOT_PART}" "\${TOP_MNT}"
  fi
  repair_grub_and_reboot
  exit 0
fi

read -r -p "Stattdessen GRUB-Failback reparieren (Slot 42) & neu starten? [JA/nein]: " FB_ANS
if [[ -z "\${FB_ANS}" || "\${FB_ANS}" == "ja" || "\${FB_ANS}" == "j" || "\${FB_ANS}" == "JA" || "\${FB_ANS}" == "y" || "\${FB_ANS}" == "yes" ]]; then
  if [[ "\${DETECTED_FS}" == "Btrfs" ]]; then
    TOP_MNT="$(mktemp -d /tmp/arctis-fb-top.XXXXXX)"
    mount -t btrfs -o rw,subvolid=5 "\${DETECTED_ROOT_PART}" "\${TOP_MNT}"
  fi
  repair_grub_and_reboot
  exit 0
fi

echo "Abbruch — Sie befinden sich in der Live-Rettungs-Shell."
exit 1
`;
}

