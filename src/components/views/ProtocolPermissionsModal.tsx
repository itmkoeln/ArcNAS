import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FolderLock,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ShareAclEntry } from '../../types/nas';
import { LiveConnectionMode, fetchFilePermissions } from '../../utils/liveHostClient';
import { FilePermissionsEditor } from './FilePermissionsEditor';
import {
  PrincipalKind,
  SynologyPermissionMatrix,
  deriveShareListsFromAclRules,
  seedAclRulesFromLegacyLists,
} from './SynologyPermissionMatrix';

export interface ShareAccessLists {
  validUsers: string[];
  validGroups: string[];
  adLdapGroups: string[];
  readList: string[];
  invalidUsers?: string[];
  aclRules?: ShareAclEntry[];
  applyAclRecursive?: boolean;
}

interface ProtocolPermissionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  protocolLabel: string;
  itemName: string;
  targetPath: string;
  initialAccess: ShareAccessLists;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  availableUsers: string[];
  adDomain?: string;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  /** Optional protocol-specific fields rendered in the Allgemein/Optionen tab */
  renderPropertiesForm?: () => React.ReactNode;
  onSaveShareAccess: (access: ShareAccessLists) => void;
}

function dedupe(arr: string[]): string[] {
  return Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean)));
}

export const ProtocolPermissionsModal: React.FC<ProtocolPermissionsModalProps> = ({
  isOpen,
  onClose,
  protocolLabel,
  itemName,
  targetPath,
  initialAccess,
  connectionMode,
  adminToken,
  availableUsers,
  adDomain = '',
  onRequireAuth,
  onNotify,
  renderPropertiesForm,
  onSaveShareAccess,
}) => {
  const [tab, setTab] = useState<'permissions' | 'general' | 'file'>('permissions');
  const [aclRules, setAclRules] = useState<ShareAclEntry[]>([]);
  const [applyRecursive, setApplyRecursive] = useState<boolean>(
    initialAccess.applyAclRecursive !== false
  );

  const [hostUsers, setHostUsers] = useState<string[]>([]);
  const [hostGroups, setHostGroups] = useState<string[]>([
    'users',
    'wheel',
    'smbusers',
    'sftponly',
    'storage',
  ]);
  const [hostAdGroups, setHostAdGroups] = useState<string[]>([]);
  const [detectedAdDomain, setDetectedAdDomain] = useState(adDomain);
  const [customUsers, setCustomUsers] = useState<string[]>([]);
  const [customGroups, setCustomGroups] = useState<string[]>([]);
  const [customAdGroups, setCustomAdGroups] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setTab('permissions');
    setAclRules(
      seedAclRulesFromLegacyLists({
        aclRules: initialAccess.aclRules,
        validUsers: initialAccess.validUsers,
        validGroups: initialAccess.validGroups,
        adLdapGroups: initialAccess.adLdapGroups,
        readList: initialAccess.readList,
        invalidUsers: initialAccess.invalidUsers,
        prefixGroupWithAt: false,
      })
    );
    setApplyRecursive(initialAccess.applyAclRecursive !== false);
    setDetectedAdDomain(adDomain);
    setCustomUsers([]);
    setCustomGroups([]);
    setCustomAdGroups([]);

    if (connectionMode === 'live-host' && targetPath) {
      void fetchFilePermissions(adminToken, targetPath)
        .then((info) => {
          if (info.availableUsers.length) setHostUsers(info.availableUsers);
          if (info.availableGroups.length) setHostGroups(info.availableGroups);
          if (info.adLdapGroups.length) setHostAdGroups(info.adLdapGroups);
          if (info.adDomain) setDetectedAdDomain(info.adDomain);
        })
        .catch(() => {
          // Non-fatal fallback lists remain available
        });
    }
  }, [isOpen, targetPath, connectionMode, adminToken, adDomain, initialAccess]);

  const allLocalUsers = useMemo(
    () =>
      dedupe([
        ...availableUsers,
        ...hostUsers,
        ...initialAccess.validUsers,
        ...customUsers,
      ]).filter((u) => u !== 'root'),
    [availableUsers, hostUsers, initialAccess.validUsers, customUsers]
  );

  const allLocalGroups = useMemo(
    () =>
      dedupe([
        'users',
        'wheel',
        'smbusers',
        'sftponly',
        'storage',
        ...hostGroups,
        ...initialAccess.validGroups,
        ...customGroups,
      ]),
    [hostGroups, initialAccess.validGroups, customGroups]
  );

  const allAdGroups = useMemo(
    () =>
      dedupe([
        ...hostAdGroups,
        ...initialAccess.adLdapGroups,
        ...customAdGroups,
        ...(detectedAdDomain
          ? [
              `${detectedAdDomain}\\Domain Users`,
              `${detectedAdDomain}\\Domain Admins`,
              `${detectedAdDomain}\\NAS-RW`,
            ]
          : []),
      ]),
    [hostAdGroups, initialAccess.adLdapGroups, customAdGroups, detectedAdDomain]
  );

  if (!isOpen) return null;

  const handleAddCustom = (name: string, kind: PrincipalKind) => {
    const clean = name.replace(/^@/, '');
    if (kind === 'user') setCustomUsers((p) => dedupe([...p, clean]));
    else if (kind === 'group') setCustomGroups((p) => dedupe([...p, clean]));
    else setCustomAdGroups((p) => dedupe([...p, clean]));
  };

  const handleSave = () => {
    const derived = deriveShareListsFromAclRules(aclRules, false);
    onSaveShareAccess({
      validUsers: derived.validUsers,
      validGroups: derived.validGroups,
      adLdapGroups: derived.adLdapGroups,
      readList: derived.readList,
      invalidUsers: derived.invalidUsers,
      aclRules,
      applyAclRecursive: applyRecursive,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden rounded-xl bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] shadow-2xl">
        {/* Synology DSM / Windows ACL Window Header */}
        <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-[#101010] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                Freigabe &amp; Windows-ACL bearbeiten — {protocolLabel} · {itemName}
              </h3>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {targetPath}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Dialog schließen"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Navigation Tabs */}
        <div className="px-5 pt-2 bg-slate-50/40 dark:bg-[#0D0D0D] border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-1 shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('permissions')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
              tab === 'permissions'
                ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Berechtigungen (Windows ACL)
          </button>
          {renderPropertiesForm && (
            <button
              type="button"
              onClick={() => setTab('general')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                tab === 'general'
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Allgemein &amp; Protokoll
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('file')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
              tab === 'file'
                ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FolderLock className="w-3.5 h-3.5" />
            Dateisystem (POSIX / ACL)
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'permissions' && (
            <SynologyPermissionMatrix
              protocolName={protocolLabel}
              localUsers={allLocalUsers}
              localGroups={allLocalGroups}
              adGroups={allAdGroups}
              adDomain={detectedAdDomain}
              aclRules={aclRules}
              applyRecursive={applyRecursive}
              onChangeApplyRecursive={setApplyRecursive}
              onChangeRules={setAclRules}
              onAddCustomPrincipal={handleAddCustom}
              onResetAll={() => setAclRules([])}
            />
          )}

          {tab === 'general' && renderPropertiesForm && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08]">
                {renderPropertiesForm()}
              </div>
            </div>
          )}

          {tab === 'file' && (
            <FilePermissionsEditor
              targetPath={targetPath}
              connectionMode={connectionMode}
              adminToken={adminToken}
              availableUsersFallback={availableUsers}
              adDomainFallback={detectedAdDomain}
              onRequireAuth={onRequireAuth}
              onNotify={onNotify}
            />
          )}
        </div>

        {/* Sticky Footer */}
        {tab !== 'file' && (
          <div className="px-5 py-3 bg-slate-50/80 dark:bg-[#101010] border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-end gap-2 shrink-0 text-xs">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Speichern &amp; ACL anwenden
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
