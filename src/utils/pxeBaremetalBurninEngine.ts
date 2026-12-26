import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type PxeBootProtocol = 'ipxe-http' | 'tftp-uefi' | 'tftp-bios';
export type SecureBootKeyStatus = 'enrolled' | 'custom-signed' | 'setup-mode' | 'disabled';
export type BurnInTestProfile = 'smart-short-non-destructive' | 'smart-long-non-destructive' | 'badblocks-read-only' | 'badblocks-destructive-new-disk';

export interface PxeBootImageSlot {
  id: string;
  label: string;
  arch: 'x86_64-uefi' | 'arm64-uefi' | 'x86_64-bios';
  protocol: PxeBootProtocol;
  kernelPath: string;
  initrdPath: string;
  enabled: boolean;
  sizeMb: number;
}

export interface PxeClientAssignment {
  id: string;
  hostname: string;
  mac: string;
  ip: string;
  imageId: string;
  secureBootRequired: boolean;
}

export interface SecureBootState {
  status: SecureBootKeyStatus;
  sbctlVersion: string;
  pkEnrolled: boolean;
  kekEnrolled: boolean;
  dbEnrolled: boolean;
  signedArtifacts: string[];
}

export interface BurnInJobSlot {
  id: string;
  devicePath: string;
  model: string;
  profile: BurnInTestProfile;
  status: 'scheduled' | 'running' | 'passed' | 'blocked';
  estimatedHours: number;
  maxTempC: number;
}

export const DEFAULT_PXE_IMAGES: PxeBootImageSlot[] = [
  {
    id: 'arch-linux-netboot',
    label: 'Arch Linux Rolling Netboot (UEFI)',
    arch: 'x86_64-uefi',
    protocol: 'ipxe-http',
    kernelPath: '/srv/tftp/arch/vmlinuz-linux',
    initrdPath: '/srv/tftp/arch/initramfs-linux.img',
    enabled: true,
    sizeMb: 142,
  },
  {
    id: 'arctisos-rescue-lts',
    label: 'ArctisOS NAS Recovery LTS',
    arch: 'x86_64-uefi',
    protocol: 'ipxe-http',
    kernelPath: '/srv/tftp/arctisos/vmlinuz-linux-lts',
    initrdPath: '/srv/tftp/arctisos/initramfs-recovery.img',
    enabled: true,
    sizeMb: 218,
  },
  {
    id: 'memtest86-plus',
    label: 'Memtest86+ v7.20 Hardware-RAM-Check',
    arch: 'x86_64-uefi',
    protocol: 'tftp-uefi',
    kernelPath: '/srv/tftp/tools/memtest64.efi',
    initrdPath: '/srv/tftp/tools/none',
    enabled: true,
    sizeMb: 4,
  },
];

export const DEFAULT_PXE_CLIENTS: PxeClientAssignment[] = [
  {
    id: 'pxe-c-01',
    hostname: 'workstation-lab01',
    mac: '52:54:00:4a:88:11',
    ip: '192.168.10.61',
    imageId: 'arch-linux-netboot',
    secureBootRequired: true,
  },
  {
    id: 'pxe-c-02',
    hostname: 'backup-node-b',
    mac: '52:54:00:4a:88:22',
    ip: '192.168.10.62',
    imageId: 'arctisos-rescue-lts',
    secureBootRequired: true,
  },
];

export const DEFAULT_SECURE_BOOT_STATE: SecureBootState = {
  status: 'custom-signed',
  sbctlVersion: '0.16',
  pkEnrolled: true,
  kekEnrolled: true,
  dbEnrolled: true,
  signedArtifacts: [
    '/boot/vmlinuz-linux-lts',
    '/boot/EFI/systemd/systemd-bootx64.efi',
    '/boot/EFI/BOOT/BOOTX64.EFI',
    '/srv/tftp/ipxe/snponly.efi',
  ],
};

export const DEFAULT_BURNIN_JOBS: BurnInJobSlot[] = [
  {
    id: 'burn-01',
    devicePath: '/dev/disk/by-id/ata-ST16000NM001G-STAGING-01',
    model: 'Seagate Exos X16 16TB (Staging)',
    profile: 'smart-long-non-destructive',
    status: 'passed',
    estimatedHours: 18.5,
    maxTempC: 39,
  },
  {
    id: 'burn-02',
    devicePath: '/dev/disk/by-id/nvme-WD_BLACK_SN850X_2TB-BAY2',
    model: 'WD_BLACK SN850X 2TB NVMe',
    profile: 'badblocks-read-only',
    status: 'scheduled',
    estimatedHours: 2.2,
    maxTempC: 46,
  },
];

const PROTECTED_BOOT_DEVICE_RE = /^\/dev\/(sda|vda|nvme0n1|mmcblk0)(p?\d+)?$/i;

export function isValidPxeMacAddress(mac: string): boolean {
  return /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(String(mac || '').trim());
}

export function isValidPrivateLanBootIp(ip: string): boolean {
  const clean = String(ip || '').trim();
  const parts = clean.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function isAllowedTftpBootPath(filePath: string): boolean {
  const clean = String(filePath || '').trim();
  if (!clean || clean.includes('..') || clean.includes('\0') || clean.length > 140) return false;
  return /^\/srv\/tftp\/[a-zA-Z0-9._/-]+$/.test(clean);
}

export function isProtectedBurnInDevice(devicePath: string): boolean {
  const clean = String(devicePath || '').trim();
  if (!clean || clean.includes('..') || !clean.startsWith('/dev/')) return true;
  if (PROTECTED_BOOT_DEVICE_RE.test(clean)) return true;
  if (/(boot|root|os-disk|system|efi)/i.test(clean)) return true;
  return !/^\/dev\/(disk\/by-id\/[a-zA-Z0-9._-]+|sd[b-z]|nvme[1-9]n\d+)$/.test(clean);
}

export function evaluateBaremetalReadiness(
  images: PxeBootImageSlot[],
  secureBoot: SecureBootState,
  burnInJobs: BurnInJobSlot[]
): {
  activeImages: number;
  signedCount: number;
  passedBurnIns: number;
  scorePct: number;
} {
  const activeImages = images.filter((i) => i.enabled).length;
  const signedCount = secureBoot.signedArtifacts.length;
  const passedBurnIns = burnInJobs.filter((j) => j.status === 'passed').length;
  let score = 30;
  if (activeImages > 0) score += 25;
  if (secureBoot.pkEnrolled && secureBoot.kekEnrolled && secureBoot.dbEnrolled) score += 25;
  if (passedBurnIns > 0 || burnInJobs.length > 0) score += 20;
  return { activeImages, signedCount, passedBurnIns, scorePct: Math.min(100, score) };
}

export function generateIpxeBootMenu(
  serverIp: string,
  images: PxeBootImageSlot[]
): string {
  const safeIp = isValidPrivateLanBootIp(serverIp) ? serverIp.trim() : '192.168.10.10';
  const enabled = images.filter((i) => i.enabled);
  const lines = [
    '#!ipxe',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — LAN iPXE Netboot-Menü`,
    `set boot-url http://${safeIp}:8088/tftp`,
    'menu ArctisOS Bare-Metal Netboot-Server',
    ...enabled.map((img) => `item ${img.id} ${img.label} (${img.arch})`),
    'choose --default arch-linux-netboot --timeout 15000 target && goto ${target}',
    '',
  ];
  for (const img of enabled) {
    const kPath = img.kernelPath.replace(/^\/srv\/tftp/, '');
    const iPath = img.initrdPath.replace(/^\/srv\/tftp/, '');
    lines.push(
      `:${img.id}`,
      `kernel \${boot-url}${kPath} ip=dhcp`,
      ...(iPath.endsWith('/none') ? [] : [`initrd \${boot-url}${iPath}`]),
      'boot',
      ''
    );
  }
  return lines.join('\n');
}

export function generateDnsmasqPxeConfig(
  serverIp: string,
  clients: PxeClientAssignment[]
): string {
  const safeIp = isValidPrivateLanBootIp(serverIp) ? serverIp.trim() : '192.168.10.10';
  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — dnsmasq PXE/TFTP Proxy`,
    'enable-tftp',
    'tftp-root=/srv/tftp',
    'dhcp-match=set:efi-x86_64,option:client-arch,7',
    'dhcp-match=set:ipxe,175',
    `dhcp-boot=tag:efi-x86_64,tag:!ipxe,ipxe/snponly.efi,,${safeIp}`,
    `dhcp-boot=tag:ipxe,http://${safeIp}:8088/tftp/boot.ipxe`,
    '',
    '# MAC-gebundene Bare-Metal-Clients',
    ...clients.map((c) => `dhcp-host=${c.mac},${c.ip},${c.hostname} # image=${c.imageId}`),
  ];
  return lines.join('\n');
}

export function generateSecureBootAndBurnInScript(
  secureBoot: SecureBootState,
  jobs: BurnInJobSlot[]
): string {
  const lines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — UEFI Secure Boot (sbctl) & Safe Hardware Burn-In`,
    'sbctl status',
    ...secureBoot.signedArtifacts.map((art) => `sbctl sign -s "${art}"`),
    'sbctl verify',
    '',
    '# Geschützte Hardware-Burn-In-Prüfungen (Boot-Laufwerke automatisch ausgeschlossen)',
  ];
  for (const job of jobs) {
    if (isProtectedBurnInDevice(job.devicePath)) {
      lines.push(`# BLOCKIERT (Boot-Schutz): ${job.devicePath}`);
      continue;
    }
    if (job.profile === 'badblocks-read-only') {
      lines.push(`badblocks -b 4096 -s -v "${job.devicePath}"`);
    } else if (job.profile === 'smart-long-non-destructive') {
      lines.push(`smartctl -t long "${job.devicePath}"`);
    } else if (job.profile === 'smart-short-non-destructive') {
      lines.push(`smartctl -t short "${job.devicePath}"`);
    } else {
      lines.push(`# Nur für fabrikneue ungemountete Festplatten nach manueller Freigabe:`);
      lines.push(`# badblocks -b 4096 -wsv "${job.devicePath}"`);
    }
  }
  return lines.join('\n');
}

export function buildPxeBaremetalEvidenceReport(
  hostname: string,
  images: PxeBootImageSlot[],
  clients: PxeClientAssignment[],
  secureBoot: SecureBootState,
  jobs: BurnInJobSlot[]
): { filename: string; text: string; sha256: string } {
  const readiness = evaluateBaremetalReadiness(images, secureBoot, jobs);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Bare-Metal-PXE, Secure-Boot & Burn-In Nachweis`,
    `Host: ${hostname} · Bereitschaft: ${readiness.scorePct}% · Aktive PXE-Images: ${readiness.activeImages} · Signierte EFI-Artefakte: ${readiness.signedCount}`,
    `UEFI Secure Boot: ${secureBoot.status} (sbctl ${secureBoot.sbctlVersion}, PK=${secureBoot.pkEnrolled}, KEK=${secureBoot.kekEnrolled}, db=${secureBoot.dbEnrolled})`,
    '',
    'PXE-Clients:',
    ...clients.map((c) => `- ${c.hostname} (${c.mac} -> ${c.ip}) · Image: ${c.imageId} · SecureBoot: ${c.secureBootRequired ? 'erforderlich' : 'optional'}`),
    '',
    'Hardware-Burn-In:',
    ...jobs.map((j) => `- ${j.devicePath} (${j.model}) · Profil: ${j.profile} · Status: ${j.status} · Max ${j.maxTempC}°C`),
  ].join('\n');
  return {
    filename: `arctisos-pxe-baremetal-audit-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
