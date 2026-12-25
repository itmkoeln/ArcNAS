import React, { useEffect, useState } from 'react';
import {
  Plus,
  Shield,
  Lock,
  Network,
  FolderOpen,
  FolderLock,
  SlidersHorizontal,
  ChevronDown,
  X,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Save,
  UserPlus,
  AlertTriangle,
  CheckCircle2,
  Play,
  Power,
  Wrench,
  CalendarDays,
  ShieldAlert,
  Printer,
  Server,
} from 'lucide-react';
import {
  AfpConfig,
  DlnaConfig,
  NasState,
  NfsExport,
  NfsGlobalConfig,
  S3ObjectStorageConfig,
  SftpsConfig,
  ShareAclEntry,
  SmbMultichannelConfig,
  SmbShare,
  TimeMachineConfig,
  WebDavConfig,
} from '../../types/nas';
import {
  generateNfsExportsConf,
  generateSftpsConf,
  generateSmbConf,
} from '../../utils/archConfigGenerators';
import { ExtraProtocolsPanel } from './ExtraProtocolsPanel';
import { LiveExtraProtocolsPanel } from './LiveExtraProtocolsPanel';
import { LiveFileSessionsPanel } from './LiveFileSessionsPanel';
import { LiveShareSessionsMonitorPanel } from './LiveShareSessionsMonitorPanel';
import { ShareAclDebuggerPanel } from './ShareAclDebuggerPanel';
import { FilePermissionsEditor } from './FilePermissionsEditor';
import { ProtocolPermissionsModal, ShareAccessLists } from './ProtocolPermissionsModal';
import { CalDavServerPanel } from './CalDavServerPanel';
import { FileShieldPanel } from './FileShieldPanel';
import { PrintScanHubPanel } from './PrintScanHubPanel';
import {
  PrincipalKind,
  SynologyPermissionMatrix,
  deriveShareListsFromAclRules,
  seedAclRulesFromLegacyLists,
} from './SynologyPermissionMatrix';
import {
  executeHostAction,
  fetchFilePermissions,
  LiveConnectionMode,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, DsmWizardStep, WizardSummaryGrid } from '../DsmQnapWizard';

const SMB_WIZARD_STEPS: DsmWizardStep[] = [
  { id: 'basics', title: 'Ordner & Speicherpfad', subtitle: 'Freigabename, Pfad und Beschreibung festlegen' },
  { id: 'security', title: 'Sicherheit & Optionen', subtitle: 'SMB3-Verschlüsselung, Zugriff & Papierkorb' },
  { id: 'summary', title: 'Zusammenfassung', subtitle: 'Freigabe prüfen und im Netzwerk veröffentlichen' },
];

const NFS_WIZARD_STEPS: DsmWizardStep[] = [
  { id: 'export', title: 'Pfad & Profil', subtitle: 'Export-Verzeichnis und Hypervisor-/Client-Profil' },
  { id: 'network', title: 'Clients & Squash', subtitle: 'Subnetz (CIDR), Root-Squash & Kerberos' },
  { id: 'summary', title: 'Zusammenfassung', subtitle: 'NFSv4-Export prüfen und speichern' },
];

interface SharesViewProps {
  state: NasState;
  onUpdateSmbMultichannel: (cfg: SmbMultichannelConfig) => void;
  onToggleSmbShare: (id: string) => void;
  onAddSmbShare: (share: SmbShare) => void;
  onUpdateSmbShare?: (share: SmbShare) => void;
  onDeleteSmbShare?: (id: string) => void;
  onUpdateNfsGlobal: (cfg: NfsGlobalConfig) => void;
  onToggleNfsExport: (id: string) => void;
  onAddNfsExport: (exp: NfsExport) => void;
  onUpdateNfsExport?: (originalPath: string, exp: NfsExport) => void;
  onDeleteNfsExport?: (id: string) => void;
  onUpdateSftps: (cfg: SftpsConfig) => void;
  onManageSftpAccount?: (
    op: 'add' | 'remove' | 'toggle' | 'update',
    payload: {
      username: string;
      jailPath?: string;
      readonly?: boolean;
      password?: string;
      active?: boolean;
      validUsers?: string[];
      validGroups?: string[];
      adLdapGroups?: string[];
      readList?: string[];
      invalidUsers?: string[];
      aclRules?: ShareAclEntry[];
      applyAclRecursive?: boolean;
    }
  ) => void;
  onUpdateS3: (cfg: S3ObjectStorageConfig) => void;
  onUpdateWebDav: (cfg: WebDavConfig) => void;
  onUpdateTimeMachine: (cfg: TimeMachineConfig) => void;
  onUpdateAfp: (cfg: AfpConfig) => void;
  onUpdateDlna: (cfg: DlnaConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialSubTab?: string | null;
}

type SharesTabId = 'smb' | 'nfs' | 'live-sessions' | 'acl-debugger' | 'sftps' | 's3-webdav' | 'apple-media' | 'caldav' | 'file-shield' | 'print-scan' | 'configs';
const VALID_SHARES_TABS = new Set<string>(['smb', 'nfs', 'live-sessions', 'acl-debugger', 'sftps', 's3-webdav', 'apple-media', 'caldav', 'file-shield', 'print-scan', 'configs']);

function parseCsvList(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const SharesView: React.FC<SharesViewProps> = ({
  state,
  onUpdateSmbMultichannel,
  onToggleSmbShare,
  onAddSmbShare,
  onUpdateSmbShare,
  onDeleteSmbShare,
  onUpdateNfsGlobal,
  onToggleNfsExport,
  onAddNfsExport,
  onUpdateNfsExport,
  onDeleteNfsExport,
  onUpdateSftps,
  onManageSftpAccount,
  onUpdateS3,
  onUpdateWebDav,
  onUpdateTimeMachine,
  onUpdateAfp,
  onUpdateDlna,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialSubTab = null,
}) => {
  const defaultPoolBase =
    state.pools.find((p) => p.mountpoint && p.mountpoint !== '/')?.mountpoint || '/srv/daten';
  const adDomain =
    state.directoryServices?.adKerberos?.workgroup ||
    state.directoryServices?.adKerberos?.domain ||
    state.directoryServices?.adKerberos?.realm ||
    '';
  const [tab, setTab] = useState<SharesTabId>(() =>
    initialSubTab && VALID_SHARES_TABS.has(initialSubTab) ? (initialSubTab as SharesTabId) : 'smb'
  );

  useEffect(() => {
    if (initialSubTab && VALID_SHARES_TABS.has(initialSubTab)) {
      setTab(initialSubTab as SharesTabId);
    }
  }, [initialSubTab]);
  const [showSmbModal, setShowSmbModal] = useState(false);
  const [smbWizardStep, setSmbWizardStep] = useState(0);
  const [showNfsModal, setShowNfsModal] = useState(false);
  const [nfsWizardStep, setNfsWizardStep] = useState(0);
  const [configKind, setConfigKind] = useState<'smb' | 'nfs' | 'sftps'>('smb');
  const [copied, setCopied] = useState(false);
  const [smbActionBusy, setSmbActionBusy] = useState(false);
  const [uncCopied, setUncCopied] = useState(false);

  const primaryIp =
    state.networkInterfaces.find((n) => n.linkUp && n.ipv4 && n.ipv4 !== 'Kein IPv4')?.ipv4.split('/')[0] ||
    state.hostname.split('.')[0];
  const smbHealth = state.smbHealth;
  const smbReachable = smbHealth ? smbHealth.smbActive && smbHealth.listening445 && smbHealth.testparmOk && !smbHealth.firewallBlocking445 : true;

  const handleSmbRepairOrToggle = async (mode: 'repair' | 'stop') => {
    if (smbActionBusy) return;
    if (connectionMode === 'live-host') {
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      setSmbActionBusy(true);
      try {
        const res =
          mode === 'repair'
            ? await executeHostAction(adminToken, 'repair_smb_service', { forceCleanGlobal: false })
            : await executeHostAction(adminToken, 'control_protocol_service', { protocol: 'smb', enabled: false });
        onNotify(res.message || (mode === 'repair' ? 'Samba gestartet & Port 445 verifiziert.' : 'Samba gestoppt.'));
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Samba-Aktion fehlgeschlagen.');
      } finally {
        setSmbActionBusy(false);
      }
      return;
    }
    onNotify(mode === 'repair' ? 'Samba (smb.service) gestartet & TCP Port 445 geprüft.' : 'Samba (smb.service) gestoppt.');
  };

  // NFS Export Edit & Permissions Modal
  const [editingNfs, setEditingNfs] = useState<NfsExport | null>(null);
  const [editNfsPath, setEditNfsPath] = useState('');
  const [editNfsClients, setEditNfsClients] = useState('');
  const [editNfsComment, setEditNfsComment] = useState('');
  const [editNfsAccess, setEditNfsAccess] = useState<'rw' | 'ro'>('rw');
  const [editNfsSync, setEditNfsSync] = useState<'sync' | 'async'>('sync');
  const [editNfsSquash, setEditNfsSquash] = useState<NfsExport['squashMode']>('root_squash');
  const [editNfsKrb5, setEditNfsKrb5] = useState(false);

  // SFTP/FTPS Account Edit & Permissions Modal
  const [editingSftpAcc, setEditingSftpAcc] = useState<SftpsConfig['jailedAccounts'][number] | null>(null);
  const [editSftpPath, setEditSftpPath] = useState('');
  const [editSftpReadonly, setEditSftpReadonly] = useState(false);

  // SMB Share Permissions Modal (DSM/QTS 3-Tab: Berechtigungen · Allgemein · Dateisystem POSIX/ACL)
  const [editingShare, setEditingShare] = useState<SmbShare | null>(null);
  const [shareModalTab, setShareModalTab] = useState<'share' | 'general' | 'files'>('share');
  const [editSmbPath, setEditSmbPath] = useState('');
  const [editSmbComment, setEditSmbComment] = useState('');
  const [editValidUsers, setEditValidUsers] = useState('');
  const [editWriteList, setEditWriteList] = useState('');
  const [editReadList, setEditReadList] = useState('');
  const [editAdminUsers, setEditAdminUsers] = useState('');
  const [editInvalidUsers, setEditInvalidUsers] = useState('');
  const [editSmbAclRules, setEditSmbAclRules] = useState<ShareAclEntry[]>([]);
  const [editSmbApplyRecursive, setEditSmbApplyRecursive] = useState(true);
  const [editForceGroup, setEditForceGroup] = useState('');
  const [editCreateMask, setEditCreateMask] = useState('0664');
  const [editDirMask, setEditDirMask] = useState('0775');
  const [editReadonly, setEditReadonly] = useState(false);
  const [editGuestOk, setEditGuestOk] = useState(false);
  const [editBrowseable, setEditBrowseable] = useState(true);
  const [editEncrypt, setEditEncrypt] = useState<SmbShare['encryption']>('desired');
  const [editRecycle, setEditRecycle] = useState(true);
  const [editShadow, setEditShadow] = useState(true);
  const [editTimeMachine, setEditTimeMachine] = useState(false);
  const [smbHostUsers, setSmbHostUsers] = useState<string[]>([]);
  const [smbHostGroups, setSmbHostGroups] = useState<string[]>(['users', 'wheel', 'smbusers', 'storage', 'sftponly']);
  const [smbHostAdGroups, setSmbHostAdGroups] = useState<string[]>([]);
  const [smbCustomPrincipals, setSmbCustomPrincipals] = useState<{ users: string[]; groups: string[]; ad: string[] }>({
    users: [],
    groups: [],
    ad: [],
  });
  const [showRawSmbLists, setShowRawSmbLists] = useState(false);

  // New SMB form
  const [smbName, setSmbName] = useState('');
  const [smbPath, setSmbPath] = useState(`${defaultPoolBase}/neu`);
  const [smbComment, setSmbComment] = useState('');
  const [smbEncrypt, setSmbEncrypt] = useState<SmbShare['encryption']>('desired');
  const [smbShadow, setSmbShadow] = useState(true);
  const [smbRecycle, setSmbRecycle] = useState(true);
  const [smbValidUsers, setSmbValidUsers] = useState('');
  const [smbReadonly, setSmbReadonly] = useState(false);
  const [smbGuestOk, setSmbGuestOk] = useState(false);

  // New NFS form
  const [nfsPath, setNfsPath] = useState(`${defaultPoolBase}/nfs`);
  const [nfsClients, setNfsClients] = useState('192.168.0.0/16');
  const [nfsComment, setNfsComment] = useState('');
  const [nfsPreset, setNfsPreset] = useState<NfsExport['hypervisorPreset']>('ESXi 7/8+ Datastore');
  const [nfsSquash, setNfsSquash] = useState<NfsExport['squashMode']>('no_root_squash');
  const [nfsKrb5, setNfsKrb5] = useState(false);

  // Local draft for SFTPS / FTPS so editing doesn't lose focus on live poll
  const [sftpsDraft, setSftpsDraft] = useState<SftpsConfig>(state.sftps);
  const [sftpsDirty, setSftpsDirty] = useState(false);
  const [newSftpUser, setNewSftpUser] = useState('');
  const [newSftpPath, setNewSftpPath] = useState('/srv/sftp');
  const [newSftpPassword, setNewSftpPassword] = useState('');
  const [newSftpReadonly, setNewSftpReadonly] = useState(false);

  useEffect(() => {
    if (!sftpsDirty) {
      setSftpsDraft(state.sftps);
    }
  }, [state.sftps, sftpsDirty]);

  const openSharePermissions = (share: SmbShare, initialTab: 'share' | 'files' = 'share') => {
    setEditingShare(share);
    setShareModalTab(initialTab);
    setEditSmbPath(share.path);
    setEditSmbComment(share.comment || '');
    setEditValidUsers((share.validUsers || []).join(', '));
    setEditWriteList((share.writeList || []).join(', '));
    setEditReadList((share.readList || []).join(', '));
    setEditAdminUsers((share.adminUsers || []).join(', '));
    setEditInvalidUsers((share.invalidUsers || []).join(', '));
    setEditSmbAclRules(
      seedAclRulesFromLegacyLists({
        aclRules: share.aclRules,
        validUsers: share.validUsers,
        validGroups: share.validGroups,
        adLdapGroups: share.adLdapGroups,
        writeList: share.writeList,
        readList: share.readList,
        adminUsers: share.adminUsers,
        invalidUsers: share.invalidUsers,
        readonlyDefault: Boolean(share.readonly),
        prefixGroupWithAt: true,
      })
    );
    setEditSmbApplyRecursive(share.applyAclRecursive !== false);
    setEditForceGroup(share.forceGroup || '');
    setEditCreateMask(share.createMask || '0664');
    setEditDirMask(share.directoryMask || '0775');
    setEditReadonly(Boolean(share.readonly));
    setEditGuestOk(Boolean(share.guestOk));
    setEditBrowseable(share.browseable !== false);
    setEditEncrypt(share.encryption || 'desired');
    setEditRecycle(Boolean(share.recycleBin));
    setEditShadow(Boolean(share.shadowCopies));
    setEditTimeMachine(Boolean(share.timeMachine));
    setSmbCustomPrincipals({ users: [], groups: [], ad: [] });
    setShowRawSmbLists(false);
    if (connectionMode === 'live-host' && share.path) {
      void fetchFilePermissions(adminToken, share.path)
        .then((info) => {
          if (info.availableUsers.length) setSmbHostUsers(info.availableUsers);
          if (info.availableGroups.length) setSmbHostGroups(info.availableGroups);
          if (info.adLdapGroups.length) setSmbHostAdGroups(info.adLdapGroups);
        })
        .catch(() => {
          // Non-fatal
        });
    }
  };

  const openNfsPermissions = (exp: NfsExport) => {
    setEditingNfs(exp);
    setEditNfsPath(exp.path);
    setEditNfsClients(exp.allowedClients);
    setEditNfsComment(exp.comment || '');
    setEditNfsAccess(exp.accessMode);
    setEditNfsSync(exp.syncMode);
    setEditNfsSquash(exp.squashMode || 'root_squash');
    setEditNfsKrb5((exp.secFlavors || []).some((f) => f.startsWith('krb5')));
  };

  const openSftpPermissions = (acc: SftpsConfig['jailedAccounts'][number]) => {
    setEditingSftpAcc(acc);
    setEditSftpPath(acc.jailPath);
    setEditSftpReadonly(acc.readonly);
  };

  const handleSaveSharePermissions = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShare) return;
    const updated: SmbShare = {
      ...editingShare,
      path: editSmbPath.trim() || editingShare.path,
      comment: editSmbComment.trim() || editingShare.comment,
      validUsers: parseCsvList(editValidUsers),
      writeList: parseCsvList(editWriteList),
      readList: parseCsvList(editReadList),
      adminUsers: parseCsvList(editAdminUsers),
      invalidUsers: parseCsvList(editInvalidUsers),
      aclRules: editSmbAclRules,
      applyAclRecursive: editSmbApplyRecursive,
      forceGroup: editForceGroup.trim() || undefined,
      createMask: editCreateMask.trim() || '0664',
      directoryMask: editDirMask.trim() || '0775',
      readonly: editReadonly,
      guestOk: editGuestOk,
      browseable: editBrowseable,
      encryption: editEncrypt,
      recycleBin: editRecycle,
      shadowCopies: editShadow,
      timeMachine: editTimeMachine,
    };
    onUpdateSmbShare?.(updated);
    setEditingShare(updated);
  };

  const mc = state.smbMultichannel;
  const activeMcGbps = mc.interfaces
    .filter((i) => i.enabled)
    .reduce((sum, i) => sum + i.speedGbps, 0);

  const activeConfigText =
    configKind === 'smb'
      ? generateSmbConf(state)
      : configKind === 'nfs'
      ? generateNfsExportsConf(state)
      : generateSftpsConf(state);

  const handleCreateSmb = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!smbName.trim()) return;
    onAddSmbShare({
      id: `smb-${Date.now()}`,
      name: smbName.trim(),
      path: smbPath.trim(),
      comment: smbComment.trim() || 'SMB3 Freigabe',
      enabled: true,
      readonly: smbReadonly,
      browseable: true,
      guestOk: smbGuestOk,
      encryption: smbEncrypt,
      recycleBin: smbRecycle,
      shadowCopies: smbShadow,
      timeMachine: false,
      multichannelOverride: true,
      validUsers: parseCsvList(smbValidUsers),
      createMask: '0664',
      directoryMask: '0775',
      activeClients: 0,
    });
    setSmbName('');
    setSmbComment('');
    setSmbValidUsers('');
    setSmbReadonly(false);
    setSmbGuestOk(false);
    setShowSmbModal(false);
  };

  const handleCreateNfs = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!nfsPath.trim()) return;
    onAddNfsExport({
      id: `nfs-${Date.now()}`,
      path: nfsPath.trim(),
      comment: nfsComment.trim() || `${nfsPreset} Export`,
      enabled: true,
      allowedClients: nfsClients.trim() || '10.10.20.0/24',
      accessMode: 'rw',
      syncMode: 'sync',
      squashMode: nfsSquash,
      secFlavors: nfsKrb5 ? ['krb5p', 'krb5i', 'sys'] : ['sys'],
      subtreeCheck: false,
      hypervisorPreset: nfsPreset,
      activeMounts: 0,
    });
    setNfsComment('');
    setShowNfsModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Tabs & Primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('smb')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'smb'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Samba &amp; SMB Multichannel ({state.smbShares.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('nfs')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'nfs'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            NFS Exporte ({state.nfsExports.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('live-sessions')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'live-sessions'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Live SMB/NFS &amp; Papierkorb
          </button>
          <button
            type="button"
            onClick={() => setTab('acl-debugger')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'acl-debugger'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            SMB/NFS/ACL-Debugger
          </button>
          <button
            type="button"
            onClick={() => setTab('sftps')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'sftps'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            SFTPS / FTP / FTPS
          </button>
          <button
            type="button"
            onClick={() => setTab('s3-webdav')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 's3-webdav'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            S3 &amp; WebDAV/S
          </button>
          <button
            type="button"
            onClick={() => setTab('apple-media')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'apple-media'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Time Machine, AFP &amp; DLNA
          </button>
          <button
            type="button"
            onClick={() => setTab('caldav')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'caldav'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Kalender &amp; Kontakte
          </button>
          <button
            type="button"
            onClick={() => setTab('file-shield')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'file-shield'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Datei-Wächter &amp; Papierkorb
          </button>
          <button
            type="button"
            onClick={() => setTab('print-scan')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'print-scan'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Printer className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Drucker &amp; Scanner (AirPrint)
          </button>
          {connectionMode !== 'live-host' && (
            <button
              type="button"
              onClick={() => setTab('configs')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'configs'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Konfig-Dateien
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {tab === 'nfs' ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  if (connectionMode === 'live-host') {
                    if (!adminToken) {
                      onRequireAuth?.();
                      return;
                    }
                    try {
                      const res = await executeHostAction(adminToken, 'reload_nfs_exports', {});
                      onNotify(res.message || 'NFS Export-Tabelle erfolgreich neu geladen (exportfs -ra).');
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'exportfs -ra fehlgeschlagen.');
                    }
                    return;
                  }
                  onNotify('NFS Export-Tabelle erfolgreich neu geladen (exportfs -ra).');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                exportfs -ra
              </button>
              <button
                type="button"
                onClick={() => setShowNfsModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                NFS Export anlegen
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowSmbModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Samba Share anlegen
            </button>
          )}
        </div>
      </div>

      {/* LIVE SMB/NFS CONNECTIONS, CLIENT-DISCONNECT, SMBPASSWD & .RECYCLE MANAGER */}
      {tab === 'live-sessions' && (
        <div className="space-y-6">
          <LiveShareSessionsMonitorPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
          <LiveFileSessionsPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            users={state.users}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* v2.77.0 VISUELLER SMB/NFS/POSIX-ACL RECHTE-DEBUGGER */}
      {tab === 'acl-debugger' && (
        <ShareAclDebuggerPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 1: SAMBA & SMB3 MULTICHANNEL */}
      {tab === 'smb' && (
        <div className="space-y-6">
          {/* Live Samba Service & TCP Port 445 Reachability Bar */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {smbReachable ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Samba-Server (smb.service · TCP Port 445)
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(`\\\\${primaryIp}`);
                      setUncCopied(true);
                      window.setTimeout(() => setUncCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    title="UNC-Pfad für Windows Explorer kopieren"
                  >
                    {uncCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    \\{primaryIp}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-slate-600 dark:text-slate-400">
                  <span>
                    smb.service:{' '}
                    <strong className={smbHealth ? (smbHealth.smbActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400') : 'text-emerald-600 dark:text-emerald-400'}>
                      {smbHealth ? (smbHealth.smbActive ? 'Aktiv' : 'Gestoppt') : 'Aktiv'}
                    </strong>
                  </span>
                  <span>
                    Port 445:{' '}
                    <strong className={smbHealth ? (smbHealth.listening445 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400') : 'text-emerald-600 dark:text-emerald-400'}>
                      {smbHealth ? (smbHealth.listening445 ? 'Lauscht' : 'Nicht offen') : 'Lauscht'}
                    </strong>
                  </span>
                  <span>
                    testparm:{' '}
                    <strong className={smbHealth ? (smbHealth.testparmOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400') : 'text-emerald-600 dark:text-emerald-400'}>
                      {smbHealth ? (smbHealth.testparmOk ? 'OK' : 'Fehler') : 'OK'}
                    </strong>
                  </span>
                  {smbHealth && (
                    <span>
                      smbpasswd-Konten:{' '}
                      <strong className={smbHealth.smbUsers.length > 0 ? 'text-slate-900 dark:text-slate-100' : 'text-amber-600 dark:text-amber-400'}>
                        {smbHealth.smbUsers.length}
                      </strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={smbActionBusy}
                  onClick={() => void handleSmbRepairOrToggle('repair')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50 whitespace-nowrap"
                >
                  {smbActionBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : smbReachable ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : (
                    <Wrench className="w-3.5 h-3.5" />
                  )}
                  {smbReachable ? 'SMB neu starten & prüfen' : 'SMB starten & reparieren'}
                </button>
                {(!smbHealth || smbHealth.smbActive) && (
                  <button
                    type="button"
                    disabled={smbActionBusy}
                    onClick={() => void handleSmbRepairOrToggle('stop')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Power className="w-3.5 h-3.5" />
                    Stoppen
                  </button>
                )}
              </div>
            </div>

            {smbHealth && (!smbReachable || smbHealth.smbUsers.length === 0) && (
              <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-amber-700 dark:text-amber-300">
                  {smbHealth.lastError
                    ? `Diagnose: ${smbHealth.lastError} — „SMB starten & reparieren“ bereinigt smb.conf, öffnet ggf. nftables Port 445/139 und startet smb.service.`
                    : 'Hinweis: Es ist noch kein Samba-Passwort (smbpasswd) hinterlegt. Windows 11 blockiert Gastzugriffe standardmäßig — bitte im Tab „Live-Sitzungen & smbpasswd“ ein Passwort setzen.'}
                </div>
                {smbHealth.smbUsers.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('live-sessions')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-[#0067C0]/40 dark:border-[#4CC2FF]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3 h-3" />
                    smbpasswd setzen
                  </button>
                )}
              </div>
            )}
          </section>

          {/* SMB3 Multipoint / Multichannel Control Panel */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-white/[0.09]">
              <div>
                <div className="flex items-center gap-2">
                  <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    SMB3 Multichannel (Multipoint) &amp; RSS/RDMA Bündelung
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Aggregiert mehrere Netzwerkschnittstellen ohne LACP-Switch-Zwang für bis zu{' '}
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {activeMcGbps} Gbit/s
                  </span>{' '}
                  pro Client-Verbindung.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSmbMultichannel({ ...mc, enabled: !mc.enabled })}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  mc.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {mc.enabled ? 'SMB Multichannel: Aktiv' : 'SMB Multichannel: Aus'}
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Minimales SMB Protokoll
                  </label>
                  <select
                    value={mc.minProtocol}
                    onChange={(e) =>
                      onUpdateSmbMultichannel({
                        ...mc,
                        minProtocol: e.target.value as SmbMultichannelConfig['minProtocol'],
                      })
                    }
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="SMB2_02">SMB 2.0.2+ (Empfohlen · Win10/11 &amp; macOS)</option>
                    <option value="SMB3_00">SMB 3.0.0</option>
                    <option value="SMB3_02">SMB 3.0.2</option>
                    <option value="SMB3_11">SMB 3.1.1 (AES-256-GCM / Pre-Auth)</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      Max. Kanäle/Client
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={mc.maxChannelsPerClient}
                      onChange={(e) =>
                        onUpdateSmbMultichannel({
                          ...mc,
                          maxChannelsPerClient: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      SMB Signing
                    </label>
                    <select
                      value={mc.signing}
                      onChange={(e) =>
                        onUpdateSmbMultichannel({
                          ...mc,
                          signing: e.target.value as SmbMultichannelConfig['signing'],
                        })
                      }
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      <option value="desired">auto (Win11 / Standard)</option>
                      <option value="mandatory">mandatory</option>
                      <option value="disabled">disabled</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                  Gebundene Multichannel-Schnittstellen (RSS &amp; RDMA)
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg overflow-hidden">
                  {mc.interfaces.map((iface) => (
                    <div
                      key={iface.interfaceName}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-[#060606] text-xs"
                    >
                      <div className="font-mono">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {iface.interfaceName}
                        </span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-700 dark:text-slate-300">{iface.ip}</span>
                      </div>
                      <div className="flex items-center gap-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        <span>{iface.speedGbps} GbE</span>
                        <span>RSS: {iface.rss ? 'Ja' : 'Nein'}</span>
                        <span>RDMA: {iface.rdma ? 'Ja' : 'Nein'}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSmbMultichannel({
                              ...mc,
                              interfaces: mc.interfaces.map((item) =>
                                item.interfaceName === iface.interfaceName
                                  ? { ...item, enabled: !item.enabled }
                                  : item
                              ),
                            })
                          }
                          className={`px-2.5 py-1 rounded font-sans font-semibold ${
                            iface.enabled
                              ? 'bg-[#1793D1] text-white'
                              : 'bg-slate-200 dark:bg-[#141414] text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {iface.enabled ? 'Aktiv' : 'Inaktiv'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* SMB Shares Table */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Konfigurierte Samba-Freigaben
                </h3>
              </div>
              <span className="text-xs text-slate-500 font-mono">smbd + winbindd</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                  <tr>
                    <th className="py-2.5 px-6 font-medium">Freigabe &amp; Pfad</th>
                    <th className="py-2.5 px-4 font-medium">Funktionen &amp; Sicherheit</th>
                    <th className="py-2.5 px-4 font-medium">Berechtigte</th>
                    <th className="py-2.5 px-4 font-medium text-right">Clients</th>
                    <th className="py-2.5 px-6 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {state.smbShares.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        Noch keine Samba-Freigaben in <code className="font-mono">/etc/samba/smb.conf</code> konfiguriert.
                      </td>
                    </tr>
                  ) : (
                    state.smbShares.map((share) => (
                      <tr
                        key={share.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04] transition-colors"
                      >
                        <td className="py-3 px-6">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            \\{state.hostname.split('.')[0]}\{share.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {share.path} · {share.comment}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div>
                            Verschlüsselung:{' '}
                            <span className="font-mono font-medium">{share.encryption}</span>
                            {share.readonly && ' · Nur Lesen'}
                            {share.guestOk && ' · Gast'}
                            {share.shadowCopies && ' · Shadow Copies'}
                            {share.recycleBin && ' · Papierkorb'}
                            {share.timeMachine && ' · Time Machine'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                          {share.validUsers.length > 0 ? share.validUsers.join(', ') : share.guestOk ? 'Gastzugriff' : 'Alle Samba-Konten'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                          {share.activeClients}
                        </td>
                        <td className="py-3 px-6 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openSharePermissions(share, 'share')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF]"
                              title="Freigabe- & Dateiberechtigungen bearbeiten"
                            >
                              <Shield className="w-3.5 h-3.5" />
                              Berechtigungen
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleSmbShare(share.id)}
                              className={`text-xs font-semibold px-2 py-1 rounded ${
                                share.enabled
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {share.enabled ? 'Aktiv' : 'Deaktiviert'}
                            </button>
                            {onDeleteSmbShare && (
                              <button
                                type="button"
                                onClick={() => onDeleteSmbShare(share.id)}
                                title="Freigabe entfernen"
                                className="p-1 text-slate-400 hover:text-rose-500 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: NFSv4.2 / v4.1 / v3 EXPORTS */}
      {tab === 'nfs' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-white/[0.09]">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  NFS Kernel-Server (NFSv4.2 / v4.1 / v3 · nfs-utils)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Optimiert für VMware ESXi 7/8+ Datastores, Proxmox VE Cluster-Storage und Kerberos-gesicherte Linux-Mounts.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateNfsGlobal({ ...state.nfsGlobal, enabled: !state.nfsGlobal.enabled })
                }
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  state.nfsGlobal.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {state.nfsGlobal.enabled ? 'nfs-server.service: Aktiv' : 'NFS Server: Gestoppt'}
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                  Aktive Protokollversionen
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['3', '4.0', '4.1', '4.2'] as const).map((ver) => {
                    const active = state.nfsGlobal.versions.includes(ver);
                    return (
                      <button
                        key={ver}
                        type="button"
                        onClick={() =>
                          onUpdateNfsGlobal({
                            ...state.nfsGlobal,
                            versions: active
                              ? state.nfsGlobal.versions.filter((v) => v !== ver)
                              : [...state.nfsGlobal.versions, ver],
                          })
                        }
                        className={`px-2.5 py-1 font-mono rounded border ${
                          active
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                            : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                        }`}
                      >
                        v{ver}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                  NFSd Kernel-Threads
                </label>
                <input
                  type="number"
                  min={4}
                  max={128}
                  value={state.nfsGlobal.threads}
                  onChange={(e) =>
                    onUpdateNfsGlobal({ ...state.nfsGlobal, threads: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                  Kerberos RPCSEC_GSS (krb5p)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNfsGlobal({
                      ...state.nfsGlobal,
                      kerberosSecEnabled: !state.nfsGlobal.kerberosSecEnabled,
                    })
                  }
                  className={`w-full px-3 py-1.5 text-left font-medium rounded-lg border ${
                    state.nfsGlobal.kerberosSecEnabled
                      ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                  }`}
                >
                  {state.nfsGlobal.kerberosSecEnabled ? 'Aktiviert (rpc-gssd)' : 'Deaktiviert'}
                </button>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                  NFS over RDMA (Mellanox)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNfsGlobal({
                      ...state.nfsGlobal,
                      rdmaEnabled: !state.nfsGlobal.rdmaEnabled,
                    })
                  }
                  className={`w-full px-3 py-1.5 text-left font-medium rounded-lg border ${
                    state.nfsGlobal.rdmaEnabled
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                      : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                  }`}
                >
                  {state.nfsGlobal.rdmaEnabled ? 'RDMA Port 20049 Aktiv' : 'Nur TCP'}
                </button>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Aktive NFS-Exporte (/etc/exports)
              </h3>
              <span className="text-xs font-mono text-slate-500">
                {state.nfsExports.filter((e) => e.enabled).length} von {state.nfsExports.length} aktiv
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                  <tr>
                    <th className="py-2.5 px-6 font-medium">Export-Pfad &amp; Profil</th>
                    <th className="py-2.5 px-4 font-medium">Erlaubte Netze</th>
                    <th className="py-2.5 px-4 font-medium">Optionen &amp; Sicherheit</th>
                    <th className="py-2.5 px-4 font-medium text-right">Mounts</th>
                    <th className="py-2.5 px-6 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {state.nfsExports.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                      <td className="py-3 px-6">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {exp.path}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {exp.hypervisorPreset ?? 'Standard'} · {exp.comment}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {exp.allowedClients}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {exp.accessMode},{exp.syncMode},{exp.squashMode ?? 'root_squash'},sec=
                        {(Array.isArray(exp.secFlavors) && exp.secFlavors.length > 0 ? exp.secFlavors : ['sys']).join(':')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                        {exp.activeMounts}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openNfsPermissions(exp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                          >
                            <Shield className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                            Rechte / Bearbeiten
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleNfsExport(exp.id)}
                            className={`text-xs font-semibold ${
                              exp.enabled
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {exp.enabled ? 'Exportiert' : 'Pausiert'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteNfsExport?.(exp.id)}
                            title="NFS-Export löschen"
                            className="p-1 text-slate-400 hover:text-rose-500 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: SFTPS (OpenSSH Chroot SFTP + TLS 1.3 FTPS) */}
      {tab === 'sftps' && (
        <div className="space-y-5">
          {/* Save & Apply Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09]">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Änderungen an <code className="font-mono">/etc/ssh/sshd_config.d/99-archvault-sftp.conf</code> &amp;{' '}
              <code className="font-mono">/etc/vsftpd.conf</code> werden erst beim Klick auf „Konfiguration anwenden“ live auf den Host geschrieben.
            </div>
            <div className="flex items-center gap-2">
              {sftpsDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setSftpsDraft(state.sftps);
                    setSftpsDirty(false);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300"
                >
                  Verwerfen
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onUpdateSftps(sftpsDraft);
                  setSftpsDirty(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                {sftpsDirty ? 'Änderungen speichern & anwenden' : 'Konfiguration auf Host anwenden'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-white/[0.09]">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    SFTP Subsystem (OpenSSH Chroot-Jails)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSftpsDraft((prev) => ({ ...prev, sftpEnabled: !prev.sftpEnabled }));
                    setSftpsDirty(true);
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg border ${
                    sftpsDraft.sftpEnabled
                      ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                  }`}
                >
                  {sftpsDraft.sftpEnabled ? 'Aktiv' : 'Deaktiviert'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">SFTP Port</label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={sftpsDraft.sftpPort}
                    onChange={(e) => {
                      setSftpsDraft((prev) => ({ ...prev, sftpPort: Number(e.target.value) || 22 }));
                      setSftpsDirty(true);
                    }}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Authentifizierung</label>
                  <select
                    value={sftpsDraft.authMode}
                    onChange={(e) => {
                      setSftpsDraft((prev) => ({
                        ...prev,
                        authMode: e.target.value as SftpsConfig['authMode'],
                      }));
                      setSftpsDirty(true);
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="key-only">Nur SSH-Schlüssel (Ed25519/RSA)</option>
                    <option value="key-and-password">Schlüssel + Passwort (PAM)</option>
                    <option value="kerberos-gssapi">AD Kerberos (GSSAPI)</option>
                  </select>
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-slate-500 mb-1">Chroot-Basisverzeichnis</label>
                <input
                  type="text"
                  value={sftpsDraft.chrootBaseDir}
                  onChange={(e) => {
                    setSftpsDraft((prev) => ({ ...prev, chrootBaseDir: e.target.value }));
                    setSftpsDirty(true);
                  }}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Isolated Chroot Accounts */}
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Isolierte Chroot-Konten (Gruppe <code className="font-mono">sftponly</code>)
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {state.sftps.jailedAccounts.length} Konten
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
                  {state.sftps.jailedAccounts.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400">
                      Noch keine isolierten SFTP/FTPS-Chroot-Konten auf diesem Host eingerichtet.
                    </div>
                  ) : (
                    state.sftps.jailedAccounts.map((acc) => (
                      <div
                        key={acc.username}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {acc.username}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 truncate">{acc.jailPath}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {acc.readonly ? 'Nur Lesen' : 'Lesen/Schreiben'}
                          </span>
                          <button
                            type="button"
                            onClick={() => openSftpPermissions(acc)}
                            title="Konto bearbeiten & Freigabe-/Dateirechte"
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                          >
                            <Shield className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                            Rechte
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onManageSftpAccount?.('toggle', {
                                username: acc.username,
                                jailPath: acc.jailPath,
                                readonly: !acc.readonly,
                                active: !acc.active,
                              })
                            }
                            className={`px-2 py-0.5 text-[11px] font-medium rounded border ${
                              acc.active
                                ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                                : 'border-slate-300 dark:border-white/[0.14] text-slate-400'
                            }`}
                          >
                            {acc.active ? 'Aktiv' : 'Gesperrt'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onManageSftpAccount?.('remove', { username: acc.username })
                            }
                            title="SFTP-Konto aus sftponly entfernen"
                            className="p-1 text-slate-400 hover:text-rose-500 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Add Chroot Account Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const uname = newSftpUser.trim();
                    if (!uname) return;
                    const baseDir = (newSftpPath.trim() || sftpsDraft.chrootBaseDir || '/srv/sftp').replace(/\/+$/, '');
                    const jailPath = baseDir.endsWith(`/${uname}`) ? baseDir : `${baseDir}/${uname}`;
                    onManageSftpAccount?.('add', {
                      username: uname,
                      jailPath,
                      readonly: newSftpReadonly,
                      password: newSftpPassword || undefined,
                      active: true,
                    });
                    setNewSftpUser('');
                    setNewSftpPassword('');
                  }}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] space-y-2 text-xs"
                >
                  <div className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                    Neues Chroot-Konto anlegen
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={newSftpUser}
                      onChange={(e) => setNewSftpUser(e.target.value)}
                      placeholder="Benutzername (z. B. sftp-upload)"
                      className="px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                    />
                    <input
                      type="password"
                      value={newSftpPassword}
                      onChange={(e) => setNewSftpPassword(e.target.value)}
                      placeholder="Passwort (optional, mind. 8 Z.)"
                      className="px-2.5 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={newSftpPath}
                      onChange={(e) => setNewSftpPath(e.target.value)}
                      placeholder="/srv/sftp"
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                    />
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={newSftpReadonly}
                        onChange={(e) => setNewSftpReadonly(e.target.checked)}
                        className="accent-[#0067C0]"
                      />
                      Nur Lesen
                    </label>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-md"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Hinzufügen
                    </button>
                  </div>
                </form>
              </div>
            </section>

            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-white/[0.09]">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    Explizites FTPS (vsftpd über TLS 1.3)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSftpsDraft((prev) => ({ ...prev, ftpsEnabled: !prev.ftpsEnabled }));
                    setSftpsDirty(true);
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg border ${
                    sftpsDraft.ftpsEnabled
                      ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                  }`}
                >
                  {sftpsDraft.ftpsEnabled ? 'TLS Aktiv' : 'Deaktiviert'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">FTPS Port</label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={sftpsDraft.ftpsPort}
                    onChange={(e) => {
                      setSftpsDraft((prev) => ({ ...prev, ftpsPort: Number(e.target.value) || 990 }));
                      setSftpsDirty(true);
                    }}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Minimale TLS-Version</label>
                  <select
                    value={sftpsDraft.tlsMinVersion}
                    onChange={(e) => {
                      setSftpsDraft((prev) => ({
                        ...prev,
                        tlsMinVersion: e.target.value as SftpsConfig['tlsMinVersion'],
                      }));
                      setSftpsDirty(true);
                    }}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="TLSv1.3">TLS 1.3 (Empfohlen)</option>
                    <option value="TLSv1.2">TLS 1.2 + 1.3</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Passive Ports</label>
                  <input
                    type="text"
                    value={sftpsDraft.passivePortRange}
                    onChange={(e) => {
                      setSftpsDraft((prev) => ({ ...prev, passivePortRange: e.target.value }));
                      setSftpsDirty(true);
                    }}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Bandbreitenlimit (KB/s)</label>
                  <input
                    type="number"
                    min={0}
                    value={sftpsDraft.bandwidthLimitKbps}
                    onChange={(e) => {
                      setSftpsDraft((prev) => ({ ...prev, bandwidthLimitKbps: Number(e.target.value) || 0 }));
                      setSftpsDirty(true);
                    }}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-slate-500 mb-1">TLS Zertifikatskette (PEM)</label>
                <input
                  type="text"
                  value={sftpsDraft.certPath}
                  onChange={(e) => {
                    setSftpsDraft((prev) => ({ ...prev, certPath: e.target.value }));
                    setSftpsDirty(true);
                  }}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 4 & 5: S3, WEBDAV/S, TIME MACHINE, AFP, DLNA/UPnP */}
      {(tab === 's3-webdav' || tab === 'apple-media') &&
        (connectionMode === 'live-host' ? (
          <LiveExtraProtocolsPanel
            mode={tab}
            connectionMode={connectionMode}
            authToken={adminToken}
            onRequireAuth={onRequireAuth}
          />
        ) : (
          <ExtraProtocolsPanel
            state={state}
            mode={tab}
            onUpdateS3={onUpdateS3}
            onUpdateWebDav={onUpdateWebDav}
            onUpdateTimeMachine={onUpdateTimeMachine}
            onUpdateAfp={onUpdateAfp}
            onUpdateDlna={onUpdateDlna}
            onNotify={onNotify}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
          />
        ))}

      {/* TAB 5B: PRIVATER FAMILIEN-KALENDER & ADRESSBUCH-SERVER (CALDAV / CARDDAV) */}
      {tab === 'caldav' && (
        <CalDavServerPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 5C: RANSOMWARE-SCHUTZSCHILD & INTELLIGENTER PAPIERKORB */}
      {tab === 'file-shield' && (
        <FileShieldPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 5D: DRUCKER- & SCANNER-BRÜCKE (AIRPRINT & SCAN-HUB) */}
      {tab === 'print-scan' && (
        <PrintScanHubPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 6: LIVE CONFIG PREVIEW (Mockup/Preview only) */}
      {connectionMode !== 'live-host' && tab === 'configs' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg">
              {(['smb', 'nfs', 'sftps'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setConfigKind(k)}
                  className={`px-3 py-1.5 text-xs font-mono rounded-md ${
                    configKind === k
                      ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {k === 'smb' ? '/etc/samba/smb.conf' : k === 'nfs' ? '/etc/exports' : 'sshd_config + vsftpd'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(activeConfigText);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Kopiert' : 'Kopieren'}
            </button>
          </div>
          <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1] max-h-[480px]">
            {activeConfigText}
          </pre>
        </section>
      )}

      {/* DSM / QNAP Style Wizard: New SMB3 Share */}
      {showSmbModal && (
        <DsmQnapWizard
          variant="modal"
          title="Freigegebener Ordner — SMB3 Assistent"
          subtitle="Richtet schrittweise eine neue Samba-Freigabe mit Verschlüsselung, Zugriffsrechten und Papierkorb ein."
          icon={<FolderOpen className="w-5 h-5" />}
          steps={SMB_WIZARD_STEPS}
          currentStep={smbWizardStep}
          onStepChange={setSmbWizardStep}
          canProceed={smbName.trim().length > 0 && smbPath.trim().length > 0}
          submitLabel="SMB-Freigabe erstellen"
          onClose={() => {
            setShowSmbModal(false);
            setSmbWizardStep(0);
          }}
          onSubmit={() => {
            handleCreateSmb();
            setSmbWizardStep(0);
          }}
          footerHint={
            <span className="font-mono">
              \\{primaryIp}\{smbName.trim() || '<Name>'}
            </span>
          }
        >
          {smbWizardStep === 0 && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Freigabename
                </label>
                <input
                  type="text"
                  value={smbName}
                  onChange={(e) => setSmbName(e.target.value)}
                  placeholder="z. B. Marketing oder Medien"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Lokaler Pfad (ZFS / Btrfs / XFS)
                </label>
                <input
                  type="text"
                  value={smbPath}
                  onChange={(e) => setSmbPath(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Beschreibung (optional)
                </label>
                <input
                  type="text"
                  value={smbComment}
                  onChange={(e) => setSmbComment(e.target.value)}
                  placeholder="Optionaler Kommentar für Netzwerk-Clients"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
            </div>
          )}

          {smbWizardStep === 1 && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  SMB3 Transport-Verschlüsselung
                </label>
                <select
                  value={smbEncrypt}
                  onChange={(e) => setSmbEncrypt(e.target.value as SmbShare['encryption'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="required">required (Erzwungen · AES-GCM)</option>
                  <option value="desired">desired (Bevorzugt)</option>
                  <option value="off">off (Deaktiviert)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Berechtigte Benutzer / Gruppen (valid users, optional)
                </label>
                <input
                  type="text"
                  value={smbValidUsers}
                  onChange={(e) => setSmbValidUsers(e.target.value)}
                  placeholder="z. B. admin, @users (leer = alle Samba-Konten)"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smbReadonly}
                    onChange={(e) => setSmbReadonly(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Nur Lesen (Read-Only)</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smbGuestOk}
                    onChange={(e) => setSmbGuestOk(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Gastzugriff erlauben</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smbShadow}
                    onChange={(e) => setSmbShadow(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Windows Shadow Copies (Snapshots)</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smbRecycle}
                    onChange={(e) => setSmbRecycle(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Netzwerk-Papierkorb aktivieren</span>
                </label>
              </div>
            </div>
          )}

          {smbWizardStep === 2 && (
            <WizardSummaryGrid
              title="Zusammenfassung — Neue SMB3-Freigabe"
              items={[
                { label: 'Freigabename', value: smbName.trim(), mono: true },
                { label: 'Netzwerk-Pfad (UNC)', value: `\\\\${primaryIp}\\${smbName.trim()}`, mono: true },
                { label: 'Lokaler Ordner', value: smbPath.trim(), mono: true },
                { label: 'Verschlüsselung', value: smbEncrypt.toUpperCase(), mono: true },
                {
                  label: 'Zugriff & Benutzer',
                  value: `${smbReadonly ? 'Nur Lesen' : 'Lesen/Schreiben'} · ${smbValidUsers.trim() || 'Alle Samba-Konten'}${smbGuestOk ? ' · Gast aktiv' : ''}`,
                },
                {
                  label: 'Funktionen',
                  value: `${smbRecycle ? 'Papierkorb' : 'Kein Papierkorb'} · ${smbShadow ? 'Shadow Copies aktiv' : 'Ohne Shadow Copies'}`,
                },
              ]}
            />
          )}
        </DsmQnapWizard>
      )}

      {/* Modal: SMB Share-Level & File-Level Permissions Editor */}
      {editingShare && (() => {
        const smbLocalUsers = Array.from(
          new Set([
            ...state.users.map((u) => u.username).filter((u) => u && u !== 'root'),
            ...smbHostUsers.filter((u) => u && u !== 'root'),
            ...smbCustomPrincipals.users,
          ])
        );
        const smbLocalGroups = Array.from(
          new Set(['users', 'wheel', 'smbusers', 'storage', 'sftponly', ...smbHostGroups, ...smbCustomPrincipals.groups])
        );
        const smbAdGroups = Array.from(
          new Set([
            ...smbHostAdGroups,
            ...smbCustomPrincipals.ad,
            ...(adDomain
              ? [`${adDomain}\\Domain Users`, `${adDomain}\\Domain Admins`, `${adDomain}\\NAS-RW`]
              : []),
          ])
        );

        const handleSmbRulesChange = (nextRules: ShareAclEntry[]) => {
          setEditSmbAclRules(nextRules);
          const derived = deriveShareListsFromAclRules(nextRules, true);
          setEditValidUsers(derived.validUsers.join(', '));
          setEditWriteList(derived.writeList.join(', '));
          setEditReadList(derived.readList.join(', '));
          setEditAdminUsers(derived.adminUsers.join(', '));
          setEditInvalidUsers(derived.invalidUsers.join(', '));
        };

        const addSmbCustomPrincipal = (bare: string, kind: PrincipalKind) => {
          const clean = bare.replace(/^@/, '');
          setSmbCustomPrincipals((prev) => ({
            users: kind === 'user' ? Array.from(new Set([...prev.users, clean])) : prev.users,
            groups: kind === 'group' ? Array.from(new Set([...prev.groups, clean])) : prev.groups,
            ad: kind === 'ad-group' ? Array.from(new Set([...prev.ad, clean])) : prev.ad,
          }));
        };

        const resetSmbMatrix = () => {
          handleSmbRulesChange([]);
        };

        return (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
              {/* Synology DSM / Windows ACL Modal Header */}
              <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-[#101010] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
                    <FolderOpen className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
                      Gemeinsamen Ordner &amp; Windows-ACL bearbeiten — [{editingShare.name}]
                    </h3>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {editSmbPath || editingShare.path} · SMB3 / Samba (vfs_acl_xattr)
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingShare(null)}
                  aria-label="Dialog schließen"
                  className="p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* DSM / QTS 3-Tab Header */}
              <div className="px-5 pt-2 bg-slate-50/40 dark:bg-[#0D0D0D] border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-1 shrink-0 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setShareModalTab('share')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                    shareModalTab === 'share'
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                      : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Berechtigungen (Windows ACL)
                </button>
                <button
                  type="button"
                  onClick={() => setShareModalTab('general')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                    shareModalTab === 'general'
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                      : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Allgemein &amp; SMB-Optionen
                </button>
                <button
                  type="button"
                  onClick={() => setShareModalTab('files')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                    shareModalTab === 'files'
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                      : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <FolderLock className="w-3.5 h-3.5" />
                  Dateisystem (POSIX / ACL)
                </button>
              </div>

              {/* Scrollable Modal Body */}
              <div className="flex-1 overflow-y-auto p-5">
                {shareModalTab === 'share' && (
                  <div className="space-y-4 text-xs">
                    <SynologyPermissionMatrix
                      protocolName="SMB3 (smb.conf + vfs_acl_xattr)"
                      localUsers={smbLocalUsers}
                      localGroups={smbLocalGroups}
                      adGroups={smbAdGroups}
                      adDomain={adDomain}
                      aclRules={editSmbAclRules}
                      prefixGroupWithAt
                      applyRecursive={editSmbApplyRecursive}
                      onChangeApplyRecursive={setEditSmbApplyRecursive}
                      onChangeRules={handleSmbRulesChange}
                      onAddCustomPrincipal={addSmbCustomPrincipal}
                      onResetAll={resetSmbMatrix}
                    />

                    {/* Collapsible raw smb.conf access directives for power users */}
                    <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#0F0F0F]">
                      <button
                        type="button"
                        onClick={() => setShowRawSmbLists((v) => !v)}
                        className="w-full px-3.5 py-2 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300"
                      >
                        <span>Erweiterte smb.conf-Rohfelder (valid / write / read / admin / invalid users)</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${showRawSmbLists ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {showRawSmbLists && (
                        <div className="px-3.5 pb-3.5 pt-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-t border-slate-200/70 dark:border-white/[0.06]">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">valid users</label>
                            <input
                              type="text"
                              value={editValidUsers}
                              onChange={(e) => setEditValidUsers(e.target.value)}
                              placeholder="z. B. nasadmin, @users"
                              className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">write list</label>
                            <input
                              type="text"
                              value={editWriteList}
                              onChange={(e) => setEditWriteList(e.target.value)}
                              placeholder="z. B. nasadmin, @smbusers"
                              className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">read list</label>
                            <input
                              type="text"
                              value={editReadList}
                              onChange={(e) => setEditReadList(e.target.value)}
                              placeholder="z. B. @readonly"
                              className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">admin users</label>
                            <input
                              type="text"
                              value={editAdminUsers}
                              onChange={(e) => setEditAdminUsers(e.target.value)}
                              placeholder="z. B. @wheel"
                              className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-rose-600 dark:text-rose-400 mb-1">invalid users (Explicit Deny)</label>
                            <input
                              type="text"
                              value={editInvalidUsers}
                              onChange={(e) => setEditInvalidUsers(e.target.value)}
                              placeholder="z. B. guest, @blocked"
                              className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-rose-500/30 rounded-md"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {shareModalTab === 'general' && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08]">
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Freigabe-Pfad (Host-Verzeichnis)
                        </label>
                        <input
                          type="text"
                          value={editSmbPath}
                          onChange={(e) => setEditSmbPath(e.target.value)}
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Beschreibung (comment)
                        </label>
                        <input
                          type="text"
                          value={editSmbComment}
                          onChange={(e) => setEditSmbComment(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08]">
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Gruppe erzwingen (force group)
                        </label>
                        <input
                          type="text"
                          value={editForceGroup}
                          onChange={(e) => setEditForceGroup(e.target.value)}
                          placeholder="z. B. users"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          create mask
                        </label>
                        <input
                          type="text"
                          value={editCreateMask}
                          onChange={(e) => setEditCreateMask(e.target.value)}
                          placeholder="0664"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          directory mask
                        </label>
                        <input
                          type="text"
                          value={editDirMask}
                          onChange={(e) => setEditDirMask(e.target.value)}
                          placeholder="0775"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] space-y-3.5">
                      <div className="max-w-xs">
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          SMB3-Transportverschlüsselung
                        </label>
                        <select
                          value={editEncrypt}
                          onChange={(e) => setEditEncrypt(e.target.value as SmbShare['encryption'])}
                          className="w-full px-3 py-2 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        >
                          <option value="required">required (Erzwungen)</option>
                          <option value="desired">desired (Bevorzugt)</option>
                          <option value="off">off (Deaktiviert)</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                        <label className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editBrowseable}
                            onChange={(e) => setEditBrowseable(e.target.checked)}
                            className="accent-[#0067C0]"
                          />
                          <span>In Netzwerkumgebung anzeigen</span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editReadonly}
                            onChange={(e) => setEditReadonly(e.target.checked)}
                            className="accent-[#0067C0]"
                          />
                          <span>Global Schreibgeschützt (RO)</span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editGuestOk}
                            onChange={(e) => setEditGuestOk(e.target.checked)}
                            className="accent-[#0067C0]"
                          />
                          <span>Gastzugriff erlauben</span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editRecycle}
                            onChange={(e) => setEditRecycle(e.target.checked)}
                            className="accent-[#0067C0]"
                          />
                          <span>Papierkorb aktivieren (.recycle)</span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editShadow}
                            onChange={(e) => setEditShadow(e.target.checked)}
                            className="accent-[#0067C0]"
                          />
                          <span>Windows Shadow Copies</span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editTimeMachine}
                            onChange={(e) => setEditTimeMachine(e.target.checked)}
                            className="accent-[#0067C0]"
                          />
                          <span>Apple Time Machine (vfs_fruit)</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {shareModalTab === 'files' && (
                  <FilePermissionsEditor
                    targetPath={editSmbPath || editingShare.path}
                    connectionMode={connectionMode}
                    adminToken={adminToken}
                    availableUsersFallback={state.users.map((u) => u.username)}
                    adDomainFallback={adDomain}
                    onRequireAuth={() => onRequireAuth?.()}
                    onNotify={onNotify}
                  />
                )}
              </div>

              {/* Sticky DSM / QTS Footer */}
              {shareModalTab !== 'files' && (
                <form
                  onSubmit={handleSaveSharePermissions}
                  className="px-5 py-3 bg-slate-50/80 dark:bg-[#101010] border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-end gap-2 shrink-0 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setEditingShare(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Speichern
                  </button>
                </form>
              )}
            </div>
          </div>
        );
      })()}

      {/* DSM / QNAP Style Wizard: New NFS Export */}
      {showNfsModal && (
        <DsmQnapWizard
          variant="modal"
          title="NFSv4.2 Export — Assistent"
          subtitle="Konfiguriert schrittweise einen NFS-Export für ESXi, Proxmox/KVM oder Linux-Clients."
          icon={<Server className="w-5 h-5" />}
          steps={NFS_WIZARD_STEPS}
          currentStep={nfsWizardStep}
          onStepChange={setNfsWizardStep}
          canProceed={nfsPath.trim().length > 0 && nfsClients.trim().length > 0}
          submitLabel="NFS-Export speichern"
          onClose={() => {
            setShowNfsModal(false);
            setNfsWizardStep(0);
          }}
          onSubmit={() => {
            handleCreateNfs();
            setNfsWizardStep(0);
          }}
          footerHint={
            <span className="font-mono">
              {primaryIp}:{nfsPath.trim() || '/srv/...'}
            </span>
          }
        >
          {nfsWizardStep === 0 && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Export-Pfad
                </label>
                <input
                  type="text"
                  value={nfsPath}
                  onChange={(e) => setNfsPath(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Einsatzprofil
                </label>
                <select
                  value={nfsPreset}
                  onChange={(e) => setNfsPreset(e.target.value as NfsExport['hypervisorPreset'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="ESXi 7/8+ Datastore">ESXi 7/8+ Datastore</option>
                  <option value="Proxmox / KVM">Proxmox / KVM</option>
                  <option value="Linux Clients">Linux Clients</option>
                  <option value="Standard">Standard</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Beschreibung (optional)
                </label>
                <input
                  type="text"
                  value={nfsComment}
                  onChange={(e) => setNfsComment(e.target.value)}
                  placeholder="z. B. Datastore für Cluster 02"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
            </div>
          )}

          {nfsWizardStep === 1 && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Erlaubte Clients / Subnetz (CIDR)
                </label>
                <input
                  type="text"
                  value={nfsClients}
                  onChange={(e) => setNfsClients(e.target.value)}
                  placeholder="10.10.20.0/24"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Root-Squash Modus
                </label>
                <select
                  value={nfsSquash}
                  onChange={(e) => setNfsSquash(e.target.value as NfsExport['squashMode'])}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="no_root_squash">no_root_squash (Hypervisor / ESXi)</option>
                  <option value="root_squash">root_squash (Standard sicher)</option>
                  <option value="all_squash">all_squash (Alle anonym)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={nfsKrb5}
                  onChange={(e) => setNfsKrb5(e.target.checked)}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Kerberos Verschlüsselung (krb5p / krb5i) aktivieren</span>
              </label>
            </div>
          )}

          {nfsWizardStep === 2 && (
            <WizardSummaryGrid
              title="Zusammenfassung — Neuer NFS-Export"
              items={[
                { label: 'Export-Pfad', value: nfsPath.trim(), mono: true },
                { label: 'Client-Netzwerk (CIDR)', value: nfsClients.trim(), mono: true },
                { label: 'Einsatzprofil', value: nfsPreset },
                { label: 'Root-Squash', value: nfsSquash, mono: true },
                { label: 'Kerberos (krb5p/i)', value: nfsKrb5 ? 'Aktiv' : 'Deaktiviert' },
                { label: 'Kommentar', value: nfsComment.trim() || `${nfsPreset} Export` },
              ]}
            />
          )}
        </DsmQnapWizard>
      )}

      {/* Modal: NFS Export Edit + Share/File Permissions */}
      {editingNfs && (
        <ProtocolPermissionsModal
          isOpen
          onClose={() => setEditingNfs(null)}
          protocolLabel="NFSv4 Export"
          itemName={editingNfs.path}
          targetPath={editNfsPath || editingNfs.path}
          initialAccess={{
            validUsers: editingNfs.validUsers || [],
            validGroups: editingNfs.validGroups || [],
            adLdapGroups: editingNfs.adLdapGroups || [],
            readList: editingNfs.readList || [],
            invalidUsers: editingNfs.invalidUsers || [],
            aclRules: editingNfs.aclRules || [],
            applyAclRecursive: editingNfs.applyAclRecursive !== false,
          }}
          connectionMode={connectionMode}
          adminToken={adminToken}
          availableUsers={state.users.map((u) => u.username)}
          adDomain={adDomain}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
          renderPropertiesForm={() => (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Export-Pfad</label>
                <input
                  type="text"
                  value={editNfsPath}
                  onChange={(e) => setEditNfsPath(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Erlaubte Clients / CIDR</label>
                <input
                  type="text"
                  value={editNfsClients}
                  onChange={(e) => setEditNfsClients(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Zugriffsmodus</label>
                <select
                  value={editNfsAccess}
                  onChange={(e) => setEditNfsAccess(e.target.value as 'rw' | 'ro')}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                >
                  <option value="rw">rw (Lesen &amp; Schreiben)</option>
                  <option value="ro">ro (Nur Lesen)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Root-Squash</label>
                <select
                  value={editNfsSquash}
                  onChange={(e) => setEditNfsSquash(e.target.value as NfsExport['squashMode'])}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                >
                  <option value="root_squash">root_squash</option>
                  <option value="no_root_squash">no_root_squash</option>
                  <option value="all_squash">all_squash</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Sync-Modus</label>
                <select
                  value={editNfsSync}
                  onChange={(e) => setEditNfsSync(e.target.value as 'sync' | 'async')}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                >
                  <option value="sync">sync (Sicher)</option>
                  <option value="async">async (Schnell)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Beschreibung</label>
                <input
                  type="text"
                  value={editNfsComment}
                  onChange={(e) => setEditNfsComment(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <label className="sm:col-span-2 inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editNfsKrb5}
                  onChange={(e) => setEditNfsKrb5(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                <span>Kerberos / Active Directory Authentifizierung (krb5p:krb5i:krb5)</span>
              </label>
            </div>
          )}
          onSaveShareAccess={(access: ShareAccessLists) => {
            const origPath = editingNfs.path;
            const updated: NfsExport = {
              ...editingNfs,
              path: editNfsPath.trim() || editingNfs.path,
              allowedClients: editNfsClients.trim() || editingNfs.allowedClients,
              comment: editNfsComment.trim() || editingNfs.comment,
              accessMode: editNfsAccess,
              syncMode: editNfsSync,
              squashMode: editNfsSquash,
              secFlavors: editNfsKrb5 ? ['krb5p', 'krb5i', 'krb5'] : ['sys'],
              ...access,
            };
            onUpdateNfsExport?.(origPath, updated);
          }}
        />
      )}

      {/* Modal: SFTP / FTPS Chroot Account Edit + Share/File Permissions */}
      {editingSftpAcc && (
        <ProtocolPermissionsModal
          isOpen
          onClose={() => setEditingSftpAcc(null)}
          protocolLabel="SFTP / FTPS Chroot"
          itemName={editingSftpAcc.username}
          targetPath={`${(editSftpPath || editingSftpAcc.jailPath).replace(/\/+$/, '')}/daten`}
          initialAccess={{
            validUsers: editingSftpAcc.validUsers || [editingSftpAcc.username],
            validGroups: editingSftpAcc.validGroups || ['sftponly'],
            adLdapGroups: editingSftpAcc.adLdapGroups || [],
            readList: editingSftpAcc.readList || [],
            invalidUsers: editingSftpAcc.invalidUsers || [],
            aclRules: editingSftpAcc.aclRules || [],
            applyAclRecursive: editingSftpAcc.applyAclRecursive !== false,
          }}
          connectionMode={connectionMode}
          adminToken={adminToken}
          availableUsers={state.users.map((u) => u.username)}
          adDomain={adDomain}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
          renderPropertiesForm={() => (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Chroot-Pfad</label>
                <input
                  type="text"
                  value={editSftpPath}
                  onChange={(e) => setEditSftpPath(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
              </div>
              <div className="flex items-center gap-4 pt-5">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editSftpReadonly}
                    onChange={(e) => setEditSftpReadonly(e.target.checked)}
                    className="accent-[#0067C0]"
                  />
                  Nur Lesen (0555 auf daten/)
                </label>
              </div>
            </div>
          )}
          onSaveShareAccess={(access: ShareAccessLists) => {
            onManageSftpAccount?.('update', {
              username: editingSftpAcc.username,
              jailPath: editSftpPath.trim() || editingSftpAcc.jailPath,
              readonly: editSftpReadonly,
              active: editingSftpAcc.active,
              ...access,
            });
          }}
        />
      )}
    </div>
  );
};
