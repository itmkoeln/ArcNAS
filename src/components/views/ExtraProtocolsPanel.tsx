import React, { useState } from 'react';
import {
  Database,
  Globe,
  Clock,
  HardDrive,
  Tv,
  Plus,
  ShieldCheck,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  AfpConfig,
  DlnaConfig,
  NasState,
  S3ObjectStorageConfig,
  TimeMachineConfig,
  WebDavConfig,
} from '../../types/nas';
import { LiveConnectionMode } from '../../utils/liveHostClient';
import { ProtocolPermissionsModal, ShareAccessLists } from './ProtocolPermissionsModal';
import { RustfsObjectBrowserPanel } from './RustfsObjectBrowserPanel';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ExtraProtocolsPanelProps {
  state: NasState;
  mode: 's3-webdav' | 'apple-media';
  onUpdateS3: (cfg: S3ObjectStorageConfig) => void;
  onUpdateWebDav: (cfg: WebDavConfig) => void;
  onUpdateTimeMachine: (cfg: TimeMachineConfig) => void;
  onUpdateAfp: (cfg: AfpConfig) => void;
  onUpdateDlna: (cfg: DlnaConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

type EditModalTarget =
  | { kind: 's3'; id: string }
  | { kind: 'webdav'; id: string }
  | { kind: 'timemachine'; id: string }
  | { kind: 'afp'; id: string }
  | { kind: 'dlna'; id: string }
  | null;

function renderAccessSummary(item: {
  validUsers?: string[];
  validGroups?: string[];
  adLdapGroups?: string[];
  readList?: string[];
}) {
  const count =
    (item.validUsers?.length || 0) +
    (item.validGroups?.length || 0) +
    (item.adLdapGroups?.length || 0) +
    (item.readList?.length || 0);
  if (count === 0) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {(item.validUsers || []).map((u) => (
        <span key={`u-${u}`} className="px-1.5 py-0.5 rounded bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF] font-mono text-[10px]">
          {u}
        </span>
      ))}
      {(item.validGroups || []).map((g) => (
        <span key={`g-${g}`} className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono text-[10px]">
          @{g}
        </span>
      ))}
      {(item.adLdapGroups || []).map((g) => (
        <span key={`ad-${g}`} className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-mono text-[10px]">
          AD:{g}
        </span>
      ))}
      {(item.readList || []).map((r) => (
        <span key={`ro-${r}`} className="px-1.5 py-0.5 rounded bg-slate-500/10 text-slate-600 dark:text-slate-300 font-mono text-[10px]">
          RO:{r}
        </span>
      ))}
    </div>
  );
}

export const ExtraProtocolsPanel: React.FC<ExtraProtocolsPanelProps> = ({
  state,
  mode,
  onUpdateS3,
  onUpdateWebDav,
  onUpdateTimeMachine,
  onUpdateAfp,
  onUpdateDlna,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const defaultPoolBase =
    state.pools.find((p) => p.mountpoint && p.mountpoint !== '/')?.mountpoint || '/srv';
  const availableUsers = state.users.map((u) => u.username).filter(Boolean);
  const adDomain =
    state.directoryServices?.adKerberos?.workgroup ||
    state.directoryServices?.adKerberos?.domain ||
    state.directoryServices?.adKerberos?.realm ||
    '';

  // Creation form states
  const [newBucket, setNewBucket] = useState('');
  const [newBucketPath, setNewBucketPath] = useState(`${defaultPoolBase}/s3`);
  const [newDavName, setNewDavName] = useState('');
  const [newDavPath, setNewDavPath] = useState(`${defaultPoolBase}/webdav-share`);
  const [newTmName, setNewTmName] = useState('');
  const [newTmPath, setNewTmPath] = useState(`${defaultPoolBase}/timemachine`);
  const [newTmQuota, setNewTmQuota] = useState(1000);
  const [newAfpName, setNewAfpName] = useState('');
  const [newAfpPath, setNewAfpPath] = useState(`${defaultPoolBase}/afp`);
  const [newDlnaPath, setNewDlnaPath] = useState(`${defaultPoolBase}/media`);

  // Edit + Permissions modal state
  const [editTarget, setEditTarget] = useState<EditModalTarget>(null);
  const [draftName, setDraftName] = useState('');
  const [draftPath, setDraftPath] = useState('');
  const [draftUrlPath, setDraftUrlPath] = useState('');
  const [draftReadonly, setDraftReadonly] = useState(false);
  const [draftEnabled, setDraftEnabled] = useState(true);
  const [draftPolicy, setDraftPolicy] = useState<'private' | 'public-read' | 'readonly'>('private');
  const [draftVersioning, setDraftVersioning] = useState(true);
  const [draftObjectLock, setDraftObjectLock] = useState(false);
  const [draftQuotaGb, setDraftQuotaGb] = useState(1000);
  const [draftTmCompat, setDraftTmCompat] = useState(true);
  const [draftMediaType, setDraftMediaType] = useState<'A,V,P (Alle)' | 'V (Video)' | 'A (Audio)' | 'P (Fotos)'>('A,V,P (Alle)');

  const s3 = state.s3Storage;
  const wd = state.webDav;
  const tm = state.timeMachine;
  const afp = state.afp;
  const dlna = state.dlna;

  const openEditModal = (target: EditModalTarget) => {
    if (!target) return;
    if (target.kind === 's3') {
      const b = s3.buckets.find((x) => x.id === target.id);
      if (!b) return;
      setDraftName(b.name);
      setDraftPath(b.path);
      setDraftPolicy(b.policy);
      setDraftVersioning(b.versioning);
      setDraftObjectLock(b.objectLock);
    } else if (target.kind === 'webdav') {
      const sh = wd.shares.find((x) => x.id === target.id);
      if (!sh) return;
      setDraftName(sh.name);
      setDraftUrlPath(sh.urlPath);
      setDraftPath(sh.localPath);
      setDraftReadonly(sh.readonly);
      setDraftEnabled(sh.enabled);
    } else if (target.kind === 'timemachine') {
      const t = tm.targets.find((x) => x.id === target.id);
      if (!t) return;
      setDraftName(t.shareName);
      setDraftPath(t.path);
      setDraftQuotaGb(t.quotaGb);
      setDraftEnabled(t.enabled);
    } else if (target.kind === 'afp') {
      const v = afp.volumes.find((x) => x.id === target.id);
      if (!v) return;
      setDraftName(v.name);
      setDraftPath(v.path);
      setDraftTmCompat(v.timeMachineCompat);
      setDraftReadonly(v.readonly);
      setDraftEnabled(v.enabled);
    } else if (target.kind === 'dlna') {
      const d = dlna.mediaDirs.find((x) => x.id === target.id);
      if (!d) return;
      setDraftName(d.path.split('/').filter(Boolean).pop() || 'Media');
      setDraftPath(d.path);
      setDraftMediaType(d.mediaType);
      setDraftEnabled(d.enabled);
    }
    setEditTarget(target);
  };

  const renderModal = () => {
    if (!editTarget) return null;

    if (editTarget.kind === 's3') {
      const b = s3.buckets.find((x) => x.id === editTarget.id);
      if (!b) return null;
      return (
        <ProtocolPermissionsModal
          isOpen
          onClose={() => setEditTarget(null)}
          protocolLabel={`S3 (${s3.engine})`}
          itemName={`s3://${b.name}`}
          targetPath={draftPath || b.path}
          initialAccess={{
            validUsers: b.validUsers || [],
            validGroups: b.validGroups || [],
            adLdapGroups: b.adLdapGroups || [],
            readList: b.readList || [],
          }}
          connectionMode={connectionMode}
          adminToken={adminToken}
          availableUsers={availableUsers}
          adDomain={adDomain}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
          renderPropertiesForm={() => (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Bucket-Name</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Speicherpfad</label>
                <input
                  type="text"
                  value={draftPath}
                  onChange={(e) => setDraftPath(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Bucket-Policy</label>
                <select
                  value={draftPolicy}
                  onChange={(e) => setDraftPolicy(e.target.value as 'private' | 'public-read' | 'readonly')}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                >
                  <option value="private">private (Authentifiziert)</option>
                  <option value="readonly">readonly (Nur Lesen)</option>
                  <option value="public-read">public-read (Öffentlich lesbar)</option>
                </select>
              </div>
              <div className="flex items-center gap-4 pt-5">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftVersioning} onChange={(e) => setDraftVersioning(e.target.checked)} className="accent-[#0067C0]" />
                  Versionierung
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftObjectLock} onChange={(e) => setDraftObjectLock(e.target.checked)} className="accent-[#0067C0]" />
                  Object Lock (WORM)
                </label>
              </div>
            </div>
          )}
          onSaveShareAccess={(access: ShareAccessLists) => {
            const cleanName = draftName.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '-') || b.name;
            onUpdateS3({
              ...s3,
              buckets: s3.buckets.map((x) =>
                x.id === b.id
                  ? {
                      ...x,
                      name: cleanName,
                      path: draftPath.trim() || x.path,
                      policy: draftPolicy,
                      versioning: draftVersioning,
                      objectLock: draftObjectLock,
                      ...access,
                    }
                  : x
              ),
            });
            onNotify(`S3 Bucket "s3://${cleanName}" & Berechtigungen gespeichert.`);
          }}
        />
      );
    }

    if (editTarget.kind === 'webdav') {
      const sh = wd.shares.find((x) => x.id === editTarget.id);
      if (!sh) return null;
      return (
        <ProtocolPermissionsModal
          isOpen
          onClose={() => setEditTarget(null)}
          protocolLabel="WebDAV/S"
          itemName={sh.name}
          targetPath={draftPath || sh.localPath}
          initialAccess={{
            validUsers: sh.validUsers || [],
            validGroups: sh.validGroups || [],
            adLdapGroups: sh.adLdapGroups || [],
            readList: sh.readList || [],
          }}
          connectionMode={connectionMode}
          adminToken={adminToken}
          availableUsers={availableUsers}
          adDomain={adDomain}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
          renderPropertiesForm={() => (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Freigabe-Name</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">URL-Pfad</label>
                <input
                  type="text"
                  value={draftUrlPath}
                  onChange={(e) => setDraftUrlPath(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Lokaler Pfad</label>
                <input
                  type="text"
                  value={draftPath}
                  onChange={(e) => setDraftPath(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftReadonly} onChange={(e) => setDraftReadonly(e.target.checked)} className="accent-[#0067C0]" />
                  Nur Lesen
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftEnabled} onChange={(e) => setDraftEnabled(e.target.checked)} className="accent-[#0067C0]" />
                  Aktiviert
                </label>
              </div>
            </div>
          )}
          onSaveShareAccess={(access: ShareAccessLists) => {
            onUpdateWebDav({
              ...wd,
              shares: wd.shares.map((x) =>
                x.id === sh.id
                  ? {
                      ...x,
                      name: draftName.trim() || x.name,
                      urlPath: draftUrlPath.trim() || x.urlPath,
                      localPath: draftPath.trim() || x.localPath,
                      readonly: draftReadonly,
                      enabled: draftEnabled,
                      ...access,
                    }
                  : x
              ),
            });
            onNotify(`WebDAV Share "${draftName.trim() || sh.name}" & Berechtigungen gespeichert.`);
          }}
        />
      );
    }

    if (editTarget.kind === 'timemachine') {
      const t = tm.targets.find((x) => x.id === editTarget.id);
      if (!t) return null;
      return (
        <ProtocolPermissionsModal
          isOpen
          onClose={() => setEditTarget(null)}
          protocolLabel="Apple Time Machine"
          itemName={t.shareName}
          targetPath={draftPath || t.path}
          initialAccess={{
            validUsers: t.validUsers || [],
            validGroups: t.validGroups || [],
            adLdapGroups: t.adLdapGroups || [],
            readList: t.readList || [],
          }}
          connectionMode={connectionMode}
          adminToken={adminToken}
          availableUsers={availableUsers}
          adDomain={adDomain}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
          renderPropertiesForm={() => (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Freigabename</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Zielpfad</label>
                <input
                  type="text"
                  value={draftPath}
                  onChange={(e) => setDraftPath(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Quota (GB)</label>
                <input
                  type="number"
                  min={50}
                  value={draftQuotaGb}
                  onChange={(e) => setDraftQuotaGb(Number(e.target.value) || 500)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
            </div>
          )}
          onSaveShareAccess={(access: ShareAccessLists) => {
            onUpdateTimeMachine({
              ...tm,
              targets: tm.targets.map((x) =>
                x.id === t.id
                  ? {
                      ...x,
                      shareName: draftName.trim() || x.shareName,
                      path: draftPath.trim() || x.path,
                      quotaGb: Math.max(50, draftQuotaGb),
                      enabled: draftEnabled,
                      ...access,
                    }
                  : x
              ),
            });
            onNotify(`Time Machine Ziel "${draftName.trim() || t.shareName}" & Berechtigungen gespeichert.`);
          }}
        />
      );
    }

    if (editTarget.kind === 'afp') {
      const v = afp.volumes.find((x) => x.id === editTarget.id);
      if (!v) return null;
      return (
        <ProtocolPermissionsModal
          isOpen
          onClose={() => setEditTarget(null)}
          protocolLabel="AFP / macOS"
          itemName={v.name}
          targetPath={draftPath || v.path}
          initialAccess={{
            validUsers: v.validUsers || [],
            validGroups: v.validGroups || [],
            adLdapGroups: v.adLdapGroups || [],
            readList: v.readList || [],
          }}
          connectionMode={connectionMode}
          adminToken={adminToken}
          availableUsers={availableUsers}
          adDomain={adDomain}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
          renderPropertiesForm={() => (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Volume-Name</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Volume-Pfad</label>
                <input
                  type="text"
                  value={draftPath}
                  onChange={(e) => setDraftPath(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftTmCompat} onChange={(e) => setDraftTmCompat(e.target.checked)} className="accent-[#0067C0]" />
                  Time Machine Kompatibel
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftReadonly} onChange={(e) => setDraftReadonly(e.target.checked)} className="accent-[#0067C0]" />
                  Nur Lesen
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftEnabled} onChange={(e) => setDraftEnabled(e.target.checked)} className="accent-[#0067C0]" />
                  Aktiviert
                </label>
              </div>
            </div>
          )}
          onSaveShareAccess={(access: ShareAccessLists) => {
            onUpdateAfp({
              ...afp,
              volumes: afp.volumes.map((x) =>
                x.id === v.id
                  ? {
                      ...x,
                      name: draftName.trim() || x.name,
                      path: draftPath.trim() || x.path,
                      timeMachineCompat: draftTmCompat,
                      readonly: draftReadonly,
                      enabled: draftEnabled,
                      ...access,
                    }
                  : x
              ),
            });
            onNotify(`AFP Volume "${draftName.trim() || v.name}" & Berechtigungen gespeichert.`);
          }}
        />
      );
    }

    const d = dlna.mediaDirs.find((x) => x.id === editTarget.id);
    if (!d) return null;
    return (
      <ProtocolPermissionsModal
        isOpen
        onClose={() => setEditTarget(null)}
        protocolLabel="DLNA / UPnP"
        itemName={d.path}
        targetPath={draftPath || d.path}
        initialAccess={{
          validUsers: d.validUsers || [],
          validGroups: d.validGroups || [],
          adLdapGroups: d.adLdapGroups || [],
          readList: d.readList || [],
        }}
        connectionMode={connectionMode}
        adminToken={adminToken}
        availableUsers={availableUsers}
        adDomain={adDomain}
        onRequireAuth={() => onRequireAuth?.()}
        onNotify={onNotify}
        renderPropertiesForm={() => (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-500 mb-1">Medienverzeichnis</label>
              <input
                type="text"
                value={draftPath}
                onChange={(e) => setDraftPath(e.target.value)}
                className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Medientyp</label>
              <select
                value={draftMediaType}
                onChange={(e) => setDraftMediaType(e.target.value as DlnaConfig['mediaDirs'][number]['mediaType'])}
                className="w-full px-2.5 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
              >
                <option value="A,V,P (Alle)">A,V,P (Alle)</option>
                <option value="V (Video)">V (Video)</option>
                <option value="A (Audio)">A (Audio)</option>
                <option value="P (Fotos)">P (Fotos)</option>
              </select>
            </div>
          </div>
        )}
        onSaveShareAccess={(access: ShareAccessLists) => {
          onUpdateDlna({
            ...dlna,
            mediaDirs: dlna.mediaDirs.map((x) =>
              x.id === d.id
                ? {
                    ...x,
                    path: draftPath.trim() || x.path,
                    mediaType: draftMediaType,
                    enabled: draftEnabled,
                    ...access,
                  }
                : x
            ),
          });
          onNotify(`DLNA Medienordner "${draftPath.trim() || d.path}" & Berechtigungen gespeichert.`);
        }}
      />
    );
  };

  const studioBanner = (
    <div className="mb-5">
      <DualViewStudioBanner
        title={
          mode === 's3-webdav'
            ? 'Extra-Protokolle Studio: S3 Object Storage & WebDAV'
            : 'Extra-Protokolle Studio: Time Machine, AFP & DLNA'
        }
        subtitle={
          mode === 's3-webdav'
            ? 'S3-Buckets (WORM/Object Lock), WebDAV-HTTPS-Freigaben und direkte Rechtezuweisung.'
            : 'Apple Time Machine (Avahi + vfs_fruit), Netatalk AFP und MiniDLNA Medienstreaming.'
        }
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-extra-protocols-${mode}.txt`}
        buildReportText={() =>
          [
            `ArctisOS Extra-Protokolle Bericht (${mode})`,
            `S3 (${s3.engine}): ${s3.enabled ? 'Aktiv' : 'Aus'} · Buckets: ${s3.buckets.length}`,
            `WebDAV: ${wd.enabled ? 'Aktiv' : 'Aus'} · Freigaben: ${wd.shares.length}`,
            `Time Machine: ${tm.enabled ? 'Aktiv' : 'Aus'} · AFP: ${afp.enabled ? 'Aktiv' : 'Aus'} · DLNA: ${dlna.enabled ? 'Aktiv' : 'Aus'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'S3 Object Storage',
            value: s3.enabled ? `${s3.buckets.length} Buckets` : 'Aus',
            sublabel: `${s3.engine} · Port ${s3.apiPort}`,
            tone: s3.enabled ? 'ok' : 'default',
          },
          {
            label: 'WebDAV (HTTPS)',
            value: wd.enabled ? `${wd.shares.length} Ziele` : 'Aus',
            sublabel: `Port ${wd.port}`,
            tone: wd.enabled ? 'ok' : 'default',
          },
          {
            label: 'Time Machine / AFP',
            value: tm.enabled ? 'TM Aktiv' : 'TM Aus',
            sublabel: `AFP ${afp.enabled ? 'aktiv' : 'aus'} · ${tm.targets.length} Ziel(e)`,
          },
          {
            label: 'DLNA Medienserver',
            value: dlna.enabled ? 'Aktiv' : 'Aus',
            sublabel: `${dlna.mediaDirs.length} Medienordner`,
          },
        ]}
        templates={
          mode === 's3-webdav'
            ? [
                {
                  id: 'proto-toggle-s3',
                  title: s3.enabled ? 'S3-Dienst pausieren' : 'S3 Object Storage aktivieren',
                  description: `Schaltet die ${s3.engine}-API auf Port ${s3.apiPort} um.`,
                  actionLabel: s3.enabled ? 'Pausieren' : 'Aktivieren',
                  onApply: () => {
                    onUpdateS3({ ...s3, enabled: !s3.enabled });
                    onNotify(`S3 Object Storage (${s3.engine}) ${!s3.enabled ? 'aktiviert' : 'deaktiviert'}.`);
                  },
                },
                {
                  id: 'proto-toggle-webdav',
                  title: wd.enabled ? 'WebDAV pausieren' : 'WebDAV HTTPS aktivieren',
                  description: `Aktiviert verschlüsselten WebDAV-Dateizugriff über Port ${wd.port}.`,
                  actionLabel: wd.enabled ? 'Pausieren' : 'Aktivieren',
                  onApply: () => {
                    onUpdateWebDav({ ...wd, enabled: !wd.enabled });
                    onNotify(`WebDAV-Dienst ${!wd.enabled ? 'aktiviert' : 'deaktiviert'}.`);
                  },
                },
                {
                  id: 'proto-prepare-bucket',
                  title: 'Backup-Bucket-Vorlage laden',
                  description: 'Füllt das Bucket-Formular mit „offsite-restic“ vor.',
                  actionLabel: 'Vorlage füllen',
                  onApply: () => {
                    setNewBucket('offsite-restic');
                    onNotify('Bucket-Vorlage „offsite-restic“ eingetragen.');
                  },
                },
              ]
            : [
                {
                  id: 'proto-toggle-tm',
                  title: tm.enabled ? 'Time Machine pausieren' : 'Apple Time Machine aktivieren',
                  description: 'Konfiguriert Avahi mDNS-Ankündigung und Samba vfs_fruit.',
                  actionLabel: tm.enabled ? 'Pausieren' : 'Aktivieren',
                  onApply: () => {
                    onUpdateTimeMachine({ ...tm, enabled: !tm.enabled });
                    onNotify(`Apple Time Machine ${!tm.enabled ? 'aktiviert' : 'deaktiviert'}.`);
                  },
                },
                {
                  id: 'proto-toggle-dlna',
                  title: dlna.enabled ? 'DLNA pausieren' : 'DLNA Medienserver aktivieren',
                  description: 'Gibt freigegebene Medienordner für Smart-TVs und Audio-Player frei.',
                  actionLabel: dlna.enabled ? 'Pausieren' : 'Aktivieren',
                  onApply: () => {
                    onUpdateDlna({ ...dlna, enabled: !dlna.enabled });
                    onNotify(`DLNA Medienserver ${!dlna.enabled ? 'aktiviert' : 'deaktiviert'}.`);
                  },
                },
                {
                  id: 'proto-toggle-afp',
                  title: afp.enabled ? 'Legacy AFP deaktivieren' : 'Netatalk AFP aktivieren',
                  description: 'Für klassische macOS-Clients (für moderne Macs wird SMB3 empfohlen).',
                  actionLabel: afp.enabled ? 'Deaktivieren' : 'Aktivieren',
                  onApply: () => {
                    onUpdateAfp({ ...afp, enabled: !afp.enabled });
                    onNotify(`Netatalk AFP ${!afp.enabled ? 'aktiviert' : 'deaktiviert'}.`);
                  },
                },
              ]
        }
        expertChecks={[
          {
            id: 'proto-ports-check',
            title: 'Lauschende Protokoll-Ports prüfen (S3/WebDAV/AFP/DLNA)',
            description: 'Verifiziert offene TCP/UDP-Sockets aller aktivierten Zusatzprotokolle.',
            command: `ss -tulnp | grep -E ':(${s3.apiPort}|${wd.port}|548|8200)\\b'`,
          },
          {
            id: 'proto-avahi-check',
            title: 'Avahi mDNS Time-Machine-Ankündigung testen',
            description: 'Prüft, ob _adisk._tcp und _smb._tcp sauber im LAN annonciert werden.',
            command: 'avahi-browse -rt _adisk._tcp',
          },
          {
            id: 'proto-minidlna-rescan',
            title: 'MiniDLNA Medienindex neu einlesen',
            description: 'Erzwingt einen sauberen Neuaufbau der DLNA-Datenbank.',
            command: 'sudo systemctl reload-or-restart minidlna',
          },
        ]}
      />
    </div>
  );

  if (mode === 's3-webdav') {
    return (
      <>
        {studioBanner}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* S3 Object Storage (RustFS / Garage) */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    S3 Object Storage ({s3.engine})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    S3-kompatible API auf Port {s3.apiPort} · Konsole :{s3.consolePort} · Object Lock (WORM)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateS3({ ...s3, enabled: !s3.enabled })}
                className={`px-3 py-1 text-xs font-semibold rounded-lg border ${
                  s3.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {s3.enabled ? 'Aktiv' : 'Gestoppt'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">S3 Engine</label>
                <select
                  value={s3.engine}
                  onChange={(e) => onUpdateS3({ ...s3, engine: e.target.value as S3ObjectStorageConfig['engine'] })}
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="RustFS">RustFS (S3 Apache-2.0 · Rust)</option>
                  <option value="Garage S3">Garage S3 (Geo-Distributed)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Region</label>
                <input
                  type="text"
                  value={s3.region}
                  onChange={(e) => onUpdateS3({ ...s3, region: e.target.value })}
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={s3.pqcTlsHybrid}
                onChange={(e) => onUpdateS3({ ...s3, pqcTlsHybrid: e.target.checked })}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>TLS 1.3 + Post-Quantum Hybrid KEX (X25519MLKEM768)</span>
            </label>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
              {s3.buckets.length === 0 ? (
                <div className="px-3.5 py-4 text-xs text-slate-500">Noch keine S3-Buckets angelegt.</div>
              ) : (
                s3.buckets.map((b) => (
                  <div key={b.id} className="px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        s3://{b.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {b.path} · {b.policy} · {b.versioning ? 'Versionierung' : 'Standard'}
                        {b.objectLock ? ' · WORM' : ''}
                      </div>
                      {renderAccessSummary(b)}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400 mr-1">
                        {b.usedGb} GB
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditModal({ kind: 's3', id: b.id })}
                        title="Bearbeiten & Freigabe-/Dateirechte"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                      >
                        <Shield className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                        Rechte
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateS3({ ...s3, buckets: s3.buckets.filter((x) => x.id !== b.id) });
                          onNotify(`S3 Bucket "s3://${b.name}" entfernt.`);
                        }}
                        title="Bucket löschen"
                        className="p-1 text-slate-400 hover:text-rose-500 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newBucket.trim()) return;
                const clean = newBucket.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
                const base = (newBucketPath.trim() || `${defaultPoolBase}/s3`).replace(/\/+$/, '');
                onUpdateS3({
                  ...s3,
                  buckets: [
                    ...s3.buckets,
                    {
                      id: `bkt-${Date.now()}`,
                      name: clean,
                      path: `${base}/${clean}`,
                      policy: 'private',
                      versioning: true,
                      objectLock: true,
                      usedGb: 0,
                    },
                  ],
                });
                setNewBucket('');
                onNotify(`S3 Bucket "s3://${clean}" mit Object Lock angelegt.`);
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
            >
              <input
                type="text"
                value={newBucket}
                onChange={(e) => setNewBucket(e.target.value)}
                placeholder="neuer-s3-bucket"
                className="sm:col-span-5 px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <input
                type="text"
                value={newBucketPath}
                onChange={(e) => setNewBucketPath(e.target.value)}
                placeholder={`${defaultPoolBase}/s3`}
                className="sm:col-span-5 px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Bucket
              </button>
            </form>
          </section>

          {/* WebDAV / WebDAVS (rclone-webdav) */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    WebDAV / WebDAVS (rclone-webdav)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Port {wd.port} · Auth: {wd.authMode} · HTTPS {wd.tlsEnabled ? 'erzwungen' : 'aus'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateWebDav({ ...wd, enabled: !wd.enabled })}
                className={`px-3 py-1 text-xs font-semibold rounded-lg border ${
                  wd.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {wd.enabled ? 'Aktiv' : 'Gestoppt'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">HTTPS Port</label>
                <input
                  type="number"
                  value={wd.port}
                  onChange={(e) => onUpdateWebDav({ ...wd, port: Number(e.target.value) || 8443 })}
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Authentifizierung</label>
                <select
                  value={wd.authMode}
                  onChange={(e) => onUpdateWebDav({ ...wd, authMode: e.target.value as WebDavConfig['authMode'] })}
                  className="w-full px-3 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="PAM / AD">Linux PAM / Active Directory</option>
                  <option value="htpasswd">htpasswd (Isoliert)</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
              {wd.shares.length === 0 ? (
                <div className="px-3.5 py-4 text-xs text-slate-500">Noch keine WebDAV-Freigaben angelegt.</div>
              ) : (
                wd.shares.map((sh) => (
                  <div key={sh.id} className="px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {sh.name}{' '}
                        <span className="font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">
                          {sh.urlPath}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {sh.localPath} · {sh.readonly ? 'Nur Lesen' : 'Lesen & Schreiben'}
                      </div>
                      {renderAccessSummary(sh)}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal({ kind: 'webdav', id: sh.id })}
                        title="Bearbeiten & Freigabe-/Dateirechte"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                      >
                        <Shield className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                        Rechte
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateWebDav({
                            ...wd,
                            shares: wd.shares.map((x) => (x.id === sh.id ? { ...x, enabled: !x.enabled } : x)),
                          })
                        }
                        className={`text-xs font-semibold px-1.5 ${sh.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                      >
                        {sh.enabled ? 'Aktiv' : 'Aus'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateWebDav({ ...wd, shares: wd.shares.filter((x) => x.id !== sh.id) });
                          onNotify(`WebDAV Share "${sh.name}" gelöscht.`);
                        }}
                        title="Freigabe löschen"
                        className="p-1 text-slate-400 hover:text-rose-500 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newDavName.trim()) return;
                const slug = newDavName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
                onUpdateWebDav({
                  ...wd,
                  shares: [
                    ...wd.shares,
                    {
                      id: `dav-${Date.now()}`,
                      name: newDavName.trim(),
                      urlPath: `/${slug}`,
                      localPath: newDavPath.trim() || `${defaultPoolBase}/${slug}`,
                      readonly: false,
                      enabled: true,
                    },
                  ],
                });
                setNewDavName('');
                onNotify(`WebDAV Share "/${slug}" hinzugefügt.`);
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
            >
              <input
                type="text"
                value={newDavName}
                onChange={(e) => setNewDavName(e.target.value)}
                placeholder="Name (z. B. Dokumente)"
                className="sm:col-span-4 px-3 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <input
                type="text"
                value={newDavPath}
                onChange={(e) => setNewDavPath(e.target.value)}
                placeholder={`${defaultPoolBase}/webdav`}
                className="sm:col-span-6 px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Share
              </button>
            </form>
          </section>
        </div>

        <div className="mt-6">
          <RustfsObjectBrowserPanel
            s3={s3}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onUpdateS3={onUpdateS3}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>

        {renderModal()}
      </>
    );
  }

  return (
    <>
      {studioBanner}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Apple Time Machine (Avahi + vfs_fruit) */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Apple Time Machine</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Avahi mDNS + Samba vfs_fruit</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateTimeMachine({ ...tm, enabled: !tm.enabled })}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${
                tm.enabled
                  ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {tm.enabled ? 'Aktiv' : 'Aus'}
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Bonjour / mDNS Name</label>
              <input
                type="text"
                value={tm.bonjourName}
                onChange={(e) => onUpdateTimeMachine({ ...tm, bonjourName: e.target.value })}
                className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
              {tm.targets.length === 0 ? (
                <div className="p-3 text-slate-500">Noch keine Time Machine Ziele definiert.</div>
              ) : (
                tm.targets.map((t) => (
                  <div key={t.id} className="p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {t.shareName}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF] mr-1">
                          {t.quotaGb} GB
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditModal({ kind: 'timemachine', id: t.id })}
                          title="Bearbeiten & Rechte"
                          className="p-1 text-slate-500 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] rounded"
                        >
                          <Shield className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateTimeMachine({ ...tm, targets: tm.targets.filter((x) => x.id !== t.id) });
                            onNotify(`Time Machine Ziel "${t.shareName}" gelöscht.`);
                          }}
                          title="Ziel löschen"
                          className="p-1 text-slate-400 hover:text-rose-500 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">{t.path}</div>
                    {renderAccessSummary(t)}
                  </div>
                ))
              )}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTmName.trim()) return;
              const clean = newTmName.trim().replace(/[^a-zA-Z0-9._-]/g, '-');
              onUpdateTimeMachine({
                ...tm,
                targets: [
                  ...tm.targets,
                  {
                    id: `tm-${Date.now()}`,
                    shareName: clean,
                    path: newTmPath.trim() || `${defaultPoolBase}/timemachine/${clean}`,
                    quotaGb: Math.max(50, newTmQuota),
                    activeMacs: 0,
                    enabled: true,
                  },
                ],
              });
              setNewTmName('');
              onNotify(`Time Machine Ziel "${clean}" hinzugefügt.`);
            }}
            className="space-y-2 text-xs pt-1"
          >
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={newTmName}
                onChange={(e) => setNewTmName(e.target.value)}
                placeholder="Name (z. B. MacBook-TM)"
                className="col-span-2 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <input
                type="number"
                min={50}
                value={newTmQuota}
                onChange={(e) => setNewTmQuota(Number(e.target.value) || 500)}
                placeholder="GB"
                className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTmPath}
                onChange={(e) => setNewTmPath(e.target.value)}
                placeholder={`${defaultPoolBase}/timemachine`}
                className="flex-1 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Ziel
              </button>
            </div>
          </form>
        </section>

        {/* AFP (Netatalk / Samba macOS vfs_fruit) */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">AFP / macOS Volumes</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{afp.netatalkVersion}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateAfp({ ...afp, enabled: !afp.enabled })}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${
                afp.enabled
                  ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {afp.enabled ? 'Aktiv' : 'Aus'}
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg text-xs">
            {afp.volumes.length === 0 ? (
              <div className="p-3 text-slate-500">Noch keine AFP-Volumes definiert.</div>
            ) : (
              afp.volumes.map((v) => (
                <div key={v.id} className="p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{v.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal({ kind: 'afp', id: v.id })}
                        title="Bearbeiten & Rechte"
                        className="p-1 text-slate-500 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] rounded"
                      >
                        <Shield className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateAfp({ ...afp, volumes: afp.volumes.filter((x) => x.id !== v.id) });
                          onNotify(`AFP Volume "${v.name}" gelöscht.`);
                        }}
                        title="Volume löschen"
                        className="p-1 text-slate-400 hover:text-rose-500 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 truncate">
                    {v.path} · {v.readonly ? 'RO' : 'RW'}
                    {v.timeMachineCompat ? ' · TM-Compat' : ''}
                  </div>
                  {renderAccessSummary(v)}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newAfpName.trim()) return;
              const clean = newAfpName.trim();
              onUpdateAfp({
                ...afp,
                volumes: [
                  ...afp.volumes,
                  {
                    id: `afp-${Date.now()}`,
                    name: clean,
                    path: newAfpPath.trim() || `${defaultPoolBase}/afp/${clean.toLowerCase().replace(/[^a-z0-9-]/g, '-')}`,
                    timeMachineCompat: true,
                    readonly: false,
                    enabled: true,
                  },
                ],
              });
              setNewAfpName('');
              onNotify(`AFP Volume "${clean}" angelegt.`);
            }}
            className="space-y-2 text-xs pt-1"
          >
            <input
              type="text"
              value={newAfpName}
              onChange={(e) => setNewAfpName(e.target.value)}
              placeholder="Volume-Name (z. B. Studio-Archiv)"
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={newAfpPath}
                onChange={(e) => setNewAfpPath(e.target.value)}
                placeholder={`${defaultPoolBase}/afp`}
                className="flex-1 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Volume
              </button>
            </div>
          </form>
        </section>

        {/* DLNA / UPnP Medienserver (MiniDLNA) */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
            <div className="flex items-center gap-2">
              <Tv className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">DLNA / UPnP Medienserver</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  MiniDLNA · Port {dlna.port} · {dlna.inotify ? 'inotify aktiv' : 'Manuell'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateDlna({ ...dlna, enabled: !dlna.enabled })}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${
                dlna.enabled
                  ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {dlna.enabled ? 'Aktiv' : 'Aus'}
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg text-xs">
            {dlna.mediaDirs.length === 0 ? (
              <div className="p-3 text-slate-500">Noch keine Medienordner hinzugefügt.</div>
            ) : (
              dlna.mediaDirs.map((d) => (
                <div key={d.id} className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate">
                      {d.path}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] mr-1">
                        {d.mediaType.split(' ')[0]}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditModal({ kind: 'dlna', id: d.id })}
                        title="Bearbeiten & Rechte"
                        className="p-1 text-slate-500 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] rounded"
                      >
                        <Shield className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateDlna({ ...dlna, mediaDirs: dlna.mediaDirs.filter((x) => x.id !== d.id) });
                          onNotify(`DLNA Ordner "${d.path}" entfernt.`);
                        }}
                        title="Ordner löschen"
                        className="p-1 text-slate-400 hover:text-rose-500 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {renderAccessSummary(d)}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newDlnaPath.trim()) return;
              onUpdateDlna({
                ...dlna,
                mediaDirs: [
                  ...dlna.mediaDirs,
                  { id: `dlna-${Date.now()}`, path: newDlnaPath.trim(), mediaType: 'A,V,P (Alle)', enabled: true },
                ],
              });
              setNewDlnaPath('');
              onNotify('DLNA Medienverzeichnis hinzugefügt.');
            }}
            className="flex items-center gap-2 text-xs"
          >
            <input
              type="text"
              value={newDlnaPath}
              onChange={(e) => setNewDlnaPath(e.target.value)}
              placeholder={`${defaultPoolBase}/media`}
              className="flex-1 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Ordner
            </button>
          </form>
        </section>
      </div>
      {renderModal()}
    </>
  );
};
