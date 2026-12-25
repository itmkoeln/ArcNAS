import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import type { NasState } from '../types/nas';
import { sha256HexSync } from './systemHandoverPassport';

export type ShareProtocolMode = 'smb-multichannel' | 'nfsv4-acl' | 'dual';
export type S3EngineType = 'minio' | 'garage';

export interface ProtocolAclEntry {
  id: string;
  shareName: string;
  mountPath: string;
  principal: string;
  rights: string;
  protocol: ShareProtocolMode;
  smbSigning: boolean;
  multichannel: boolean;
}

export interface S3BucketConfig {
  id: string;
  bucketName: string;
  engine: S3EngineType;
  quotaGb: number;
  usedGb: number;
  objectLock: boolean;
  versioning: boolean;
  accessKeyPreview: string;
}

export interface ProtocolS3Report {
  filename: string;
  sha256: string;
  text: string;
}

export function buildSeedProtocolAcls(state: NasState): ProtocolAclEntry[] {
  const fromState = (state.smbShares || []).slice(0, 3).map((sh, idx) => ({
    id: `acl-share-${idx + 1}`,
    shareName: sh.name,
    mountPath: sh.path || `/mnt/tank/${sh.name.toLowerCase()}`,
    principal: idx === 0 ? '@nas-admins' : idx === 1 ? '@media-ro' : '@studio-rw',
    rights: idx === 1 ? 'r-x' : 'rwx',
    protocol: (idx === 0 ? 'dual' : idx === 1 ? 'smb-multichannel' : 'nfsv4-acl') as ShareProtocolMode,
    smbSigning: true,
    multichannel: true,
  }));
  if (fromState.length > 0) return fromState;
  return [
    {
      id: 'acl-default-1',
      shareName: 'Medien',
      mountPath: '/mnt/tank/media',
      principal: '@media-ro',
      rights: 'r-x',
      protocol: 'smb-multichannel',
      smbSigning: true,
      multichannel: true,
    },
    {
      id: 'acl-default-2',
      shareName: 'Projekte',
      mountPath: '/mnt/tank/projects',
      principal: '@studio-rw',
      rights: 'rwx',
      protocol: 'dual',
      smbSigning: true,
      multichannel: true,
    },
  ];
}

export function buildSeedS3Buckets(): S3BucketConfig[] {
  return [
    {
      id: 's3-restic-vault',
      bucketName: 'arctis-restic-offsite',
      engine: 'minio',
      quotaGb: 2048,
      usedGb: 614,
      objectLock: true,
      versioning: true,
      accessKeyPreview: 'AKIA4F9C2B10',
    },
    {
      id: 's3-media-assets',
      bucketName: 'studio-render-cache',
      engine: 'garage',
      quotaGb: 1024,
      usedGb: 248,
      objectLock: false,
      versioning: true,
      accessKeyPreview: 'GK7D8E12A401',
    },
  ];
}

export function buildProtocolCliScript(
  acls: ProtocolAclEntry[],
  buckets: S3BucketConfig[]
): string {
  const lines = [
    `#!/usr/bin/env bash`,
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — SMB Multichannel, NFSv4-ACL & S3 Provisioning`,
    `set -euo pipefail`,
    '',
    '# 1. SMB3 Multichannel & Pflicht-Signatur (/etc/samba/smb.conf.d/arctis-protocol.conf)',
    'cat <<\'EOF\' > /etc/samba/arctis-protocol.conf',
    '  server multi channel support = yes',
    '  server signing = mandatory',
    '  smb encrypt = desired',
    'EOF',
    '',
    '# 2. NFSv4 / POSIX ACL-Matrix anwenden',
    ...acls.map(
      (a) =>
        `setfacl -R -m ${a.principal.startsWith('@') ? `g:${a.principal.slice(1)}` : `u:${a.principal}`}:${a.rights} ${a.mountPath}`
    ),
    '',
    '# 3. S3-Buckets & WORM Object-Lock konfigurieren',
    ...buckets.map((b) =>
      b.engine === 'minio'
        ? `mc mb --ignore-existing${b.objectLock ? ' --with-lock' : ''} local/${b.bucketName} && mc quota set local/${b.bucketName} --size ${b.quotaGb}GiB`
        : `garage bucket create ${b.bucketName} && garage bucket set-quotas --max-size ${b.quotaGb}G ${b.bucketName}`
    ),
  ];
  return `${lines.join('\n')}\n`;
}

export function buildProtocolS3Report(
  hostname: string,
  acls: ProtocolAclEntry[],
  buckets: S3BucketConfig[]
): ProtocolS3Report {
  const now = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — SMB, NFSv4-ACL & S3 Nachweis`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${now}`,
    `ACL-Einträge: ${acls.length} | S3-Buckets: ${buckets.length} | WORM-Buckets: ${buckets.filter((b) => b.objectLock).length}`,
    '',
    ...acls.map((a) => `  [ACL] ${a.shareName} (${a.mountPath}) :: ${a.principal} -> ${a.rights} (${a.protocol})`),
    ...buckets.map(
      (b) => `  [S3]  ${b.bucketName} (${b.engine}) :: ${b.usedGb}/${b.quotaGb} GB · Lock=${b.objectLock ? 'WORM' : 'OFF'}`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctis-protocol-s3-${hostname}-${now.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
