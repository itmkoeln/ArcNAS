import { DiskDevice, NasState } from '../types/nas';

export function generateSmbConf(state: NasState): string {
  const activeMcIfaces = state.smbMultichannel.interfaces
    .filter((i) => i.enabled)
    .map(
      (i) =>
        `"${i.ip};capability=RSS${i.rdma ? ',RDMA' : ''},speed=${i.speedGbps * 1000000000}"`
    )
    .join(' ');

  const ad = state.directoryServices.adKerberos;
  const sambaSigning =
    state.smbMultichannel.signing === 'mandatory'
      ? 'mandatory'
      : state.smbMultichannel.signing === 'disabled'
      ? 'disabled'
      : 'auto';
  const globalBlock = `[global]
   workgroup = ${ad.enabled ? ad.workgroup : 'WORKGROUP'}
   server string = ArctisOS NAS (${state.hostname})
   server role = ${ad.enabled ? 'member server' : 'standalone server'}
   security = ${ad.enabled ? 'ads' : 'user'}
   map to guest = Bad User
   smb ports = 445 139
   bind interfaces only = no
${ad.enabled ? `   realm = ${ad.realm}\n   kerberos method = secrets and keytab\n   winbind use default domain = yes\n   idmap config * : backend = tdb\n   idmap config * : range = 3000-7999\n   idmap config ${ad.workgroup} : backend = ${ad.idMappingBackend === 'rid' ? 'rid' : 'ad'}\n   idmap config ${ad.workgroup} : range = 10000-999999` : ''}
   # SMB3 & Multipoint / Multichannel Optimierung
   server min protocol = ${state.smbMultichannel.minProtocol}
   server multi channel support = ${state.smbMultichannel.enabled ? 'yes' : 'no'}
   aio read size = ${state.smbMultichannel.aioReadSize}
   aio write size = ${state.smbMultichannel.aioWriteSize}
   smb3 max channels = ${state.smbMultichannel.maxChannelsPerClient}
   server signing = ${sambaSigning}
${state.smbMultichannel.enabled && activeMcIfaces ? `   # Optional: Bei statischer Multi-NIC-Bindung auskommentieren (Samba 4.19+ erkennt NICs automatisch):\n   # bind interfaces only = yes\n   # interfaces = lo ${activeMcIfaces}` : ''}
   log file = /var/log/samba/log.%m
   max log size = 1000
   vfs objects = acl_xattr
   map acl inherit = yes
   store dos attributes = yes`;

  const sharesBlock = state.smbShares
    .filter((s) => s.enabled)
    .map((s) => {
      const vfs: string[] = ['acl_xattr'];
      if (s.shadowCopies) vfs.push('shadow_copy2');
      if (s.recycleBin) vfs.push('recycle');
      if (s.timeMachine) vfs.push('catia', 'fruit', 'streams_xattr');

      return `[${s.name}]
   path = ${s.path}
   comment = ${s.comment}
   browseable = ${s.browseable ? 'yes' : 'no'}
   read only = ${s.readonly ? 'yes' : 'no'}
   guest ok = ${s.guestOk ? 'yes' : 'no'}
   smb encrypt = ${s.encryption}
${s.validUsers.length > 0 ? `   valid users = ${s.validUsers.join(' ')}` : ''}
${s.writeList && s.writeList.length > 0 ? `   write list = ${s.writeList.join(' ')}` : ''}
${s.readList && s.readList.length > 0 ? `   read list = ${s.readList.join(' ')}` : ''}
${s.adminUsers && s.adminUsers.length > 0 ? `   admin users = ${s.adminUsers.join(' ')}` : ''}
${s.invalidUsers && s.invalidUsers.length > 0 ? `   invalid users = ${s.invalidUsers.join(' ')}` : ''}
${s.forceGroup ? `   force group = ${s.forceGroup}` : ''}
   create mask = ${s.createMask || '0664'}
   directory mask = ${s.directoryMask || '0775'}
   vfs objects = ${vfs.join(' ')}
${s.shadowCopies ? `   shadow:snapdir = .zfs/snapshot\n   shadow:sort = desc\n   shadow:format = autosnap_%Y-%m-%d_%H:%M:%S_hourly` : ''}
${s.recycleBin ? `   recycle:repository = .recycle/%U\n   recycle:keeptree = yes\n   recycle:versions = yes` : ''}
${s.timeMachine ? `   fruit:time machine = yes\n   fruit:metadata = stream` : ''}`
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .join('\n');
    })
    .join('\n\n');

  return `${globalBlock}\n\n${sharesBlock}\n`;
}

export function generateCleanIsoSmbConf(): string {
  return `# /etc/samba/smb.conf — Saubere ArctisOS NAS Basiskonfiguration
# Eigene Freigaben werden über die WebUI (First-Run oder Dateidienste) angelegt.
[global]
   workgroup = WORKGROUP
   server string = ArctisOS NAS
   server role = standalone server
   security = user
   map to guest = Bad User
   smb ports = 445 139
   bind interfaces only = no
   server min protocol = SMB2_02
   server multi channel support = yes
   aio read size = 1
   aio write size = 1
   server signing = auto
   log file = /var/log/samba/log.%m
   max log size = 1000
   vfs objects = acl_xattr
   map acl inherit = yes
   store dos attributes = yes
`;
}

export function generateCleanIsoExportsConf(): string {
  return `# /etc/exports — ArctisOS NAS NFSv4/v3 Exporte
# Freigaben werden über die WebUI unter Dateidienste -> NFS Exporte verwaltet.
`;
}

export function generateWireGuardConf(state: NasState): string {
  const wg = state.wireguard;
  const primaryNic = state.networkInterfaces[0]?.name || 'enp4s0f0';
  const postUp = wg.natMasquerade
    ? `PostUp = nft add table ip wg_nat; nft add chain ip wg_nat postrouting { type nat hook postrouting priority 100 \\; }; nft add rule ip wg_nat postrouting oifname "${primaryNic}" masquerade\nPostDown = nft delete table ip wg_nat`
    : '# NAT Masquerading deaktiviert';

  const peers = wg.peers
    .filter((p) => p.enabled)
    .map(
      (p) => `# Peer: ${p.name}
[Peer]
PublicKey = ${p.publicKey}
${p.presharedKeyEnabled ? 'PresharedKey = <GESPEICHERTER_PRESHARED_KEY>' : '# Kein PresharedKey'}
AllowedIPs = ${p.allowedIps}
${p.endpoint && p.endpoint !== 'Dynamisch' ? `Endpoint = ${p.endpoint}` : '# Dynamischer Road-Warrior Endpoint'}
PersistentKeepalive = ${p.persistentKeepalive}`
    )
    .join('\n\n');

  return `# /etc/wireguard/${wg.interfaceName}.conf — Generiert durch ArctisOS NAS
[Interface]
Address = ${wg.addressCidr}
ListenPort = ${wg.listenPort}
PrivateKey = <SERVER_PRIVATE_KEY_GESCHÜTZT>
MTU = ${wg.mtu}
DNS = ${wg.dnsServers}
${postUp}

${peers}
`;
}

export function generateSanoidConf(state: NasState): string {
  const entries = state.snapshotSchedules
    .filter((s) => s.enabled)
    .map(
      (s) => `[${s.dataset}]
   # Engine: ${s.engine} (${s.fsType}) — ${s.name}
   use_template = archvault_${s.id}
   recursive = ${s.recursive ? 'yes' : 'no'}
   pre_snapshot_script = ${s.preScript || 'none'}

[template_archvault_${s.id}]
   hourly = ${s.hourly}
   daily = ${s.daily}
   weekly = ${s.weekly}
   monthly = ${s.monthly}
   autosnap = yes
   autoprune = yes`
    )
    .join('\n\n');

  return `# /etc/sanoid/sanoid.conf & Snapper/Systemd-Timer Regeln\n# Generiert durch ArctisOS NAS (${state.hostname})\n\n${entries}\n`;
}

export function generateSftpsConf(state: NasState): string {
  const s = state.sftps;
  return `# /etc/ssh/sshd_config.d/99-archvault-sftp.conf
Port ${s.sftpPort}
Subsystem sftp internal-sftp -f AUTHPRIV -l INFO
MaxAuthTries ${s.maxAuthTries}
PubkeyAuthentication yes
PasswordAuthentication ${s.authMode === 'key-only' ? 'no' : 'yes'}
GSSAPIAuthentication ${s.authMode === 'kerberos-gssapi' ? 'yes' : 'no'}

Match Group sftponly
   ChrootDirectory ${s.chrootBaseDir}/%u
   ForceCommand internal-sftp
   AllowTcpForwarding no
   X11Forwarding no
   PermitTunnel no

# /etc/vsftpd.conf (Explizites FTPS / TLS)
listen=YES
ssl_enable=${s.ftpsEnabled ? 'YES' : 'NO'}
listen_port=${s.ftpsPort}
allow_anon_ssl=NO
force_local_data_ssl=YES
force_local_logins_ssl=YES
ssl_tlsv1_3=${s.tlsMinVersion === 'TLSv1.3' ? 'YES' : 'NO'}
rsa_cert_file=${s.certPath}
pasv_min_port=${s.passivePortRange.split('-')[0] || '40000'}
pasv_max_port=${s.passivePortRange.split('-')[1] || '40500'}
local_max_rate=${s.bandwidthLimitKbps * 1024}
`;
}

export function generateDirectoryConf(state: NasState): string {
  const { adKerberos: ad, ldap, radius } = state.directoryServices;
  return `# /etc/krb5.conf (Active Directory Kerberos)
[libdefaults]
   default_realm = ${ad.realm}
   dns_lookup_realm = false
   dns_lookup_kdc = true
   ticket_lifetime = 24h
   renew_lifetime = 7d
   forwardable = true

[realms]
   ${ad.realm} = {
      kdc = ${ad.kdcServers.split(',')[0]?.trim() || 'dc01.corp.local'}
      admin_server = ${ad.kdcServers.split(',')[0]?.trim() || 'dc01.corp.local'}
   }

# /etc/sssd/sssd.conf (AD + LDAP Integration)
[sssd]
   services = nss, pam, ssh
   domains = ${ad.enabled ? ad.domain : 'ldap.local'}

[domain/${ad.domain}]
   id_provider = ${ad.enabled ? 'ad' : 'ldap'}
   access_provider = ${ad.enabled ? 'ad' : 'ldap'}
   ldap_uri = ${ldap.uri}
   ldap_search_base = ${ldap.baseDn}
   ldap_default_bind_dn = ${ldap.bindDn}
   ldap_tls_reqcert = ${ldap.verifyCert ? 'demand' : 'allow'}
   ldap_id_mapping = ${ad.idMappingBackend === 'sssd-auto' ? 'True' : 'False'}

# /etc/raddb/pam_radius_auth.conf (RADIUS PAM Authentifizierung)
# Server[:Port]  SharedSecret  Timeout
${radius.primaryServer}:${radius.port}   ${radius.sharedSecret}   ${radius.timeoutSec}
${radius.secondaryServer ? `${radius.secondaryServer}:${radius.port}   ${radius.sharedSecret}   ${radius.timeoutSec}` : ''}
`;
}

export function generateNfsExportsConf(state: NasState): string {
  const { nfsGlobal, nfsExports } = state;
  const header = `# /etc/exports — Generiert durch ArctisOS NAS (${state.hostname})
# NFS Server: ${nfsGlobal.enabled ? 'Aktiv' : 'Deaktiviert'} | Protokolle: NFSv${nfsGlobal.versions.join(', NFSv')} | Threads: ${nfsGlobal.threads} | RDMA: ${nfsGlobal.rdmaEnabled ? 'An' : 'Aus'}
# Reload auf Arch Linux: exportfs -ra && systemctl reload nfs-server.service
`;

  const lines = nfsExports
    .filter((e) => e.enabled)
    .map((e, idx) => {
      const opts = [
        e.accessMode,
        e.syncMode,
        e.squashMode,
        e.subtreeCheck ? 'subtree_check' : 'no_subtree_check',
        `sec=${e.secFlavors.join(':')}`,
        `fsid=${idx + 10}`,
      ];
      return `# ${e.comment} (${e.hypervisorPreset})\n${e.path} ${e.allowedClients}(${opts.join(',')})`;
    })
    .join('\n\n');

  return `${header}\n${lines}\n`;
}

export function generateNfsConf(state: NasState): string {
  const { nfsGlobal } = state;
  return `# /etc/nfs.conf — Generiert durch ArctisOS NAS (${state.hostname})
[nfsd]
threads=${nfsGlobal.threads}
grace-time=${nfsGlobal.graceTimeSec}
vers3=${nfsGlobal.versions.includes('3') ? 'y' : 'n'}
vers4=${nfsGlobal.versions.some((v) => v.startsWith('4')) ? 'y' : 'n'}
vers4.1=${nfsGlobal.versions.includes('4.1') ? 'y' : 'n'}
vers4.2=${nfsGlobal.versions.includes('4.2') ? 'y' : 'n'}
rdma=${nfsGlobal.rdmaEnabled ? 'y' : 'n'}
`;
}

export function generatePxeDnsmasqConf(state: NasState): string {
  const p = state.pxe;
  const ipRe = /^\d{1,3}(\.\d{1,3}){3}$/;
  const safeServerIp = ipRe.test(p.serverIp || '') && p.serverIp !== '0.0.0.0' ? p.serverIp : '127.0.0.1';
  const hasValidRange = ipRe.test(p.dhcpRangeStart || '') && ipRe.test(p.dhcpRangeEnd || '');
  const dhcpBlock =
    p.dhcpMode === 'standalone-dhcp' && hasValidRange
      ? `dhcp-range=${p.dhcpRangeStart},${p.dhcpRangeEnd},255.255.255.0,12h\ndhcp-option=option:router,${safeServerIp.split('.').slice(0, 3).join('.')}.1`
      : `dhcp-range=${safeServerIp},proxy`;

  return `# /etc/dnsmasq.d/arctis-pxe.conf
# Modus: ${p.dhcpMode === 'standalone-dhcp' && hasValidRange ? 'Standalone DHCP + PXE' : 'Proxy-DHCP (koexistiert mit bestehendem DHCP)'}
# UEFI Secure Boot: ${p.secureBootEnabled ? 'Aktiviert (shimx64.efi -> grubx64.efi -> sbsign Kernel)' : 'Deaktiviert (Direkt-iPXE)'}
interface=${p.interfaceName || 'eth0'}
bind-dynamic
port=0
enable-tftp
tftp-root=${p.tftpRoot || '/srv/tftp'}
${dhcpBlock}

# Client-Architektur-Erkennung (RFC 4578 Option 93)
dhcp-match=set:bios,option:client-arch,0
dhcp-match=set:efi-x86_64,option:client-arch,7
dhcp-match=set:efi-x86_64,option:client-arch,9
dhcp-match=set:efi-arm64,option:client-arch,11
dhcp-match=set:http-client,option:vendor-class,HTTPClient

# UEFI x86_64 Boot (Secure Boot über Microsoft-signierten shimx64.efi)
${p.secureBootEnabled ? `dhcp-boot=tag:efi-x86_64,${p.shimBinary},${state.hostname},${p.serverIp}` : `dhcp-boot=tag:efi-x86_64,ipxe/ipxe.efi,${state.hostname},${p.serverIp}`}
${p.ipxeHttpBootEnabled ? `dhcp-boot=tag:http-client,${p.httpBootBaseUrl}/${p.shimBinary}` : '# HTTP UEFI Boot deaktiviert'}

# UEFI ARM64 Boot
${p.arm64UefiSupport ? `dhcp-boot=tag:efi-arm64,efiaa64/shimaa64.efi,${state.hostname},${p.serverIp}` : '# ARM64 deaktiviert'}

# Legacy BIOS Fallback
${p.legacyBiosFallback ? `dhcp-boot=tag:bios,bios/undionly.kpxe,${state.hostname},${p.serverIp}` : '# Legacy BIOS deaktiviert'}

pxe-service=tag:efi-x86_64,x86-64_EFI,"ArctisOS UEFI SecureBoot",${p.secureBootEnabled ? p.shimBinary : 'ipxe/ipxe.efi'}
${p.legacyBiosFallback ? `pxe-service=tag:bios,x86PC,"ArctisOS Legacy PXE",bios/undionly.kpxe` : ''}
`;
}

export function generatePxeGrubCfg(state: NasState): string {
  const p = state.pxe;
  const defaultIdx = Math.max(
    0,
    p.images.filter((i) => i.enabled).findIndex((i) => i.isDefault)
  );
  const entries = p.images
    .filter((img) => img.enabled)
    .map((img) => {
      if (img.osFamily === 'VMware ESXi' || img.osFamily === 'Windows PE') {
        return `menuentry '${img.name} [${img.secureBootSigned ? 'SecureBoot OK' : 'Unsigniert'}]' {
   insmod chain
   chainloader (http,${p.serverIp}:8080)/pxe/${img.kernelPath}
}`;
      }
      return `menuentry '${img.name} [${img.secureBootSigned ? 'SecureBoot OK' : 'Unsigniert'}]' {
   echo 'Lade signierten Kernel (${img.signerAuthority})...'
   linux (http,${p.serverIp}:8080)/pxe/${img.kernelPath} ${img.bootParams}
   initrd (http,${p.serverIp}:8080)/pxe/${img.initrdPath}
}`;
    })
    .join('\n\n');

  return `# ${p.tftpRoot}/grub/grub.cfg — Signiertes UEFI Secure Boot Menü
# MOK Zertifikat: ${p.mokCertCn} (${p.mokCertFingerprint})
set timeout=${p.menuTimeoutSec}
set default=${defaultIdx}
set check_signatures=${p.secureBootEnabled ? 'enforce' : 'no'}

${entries}

menuentry 'Lokale Festplatte booten (UEFI Exit)' {
   exit
}
`;
}

export function generateWireGuardClientConf(
  client: NasState['wireguardClients'][number]
): string {
  const killSwitchRules = client.killSwitch
    ? `PostUp = nft add table inet wg_ks_${client.interfaceName}; nft add chain inet wg_ks_${client.interfaceName} output { type filter hook output priority 0 \\; policy drop \\; }; nft add rule inet wg_ks_${client.interfaceName} output oifname "${client.interfaceName}" accept; nft add rule inet wg_ks_${client.interfaceName} output ip daddr ${client.endpoint.split(':')[0]} accept\nPostDown = nft delete table inet wg_ks_${client.interfaceName}`
    : '# Kill-Switch deaktiviert';

  return `# /etc/wireguard/${client.interfaceName}.conf — ArctisOS WireGuard Client (${client.name})
[Interface]
PrivateKey = <CLIENT_PRIVATE_KEY_GESCHÜTZT>
Address = ${client.addressCidr}
DNS = ${client.dns}
${killSwitchRules}

[Peer]
PublicKey = ${client.serverPublicKey}
${client.presharedKeyEnabled ? 'PresharedKey = <PRESHARED_KEY>' : '# Kein PresharedKey'}
Endpoint = ${client.endpoint}
AllowedIPs = ${client.allowedIps}
PersistentKeepalive = ${client.persistentKeepalive}
`;
}

export function generateTailscaleUpCommand(state: NasState): string {
  const ts = state.tailscale;
  const flags: string[] = ['tailscale up'];
  if (ts.controlServerUrl && ts.controlServerUrl !== 'https://controlplane.tailscale.com') {
    flags.push(`--login-server=${ts.controlServerUrl}`);
  }
  if (ts.authKey && !ts.authKey.includes('••')) {
    flags.push(`--authkey=${ts.authKey}`);
  } else {
    flags.push('--authkey=<TSKEY_AUTH_KEY>');
  }
  if (ts.advertiseRoutes.trim()) {
    flags.push(`--advertise-routes=${ts.advertiseRoutes.replace(/\s+/g, '')}`);
  }
  if (ts.acceptRoutes) flags.push('--accept-routes');
  if (ts.advertiseExitNode) flags.push('--advertise-exit-node');
  if (ts.useExitNodeIp.trim()) flags.push(`--exit-node=${ts.useExitNodeIp.trim()}`);
  if (ts.enableTailscaleSsh) flags.push('--ssh');
  if (ts.shieldIncoming) flags.push('--shields-up');
  flags.push(`--hostname=${state.hostname.split('.')[0]}`);
  return flags.join(' \\\n  ');
}

export function generateOpenVpnClientConf(
  profile: NasState['openVpnClients'][number]
): string {
  if (profile.rawOvpnSnippet && profile.rawOvpnSnippet.trim().length > 0) {
    return profile.rawOvpnSnippet;
  }
  const safeName = profile.name.toLowerCase().replace(/[^a-z0-9-_]/g, '-');
  return `# /etc/openvpn/client/${safeName}.conf — ArctisOS OpenVPN Client
client
dev tun
proto ${profile.protocol}
remote ${profile.remoteHost} ${profile.port}
resolv-retry infinite
nobind
persist-key
persist-tun
remote-cert-tls server
data-ciphers ${profile.cipher}:AES-256-GCM:CHACHA20-POLY1305
auth SHA256
verb 3
${profile.routeNoPull ? 'route-nopull\n# Split-Tunnel aktiv: Nur manuelle Routen über VPN' : '# Full-Tunnel: Server-Routen werden übernommen'}
${profile.authType === 'Benutzer/Passwort + CA' ? `auth-user-pass /etc/openvpn/client/${safeName}.auth` : '# Zertifikatsbasierte Authentifizierung'}
ca /etc/openvpn/client/${safeName}-ca.crt
cert /etc/openvpn/client/${safeName}.crt
key /etc/openvpn/client/${safeName}.key
${profile.authType === 'Zertifikat + TLS-Crypt' ? `tls-crypt /etc/openvpn/client/${safeName}-ta.key` : ''}
`;
}

export function generateAllVpnClientsBundle(state: NasState): string {
  const wgParts = state.wireguardClients
    .map((c) => generateWireGuardClientConf(c))
    .join('\n\n');
  const tsPart = `# ==============================================================================
# Tailscale Mesh VPN Client (/etc/systemd/system/arctis-tailscale-up.service)
# ==============================================================================
# systemctl enable --now tailscaled.service
${generateTailscaleUpCommand(state)}
`;
  const ovpnParts = state.openVpnClients
    .map((o) => generateOpenVpnClientConf(o))
    .join('\n\n');

  return `${wgParts}\n\n${tsPart}\n\n${ovpnParts}\n`;
}

export function generatePqcHardeningConf(state: NasState): string {
  const p = state.pqcSecurity;
  return `# ==============================================================================
# ArctisOS Post-Quantum Cryptography (PQC) Hardening — NIST FIPS 203 / 204
# KEM: ${p.kemAlgorithm} | Signatur: ${p.sigAlgorithm}
# ==============================================================================

# 1) /etc/ssh/sshd_config.d/10-arctis-pqc.conf (OpenSSH 10+ Hybrid PQC KEX)
${
  p.sshPqcKex
    ? `KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,curve25519-sha256
Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com
MACs hmac-sha2-512-etm@openssh.com`
    : '# OpenSSH PQC KEX deaktiviert'
}

# 2) /etc/nginx/conf.d/10-arctis-pqc-tls.conf (OpenSSL 3.5+ Hybrid TLS 1.3)
${
  p.tlsPqcHybrid
    ? `ssl_protocols TLSv1.3;
ssl_ecdh_curve X25519MLKEM768:SecP384r1MLKEM1024:X25519:secp384r1;
ssl_prefer_server_ciphers off;`
    : '# Nginx PQC Hybrid TLS deaktiviert'
}

# 3) /etc/rosenpass/wg0.toml (Post-Quantum WireGuard PSK Rotation)
${
  p.wireguardRosenpass
    ? `listen = ["0.0.0.0:9999"]
verbosity = "Quiet"
# Rotiert alle 120s einen Classic-McEliece + Kyber-512 PSK in WireGuard ${state.wireguard.interfaceName}
# systemctl enable --now rosenpass@wg0.service`
    : '# WireGuard Rosenpass PQC deaktiviert'
}
`;
}

export function generateVeraCryptBitwardenScript(state: NasState): string {
  const bw = state.bitwardenCli;
  const blocks = state.veraCryptContainers
    .map(
      (vc) => `# Container: ${vc.name} (${vc.cipher} / ${vc.hash} / PIM ${vc.pim})
mkdir -p "${vc.mountpoint}"
BW_PASS=$(bw get password "${vc.bitwardenItemId}")
${
  vc.useKeyfileFromBwAttachment
    ? `KEY_TMP="/dev/shm/arctis-vc-${vc.slot}.key"
bw get attachment "${vc.keyfileAttachmentName}" --itemid "${vc.bitwardenItemId}" --output "$KEY_TMP"
chmod 600 "$KEY_TMP"
printf '%s\\n' "$BW_PASS" | veracrypt --text --non-interactive --stdin --slot=${vc.slot} --pim=${vc.pim} --keyfiles="$KEY_TMP" --filesystem=${vc.filesystem.toLowerCase()} "${vc.containerPath}" "${vc.mountpoint}"
shred -u "$KEY_TMP"`
    : `printf '%s\\n' "$BW_PASS" | veracrypt --text --non-interactive --stdin --slot=${vc.slot} --pim=${vc.pim} --filesystem=${vc.filesystem.toLowerCase()} "${vc.containerPath}" "${vc.mountpoint}"`
}
unset BW_PASS
${vc.shareAsSmb ? `# SMB3 Freigabe [${vc.smbShareName}] -> ${vc.mountpoint} (smbcontrol smbd reload-config)` : ''}
${vc.shareAsNfs ? `# NFSv4 Export -> ${vc.mountpoint} (exportfs -ra)` : ''}`
    )
    .join('\n\n');

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS VeraCrypt Auto-Mount via Bitwarden CLI (bw / Vaultwarden)
# RAM-only tmpfs Keyfile-Handling (/dev/shm) · Server: ${bw.serverUrl}
# ==============================================================================
set -euo pipefail

bw config server "${bw.serverUrl}"
# Authentifizierung (${bw.authMode})
export BW_SESSION="\${BW_SESSION:-\$(bw unlock --raw)}"
bw sync

${blocks || '# Keine VeraCrypt Container konfiguriert'}

smbcontrol smbd reload-config || true
exportfs -ra || true
`;
}

export function generateStorageAdvancedConf(state: NasState): string {
  const vdevs = state.zfsSpecialVdevs
    .map(
      (v) =>
        `# ${v.vdevType} für Pool ${v.poolName} (${v.capacityGb} GB): ${v.devices.join(' ')} — ${v.note}`
    )
    .join('\n');

  const md = state.mdRaidArrays
    .map(
      (a) =>
        `# mdadm --create ${a.devicePath} --level=${a.level.replace('RAID', '')} --raid-devices=${a.devices.length} --chunk=${a.chunkSizeKb} ${a.devices.join(' ')}\n# Mount: ${a.mountpoint} (${a.filesystem})`
    )
    .join('\n');

  const mfs = state.mergerFsPools
    .map(
      (m) =>
        `${m.branches.join(':')} ${m.mountpoint} fuse.mergerfs defaults,allow_other,category.create=${m.createPolicy},minfreespace=${m.minFreeSpaceGb}G,moveonenospc=${m.moveOnEnospc ? 'true' : 'false'},fsname=${m.name} 0 0`
    )
    .join('\n');

  const sr = state.snapRaid;
  const snapraid = `# /etc/snapraid.conf
${sr.parityDisks.map((p, idx) => `${idx === 0 ? 'parity' : `${idx + 1}-parity`} ${p}`).join('\n')}
${sr.contentFiles.map((c) => `content ${c}`).join('\n')}
${sr.dataDisks.map((d) => `data ${d.name} ${d.mountpoint}`).join('\n')}
exclude *.unrecoverable
exclude /tmp/
exclude /lost+found/
# Auto-Sync Cron: ${sr.autoSyncCron} | Scrub: ${sr.scrubPercent}%`;

  return `# ==============================================================================
# ArctisOS Erweiterte Speicher-Topologien (ZFS Sonder-VDEVs, mdadm, MergerFS, SnapRAID)
# ==============================================================================

# --- ZFS Sonder-VDEVs ---
${vdevs || '# Keine Sonder-VDEVs'}

# --- Software-RAID (mdadm) ---
${md || '# Keine mdadm Arrays'}

# --- /etc/fstab (MergerFS Pools) ---
${mfs || '# Keine MergerFS Pools'}

${snapraid}
`;
}

export function generateExtraProtocolsConf(state: NasState): string {
  const { s3Storage: s3, webDav, timeMachine, afp, dlna } = state;
  return `# ==============================================================================
# ArctisOS Zusatzprotokolle: S3 (${s3.engine}), WebDAV/S, Time Machine, AFP, DLNA
# ==============================================================================

# 1) /etc/default/rustfs (${s3.engine} S3-kompatibler Object Storage · Apache-2.0 Rust)
RUSTFS_ACCESS_KEY="${s3.rootUser}"
RUSTFS_ADDRESS=":${s3.apiPort}"
RUSTFS_CONSOLE_ENABLE=true
RUSTFS_CONSOLE_ADDRESS=":${s3.consolePort}"
RUSTFS_VOLUMES="/srv/rustfs"
RUSTFS_OBS_LOGGER_LEVEL="error"
RUSTFS_OBS_LOG_DIRECTORY="/var/log/rustfs/"
# Region: ${s3.region} · Buckets: ${s3.buckets.map((b) => `${b.name} (${b.policy}${b.objectLock ? ', WORM' : ''})`).join(', ')}

# 2) /etc/nginx/conf.d/webdav.conf (WebDAV/S Port ${webDav.port} · PQC TLS: ${webDav.pqcTlsHybrid ? 'An' : 'Aus'})
${webDav.shares
  .filter((s) => s.enabled)
  .map(
    (s) => `location ${s.urlPath} {
  alias ${s.localPath};
  dav_methods ${s.readonly ? 'PROPFIND OPTIONS' : 'PUT DELETE MKCOL COPY MOVE'};
  dav_ext_methods PROPFIND OPTIONS;
}`
  )
  .join('\n')}

# 3) /etc/avahi/services/timemachine.service (Bonjour: ${timeMachine.bonjourName})
# Ziele: ${timeMachine.targets.map((t) => `${t.shareName} (${t.quotaGb} GB)`).join(', ')}

# 4) /etc/afp.conf (Netatalk ${afp.netatalkVersion})
[Global]
uam list = ${afp.uamList}
zeroconf = ${afp.zeroConf ? 'yes' : 'no'}
${afp.volumes
  .filter((v) => v.enabled)
  .map(
    (v) => `[${v.name}]
path = ${v.path}
time machine = ${v.timeMachineCompat ? 'yes' : 'no'}
read only = ${v.readonly ? 'yes' : 'no'}`
  )
  .join('\n\n')}

# 5) /etc/minidlna.conf (DLNA / UPnP · Port ${dlna.port})
friendly_name=${dlna.friendlyName}
port=${dlna.port}
inotify=${dlna.inotify ? 'yes' : 'no'}
${dlna.mediaDirs.filter((d) => d.enabled).map((d) => `media_dir=${d.mediaType.split(' ')[0]},${d.path}`).join('\n')}
`;
}

export function generateNetworkBondVlanConf(state: NasState): string {
  const bonds = state.networkBonds
    .map(
      (b) => `# /etc/systemd/network/10-${b.name}.netdev
[NetDev]
Name=${b.name}
Kind=bond
MTUBytes=${b.mtu}

[Bond]
Mode=${b.mode.startsWith('802.3ad') ? '802.3ad' : b.mode}
LACPTransmitRate=${b.lacpRate}
TransmitHashPolicy=${b.xmitHashPolicy}
MIIMonitorSec=100ms

# /etc/systemd/network/20-${b.name}.network
[Match]
Name=${b.name}

[Network]
Address=${b.ipv4}
${state.networkVlans
  .filter((v) => v.parentInterface === b.name && v.enabled)
  .map((v) => `VLAN=${v.name}`)
  .join('\n')}`
    )
    .join('\n\n');

  const vlans = state.networkVlans
    .filter((v) => v.enabled)
    .map(
      (v) => `# /etc/systemd/network/15-${v.name}.netdev
[NetDev]
Name=${v.name}
Kind=vlan
MTUBytes=${v.mtu}

[VLAN]
Id=${v.vlanId}

# /etc/systemd/network/25-${v.name}.network (${v.purpose})
[Match]
Name=${v.name}

[Network]
Address=${v.ipv4}`
    )
    .join('\n\n');

  return `${bonds}\n\n${vlans}\n`;
}

export function generateOpsNutSnmpAcmeConf(state: NasState): string {
  const { upsNut: ups, snmp, ipmi, letsEncrypt: acme, twoFactor } = state;
  return `# ==============================================================================
# ArctisOS Betrieb: USV (NUT), SNMP v2c/v3, IPMI, Let's Encrypt ACME & 2FA
# ==============================================================================

# 1) /etc/nut/ups.conf (${ups.mode})
[${ups.upsName}]
  driver = ${ups.driver}
  port = ${ups.port}
  desc = "${ups.model}"
# Auto-Shutdown: Batterie < ${ups.shutdownBatteryPct}% oder nach ${ups.shutdownTimerSec}s Stromausfall

# 2) /etc/snmp/snmpd.conf (${snmp.version})
agentAddress udp:${snmp.port}
sysLocation ${snmp.sysLocation}
sysContact ${snmp.sysContact}
rouser ${snmp.v3User} priv
trap2sink ${snmp.trapHost}

# 3) IPMI Out-of-Band BMC (${ipmi.bmcIp})
# ipmitool -I lanplus -H ${ipmi.bmcIp} -U ${ipmi.bmcUser} sdr list

# 4) Let's Encrypt ACME (${acme.client} · ${acme.challengeType} · ${acme.keyType})
${acme.certificates
  .map((c) => `# ${acme.client} --issue -d ${c.domain} --dns ${acme.dnsProvider.toLowerCase()} --keylength ec-384`)
  .join('\n')}

# 5) 2FA PAM & Hardware-Security (/etc/pam.d/sshd, /etc/ssh/sshd_config.d/92-arctis-fido2.conf) — Global: ${twoFactor.enabled ? 'An' : 'Aus'}
${twoFactor.requireForSsh ? 'auth required pam_google_authenticator.so nullok' : '# SSH TOTP optional'}
${twoFactor.fido2WebAuthnEnabled || twoFactor.pamU2fEnabled ? 'auth sufficient pam_u2f.so cue origin=pam://arctisos authfile=/etc/ArctisOS/u2f_keys' : '# FIDO2 pam_u2f deaktiviert'}
${twoFactor.yubikeySmartCardEnabled || twoFactor.pamPkcs11Enabled ? 'auth sufficient pam_pkcs11.so config_file=/etc/pam_pkcs11/pam_pkcs11.conf' : '# YubiKey Smart-Card pam_pkcs11 deaktiviert'}
${twoFactor.sshSkKeysAllowed !== false ? '# OpenSSH Hardware-Keys: PubkeyAcceptedAlgorithms +sk-ssh-ed25519@openssh.com,sk-ecdsa-sha2-nistp256@openssh.com' : '# OpenSSH sk-* Hardware-Keys deaktiviert'}
`;
}

export function generateArchBootstrapScript(state: NasState): string {
  const hv = state.hypervisorProfiles[state.activeHypervisor];
  const dkmsNics = state.nicDrivers
    .filter((d) => d.autoload && d.source === 'Arch DKMS / AUR')
    .map((d) => d.archPackage)
    .join(' ');
  const loadedModules = Array.from(
    new Set(
      state.nicDrivers
        .filter((d) => d.autoload)
        .flatMap((d) => {
          const baseMod = d.moduleName.split(' / ')[0];
          if (baseMod === 'mlx4_en') return ['mlx4_core', 'mlx4_en'];
          if (baseMod === 'qede') return ['qed', 'qede'];
          return [baseMod];
        })
    )
  ).join('\n');

  const cloudTimers = state.cloudBackups
    .filter((b) => b.enabled)
    .map(
      (b) =>
        `# Backup-Job: ${b.name} (${b.scheduleLabel})\n# ${b.engine} backup ${b.sourceDataset} -> ${b.bucketOrTarget}`
    )
    .join('\n');

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Automatisches Arch Linux Provisioning-Skript
# Hostname: ${state.hostname} | Hypervisor-Profil: ${state.activeHypervisor}
# ==============================================================================
set -euo pipefail

echo "[1/8] Aktualisiere Arch Linux Paketquellen & Basis-Kernel-Header..."
pacman -Syu --needed --noconfirm \\
  linux-headers base-devel dkms linux-firmware \\
  btrfs-progs xfsprogs lvm2 mdadm smartmontools sanoid snapper \\
  ntfs-3g dosfstools e2fsprogs lsscsi sg3_utils usbip open-iscsi qemu-img lm_sensors \\
  veracrypt bitwarden-cli \\
  samba smbclient nfs-utils openssh vsftpd avahi minidlna \\
  wireguard-tools tailscale openvpn nftables \\
  dnsmasq grub efibootmgr sbsigntools mokutil nginx certbot \\
  docker docker-compose incus qemu-full libvirt virt-install edk2-ovmf swtpm \\
  rclone restic borg rsync syncthing \\
  nut net-snmp ipmitool \\
  sssd krb5 openldap pam_radius libpam-google-authenticator pam-u2f acl \\
  ${hv.archPackages.join(' ')}

echo "[2/8] ZFS (OpenZFS DKMS), MergerFS, SnapRAID, Netatalk, targetcli-fb, VMFS-Tools, Rosenpass PQC & NIC DKMS (AUR / archzfs)..."
# Hinweis: archzfs Repo oder paru/yay für DKMS & AUR-Pakete aktivieren:
# paru -S --needed --noconfirm zfs-dkms zfs-utils mergerfs snapraid netatalk targetcli-fb vmfs6-tools vmfs-tools mt-st acme.sh rosenpass shim-signed ${dkmsNics || 'r8125-dkms'}

echo "[3/8] Schreibe Kernel-Modul-Autostart (/etc/modules-load.d/archvault-nics.conf)..."
cat <<'EOF' > /etc/modules-load.d/archvault-nics.conf
${loadedModules}
${hv.kernelModules.join('\n')}
EOF

echo "[4/8] PXE UEFI Secure Boot MOK-Schlüssel & TFTP/HTTP Struktur (${state.pxe.tftpRoot})..."
mkdir -p ${state.pxe.tftpRoot}/{efi64,efiaa64,bios,grub,images}
# sbsign --key /etc/archvault/mok/MOK.key --cert /etc/archvault/mok/MOK.crt \\
#   --output ${state.pxe.tftpRoot}/images/archlinux/vmlinuz-linux.signed /boot/vmlinuz-linux

echo "[5/8] Aktiviere Systemd-Dienste (ZFS, Samba, NFS, PXE, Docker, VPN-Clients, Smartd, Hypervisor)..."
systemctl enable --now zfs.target zfs-import-cache zfs-mount zfs-zed
systemctl enable --now smartd.service
systemctl enable --now smb.service nmb.service winbind.service
${state.nfsGlobal.enabled ? 'systemctl enable --now nfs-server.service rpc-statd.service' : '# NFS-Server deaktiviert'}
${state.pxe.enabled ? 'systemctl enable --now dnsmasq.service nginx.service' : '# PXE-Server deaktiviert'}
systemctl enable --now docker.service
systemctl enable --now wg-quick@${state.wireguard.interfaceName}.service
${state.wireguardClients.filter((c) => c.autostart).map((c) => `systemctl enable --now wg-quick@${c.interfaceName}.service`).join('\n')}
${state.tailscale.enabled ? 'systemctl enable --now tailscaled.service' : '# Tailscale deaktiviert'}
${state.openVpnClients.filter((o) => o.autostart).map((o) => `systemctl enable --now openvpn-client@${o.name.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.service`).join('\n')}
systemctl enable --now sanoid.timer
${hv.daemons.filter((d) => d.enabled).map((d) => `systemctl enable --now ${d.serviceName}`).join('\n')}

echo "[6/8] Konfiguriere SSSD / Kerberos / LDAP / RADIUS..."
${state.directoryServices.adKerberos.enabled ? `systemctl enable --now sssd.service` : '# AD/SSSD deaktiviert'}

echo "[7/8] Cloud-Backup Systemd-Timer Übersicht:"
${cloudTimers}

echo "[8/8] ArctisOS NAS Basis-Provisionierung abgeschlossen."
`;
}

export function generateSmartCtlRawOutput(disk: DiskDevice): string {
  const header = `smartctl 7.4 2023-08-01 r5530 [x86_64-linux-6.12.4-arch1-1] (local build)
=== START OF INFORMATION SECTION ===
Device Model:     ${disk.model}
Serial Number:    ${disk.serial}
Firmware Version: ${disk.firmware}
User Capacity:    ${(disk.capacityGb * 1_000_000_000).toLocaleString('de-DE')} bytes [${(disk.capacityGb / 1000).toFixed(2)} TB]
Rotation Rate:    ${disk.rpm}
Interface:        ${disk.interfaceType}
SMART support is: Available - device has SMART capability.
SMART support is: Enabled

=== START OF READ SMART DATA SECTION ===
SMART overall-health self-assessment test result: ${disk.healthStatus === 'PASSED' ? 'PASSED' : disk.healthStatus}
`;

  if (disk.nvmeLog) {
    const n = disk.nvmeLog;
    const remainingPct = Math.max(0, 100 - n.percentageUsed);
    const ratedTbw = n.ratedTbwTb ?? Math.round((disk.capacityGb / 1000) * 1800);
    return `${header}
SMART/Health Information (NVMe Log 0x02)
Critical Warning:                   ${n.criticalWarning}
Temperature:                        ${disk.temperatureC} Celsius
Available Spare:                    ${n.availableSparePct}%
Available Spare Threshold:          ${n.availableSpareThresholdPct}%
Percentage Used (Wear-Level):       ${n.percentageUsed}% (${remainingPct}% Remaining Life)
Data Units Read:                    ${n.dataUnitsReadTb.toFixed(1)} TB
Data Units Written:                 ${n.dataUnitsWrittenTb.toFixed(1)} TB (Rated: ${ratedTbw} TBW / ${n.dwpdRating ?? 1.0} DWPD)
Host Read Commands:                 ${n.hostReadCommandsM ?? 0}M
Host Write Commands:                ${n.hostWriteCommandsM ?? 0}M
Controller Busy Time:               ${n.controllerBusyTimeMin ?? 0} min
Power Cycles:                       ${n.powerCycles}
Power On Hours:                     ${disk.powerOnHours}
Unsafe Shutdowns:                   ${n.unsafeShutdowns}
Media and Data Integrity Errors:    ${n.mediaErrors}
Error Information Log Entries:      ${n.errorLogEntries ?? 0}
Warning  Comp. Temperature Time:    ${n.warningCompositeTempMin ?? 0} min
Critical Comp. Temperature Time:    ${n.criticalCompositeTempMin ?? 0} min
Thermal Mgmt T1 / T2 Transitions:   ${n.thermalMgmtT1Count ?? 0} / ${n.thermalMgmtT2Count ?? 0}
PCIe Link Status:                   ${n.pcieLinkStatus ?? 'PCIe 4.0 x4 (64 GT/s)'}
NAND Write Amplification (WAF):     ${(n.nandWriteAmplification ?? 1.15).toFixed(2)}x
Estimated Remaining Life:           ~${n.estimatedRemainingLifeMonths ?? 72} Monate
Last Self-Test:                     ${disk.lastSelfTest}
`;
  }

  const rows = disk.smartAttributes
    .map(
      (a) =>
        `${String(a.id).padStart(3, ' ')} ${a.name.padEnd(26, ' ')} 0x000f   ${String(a.value).padStart(3, '0')}   ${String(a.worst).padStart(3, '0')}   ${String(a.thresh).padStart(3, '0')}    Pre-fail  Always   ${a.status === 'OK' ? '-' : a.status.padEnd(5, ' ')}  ${a.rawValue}`
    )
    .join('\n');

  return `${header}
ID# ATTRIBUTE_NAME             FLAG     VALUE WORST THRESH TYPE      UPDATED  WHEN_FAILED RAW_VALUE
${rows}

SMART Self-test log structure revision number 1
# 1  Extended offline    Completed without error       00%     ${disk.powerOnHours - 18}         -
# 2  Short offline       ${disk.lastSelfTest}
`;
}

export function generateLmSensorsConf(state: NasState): string {
  const s = state.lmSensors;
  return `# ==============================================================================
# ArctisOS Hardware-Sensoren — lm_sensors & hwmon Konfiguration (${state.hostname})
# ==============================================================================
# 1) /etc/modules-load.d/lm_sensors.conf
${s.modules
  .filter((m) => m.autoload)
  .map((m) => `${m.name}   # ${m.chip} (${m.bus})`)
  .join('\n')}

# 2) /etc/sensors.d/arctisos-hwmon.conf
chip "coretemp-isa-0000"
    label temp1 "CPU Package id 0"
    set temp1_max ${s.alertThresholds.cpuWarnC}.0
    set temp1_crit ${s.alertThresholds.cpuCritC}.0

chip "nvme-pci-*"
    label temp1 "NVMe Composite"
    set temp1_max ${s.alertThresholds.nvmeWarnC}.0
    set temp1_crit ${s.alertThresholds.nvmeCritC}.0

chip "nct6798-isa-0290"
    label temp1 "Mainboard SYSTIN"
    label temp2 "VRM MOS"
    label temp3 "PCH Chipset"
    set temp1_max ${s.alertThresholds.boardWarnC}.0
    set temp1_max_hyst ${s.alertThresholds.boardWarnC - 5}.0
    set fan1_min ${s.alertThresholds.fanMinRpm}
    set fan2_min ${s.alertThresholds.fanMinRpm}

# 3) Systemd Aktivierung
# systemctl enable --now lm_sensors.service sensord.service fancontrol.service
# sensors -j
`;
}

export function generateForeignMountImportScript(state: NasState): string {
  const mountLines = state.foreignMounts
    .map((d) => {
      const mountCmd =
        d.filesystem === 'ReFS'
          ? `refs-fuse -o ${d.mountOptions} ${d.devicePath} ${d.mountpoint}`
          : `mount -t ${
              d.filesystem === 'FAT32'
                ? 'vfat'
                : d.filesystem === 'NTFS'
                ? 'ntfs3'
                : d.filesystem
            } -o ${d.mountOptions} ${d.devicePath} ${d.mountpoint}`;
      return `# ${d.label} (${d.filesystem} · ${d.model} · Status: ${d.mounted ? 'Gemountet RO' : 'Bereit'})
mkdir -p ${d.mountpoint}
${d.mounted ? '' : '# '}${mountCmd}`;
    })
    .join('\n\n');

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS Read-Only Mount & Datenimport (FAT32, NTFS, ReFS, ext2/ext3/ext4)
# Empfehlung: Immer schreibgeschützt (-o ro) einhängen und via rsync --checksum
# in einen nativen ZFS-, Btrfs- oder XFS-Pool migrieren.
# ==============================================================================
set -euo pipefail

${mountLines}

# Beispiel-Import auf nativen ZFS-Pool mit Prüfsummen-Verifizierung:
# rsync -aH --times --xattrs --checksum --info=progress2 /mnt/import-ro/<volume>/ /srv/tank/import/<volume>/
`;
}

export function generateGrafanaPrometheusStackConf(state: NasState): string {
  const nvmeList = state.disks
    .filter((d) => Boolean(d.nvmeLog))
    .map((d) => d.devicePath)
    .join(', ');

  return `# ==============================================================================
# ArctisOS Observability Stack — Grafana Explore, Prometheus, Loki & Exporter
# Host: ${state.hostname} | NVMe SMART Geräte: ${nvmeList || '/dev/nvme0n1'}
# ==============================================================================

# 1) /etc/arctisos/observability/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'node_exporter_hwmon'
    static_configs:
      - targets: ['127.0.0.1:9100']
        labels:
          host: '${state.hostname}'
          collector: 'lm_sensors'

  - job_name: 'smartctl_exporter_nvme'
    scrape_interval: 60s
    static_configs:
      - targets: ['127.0.0.1:9633']
        labels:
          host: '${state.hostname}'

  - job_name: 'zfs_exporter'
    static_configs:
      - targets: ['127.0.0.1:9134']

  - job_name: 'nut_ups_exporter'
    static_configs:
      - targets: ['127.0.0.1:9199']

# 2) /etc/arctisos/observability/docker-compose.yml
services:
  grafana:
    image: grafana/grafana:11.4.0
    container_name: arctis-grafana
    restart: unless-stopped
    ports:
      - "3001:3000"
    environment:
      - GF_SECURITY_ADMIN_USER=admin
      - GF_EXPLORE_ENABLED=true
      - GF_DEFAULT_THEME=dark
    volumes:
      - /srv/nvme-fast/docker/grafana:/var/lib/grafana

  prometheus:
    image: prom/prometheus:v3.0.1
    container_name: arctis-prometheus
    restart: unless-stopped
    ports:
      - "9090:9090"
    volumes:
      - /etc/arctisos/observability/prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - /srv/nvme-fast/docker/prometheus:/prometheus

  loki:
    image: grafana/loki:3.3.0
    container_name: arctis-loki
    restart: unless-stopped
    ports:
      - "3100:3100"
    command: -config.file=/etc/loki/local-config.yaml

  smartctl-exporter:
    image: prometheuscommunity/smartctl-exporter:v0.13.0
    container_name: arctis-smartctl-exporter
    privileged: true
    ports:
      - "9633:9633"
    volumes:
      - /dev:/dev:ro
`;
}

export function generateNvmeAlertingConf(state: NasState): string {
  const cfg = state.nvmeAlerting;
  const promExprForRule = (r: NasState['nvmeAlerting']['rules'][number]): string => {
    const scopeFilter =
      r.targetScope.startsWith('Alle ') ? '' : `, device="${r.targetScope}"`;
    switch (r.metric) {
      case 'nvme_temp_c':
        return `node_hwmon_temp_celsius{chip=~"nvme-pci-.*"${scopeFilter}} ${r.operator} ${r.threshold}`;
      case 'hdd_temp_c':
        return `smartmon_temperature_celsius_raw_value{host="${state.hostname}"${scopeFilter}} ${r.operator} ${r.threshold}`;
      case 'nvme_wear_pct':
        return `smartmon_nvme_percentage_used{host="${state.hostname}"${scopeFilter}} ${r.operator} ${r.threshold}`;
      case 'nvme_spare_pct':
        return `smartmon_nvme_available_spare_percent{host="${state.hostname}"${scopeFilter}} ${r.operator} ${r.threshold}`;
      case 'nvme_media_errors':
        return `smartmon_nvme_media_errors_total{host="${state.hostname}"${scopeFilter}} ${r.operator} ${r.threshold}`;
      case 'nvme_throttling_min':
        return `smartmon_nvme_warning_temp_time_minutes{host="${state.hostname}"${scopeFilter}} ${r.operator} ${r.threshold}`;
      case 'reallocated_sectors':
        return `smartmon_reallocated_sector_ct_raw_value{host="${state.hostname}"${scopeFilter}} ${r.operator} ${r.threshold}`;
      case 'pending_sectors':
        return `(smartmon_current_pending_sector_raw_value{host="${state.hostname}"${scopeFilter}} + smartmon_offline_uncorrectable_raw_value{host="${state.hostname}"${scopeFilter}}) ${r.operator} ${r.threshold}`;
      case 'failure_risk_pct':
        return `arctis_smart_predictive_failure_risk_percent{host="${state.hostname}"${scopeFilter}} ${r.operator} ${r.threshold}`;
    }
  };

  const ruleBlocks = cfg.rules
    .filter((r) => r.enabled)
    .map(
      (r) => `      - alert: ${r.id.replace(/[^a-zA-Z0-9_]/g, '_')}
        expr: ${promExprForRule(r)}
        for: ${r.durationSec}s
        labels:
          severity: "${r.severity === 'Kritisch' ? 'critical' : 'warning'}"
          channels: "${r.channels.join(',')}"
        annotations:
          summary: "${r.name}"
          description: "NVMe Schwellenwert (${r.operator} ${r.threshold} ${r.unit}) auf ${state.hostname} überschritten."`
    )
    .join('\n\n');

  const webhookBlocks = cfg.webhooks
    .filter((w) => w.enabled)
    .map(
      (w) => `      - url: "${w.url}" # ${w.name} (${w.provider})
        send_resolved: true${
          w.authHeaderEnabled
            ? `\n        http_config:\n          authorization:\n            credentials_file: "/etc/arctisos/secrets/${w.id}.token"`
            : ''
        }`
    )
    .join('\n');

  return `# ==============================================================================
# ArctisOS Automatisierte NVMe Temperatur- & SMART Wear-Level Alarme
# Host: ${state.hostname} | Aktiv: ${cfg.enabled ? 'Ja' : 'Nein'}
# ==============================================================================

# 1) /etc/prometheus/rules/nvme_alerts.rules.yml
groups:
  - name: arctisos_nvme_health_and_thermal
    interval: 15s
    rules:
${ruleBlocks || '      # Keine aktiven NVMe Alarmregeln'}

# 2) /etc/alertmanager/alertmanager.yml
global:
  resolve_timeout: 5m
  smtp_smarthost: "${cfg.smtp.host}:${cfg.smtp.port}"
  smtp_from: "${cfg.smtp.fromAddress}"
  smtp_auth_username: "${cfg.smtp.username}"
  smtp_auth_password_file: "/etc/arctisos/secrets/smtp.pass"
  smtp_require_tls: ${cfg.smtp.tlsMode !== 'Keine' ? 'true' : 'false'}

route:
  receiver: "arctis-nvme-alerts"
  group_by: ["alertname", "device"]
  group_wait: 15s
  repeat_interval: 15m

receivers:
  - name: "arctis-nvme-alerts"
${
  cfg.smtp.enabled && cfg.smtp.recipients.length > 0
    ? `    email_configs:\n      - to: "${cfg.smtp.recipients.join(', ')}"\n        send_resolved: true`
    : '    # E-Mail-Benachrichtigungen deaktiviert'
}
${
  webhookBlocks
    ? `    webhook_configs:\n${webhookBlocks}`
    : '    # Keine aktiven Webhook-Endpunkte'
}

# 3) /etc/smartd.conf (Direkte SMART NVMe Wear & Temp Hooks)
DEVICESCAN -d nvme -a -W 4,${state.lmSensors.alertThresholds.nvmeWarnC},${state.lmSensors.alertThresholds.nvmeCritC} -m ${cfg.smtp.recipients.join(',') || 'root'} -M exec /usr/local/bin/arctis-smartd-webhook.sh
`;
}



