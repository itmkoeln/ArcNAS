import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Copy, FileCheck2, FolderLock, Plus, ShieldCheck, Users, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveRbacSftpStatus,
  runLiveEvidenceVaultAction,
  runLiveRbacSftpAction,
} from '../utils/liveHostClient';
import {
  buildRbacSftpReport,
  buildSeedRbacMembers,
  buildSeedSftpChroots,
  buildSeedTempShares,
  RBAC_ROLE_CAPABILITIES,
  renderSftpChrootSshdConfig,
  type RbacMember,
  type RbacRoleId,
  type SftpChrootJail,
  type TempShareGrant,
} from '../utils/rbacSftpManagerEngine';

interface RbacSftpManagerModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const RbacSftpManagerModal: React.FC<RbacSftpManagerModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [members, setMembers] = useState<RbacMember[]>(() => buildSeedRbacMembers());
  const [tempShares, setTempShares] = useState<TempShareGrant[]>(() => buildSeedTempShares());
  const [chroots, setChroots] = useState<SftpChrootJail[]>(() => buildSeedSftpChroots());

  const [username, setUsername] = useState('dev-operator');
  const [role, setRole] = useState<RbacRoleId>('operator');
  const [quotaGb, setQuotaGb] = useState(500);
  const [sharePath, setSharePath] = useState('/mnt/tank/projects/Export-2026');
  const [ttlHours, setTtlHours] = useState(24);
  const [jailUser, setJailUser] = useState('partner-sftp');
  const [jailDir, setJailDir] = useState('/srv/sftp-jails/partner');
  const [liveHint, setLiveHint] = useState<string | null>(null);

  const sshdConfig = useMemo(() => renderSftpChrootSshdConfig(chroots), [chroots]);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    fetchLiveRbacSftpStatus(adminToken)
      .then((res) => {
        if (res.ok) {
          setLiveHint(
            `Live-Host ${res.hostname}: ${res.members.length} RBAC-Konten · ${res.tempShares.length} Zeit-Freigaben · ${res.chroots.length} SFTP-Jails`
          );
        }
      })
      .catch(() => setLiveHint(null));
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleSaveMember = async () => {
    const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (!cleanUser) return;
    const next: RbacMember = {
      id: `u-${Date.now().toString(36)}`,
      username: cleanUser,
      role,
      quotaGb,
      mfaRequired: role !== 'backup-only',
      lastActive: 'Neu angelegt',
    };
    setMembers((prev) => [next, ...prev.filter((m) => m.username !== cleanUser)]);
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveRbacSftpAction(adminToken, {
        action: 'save_role_member',
        username: cleanUser,
        role,
        quotaGb,
        mfaRequired: next.mfaRequired,
      }).catch((err) => onNotify?.(err instanceof Error ? err.message : 'RBAC-Speicherung fehlgeschlagen.'));
    }
    onNotify?.(`RBAC-Rolle ${role} für ${cleanUser} gespeichert.`);
  };

  const handleCreateTempShare = async () => {
    if (!sharePath.startsWith('/')) {
      onNotify?.('Freigabepfad muss mit / beginnen.');
      return;
    }
    const created: TempShareGrant = {
      id: `tsh-${Date.now().toString(36)}`,
      path: sharePath.trim(),
      tokenPreview: Math.random().toString(16).slice(2, 14),
      ttlHours,
      maxDownloads: 5,
      readOnly: true,
      expiresAtIso: new Date(Date.now() + ttlHours * 3600 * 1000).toISOString(),
      status: 'active',
    };
    setTempShares((prev) => [created, ...prev]);
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveRbacSftpAction(adminToken, {
        action: 'create_temp_share',
        path: created.path,
        ttlHours,
        maxDownloads: 5,
        readOnly: true,
      }).catch((err) => onNotify?.(err instanceof Error ? err.message : 'Zeit-Freigabe fehlgeschlagen.'));
    }
    onNotify?.(`Zeit-Freigabe (${ttlHours}h) für ${created.path} erstellt.`);
  };

  const handleSaveChroot = async () => {
    const cleanUser = jailUser.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (!cleanUser || !jailDir.startsWith('/')) return;
    const created: SftpChrootJail = {
      id: `jail-${Date.now().toString(36)}`,
      username: cleanUser,
      chrootDir: jailDir.trim(),
      bandwidthMbps: 150,
      allowUpload: false,
    };
    setChroots((prev) => [created, ...prev.filter((c) => c.username !== cleanUser)]);
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveRbacSftpAction(adminToken, {
        action: 'save_chroot',
        username: cleanUser,
        chrootDir: created.chrootDir,
        bandwidthMbps: 150,
        allowUpload: false,
      }).catch((err) => onNotify?.(err instanceof Error ? err.message : 'Chroot-Speicherung fehlgeschlagen.'));
    }
    onNotify?.(`SFTP-Chroot-Jail für ${cleanUser} gespeichert.`);
  };

  const handleArchive = async () => {
    const report = buildRbacSftpReport(nasState.hostname || 'arctis-nas', members, tempShares, chroots);
    appendEvidenceRecord({
      kind: 'rbac-sftp',
      title: 'Multi-User-RBAC, Zeit-Freigaben & SFTP-Chroot Nachweis',
      hostname: nasState.hostname || 'arctis-nas',
      actor: 'admin',
      filename: report.filename,
      summary: `${members.length} Konten · ${tempShares.filter((s) => s.status === 'active').length} Zeit-Freigaben · ${chroots.length} Jails`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveEvidenceVaultAction(adminToken, {
        action: 'record',
        kind: 'rbac-sftp',
        title: 'Multi-User-RBAC, Zeit-Freigaben & SFTP-Chroot Nachweis',
        filename: report.filename,
        summary: `${members.length} Konten · ${chroots.length} Jails`,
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
              <Users className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Multi-User-RBAC, Zeit-Freigaben & SFTP-Chroot</h2>
              <p className="text-xs text-neutral-400">
                Mandanten-Rollen (Admin/Operator/Auditor/Backup), ablaufende Share-Tokens & isolierte SFTP-Jails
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
            {liveHint && (
              <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-neutral-300">
                {liveHint}
              </div>
            )}

            {/* RBAC Roles */}
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <ShieldCheck className="h-4 w-4" /> RBAC-Rollen & Quoten
              </p>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Benutzername"
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white"
                />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as RbacRoleId)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                >
                  {(Object.keys(RBAC_ROLE_CAPABILITIES) as RbacRoleId[]).map((r) => (
                    <option key={r} value={r}>
                      {RBAC_ROLE_CAPABILITIES[r].label}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={10}
                    value={quotaGb}
                    onChange={(e) => setQuotaGb(Number(e.target.value) || 250)}
                    className="w-20 rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 font-mono text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleSaveMember}
                    className="flex-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200"
                  >
                    + Rolle
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-white">{m.username}</span>{' '}
                      <span className="text-[11px] text-neutral-400">
                        · {RBAC_ROLE_CAPABILITIES[m.role].label}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-neutral-300">
                      {m.quotaGb} GB · {m.mfaRequired ? 'MFA Pflicht' : 'SSH-Key'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Expiring Time-Bound Shares */}
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Clock className="h-4 w-4" /> Zeitlich begrenzte Freigaben (TTL)
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={sharePath}
                  onChange={(e) => setSharePath(e.target.value)}
                  className="flex-1 rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={ttlHours}
                  onChange={(e) => setTtlHours(Number(e.target.value) || 24)}
                  className="w-20 rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleCreateTempShare}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200"
                >
                  <Plus className="h-3.5 w-3.5" /> Link ({ttlHours}h)
                </button>
              </div>
              <div className="space-y-1.5">
                {tempShares.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono text-white">{s.path}</span>
                      <span className="ml-2 font-mono text-[10px] text-neutral-400">
                        #{s.tokenPreview} · {s.ttlHours}h
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setTempShares((prev) =>
                          prev.map((x) => (x.id === s.id ? { ...x, status: 'revoked' } : x))
                        )
                      }
                      className="rounded border border-white/15 px-2 py-0.5 text-[11px] text-neutral-300 hover:bg-white/10"
                    >
                      {s.status === 'active' ? 'Widerrufen' : 'Widerrufen ✓'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col space-y-3 lg:col-span-5">
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <FolderLock className="h-4 w-4" /> SFTP-Chroot-Jail hinzufügen
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={jailUser}
                  onChange={(e) => setJailUser(e.target.value)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white"
                />
                <input
                  value={jailDir}
                  onChange={(e) => setJailDir(e.target.value)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono text-xs text-white"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveChroot}
                className="w-full rounded-lg border border-white/20 bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/[0.14]"
              >
                SFTP-Jail in sshd_config aufnehmen
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">sshd_config Chroot-Drop-In</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(sshdConfig).catch(() => {});
                  onNotify?.('sshd_config Chroot-Konfiguration kopiert.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-neutral-200 hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" /> Kopieren
              </button>
            </div>
            <pre className="flex-1 overflow-auto rounded-xl border border-white/10 bg-black/80 p-3 font-mono text-[11px] leading-relaxed text-neutral-300">
              {sshdConfig}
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
