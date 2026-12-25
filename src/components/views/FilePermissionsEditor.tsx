import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  applyFilePermissions,
  fetchFilePermissions,
  FileAclEntry,
  FilePermissionsInfo,
  LiveConnectionMode,
} from '../../utils/liveHostClient';

interface FilePermissionsEditorProps {
  targetPath: string;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  availableUsersFallback?: string[];
  adDomainFallback?: string;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  onSaved?: () => void;
}

interface PermBits {
  ownerR: boolean;
  ownerW: boolean;
  ownerX: boolean;
  groupR: boolean;
  groupW: boolean;
  groupX: boolean;
  otherR: boolean;
  otherW: boolean;
  otherX: boolean;
  setgid: boolean;
  sticky: boolean;
}

function parseOctalToBits(octalStr: string): PermBits {
  const cleaned = String(octalStr || '0755').replace(/[^0-7]/g, '').padStart(4, '0').slice(-4);
  const spec = parseInt(cleaned[0], 8) || 0;
  const u = parseInt(cleaned[1], 8) || 0;
  const g = parseInt(cleaned[2], 8) || 0;
  const o = parseInt(cleaned[3], 8) || 0;
  return {
    setgid: Boolean(spec & 2),
    sticky: Boolean(spec & 1),
    ownerR: Boolean(u & 4),
    ownerW: Boolean(u & 2),
    ownerX: Boolean(u & 1),
    groupR: Boolean(g & 4),
    groupW: Boolean(g & 2),
    groupX: Boolean(g & 1),
    otherR: Boolean(o & 4),
    otherW: Boolean(o & 2),
    otherX: Boolean(o & 1),
  };
}

function bitsToOctal(b: PermBits): string {
  const spec = (b.setgid ? 2 : 0) + (b.sticky ? 1 : 0);
  const u = (b.ownerR ? 4 : 0) + (b.ownerW ? 2 : 0) + (b.ownerX ? 1 : 0);
  const g = (b.groupR ? 4 : 0) + (b.groupW ? 2 : 0) + (b.groupX ? 1 : 0);
  const o = (b.otherR ? 4 : 0) + (b.otherW ? 2 : 0) + (b.otherX ? 1 : 0);
  return `${spec}${u}${g}${o}`;
}

export const FilePermissionsEditor: React.FC<FilePermissionsEditorProps> = ({
  targetPath,
  connectionMode,
  adminToken,
  availableUsersFallback = [],
  adDomainFallback = '',
  onRequireAuth,
  onNotify,
  onSaved,
}) => {
  const isLive = connectionMode === 'live-host';
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [info, setInfo] = useState<FilePermissionsInfo | null>(null);

  const [owner, setOwner] = useState('root');
  const [group, setGroup] = useState('users');
  const [bits, setBits] = useState<PermBits>(() => parseOctalToBits('0775'));
  const [recursive, setRecursive] = useState(false);
  const [aclEntries, setAclEntries] = useState<FileAclEntry[]>([]);
  const [replaceAcl, setReplaceAcl] = useState(false);

  // Add ACL form
  const [newAclType, setNewAclType] = useState<'user' | 'group'>('user');
  const [newAclQualifier, setNewAclQualifier] = useState('');
  const [newAclPerms, setNewAclPerms] = useState('rwx');
  const [newAclDefault, setNewAclDefault] = useState(false);

  const loadPermissions = useCallback(async () => {
    if (!targetPath) return;
    setErrorMsg(null);
    if (!isLive) {
      const fallbackUsers = Array.from(new Set(['root', ...availableUsersFallback])).filter(Boolean);
      const mockInfo: FilePermissionsInfo = {
        ok: true,
        path: targetPath,
        isDir: true,
        owner: fallbackUsers[0] || 'root',
        group: 'users',
        uid: 0,
        gid: 100,
        modeOctal: '0775',
        aclEntries: [],
        availableUsers: fallbackUsers,
        availableGroups: ['root', 'users', 'wheel', 'smbusers', 'sftponly'],
        adLdapUsers: [],
        adLdapGroups: adDomainFallback
          ? [`${adDomainFallback}\\Domain Users`, `${adDomainFallback}\\Domain Admins`]
          : [],
        adDomain: adDomainFallback,
        hasSetfacl: true,
      };
      setInfo(mockInfo);
      setOwner(mockInfo.owner);
      setGroup(mockInfo.group);
      setBits(parseOctalToBits(mockInfo.modeOctal));
      setAclEntries([]);
      return;
    }

    setLoading(true);
    try {
      const data = await fetchFilePermissions(adminToken, targetPath);
      setInfo(data);
      setOwner(data.owner || 'root');
      setGroup(data.group || 'root');
      setBits(parseOctalToBits(data.modeOctal));
      setAclEntries(Array.isArray(data.aclEntries) ? data.aclEntries : []);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Dateiberechtigungen konnten nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [targetPath, isLive, adminToken, availableUsersFallback, onRequireAuth]);

  useEffect(() => {
    void loadPermissions();
  }, [loadPermissions]);

  const modeOctal = bitsToOctal(bits);
  const effectiveAdDomain = info?.adDomain || adDomainFallback || '';
  const adLdapUsersList = Array.from(new Set(info?.adLdapUsers || [])).filter(Boolean);
  const adLdapGroupsList = Array.from(new Set(info?.adLdapGroups || [])).filter(Boolean);
  const usersList = Array.from(
    new Set([...(info?.availableUsers || []), ...adLdapUsersList, ...availableUsersFallback, owner, 'root'])
  ).filter(Boolean);
  const groupsList = Array.from(
    new Set([...(info?.availableGroups || []), ...adLdapGroupsList, group, 'root', 'users', 'wheel', 'sftponly'])
  ).filter(Boolean);

  const handleAddAcl = () => {
    const q = newAclQualifier.trim();
    if (!q) {
      setErrorMsg('Bitte Benutzer- oder Gruppennamen für den ACL-Eintrag angeben.');
      return;
    }
    setErrorMsg(null);
    setAclEntries((prev) => {
      const filtered = prev.filter(
        (e) => !(e.type === newAclType && e.qualifier === q && e.isDefault === newAclDefault)
      );
      return [...filtered, { type: newAclType, qualifier: q, perms: newAclPerms, isDefault: newAclDefault }];
    });
    setNewAclQualifier('');
  };

  const handleRemoveAcl = (idx: number) => {
    setAclEntries((prev) => prev.filter((_, i) => i !== idx));
    setReplaceAcl(true);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (!isLive) {
      onNotify(
        `Vorschau: chown ${owner}:${group} · chmod ${modeOctal}${recursive ? ' -R' : ''} auf ${targetPath} angewendet.`
      );
      onSaved?.();
      return;
    }
    setSaving(true);
    try {
      const res = await applyFilePermissions(adminToken, {
        path: targetPath,
        owner,
        group,
        modeOctal,
        recursive,
        aclEntries,
        replaceAcl,
      });
      if (res.permissions) {
        setInfo(res.permissions);
        setAclEntries(res.permissions.aclEntries || []);
      }
      onNotify(res.message);
      onSaved?.();
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        setErrorMsg(
          err.message === 'ROOT_CONTEXT_REQUIRED'
            ? 'Root-Kontext (sudo -i) erforderlich. Bitte im Admin-Menü aktivieren.'
            : 'Admin-Anmeldung erforderlich.'
        );
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Berechtigungen konnten nicht gespeichert werden.');
      }
    } finally {
      setSaving(false);
    }
  };

  const symbolicMode = [
    info?.isDir === false ? '-' : 'd',
    bits.ownerR ? 'r' : '-',
    bits.ownerW ? 'w' : '-',
    bits.ownerX ? 'x' : '-',
    bits.groupR ? 'r' : '-',
    bits.groupW ? 'w' : '-',
    bits.setgid ? (bits.groupX ? 's' : 'S') : bits.groupX ? 'x' : '-',
    bits.otherR ? 'r' : '-',
    bits.otherW ? 'w' : '-',
    bits.sticky ? (bits.otherX ? 't' : 'T') : bits.otherX ? 'x' : '-',
  ].join('');

  const describeAclPerms = (p: string) => {
    if (p === 'rwx') return { label: 'Vollzugriff (rwx)', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' };
    if (p === 'rwX' || p === 'rw-') return { label: `Lesen / Schreiben (${p})`, cls: 'bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] border-[#0067C0]/30' };
    if (p === 'r-x' || p === 'r--') return { label: `Nur Lesen (${p})`, cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' };
    if (p === '---') return { label: 'Kein Zugriff (---)', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' };
    return { label: p, cls: 'bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.12]' };
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Synology File Station Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08]">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Dateisystem-Objekt (POSIX / ACL)</div>
          <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">{targetPath}</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] px-2.5 py-1 rounded-md bg-white dark:bg-[#171717] border border-slate-200 dark:border-white/[0.1] text-slate-800 dark:text-slate-200">
            {symbolicMode} · {modeOctal}
          </span>
          <button
            type="button"
            onClick={() => void loadPermissions()}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Owner & Group (Synology Allgemein-Zeile) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50/70 dark:bg-[#0F0F0F] border border-slate-200 dark:border-white/[0.08]">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Besitzer (Owner)
          </label>
          <select
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            className="w-full px-3 py-1.5 font-mono rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100"
          >
            {usersList.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Besitzergruppe (Group)
          </label>
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="w-full px-3 py-1.5 font-mono rounded-lg bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100"
          >
            {groupsList.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* POSIX Permission Matrix (DSM / QTS Card) */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] overflow-hidden bg-white dark:bg-[#080808]">
        <div className="px-3.5 py-2.5 bg-slate-100/80 dark:bg-[#121212] border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            Basis-Dateirechte (POSIX / chmod)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBits(parseOctalToBits('0770'))}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#181818] hover:border-[#0067C0] text-slate-700 dark:text-slate-200"
            >
              Privat (0770)
            </button>
            <button
              type="button"
              onClick={() => setBits(parseOctalToBits('2775'))}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#181818] hover:border-[#0067C0] text-slate-700 dark:text-slate-200"
            >
              Team-Share (2775)
            </button>
            <button
              type="button"
              onClick={() => setBits(parseOctalToBits('0755'))}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#181818] hover:border-[#0067C0] text-slate-700 dark:text-slate-200"
            >
              Standard (0755)
            </button>
          </div>
        </div>
        <div className="p-3.5">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <th className="pb-2 font-semibold">Ebene</th>
                <th className="pb-2 font-semibold text-center w-28">Lesen (r)</th>
                <th className="pb-2 font-semibold text-center w-28">Schreiben (w)</th>
                <th className="pb-2 font-semibold text-center w-36">Ausführen / Öffnen (x)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              <tr>
                <td className="py-2 font-medium text-slate-800 dark:text-slate-200">
                  Besitzer <span className="font-mono text-slate-500">({owner})</span>
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.ownerR}
                    onChange={(e) => setBits((b) => ({ ...b, ownerR: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.ownerW}
                    onChange={(e) => setBits((b) => ({ ...b, ownerW: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.ownerX}
                    onChange={(e) => setBits((b) => ({ ...b, ownerX: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
              </tr>
              <tr>
                <td className="py-2 font-medium text-slate-800 dark:text-slate-200">
                  Gruppe <span className="font-mono text-slate-500">({group})</span>
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.groupR}
                    onChange={(e) => setBits((b) => ({ ...b, groupR: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.groupW}
                    onChange={(e) => setBits((b) => ({ ...b, groupW: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.groupX}
                    onChange={(e) => setBits((b) => ({ ...b, groupX: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
              </tr>
              <tr>
                <td className="py-2 font-medium text-slate-800 dark:text-slate-200">Andere (Sonstige)</td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.otherR}
                    onChange={(e) => setBits((b) => ({ ...b, otherR: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.otherW}
                    onChange={(e) => setBits((b) => ({ ...b, otherW: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    checked={bits.otherX}
                    onChange={(e) => setBits((b) => ({ ...b, otherX: e.target.checked }))}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                </td>
              </tr>
            </tbody>
          </table>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={bits.setgid}
                onChange={(e) => setBits((b) => ({ ...b, setgid: e.target.checked }))}
                className="accent-[#0067C0]"
              />
              SetGID (Gruppe an neue Dateien vererben)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={bits.sticky}
                onChange={(e) => setBits((b) => ({ ...b, sticky: e.target.checked }))}
                className="accent-[#0067C0]"
              />
              Sticky Bit (nur Besitzer darf löschen)
            </label>
          </div>
        </div>
      </div>

      {/* Extended POSIX ACLs (Synology DSM / QNAP QTS Tabular ACL View) */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] overflow-hidden bg-white dark:bg-[#080808]">
        <div className="px-3.5 py-2.5 bg-slate-100/80 dark:bg-[#121212] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
            <Users className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Erweiterte Dateisystem-Berechtigungen (Windows / POSIX ACL)
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {aclEntries.length} Einträge
          </span>
        </div>

        <div className="p-3.5 space-y-3">
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 px-3">Benutzer / Gruppe</th>
                  <th className="py-2 px-2">Typ</th>
                  <th className="py-2 px-2">Berechtigung</th>
                  <th className="py-2 px-2">Gilt für</th>
                  <th className="py-2 px-3 text-right w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {aclEntries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-5 px-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
                      Keine erweiterten ACL-Regeln definiert — es gelten die obigen POSIX-Basisrechte.
                    </td>
                  </tr>
                ) : (
                  aclEntries.map((entry, idx) => {
                    const permBadge = describeAclPerms(entry.perms);
                    const isAd = entry.qualifier.includes('\\') || entry.qualifier.includes('@');
                    return (
                      <tr
                        key={`${entry.type}-${entry.qualifier}-${entry.isDefault ? 'd' : 'a'}-${idx}`}
                        className="hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {entry.type === 'group' && !isAd ? `@${entry.qualifier}` : entry.qualifier}
                        </td>
                        <td className="py-2 px-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {isAd
                            ? 'AD / LDAP'
                            : entry.type === 'user'
                            ? 'Lokaler Benutzer'
                            : 'Lokale Gruppe'}
                        </td>
                        <td className="py-2 px-2">
                          <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${permBadge.cls}`}>
                            {permBadge.label}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {entry.isDefault ? 'Unterordner & neue Dateien (Vererbt)' : 'Dieser Ordner / Datei'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveAcl(idx)}
                            className="p-1 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                            title="ACL-Eintrag entfernen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Add ACL entry row (Synology "Erstellen") */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#101010] border border-slate-200 dark:border-white/[0.08] space-y-2.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Neue ACL-Regel hinzufügen (Benutzer · Lokale Gruppe · AD/LDAP-Gruppe)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <select
                value={newAclType}
                onChange={(e) => setNewAclType(e.target.value as 'user' | 'group')}
                className="sm:col-span-3 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#161616] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100"
              >
                <option value="user">Benutzer (u:)</option>
                <option value="group">Gruppe / AD-LDAP (g:)</option>
              </select>
              <input
                type="text"
                list={newAclType === 'user' ? 'arctis-acl-users' : 'arctis-acl-groups'}
                value={newAclQualifier}
                onChange={(e) => setNewAclQualifier(e.target.value)}
                placeholder={
                  newAclType === 'user'
                    ? 'Benutzer oder DOMAIN\\Benutzer'
                    : effectiveAdDomain
                    ? `Gruppe oder ${effectiveAdDomain}\\Domain Users`
                    : 'Lokale oder AD/LDAP-Gruppe (z. B. CORP\\IT-Admins)'
                }
                className="sm:col-span-4 px-2.5 py-1.5 font-mono rounded-md bg-white dark:bg-[#161616] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100"
              />
              <datalist id="arctis-acl-users">
                {usersList.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              <datalist id="arctis-acl-groups">
                {groupsList.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
              <select
                value={newAclPerms}
                onChange={(e) => setNewAclPerms(e.target.value)}
                className="sm:col-span-3 px-2.5 py-1.5 font-mono rounded-md bg-white dark:bg-[#161616] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100"
              >
                <option value="rwx">Vollzugriff (rwx)</option>
                <option value="rwX">Lesen &amp; Schreiben (rwX)</option>
                <option value="r-x">Nur Lesen (r-x)</option>
                <option value="---">Kein Zugriff (---)</option>
              </select>
              <button
                type="button"
                onClick={handleAddAcl}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md bg-[#0067C0] hover:bg-[#00549e] text-white font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Erstellen
              </button>
            </div>

            {info?.isDir && (
              <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={newAclDefault}
                  onChange={(e) => setNewAclDefault(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                Als Standard-ACL (Vererbung) für neu erstellte Unterordner &amp; Dateien anlegen
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Synology DSM Inheritance & Apply Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
        <div className="flex flex-col gap-1.5">
          {info?.isDir !== false && (
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-800 dark:text-slate-100 font-medium">
              <input
                type="checkbox"
                checked={recursive}
                onChange={(e) => setRecursive(e.target.checked)}
                className="accent-[#0067C0]"
              />
              Auf diesen Ordner, die Unterordner und Dateien anwenden (-R)
            </label>
          )}
          <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-slate-500 dark:text-slate-400">
            <input
              type="checkbox"
              checked={replaceAcl}
              onChange={(e) => setReplaceAcl(e.target.checked)}
              className="accent-[#0067C0]"
            />
            Bestehende erweiterte ACLs vorher bereinigen (setfacl -b)
          </label>
        </div>

        <div className="flex items-center gap-2">
          {isLive && !adminToken && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-[#0067C0] dark:text-[#4CC2FF]"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin-Login
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {saving ? 'Wende an...' : 'Dateirechte speichern'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface FilePermissionsModalProps extends FilePermissionsEditorProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
}

export const FilePermissionsModal: React.FC<FilePermissionsModalProps> = ({
  isOpen,
  onClose,
  title,
  ...editorProps
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {title || 'Datei- & Ordnerberechtigungen (POSIX / ACL)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          <FilePermissionsEditor {...editorProps} />
        </div>
      </div>
    </div>
  );
};
