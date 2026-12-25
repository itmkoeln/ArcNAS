import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type BlockTargetProtocol = 'iscsi' | 'nvme-of-tcp' | 'nvme-of-rdma';

export interface BlockStorageTargetItem {
  id: string;
  protocol: BlockTargetProtocol;
  qualifier: string;
  backingZvol: string;
  initiatorAcl: string;
  sizeGb: number;
  chapEnabled: boolean;
  port: number;
  clientType: 'Proxmox VE' | 'VMware ESXi' | 'Linux/Windows Workstation';
  currentlyMounted?: boolean;
}

export const DEFAULT_BLOCK_TARGETS: BlockStorageTargetItem[] = [
  {
    id: 'blk-seed-proxmox',
    protocol: 'iscsi',
    qualifier: 'iqn.2026-01.lan.arctis:proxmox-vmstore',
    backingZvol: '/dev/zvol/tank/block/proxmox-vmstore',
    initiatorAcl: 'iqn.2026-01.lan.proxmox:node01',
    sizeGb: 1024,
    chapEnabled: true,
    port: 3260,
    clientType: 'Proxmox VE',
    currentlyMounted: false,
  },
  {
    id: 'blk-seed-nvmeof',
    protocol: 'nvme-of-tcp',
    qualifier: 'nqn.2026-01.lan.arctis:nvme-scratch-01',
    backingZvol: '/dev/zvol/fastpool/block/nvme-scratch-01',
    initiatorAcl: 'nqn.2026-01.lan.workstation:cut-rig',
    sizeGb: 512,
    chapEnabled: false,
    port: 4420,
    clientType: 'Linux/Windows Workstation',
    currentlyMounted: false,
  },
];

export interface BlockTargetConfigResult {
  script: string;
  warnings: string[];
  reportText: string;
  sha256: string;
}

export function buildBlockTargetProvisioning(
  targets: BlockStorageTargetItem[],
  hostname: string
): BlockTargetConfigResult {
  const warnings: string[] = [];
  const lines: string[] = [
    `#!/usr/bin/env bash`,
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — iSCSI & NVMe-oF Provisionierung`,
    `set -euo pipefail`,
    '',
  ];

  for (const t of targets) {
    if (t.currentlyMounted) {
      warnings.push(`Warnung: ${t.backingZvol} ist lokal gemountet und wird zum Schutz vor Datenkorruption übersprungen.`);
      continue;
    }
    if (!t.backingZvol.startsWith('/dev/zvol/')) {
      warnings.push(`Ungültiger Backing-Pfad für ${t.qualifier}: muss unter /dev/zvol/ liegen.`);
      continue;
    }
    const zvolDataset = t.backingZvol.replace(/^\/dev\/zvol\//, '');
    lines.push(`# --- ${t.protocol.toUpperCase()} Target: ${t.qualifier} (${t.sizeGb} GB) ---`);
    lines.push(`zfs create -V ${t.sizeGb}G -o volblocksize=16k -o compression=lz4 ${zvolDataset} || true`);
    if (t.protocol === 'iscsi') {
      lines.push(`targetcli /backstores/block create name=${t.id} dev=${t.backingZvol}`);
      lines.push(`targetcli /iscsi create ${t.qualifier}`);
      lines.push(`targetcli /iscsi/${t.qualifier}/tpg1/luns create /backstores/block/${t.id}`);
      lines.push(`targetcli /iscsi/${t.qualifier}/tpg1/acls create ${t.initiatorAcl}`);
      if (t.chapEnabled) {
        lines.push(`targetcli /iscsi/${t.qualifier}/tpg1 set attribute authentication=1`);
      }
      lines.push(`targetcli saveconfig`);
    } else {
      const trtype = t.protocol === 'nvme-of-rdma' ? 'rdma' : 'tcp';
      lines.push(`modprobe nvmet nvmet-${trtype}`);
      lines.push(`mkdir -p /sys/kernel/config/nvmet/subsystems/${t.qualifier}/namespaces/1`);
      lines.push(`printf "%s" "${t.backingZvol}" > /sys/kernel/config/nvmet/subsystems/${t.qualifier}/namespaces/1/device_path`);
      lines.push(`echo 1 > /sys/kernel/config/nvmet/subsystems/${t.qualifier}/namespaces/1/enable`);
      lines.push(`# NVMe-oF ${trtype.toUpperCase()} Port ${t.port} · ACL: ${t.initiatorAcl}`);
    }
    lines.push('');
  }

  const script = lines.join('\n');
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — iSCSI & NVMe-oF Audit`,
    '========================================================================',
    `Host: ${hostname} | Targets: ${targets.length} | Warnungen: ${warnings.length}`,
    '',
    script,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);

  return {
    script,
    warnings,
    reportText: `${unsigned}\n\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
