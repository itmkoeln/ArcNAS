import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Database, FileCheck2, Lock, Plus, Shield, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveProtocolS3Status,
  runLiveEvidenceVaultAction,
  runLiveProtocolS3Action,
} from '../utils/liveHostClient';
import {
  buildProtocolCliScript,
  buildProtocolS3Report,
  buildSeedProtocolAcls,
  buildSeedS3Buckets,
  type ProtocolAclEntry,
  type S3BucketConfig,
  type S3EngineType,
  type ShareProtocolMode,
} from '../utils/protocolS3StudioEngine';

interface ProtocolS3StudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const ProtocolS3StudioModal: React.FC<ProtocolS3StudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [acls, setAcls] = useState<ProtocolAclEntry[]>(() => buildSeedProtocolAcls(nasState));
  const [buckets, setBuckets] = useState<S3BucketConfig[]>(() => buildSeedS3Buckets());
  const [shareName, setShareName] = useState('Archiv');
  const [principal, setPrincipal] = useState('@studio-rw');
  const [rights, setRights] = useState('rwx');
  const [protocol, setProtocol] = useState<ShareProtocolMode>('dual');
  const [bucketName, setBucketName] = useState('arctis-backup-worm');
  const [s3Engine, setS3Engine] = useState<S3EngineType>('minio');
  const [quotaGb, setQuotaGb] = useState(1024);
  const [objectLock, setObjectLock] = useState(true);
  const [liveInfo, setLiveInfo] = useState<string | null>(null);

  const cliScript = useMemo(() => buildProtocolCliScript(acls, buckets), [acls, buckets]);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    fetchLiveProtocolS3Status(adminToken)
      .then((res) => {
        if (res.ok) {
          setLiveInfo(
            `Live-Host ${res.hostname}: smbd=${res.smbdDetected ? 'OK' : 'N/A'} · NFS=${res.nfsDetected ? 'OK' : 'N/A'} · ${res.buckets.length} gespeicherte S3-Buckets`
          );
        }
      })
      .catch(() => setLiveInfo(null));
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleAddAcl = async () => {
    const entry: ProtocolAclEntry = {
      id: `acl-${Date.now().toString(36)}`,
      shareName: shareName.trim() || 'Freigabe',
      mountPath: `/mnt/tank/${(shareName.trim() || 'share').toLowerCase().replace(/[^a-z0-9_-]/g, '')}`,
      principal: principal.trim() || '@users',
      rights,
      protocol,
      smbSigning: true,
      multichannel: true,
    };
    setAcls((prev) => [entry, ...prev]);
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveProtocolS3Action(adminToken, {
        action: 'save_acl_policy',
        shareName: entry.shareName,
        principal: entry.principal,
        rights: entry.rights,
        protocol: entry.protocol,
      }).catch((err) => onNotify?.(err instanceof Error ? err.message : 'ACL-Speicherung fehlgeschlagen.'));
    }
    onNotify?.(`ACL-Richtlinie für ${entry.shareName} (${entry.principal}) hinzugefügt.`);
  };

  const handleCreateBucket = async () => {
    const clean = bucketName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (clean.length < 3) {
      onNotify?.('Bucket-Name muss mind. 3 Zeichen enthalten.');
      return;
    }
    const created: S3BucketConfig = {
      id: `s3-${Date.now().toString(36)}`,
      bucketName: clean,
      engine: s3Engine,
      quotaGb,
      usedGb: 0,
      objectLock,
      versioning: true,
      accessKeyPreview: `AKIA${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
    };
    setBuckets((prev) => [created, ...prev.filter((b) => b.bucketName !== clean)]);
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveProtocolS3Action(adminToken, {
        action: 'create_bucket',
        bucketName: clean,
        engine: s3Engine,
        quotaGb,
        objectLock,
        versioning: true,
      }).catch((err) => onNotify?.(err instanceof Error ? err.message : 'Bucket-Anlage fehlgeschlagen.'));
    }
    onNotify?.(`S3-Bucket „${clean}“ (${quotaGb} GB) angelegt.`);
  };

  const handleArchive = async () => {
    const report = buildProtocolS3Report(nasState.hostname || 'arctis-nas', acls, buckets);
    appendEvidenceRecord({
      kind: 'protocol-s3',
      title: 'SMB, NFSv4-ACL & S3-Storage Nachweis',
      hostname: nasState.hostname || 'arctis-nas',
      actor: 'admin',
      filename: report.filename,
      summary: `${acls.length} ACL-Regeln · ${buckets.length} S3-Buckets`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveEvidenceVaultAction(adminToken, {
        action: 'record',
        kind: 'protocol-s3',
        title: 'SMB, NFSv4-ACL & S3-Storage Nachweis',
        filename: report.filename,
        summary: `${acls.length} ACL-Regeln · ${buckets.length} S3-Buckets`,
        contentText: report.text,
        sha256: report.sha256,
      }).catch(() => {});
    }
    onNotify?.(`SHA-256 Nachweis (${report.sha256.slice(0, 12)}…) archiviert.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09090b] text-neutral-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06]">
              <Database className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">SMB-, NFSv4-ACL- & S3-Object-Storage-Studio</h2>
              <p className="text-xs text-neutral-400">
                SMB3-Multichannel, feingranulare NFSv4/POSIX-Rechte & MinIO/Garage WORM-Buckets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {liveInfo && (
              <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-neutral-300">
                {liveInfo}
              </div>
            )}

            {/* ACL Matrix */}
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Shield className="h-4 w-4" /> SMB / NFSv4 ACL-Matrix
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input
                  value={shareName}
                  onChange={(e) => setShareName(e.target.value)}
                  placeholder="Freigabe"
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                />
                <input
                  value={principal}
                  onChange={(e) => setPrincipal(e.target.value)}
                  placeholder="@gruppe"
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white"
                />
                <select
                  value={rights}
                  onChange={(e) => setRights(e.target.value)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white"
                >
                  <option value="rwx">rwx (Vollzugriff)</option>
                  <option value="r-x">r-x (Nur Lesen)</option>
                  <option value="rw-">rw- (Lesen/Schreiben)</option>
                </select>
                <select
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value as ShareProtocolMode)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="dual">SMB3 + NFSv4</option>
                  <option value="smb-multichannel">SMB3 Multichannel</option>
                  <option value="nfsv4-acl">NFSv4 ACL</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleAddAcl}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200"
              >
                <Plus className="h-3.5 w-3.5" /> ACL-Eintrag speichern
              </button>
              <div className="space-y-1.5 pt-1">
                {acls.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-white">{a.shareName}</span>{' '}
                      <span className="font-mono text-neutral-400">({a.mountPath})</span>
                    </div>
                    <div className="font-mono text-[11px] text-neutral-300">
                      {a.principal} · <span className="text-white">{a.rights}</span> · {a.protocol}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* S3 Buckets */}
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Lock className="h-4 w-4" /> S3-Object-Storage Buckets (MinIO / Garage)
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input
                  value={bucketName}
                  onChange={(e) => setBucketName(e.target.value)}
                  placeholder="bucket-name"
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white sm:col-span-2"
                />
                <select
                  value={s3Engine}
                  onChange={(e) => setS3Engine(e.target.value as S3EngineType)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="minio">MinIO</option>
                  <option value="garage">Garage</option>
                </select>
                <input
                  type="number"
                  min={10}
                  value={quotaGb}
                  onChange={(e) => setQuotaGb(Number(e.target.value) || 500)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-neutral-300">
                  <input
                    type="checkbox"
                    checked={objectLock}
                    onChange={(e) => setObjectLock(e.target.checked)}
                  />
                  WORM Object-Lock (Ransomware-Schutz)
                </label>
                <button
                  type="button"
                  onClick={handleCreateBucket}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200"
                >
                  <Plus className="h-3.5 w-3.5" /> Bucket anlegen
                </button>
              </div>
              <div className="space-y-1.5 pt-1">
                {buckets.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-white">{b.bucketName}</span>{' '}
                      <span className="text-[11px] uppercase text-neutral-400">({b.engine})</span>
                    </div>
                    <div className="font-mono text-[11px] text-neutral-300">
                      {b.usedGb}/{b.quotaGb} GB · {b.objectLock ? 'WORM' : 'Std'} · {b.accessKeyPreview}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Provisioning-Skript (SMB / setfacl / S3)</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(cliScript).catch(() => {});
                  onNotify?.('Provisioning-Skript kopiert.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-neutral-200 hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" /> Kopieren
              </button>
            </div>
            <pre className="flex-1 overflow-auto rounded-xl border border-white/10 bg-black/80 p-3 font-mono text-[11px] leading-relaxed text-neutral-300">
              {cliScript}
            </pre>
            <button
              type="button"
              onClick={handleArchive}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.15]"
            >
              <FileCheck2 className="h-4 w-4" /> SHA-256 Nachweis im Tresor sichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
