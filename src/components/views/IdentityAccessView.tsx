import React, { useEffect, useState } from 'react';
import {
  Users,
  Shield,
  KeyRound,
  Plus,
  CheckCircle2,
  Eye,
  EyeOff,
  X,
  Trash2,
  Smartphone,
  RefreshCw,
  FileSearch,
  ShieldCheck,
  HardDrive,
  UserPlus,
} from 'lucide-react';
import {
  AclEntry,
  AuditLogConfig,
  DirectoryServicesConfig,
  NasState,
  NasUser,
  NavSectionId,
  TwoFactorConfig,
} from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { AuditLogPanel } from './AuditLogPanel';
import { SecurityAdvisorPanel } from './SecurityAdvisorPanel';
import { UserStorageQuotasPanel } from './UserStorageQuotasPanel';
import { Hardware2faPanel } from './Hardware2faPanel';
import { FamilyTeamOnboardingPanel } from './FamilyTeamOnboardingPanel';
import { LiveUserSshManagerPanel } from './LiveUserSshManagerPanel';
import { LiveDirectoryPamPanel } from './LiveDirectoryPamPanel';

interface IdentityAccessViewProps {
  state: NasState;
  onAddUser: (user: NasUser) => void;
  onToggleUserActive: (userId: string) => void;
  onUpdateAcl: (entries: AclEntry[]) => void;
  onUpdateDirectoryServices: (cfg: DirectoryServicesConfig) => void;
  onUpdateTwoFactor: (cfg: TwoFactorConfig) => void;
  onUpdateAuditConfig?: (cfg: AuditLogConfig) => void;
  onNotify: (msg: string) => void;
  onNavigate?: (section: NavSectionId) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialSubTab?: string | null;
}

export const IdentityAccessView: React.FC<IdentityAccessViewProps> = ({
  state,
  onAddUser,
  onToggleUserActive,
  onUpdateAcl,
  onUpdateDirectoryServices,
  onUpdateTwoFactor,
  onUpdateAuditConfig,
  onNotify,
  onNavigate,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialSubTab = null,
}) => {
  const defaultAclPath =
    state.smbShares[0]?.path ||
    state.pools[0]?.mountpoint ||
    state.aclEntries[0]?.targetPath ||
    '/srv/storage';
  const [tab, setTab] = useState<
    'security-advisor' | 'users' | 'user-quotas' | 'onboarding' | 'acls' | 'directories' | '2fa' | 'audit-log'
  >(() =>
    initialSubTab === 'user-quotas' ||
    initialSubTab === 'onboarding' ||
    initialSubTab === 'users' ||
    initialSubTab === 'acls' ||
    initialSubTab === 'directories' ||
    initialSubTab === '2fa' ||
    initialSubTab === 'audit-log'
      ? initialSubTab
      : 'security-advisor'
  );

  useEffect(() => {
    if (
      initialSubTab === 'security-advisor' ||
      initialSubTab === 'users' ||
      initialSubTab === 'user-quotas' ||
      initialSubTab === 'onboarding' ||
      initialSubTab === 'acls' ||
      initialSubTab === 'directories' ||
      initialSubTab === '2fa' ||
      initialSubTab === 'audit-log'
    ) {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [selectedAclPath, setSelectedAclPath] = useState<string>(defaultAclPath);
  const [showRadiusSecret, setShowRadiusSecret] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [totpSecret, setTotpSecret] = useState(
    connectionMode === 'live-host' ? '' : 'ARCT-ISOS-7K9M-2P4X-Q8V3-Z5N1'
  );
  const [generatedRecoveryCodes, setGeneratedRecoveryCodes] = useState<string[]>([]);
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [dirBusy, setDirBusy] = useState(false);

  // Add User Modal state
  const [uName, setUName] = useState('');
  const [uFull, setUFull] = useState('');
  const [uGroup, setUGroup] = useState('engineering');
  const [uRole, setURole] = useState<NasUser['webGuiRole']>('Operator');
  const [uSmb, setUSmb] = useState(true);
  const [uSftp, setUSftp] = useState(false);

  // Quick Add ACL state
  const [newPrincipal, setNewPrincipal] = useState('');
  const [newPrincipalType, setNewPrincipalType] = useState<AclEntry['principalType']>('Gruppe');

  const ds = state.directoryServices;
  const aclPaths = Array.from(
    new Set([
      ...state.smbShares.map((s) => s.path),
      ...state.pools.map((p) => p.mountpoint),
      ...state.aclEntries.map((a) => a.targetPath),
      ...(connectionMode === 'preview'
        ? ['/srv/tank/projekte', '/srv/tank/finanzen', '/srv/nvme-fast/isos']
        : [defaultAclPath]),
    ])
  ).filter(Boolean);
  const filteredAcls = state.aclEntries.filter((a) => a.targetPath === selectedAclPath);

  const runDirectoryTest = async (
    kind: 'kerberos' | 'ldap' | 'radius',
    params: Record<string, unknown>,
    previewMessage: string
  ) => {
    if (connectionMode !== 'live-host') {
      onNotify(previewMessage);
      return;
    }
    setDirBusy(true);
    try {
      const res = await executeLiveAction(adminToken, 'directory_test_action', { kind, ...params });
      onNotify(res.message || previewMessage);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Verzeichnis-Test fehlgeschlagen.');
      }
    } finally {
      setDirBusy(false);
    }
  };

  const handleApplyRecursiveAcls = async () => {
    if (connectionMode !== 'live-host') {
      onNotify(`setfacl -R für ${selectedAclPath} erfolgreich rekursiv angewendet.`);
      return;
    }
    if (filteredAcls.length === 0) {
      onNotify(`Keine ACL-Einträge für ${selectedAclPath} zum Anwenden vorhanden.`);
      return;
    }
    setDirBusy(true);
    try {
      let applied = 0;
      for (const entry of filteredAcls) {
        const principal = entry.principalName.split('\\').pop()?.trim() || entry.principalName.trim();
        const perms = entry.read && entry.write && entry.execute
          ? 'rwx'
          : entry.read && entry.execute
          ? 'rx'
          : entry.read
          ? 'r'
          : '---';
        await executeLiveAction(adminToken, 'apply_posix_acl', {
          path: selectedAclPath,
          principalType: entry.principalType === 'Gruppe' ? 'group' : 'user',
          principal,
          perms,
          recursive: true,
        });
        applied += 1;
      }
      onNotify(`POSIX-ACLs (${applied} Einträge) rekursiv via setfacl -R auf ${selectedAclPath} angewendet.`);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'setfacl -R fehlgeschlagen.');
      }
    } finally {
      setDirBusy(false);
    }
  };

  const toggleAclBit = (
    id: string,
    field: 'read' | 'write' | 'execute' | 'deleteFiles' | 'modifyAcl'
  ) => {
    onUpdateAcl(
      state.aclEntries.map((entry) =>
        entry.id === id ? { ...entry, [field]: !entry[field] } : entry
      )
    );
  };

  const handleAddAcl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrincipal.trim()) return;
    onUpdateAcl([
      ...state.aclEntries,
      {
        id: `acl-${Date.now()}`,
        targetPath: selectedAclPath,
        principalType: newPrincipalType,
        principalName: newPrincipal.trim(),
        permissionType: 'Allow',
        read: true,
        write: true,
        execute: true,
        deleteFiles: false,
        modifyAcl: false,
        inheritFlags: 'fd',
      },
    ]);
    setNewPrincipal('');
    onNotify(`ACL-Regel für "${newPrincipal.trim()}" auf ${selectedAclPath} hinzugefügt.`);
  };

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uName.trim()) return;
    onAddUser({
      id: `usr-${Date.now()}`,
      username: uName.trim().toLowerCase(),
      fullName: uFull.trim() || uName.trim(),
      uid: 3000 + state.users.length + 1,
      primaryGroup: uGroup,
      groups: [uGroup],
      source: 'Lokal',
      smbEnabled: uSmb,
      sftpChroot: uSftp,
      webGuiRole: uRole,
      sshKeyConfigured: false,
      active: true,
    });
    setUName('');
    setUFull('');
    setShowUserModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('security-advisor')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'security-advisor'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Sicherheitsberater
          </button>
          <button
            type="button"
            onClick={() => setTab('directories')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'directories'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            AD Kerberos, LDAP &amp; RADIUS
          </button>
          <button
            type="button"
            onClick={() => setTab('acls')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'acls'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Granulare ACL-Matrix ({state.aclEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'users'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Benutzer &amp; Rollen ({state.users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('user-quotas')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'user-quotas'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Speicher-Kontingente
          </button>
          <button
            type="button"
            onClick={() => setTab('onboarding')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'onboarding'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Team-Onboarding
          </button>
          <button
            type="button"
            onClick={() => setTab('2fa')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === '2fa'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            PAM &amp; Hardware-2FA (SSH / YubiKey)
          </button>
          <button
            type="button"
            onClick={() => setTab('audit-log')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'audit-log'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <FileSearch className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Protokoll-Center
          </button>
        </div>

        {tab === 'users' && (
          <button
            type="button"
            onClick={() => setShowUserModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Benutzer anlegen
          </button>
        )}
      </div>

      {/* TAB 0: SICHERHEITSBERATER (SCORE 0–100 & 1-KLICK-FIXES) */}
      {tab === 'security-advisor' && (
        <SecurityAdvisorPanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
          onNavigateTab={setTab}
          onNavigateSection={onNavigate}
        />
      )}

      {/* TAB USER-QUOTAS: BENUTZER-SPEICHERÜBERSICHT & ZFS-KONTINGENTE */}
      {tab === 'user-quotas' && (
        <UserStorageQuotasPanel
          liveConnected={connectionMode === 'live-host'}
          liveAuthToken={adminToken}
          onAddLog={(_type, _src, msg) => onNotify(msg)}
        />
      )}

      {/* TAB ONBOARDING: FAMILIEN- & TEAM-ONBOARDING-ASSISTENT (v2.84.0) */}
      {tab === 'onboarding' && (
        <FamilyTeamOnboardingPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 1: AD KERBEROS, LDAP, RADIUS */}
      {tab === 'directories' &&
        (connectionMode === 'live-host' ? (
          <LiveDirectoryPamPanel
            mode="directories"
            connectionMode={connectionMode}
            authToken={adminToken}
            onRequireAuth={onRequireAuth}
          />
        ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Active Directory & Kerberos */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.09]">
                <div>
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      Active Directory &amp; Kerberos
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">SSSD + Winbind + krb5.keytab</p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {ds.adKerberos.joinedStatus}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Kerberos Realm</label>
                  <input
                    type="text"
                    value={ds.adKerberos.realm}
                    onChange={(e) =>
                      onUpdateDirectoryServices({
                        ...ds,
                        adKerberos: { ...ds.adKerberos, realm: e.target.value.toUpperCase() },
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">KDC / Domain Controller</label>
                  <input
                    type="text"
                    value={ds.adKerberos.kdcServers}
                    onChange={(e) =>
                      onUpdateDirectoryServices({
                        ...ds,
                        adKerberos: { ...ds.adKerberos, kdcServers: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">ID-Mapping Backend</label>
                  <select
                    value={ds.adKerberos.idMappingBackend}
                    onChange={(e) =>
                      onUpdateDirectoryServices({
                        ...ds,
                        adKerberos: {
                          ...ds.adKerberos,
                          idMappingBackend: e.target
                            .value as DirectoryServicesConfig['adKerberos']['idMappingBackend'],
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="ad (RFC2307)">ad (RFC2307 UID/GID)</option>
                    <option value="rid">rid (Algorithmisch)</option>
                    <option value="sssd-auto">sssd-auto</option>
                  </select>
                </div>
                <p className="text-[11px] font-mono text-slate-500">{ds.adKerberos.lastTicketRefresh}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.09] flex items-center gap-2">
              <button
                type="button"
                disabled={dirBusy}
                onClick={() =>
                  void runDirectoryTest(
                    'kerberos',
                    { principal: ds.adKerberos.realm ? `host/${state.hostname}@${ds.adKerberos.realm}` : '' },
                    `Kerberos TGT-Ticket für ${ds.adKerberos.realm} erfolgreich erneuert (kinit -k).`
                  )
                }
                className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                Kerberos Ticket testen
              </button>
            </div>
          </section>

          {/* LDAP / LDAPS */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.09]">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      LDAP / LDAPS Verzeichnis
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">OpenLDAP · FreeIPA · RFC2307bis</p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {ds.ldap.status}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">LDAPS Server URI</label>
                  <input
                    type="text"
                    value={ds.ldap.uri}
                    onChange={(e) =>
                      onUpdateDirectoryServices({
                        ...ds,
                        ldap: { ...ds.ldap, uri: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Base DN</label>
                  <input
                    type="text"
                    value={ds.ldap.baseDn}
                    onChange={(e) =>
                      onUpdateDirectoryServices({
                        ...ds,
                        ldap: { ...ds.ldap, baseDn: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Service Bind DN</label>
                  <input
                    type="text"
                    value={ds.ldap.bindDn}
                    onChange={(e) =>
                      onUpdateDirectoryServices({
                        ...ds,
                        ldap: { ...ds.ldap, bindDn: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ds.ldap.verifyCert}
                    onChange={(e) =>
                      onUpdateDirectoryServices({
                        ...ds,
                        ldap: { ...ds.ldap, verifyCert: e.target.checked },
                      })
                    }
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>TLS Zertifikat strikt verifizieren (demand)</span>
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.09]">
              <button
                type="button"
                disabled={dirBusy}
                onClick={() =>
                  void runDirectoryTest(
                    'ldap',
                    { uri: ds.ldap.uri, baseDn: ds.ldap.baseDn },
                    `LDAPS Bind-Test gegen ${ds.ldap.uri} erfolgreich (TLS 1.3 verifiziert).`
                  )
                }
                className="w-full px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg disabled:opacity-50"
              >
                LDAP Bind &amp; Suche prüfen
              </button>
            </div>
          </section>

          {/* RADIUS Auth */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.09]">
                <div>
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      RADIUS (PAM / MFA / VPN)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">pam_radius_auth · Port {ds.radius.port}</p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {ds.radius.status}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-slate-500 mb-1">Primärer RADIUS</label>
                    <input
                      type="text"
                      value={ds.radius.primaryServer}
                      onChange={(e) =>
                        onUpdateDirectoryServices({
                          ...ds,
                          radius: { ...ds.radius, primaryServer: e.target.value },
                        })
                      }
                      className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Port</label>
                    <input
                      type="number"
                      value={ds.radius.port}
                      onChange={(e) =>
                        onUpdateDirectoryServices({
                          ...ds,
                          radius: { ...ds.radius, port: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Shared Secret</label>
                  <div className="relative">
                    <input
                      type={showRadiusSecret ? 'text' : 'password'}
                      value={ds.radius.sharedSecret}
                      onChange={(e) =>
                        onUpdateDirectoryServices({
                          ...ds,
                          radius: { ...ds.radius, sharedSecret: e.target.value },
                        })
                      }
                      className="w-full px-3 py-1.5 pr-9 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRadiusSecret((v) => !v)}
                      aria-label="Secret anzeigen"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showRadiusSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ds.radius.protectWebGui}
                      onChange={(e) =>
                        onUpdateDirectoryServices({
                          ...ds,
                          radius: { ...ds.radius, protectWebGui: e.target.checked },
                        })
                      }
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>WebGUI Admin-Anmeldung absichern</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ds.radius.protectSshSftp}
                      onChange={(e) =>
                        onUpdateDirectoryServices({
                          ...ds,
                          radius: { ...ds.radius, protectSshSftp: e.target.checked },
                        })
                      }
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>SSH / SFTPS PAM-Authentifizierung</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ds.radius.protectVpn}
                      onChange={(e) =>
                        onUpdateDirectoryServices({
                          ...ds,
                          radius: { ...ds.radius, protectVpn: e.target.checked },
                        })
                      }
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>VPN Gateway Zugangsprüfung</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.09]">
              <button
                type="button"
                disabled={dirBusy}
                onClick={() =>
                  void runDirectoryTest(
                    'radius',
                    { host: ds.radius.primaryServer, port: ds.radius.port },
                    `RADIUS Access-Accept von ${ds.radius.primaryServer}:${ds.radius.port} erhalten.`
                  )
                }
                className="w-full px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg disabled:opacity-50"
              >
                RADIUS Auth-Test (radtest)
              </button>
            </div>
          </section>
        </div>
      ))}

      {/* TAB 2: GRANULAR POSIX / NFSv4 ACL MATRIX */}
      {tab === 'acls' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                POSIX &amp; NFSv4 ACL Berechtigungsmatrix
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Granulare Vererbungsrechte für ZFS, Btrfs &amp; XFS Freigaben (synchronisiert mit SMB ACLs &amp; NFSv4).
              </p>
            </div>
            <select
              value={selectedAclPath}
              onChange={(e) => setSelectedAclPath(e.target.value)}
              className="px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
            >
              {aclPaths.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Prinzipal (AD / LDAP / Lokal)</th>
                  <th className="py-2.5 px-3 font-medium">Typ</th>
                  <th className="py-2.5 px-3 font-medium text-center">Lesen</th>
                  <th className="py-2.5 px-3 font-medium text-center">Schreiben</th>
                  <th className="py-2.5 px-3 font-medium text-center">Ausführen</th>
                  <th className="py-2.5 px-3 font-medium text-center">Löschen</th>
                  <th className="py-2.5 px-3 font-medium text-center">ACL ändern</th>
                  <th className="py-2.5 px-4 font-medium text-right">Vererbung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {filteredAcls.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {entry.principalName}{' '}
                      <span className="font-sans font-normal text-slate-400">({entry.principalType})</span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`font-semibold ${
                          entry.permissionType === 'Allow'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {entry.permissionType}
                      </span>
                    </td>
                    {(['read', 'write', 'execute', 'deleteFiles', 'modifyAcl'] as const).map((bit) => (
                      <td key={bit} className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={entry[bit]}
                          onChange={() => toggleAclBit(entry.id, bit)}
                          className="accent-[#0067C0] dark:accent-[#4CC2FF] cursor-pointer"
                        />
                      </td>
                    ))}
                    <td className="py-3 px-4 text-right font-mono text-slate-500">
                      <div className="inline-flex items-center gap-2">
                        <span>{entry.inheritFlags}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAcl(state.aclEntries.filter((a) => a.id !== entry.id))
                          }
                          aria-label="ACL Eintrag entfernen"
                          className="text-slate-400 hover:text-red-600"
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

          <form
            onSubmit={handleAddAcl}
            className="pt-4 border-t border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center gap-2 text-xs"
          >
            <select
              value={newPrincipalType}
              onChange={(e) => setNewPrincipalType(e.target.value as AclEntry['principalType'])}
              className="px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            >
              <option value="Gruppe">Gruppe</option>
              <option value="Benutzer">Benutzer</option>
              <option value="Spezial">Spezial</option>
            </select>
            <input
              type="text"
              value={newPrincipal}
              onChange={(e) => setNewPrincipal(e.target.value)}
              placeholder="z. B. CORP\\QA-Team oder m.klein"
              className="flex-1 min-w-[200px] px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
            >
              ACL-Eintrag hinzufügen
            </button>
            <button
              type="button"
              disabled={dirBusy}
              onClick={() => void handleApplyRecursiveAcls()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Rekursiv anwenden
            </button>
          </form>
        </section>
      )}

      {/* TAB 3: USERS & ROLES */}
      {tab === 'users' && (
        <div className="space-y-6">
          <LiveUserSshManagerPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          {connectionMode !== 'live-host' && (
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Benutzer &amp; UID</th>
                  <th className="py-2.5 px-4 font-medium">Quelle</th>
                  <th className="py-2.5 px-4 font-medium">Gruppen</th>
                  <th className="py-2.5 px-4 font-medium">Protokolle</th>
                  <th className="py-2.5 px-4 font-medium">WebGUI Rolle</th>
                  <th className="py-2.5 px-6 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                    <td className="py-3 px-6">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{u.fullName}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {u.username} · UID {u.uid}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF]">{u.source}</td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                      {u.groups.join(', ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {[
                        u.smbEnabled && 'SMB3',
                        u.sftpChroot && 'SFTP-Jail',
                        u.sshKeyConfigured && 'SSH-Key',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Keine'}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 dark:text-slate-200">
                      {u.webGuiRole}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => onToggleUserActive(u.id)}
                        className={`text-xs font-semibold ${
                          u.active
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {u.active ? 'Aktiv' : 'Gesperrt'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </section>
          )}
        </div>
      )}

      {/* TAB 4: PAM & HARDWARE-2FA (SSH / YUBIKEY / BENUTZER-RICHTLINIEN) */}
      {tab === '2fa' && (
        <div className="space-y-6">
          {connectionMode === 'live-host' ? (
            <LiveDirectoryPamPanel
              mode="2fa"
              connectionMode={connectionMode}
              authToken={adminToken}
              onRequireAuth={onRequireAuth}
            />
          ) : (
          <>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0D0D0D] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-slate-900 dark:text-white">Zentrale Zuordnung:</strong> Hier konfigurierst du SSH-PAM (<span className="font-mono">pam_google_authenticator</span> / <span className="font-mono">pam_u2f</span>) und Benutzer-Richtlinien. Live-Admin-TOTP, Recovery-Codes und Passkeys für die WebUI werden zentral unter <strong>Sicherheit &amp; Abwehr → TOTP-2FA &amp; Passkeys</strong> verwaltet.
            </span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Zwei-Faktor-Authentifizierung (TOTP RFC 6238 &amp; FIDO2/WebAuthn)
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Schützt WebGUI, SSH (<span className="font-mono">pam_google_authenticator</span>) und Hardware-Security-Keys (<span className="font-mono">pam_u2f</span> / YubiKey).
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateTwoFactor({ ...state.twoFactor, enabled: !state.twoFactor.enabled })
                }
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border ${
                  state.twoFactor.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {state.twoFactor.enabled ? '2FA Global Aktiv' : '2FA Deaktiviert'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.twoFactor.requireForAdmins}
                  onChange={(e) =>
                    onUpdateTwoFactor({ ...state.twoFactor, requireForAdmins: e.target.checked })
                  }
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Pflicht für Administratoren</span>
              </label>
              <label className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.twoFactor.requireForSsh}
                  onChange={(e) =>
                    onUpdateTwoFactor({ ...state.twoFactor, requireForSsh: e.target.checked })
                  }
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>SSH PAM 2FA erzwingen</span>
              </label>
              <label className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.twoFactor.fido2WebAuthnEnabled}
                  onChange={(e) =>
                    onUpdateTwoFactor({
                      ...state.twoFactor,
                      fido2WebAuthnEnabled: e.target.checked,
                    })
                  }
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>FIDO2 / YubiKey erlauben</span>
              </label>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
              {state.twoFactor.enrolledUsers.map((eu) => (
                <div
                  key={eu.username}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {eu.username}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Letzte Verifizierung: {eu.lastVerified} · {eu.fido2Keys} FIDO2 Key(s) · {eu.smartCards ?? 0} YubiKey Smart-Card(s)
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateTwoFactor({
                          ...state.twoFactor,
                          enrolledUsers: state.twoFactor.enrolledUsers.map((item) =>
                            item.username === eu.username
                              ? { ...item, fido2Keys: item.fido2Keys + 1 }
                              : item
                          ),
                        });
                        onNotify(`Neuer FIDO2/WebAuthn Key für "${eu.username}" registriert.`);
                      }}
                      className="px-2.5 py-1 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200"
                    >
                      + FIDO2 Key
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateTwoFactor({
                          ...state.twoFactor,
                          enrolledUsers: state.twoFactor.enrolledUsers.map((item) =>
                            item.username === eu.username
                              ? { ...item, totpEnabled: !item.totpEnabled }
                              : item
                          ),
                        });
                        onNotify(`TOTP-Status für "${eu.username}" aktualisiert.`);
                      }}
                      className={`px-2.5 py-1 font-semibold rounded-md border ${
                        eu.totpEnabled
                          ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                          : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                      }`}
                    >
                      {eu.totpEnabled ? 'TOTP Aktiv' : 'TOTP Aus'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Authenticator Einrichtung (Bitwarden / Aegis)
              </h3>
              <p className="text-xs text-slate-500">
                Issuer: <span className="font-mono">{state.twoFactor.totpIssuer}</span> · 6 Stellen · 30s SHA-256
              </p>
              <div className="p-3 bg-[#050505] text-emerald-400 font-mono text-xs rounded-lg border border-white/[0.1] break-all">
                {totpSecret
                  ? `otpauth://totp/${state.twoFactor.totpIssuer}:admin?secret=${totpSecret.replace(/-/g, '')}&issuer=${state.twoFactor.totpIssuer}`
                  : 'Host-Secret geschützt (/var/lib/arctisos/totp.json) — „TOTP Secret rotieren“ klicken zum Erzeugen & Anzeigen.'}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Verbleibende Notfall-Recovery-Codes:{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {state.twoFactor.backupCodesRemaining} / 10
                </span>
              </div>
              {generatedRecoveryCodes.length > 0 && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-amber-500/30 space-y-1.5">
                  <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    Einmal-Recovery-Codes (jetzt sicher in Bitwarden speichern — werden nicht erneut angezeigt):
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {generatedRecoveryCodes.map((code) => (
                      <span key={code}>{code}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={twoFaBusy}
                onClick={() => {
                  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
                  let s = '';
                  for (let i = 0; i < 24; i++) {
                    s += chars[Math.floor(Math.random() * chars.length)];
                    if ((i + 1) % 4 === 0 && i < 23) s += '-';
                  }
                  setTotpSecret(s);
                  onNotify('Neues TOTP Shared-Secret generiert (Vorschau).');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${twoFaBusy ? 'animate-spin' : ''}`} />
                TOTP Secret rotieren
              </button>
              <button
                type="button"
                disabled={twoFaBusy}
                onClick={() => {
                  onUpdateTwoFactor({ ...state.twoFactor, backupCodesRemaining: 10 });
                  onNotify('10 neue Einmal-Recovery-Codes generiert (Vorschau).');
                }}
                className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg disabled:opacity-60"
              >
                10 Recovery-Codes neu erzeugen
              </button>
            </div>
          </section>
          </div>
          </>
          )}

          <Hardware2faPanel
            state={state}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onUpdateTwoFactor={onUpdateTwoFactor}
            onNotify={onNotify}
            onRequireAuth={onRequireAuth}
          />
        </div>
      )}

      {/* Modal: Create Local User */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Neuen NAS-Benutzer erstellen
              </h3>
              <button type="button" onClick={() => setShowUserModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Benutzername
                  </label>
                  <input
                    type="text"
                    required
                    value={uName}
                    onChange={(e) => setUName(e.target.value)}
                    placeholder="z. b. a.schmidt"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Primäre Gruppe
                  </label>
                  <input
                    type="text"
                    value={uGroup}
                    onChange={(e) => setUGroup(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Vollständiger Name
                </label>
                <input
                  type="text"
                  required
                  value={uFull}
                  onChange={(e) => setUFull(e.target.value)}
                  placeholder="Anna Schmidt"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  WebGUI Rolle
                </label>
                <select
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as NasUser['webGuiRole'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="Administrator">Administrator</option>
                  <option value="Operator">Operator</option>
                  <option value="Nur Lesen">Nur Lesen</option>
                  <option value="Kein Zugriff">Kein Zugriff</option>
                </select>
              </div>
              <div className="flex items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uSmb}
                    onChange={(e) => setUSmb(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Samba (SMB3) Zugriff</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uSftp}
                    onChange={(e) => setUSftp(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>SFTP Chroot-Jail</span>
                </label>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowUserModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  Benutzer speichern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === 'audit-log' && (
        <AuditLogPanel
          state={state}
          onUpdateAuditConfig={(cfg) => onUpdateAuditConfig?.(cfg)}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}
    </div>
  );
};
