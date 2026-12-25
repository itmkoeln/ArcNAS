import React, { useMemo, useState } from 'react';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';
import {
  Ban,
  Building2,
  Check,
  Crown,
  Eye,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { ShareAclEntry, ShareWindowsAclPermissions } from '../../types/nas';

export type PrincipalKind = 'user' | 'group' | 'ad-group';
export type AccessLevel = 'none' | 'ro' | 'rw' | 'admin' | 'deny';
export type AclPresetId = 'none' | 'ro' | 'rx' | 'rw' | 'modify' | 'full' | 'deny';

export function emptyWindowsAclPermissions(): ShareWindowsAclPermissions {
  return {
    fullControl: false,
    modify: false,
    readExecute: false,
    listFolder: false,
    read: false,
    write: false,
    delete: false,
    changePermissions: false,
  };
}

export function hasAnyWindowsPermission(p: ShareWindowsAclPermissions): boolean {
  return (
    p.fullControl ||
    p.modify ||
    p.readExecute ||
    p.listFolder ||
    p.read ||
    p.write ||
    p.delete ||
    p.changePermissions
  );
}

export function presetToWindowsAclPermissions(preset: AclPresetId): {
  effect: 'allow' | 'deny';
  permissions: ShareWindowsAclPermissions;
} {
  if (preset === 'deny') {
    return {
      effect: 'deny',
      permissions: {
        fullControl: true,
        modify: true,
        readExecute: true,
        listFolder: true,
        read: true,
        write: true,
        delete: true,
        changePermissions: true,
      },
    };
  }
  if (preset === 'full') {
    return {
      effect: 'allow',
      permissions: {
        fullControl: true,
        modify: true,
        readExecute: true,
        listFolder: true,
        read: true,
        write: true,
        delete: true,
        changePermissions: true,
      },
    };
  }
  if (preset === 'modify') {
    return {
      effect: 'allow',
      permissions: {
        fullControl: false,
        modify: true,
        readExecute: true,
        listFolder: true,
        read: true,
        write: true,
        delete: true,
        changePermissions: false,
      },
    };
  }
  if (preset === 'rw') {
    return {
      effect: 'allow',
      permissions: {
        fullControl: false,
        modify: false,
        readExecute: true,
        listFolder: true,
        read: true,
        write: true,
        delete: false,
        changePermissions: false,
      },
    };
  }
  if (preset === 'rx') {
    return {
      effect: 'allow',
      permissions: {
        fullControl: false,
        modify: false,
        readExecute: true,
        listFolder: true,
        read: true,
        write: false,
        delete: false,
        changePermissions: false,
      },
    };
  }
  if (preset === 'ro') {
    return {
      effect: 'allow',
      permissions: {
        fullControl: false,
        modify: false,
        readExecute: false,
        listFolder: true,
        read: true,
        write: false,
        delete: false,
        changePermissions: false,
      },
    };
  }
  return {
    effect: 'allow',
    permissions: emptyWindowsAclPermissions(),
  };
}

export function normalizePrincipalId(
  raw: string,
  kind: PrincipalKind,
  prefixGroupWithAt: boolean
): string {
  const bare = raw.trim().replace(/^@/, '');
  if (!bare) return '';
  if (kind === 'user') return bare;
  return prefixGroupWithAt ? `@${bare}` : bare;
}

export function computePosixTripleFromRule(rule?: ShareAclEntry): string {
  if (!rule || !hasAnyWindowsPermission(rule.permissions)) return '---';
  if (rule.effect === 'deny') return '---';
  const p = rule.permissions;
  const r = p.fullControl || p.modify || p.read || p.readExecute || p.listFolder ? 'r' : '-';
  const w = p.fullControl || p.modify || p.write || p.delete || p.changePermissions ? 'w' : '-';
  const x = p.fullControl || p.modify || p.readExecute || p.listFolder ? 'x' : '-';
  return `${r}${w}${x}`;
}

export function computeNfs4MaskFromRule(rule?: ShareAclEntry): string {
  if (!rule || !hasAnyWindowsPermission(rule.permissions)) return 'none';
  const p = rule.permissions;
  const tag = rule.effect === 'deny' ? 'D' : 'A';
  const inheritFlags =
    rule.applyTo === 'this-and-sub'
      ? 'fd'
      : rule.applyTo === 'files-only'
      ? 'f'
      : rule.applyTo === 'folders-only'
      ? 'd'
      : '';
  let perms = '';
  if (p.fullControl) {
    perms = 'rwaDdxtTnNcCoy';
  } else {
    if (p.read || p.listFolder) perms += 'rtTn';
    if (p.write || p.modify) perms += 'waTN';
    if (p.delete || p.modify) perms += 'Dd';
    if (p.readExecute || p.listFolder) perms += 'x';
    if (p.changePermissions) perms += 'cCoy';
    if (!perms) perms = 'r';
  }
  const who = rule.kind === 'user' ? rule.principal.replace(/^@/, '') : `${rule.principal.replace(/^@/, '')}:g`;
  return `${tag}:${inheritFlags}:${who}:${perms}`;
}

export function describeEffectiveAcl(rule?: ShareAclEntry): {
  label: string;
  posix: string;
  tone: 'deny' | 'admin' | 'rw' | 'ro' | 'custom' | 'none';
} {
  if (!rule || !hasAnyWindowsPermission(rule.permissions)) {
    return { label: 'Kein Zugriff', posix: '---', tone: 'none' };
  }
  if (rule.effect === 'deny') {
    return { label: 'Verweigert (Deny)', posix: '---', tone: 'deny' };
  }
  const p = rule.permissions;
  const posix = computePosixTripleFromRule(rule);
  if (p.fullControl || p.changePermissions) {
    return { label: 'Vollzugriff', posix, tone: 'admin' };
  }
  if (p.modify || (p.read && p.write && p.delete)) {
    return { label: 'Ändern (RWXD)', posix, tone: 'rw' };
  }
  if (p.read && p.write) {
    return { label: 'Lesen / Schreiben', posix, tone: 'rw' };
  }
  if (p.read && p.readExecute) {
    return { label: 'Lesen & Ausführen', posix, tone: 'ro' };
  }
  if (p.read || p.listFolder) {
    return { label: 'Nur Lesen', posix, tone: 'ro' };
  }
  return { label: 'Benutzerdefiniert', posix, tone: 'custom' };
}

export function seedAclRulesFromLegacyLists(opts: {
  aclRules?: ShareAclEntry[];
  validUsers?: string[];
  validGroups?: string[];
  adLdapGroups?: string[];
  writeList?: string[];
  readList?: string[];
  adminUsers?: string[];
  invalidUsers?: string[];
  readonlyDefault?: boolean;
  prefixGroupWithAt?: boolean;
}): ShareAclEntry[] {
  if (Array.isArray(opts.aclRules) && opts.aclRules.length > 0) {
    return opts.aclRules.map((r) => ({
      ...r,
      principal: normalizePrincipalId(r.principal, r.kind, Boolean(opts.prefixGroupWithAt)),
      permissions: { ...emptyWindowsAclPermissions(), ...(r.permissions || {}) },
    }));
  }

  const byKey = new Map<string, ShareAclEntry>();
  const prefix = Boolean(opts.prefixGroupWithAt);

  const inferKind = (raw: string, fallback: PrincipalKind): PrincipalKind => {
    const bare = raw.trim().replace(/^@/, '');
    if (bare.includes('\\') || bare.includes('@')) return 'ad-group';
    if (raw.trim().startsWith('@')) return 'group';
    return fallback;
  };

  const upsert = (raw: string, fallbackKind: PrincipalKind, preset: AclPresetId) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const kind = inferKind(trimmed, fallbackKind);
    const principal = normalizePrincipalId(trimmed, kind, prefix);
    const key = `${kind}:${principal.replace(/^@/, '').toLowerCase()}`;
    const { effect, permissions } = presetToWindowsAclPermissions(preset);
    byKey.set(key, {
      principal,
      kind,
      effect,
      applyTo: 'this-and-sub',
      inherit: true,
      permissions,
    });
  };

  const defaultPreset: AclPresetId = opts.readonlyDefault ? 'rx' : 'modify';
  (opts.validUsers || []).forEach((u) => upsert(u, 'user', defaultPreset));
  (opts.validGroups || []).forEach((g) => upsert(g, 'group', defaultPreset));
  (opts.adLdapGroups || []).forEach((ag) => upsert(ag, 'ad-group', defaultPreset));
  (opts.readList || []).forEach((r) => upsert(r, r.startsWith('@') ? 'group' : 'user', 'rx'));
  (opts.writeList || []).forEach((w) => upsert(w, w.startsWith('@') ? 'group' : 'user', 'modify'));
  (opts.adminUsers || []).forEach((a) => upsert(a, a.startsWith('@') ? 'group' : 'user', 'full'));
  (opts.invalidUsers || []).forEach((d) => upsert(d, d.startsWith('@') ? 'group' : 'user', 'deny'));

  return Array.from(byKey.values());
}

export function deriveShareListsFromAclRules(
  rules: ShareAclEntry[],
  prefixGroupWithAt: boolean
): {
  validUsers: string[];
  validGroups: string[];
  adLdapGroups: string[];
  writeList: string[];
  readList: string[];
  adminUsers: string[];
  invalidUsers: string[];
} {
  const validUsers: string[] = [];
  const validGroups: string[] = [];
  const adLdapGroups: string[] = [];
  const writeList: string[] = [];
  const readList: string[] = [];
  const adminUsers: string[] = [];
  const invalidUsers: string[] = [];

  const pushUnique = (arr: string[], val: string) => {
    if (val && !arr.includes(val)) arr.push(val);
  };

  for (const rule of rules) {
    if (!hasAnyWindowsPermission(rule.permissions)) continue;
    const bare = rule.principal.trim().replace(/^@/, '');
    if (!bare) continue;
    const smbId = rule.kind === 'user' ? bare : `@${bare}`;
    const protoId = normalizePrincipalId(bare, rule.kind, prefixGroupWithAt);

    if (rule.effect === 'deny') {
      pushUnique(invalidUsers, prefixGroupWithAt ? smbId : rule.kind === 'group' ? `@${bare}` : bare);
      continue;
    }

    const p = rule.permissions;
    const canWrite = p.fullControl || p.modify || p.write || p.delete || p.changePermissions;
    const canAdmin = p.fullControl || p.changePermissions;

    if (prefixGroupWithAt) {
      // SMB mode: validUsers holds all allowed principals (@group / user / @DOMAIN\Group)
      pushUnique(validUsers, smbId);
      if (canAdmin) {
        pushUnique(adminUsers, smbId);
        pushUnique(writeList, smbId);
      } else if (canWrite) {
        pushUnique(writeList, smbId);
      } else {
        pushUnique(readList, smbId);
      }
    } else {
      // NFS / SFTP / WebDAV / S3 / AFP mode: separate validUsers, validGroups, adLdapGroups, readList
      if (canWrite) {
        if (rule.kind === 'user') pushUnique(validUsers, bare);
        else if (rule.kind === 'group') pushUnique(validGroups, bare);
        else pushUnique(adLdapGroups, bare);
      } else {
        pushUnique(readList, rule.kind === 'group' ? `@${bare}` : protoId);
      }
    }
  }

  return { validUsers, validGroups, adLdapGroups, writeList, readList, adminUsers, invalidUsers };
}

interface SynologyPermissionMatrixProps {
  protocolName?: string;
  localUsers: string[];
  localGroups: string[];
  adGroups: string[];
  adDomain?: string;
  aclRules: ShareAclEntry[];
  /** Prefix groups with '@' in canonical IDs (true for SMB, false for NFS/SFTP/other) */
  prefixGroupWithAt?: boolean;
  /** Optional recursive POSIX/NFSv4 ACL propagation flag */
  applyRecursive?: boolean;
  onChangeApplyRecursive?: (next: boolean) => void;
  onChangeRules: (nextRules: ShareAclEntry[]) => void;
  onAddCustomPrincipal?: (name: string, kind: PrincipalKind) => void;
  onResetAll?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

type ScopeFilter = 'all' | 'user' | 'group' | 'ad-group';

interface MatrixRow {
  id: string;
  bare: string;
  kind: PrincipalKind;
  sourceLabel: string;
  rule?: ShareAclEntry;
}

const ACL_COLUMNS: Array<{
  key: keyof ShareWindowsAclPermissions;
  shortLabel: string;
  fullLabel: string;
}> = [
  { key: 'fullControl', shortLabel: 'Vollzugriff', fullLabel: 'Vollzugriff (Full Control)' },
  { key: 'modify', shortLabel: 'Ändern', fullLabel: 'Ändern (Modify: Lesen, Schreiben, Ausführen, Löschen)' },
  { key: 'readExecute', shortLabel: 'Lesen & Ausf.', fullLabel: 'Lesen & Ausführen / Ordner durchqueren' },
  { key: 'listFolder', shortLabel: 'Auflisten', fullLabel: 'Ordnerinhalt auflisten (List Folder)' },
  { key: 'read', shortLabel: 'Lesen', fullLabel: 'Lesen (Read)' },
  { key: 'write', shortLabel: 'Schreiben', fullLabel: 'Schreiben (Write / Dateien & Ordner erstellen)' },
  { key: 'delete', shortLabel: 'Löschen', fullLabel: 'Löschen (Delete / Unterordner & Dateien löschen)' },
  { key: 'changePermissions', shortLabel: 'ACL / Besitz', fullLabel: 'Berechtigungen ändern & Besitz übernehmen' },
];

export const SynologyPermissionMatrix: React.FC<SynologyPermissionMatrixProps> = ({
  protocolName = 'SMB / NFS / SFTP',
  localUsers,
  localGroups,
  adGroups,
  adDomain = '',
  aclRules,
  prefixGroupWithAt = false,
  applyRecursive = true,
  onChangeApplyRecursive,
  onChangeRules,
  onAddCustomPrincipal,
  onResetAll,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [addKind, setAddKind] = useState<PrincipalKind>('ad-group');
  const [addName, setAddName] = useState('');
  const [addPreset, setAddPreset] = useState<AclPresetId>('modify');

  const ruleLookup = useMemo(() => {
    const map = new Map<string, ShareAclEntry>();
    for (const r of aclRules) {
      const bare = r.principal.trim().replace(/^@/, '').toLowerCase();
      map.set(`${r.kind}:${bare}`, r);
      map.set(bare, r);
    }
    return map;
  }, [aclRules]);

  const rows = useMemo<MatrixRow[]>(() => {
    const out: MatrixRow[] = [];
    const seen = new Set<string>();

    const pushRow = (rawName: string, kind: PrincipalKind) => {
      const bare = rawName.trim().replace(/^@/, '');
      if (!bare) return;
      const dedupeKey = `${kind}:${bare.toLowerCase()}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);

      const id = normalizePrincipalId(bare, kind, prefixGroupWithAt);
      const rule = ruleLookup.get(dedupeKey) ?? ruleLookup.get(bare.toLowerCase());

      out.push({
        id,
        bare,
        kind,
        sourceLabel:
          kind === 'user'
            ? 'Lokaler Benutzer'
            : kind === 'group'
            ? 'Lokale Gruppe'
            : adDomain
            ? `AD / LDAP · ${adDomain}`
            : 'AD / LDAP-Gruppe',
        rule,
      });
    };

    localUsers.forEach((u) => pushRow(u, 'user'));
    localGroups.forEach((g) => pushRow(g, 'group'));
    adGroups.forEach((ag) => pushRow(ag, 'ad-group'));
    aclRules.forEach((r) => pushRow(r.principal, r.kind));

    return out;
  }, [localUsers, localGroups, adGroups, adDomain, aclRules, ruleLookup, prefixGroupWithAt]);

  const counts = useMemo(() => {
    let user = 0;
    let group = 0;
    let ad = 0;
    let allowCount = 0;
    let denyCount = 0;
    let fullCount = 0;
    for (const r of rows) {
      if (r.kind === 'user') user++;
      else if (r.kind === 'group') group++;
      else ad++;
      if (r.rule && hasAnyWindowsPermission(r.rule.permissions)) {
        if (r.rule.effect === 'deny') denyCount++;
        else {
          allowCount++;
          if (r.rule.permissions.fullControl) fullCount++;
        }
      }
    }
    return { user, group, ad, total: rows.length, allowCount, denyCount, fullCount };
  }, [rows]);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (scope !== 'all' && r.kind !== scope) return false;
      if (q && !r.bare.toLowerCase().includes(q) && !r.sourceLabel.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, scope, query]);

  const upsertRule = (row: MatrixRow, nextRule: ShareAclEntry | null) => {
    const targetBare = row.bare.toLowerCase();
    const filtered = aclRules.filter(
      (r) => !(r.kind === row.kind && r.principal.replace(/^@/, '').toLowerCase() === targetBare)
    );
    if (nextRule && hasAnyWindowsPermission(nextRule.permissions)) {
      onChangeRules([...filtered, nextRule]);
    } else {
      onChangeRules(filtered);
    }
  };

  const handleToggleBit = (row: MatrixRow, bit: keyof ShareWindowsAclPermissions) => {
    const existing = row.rule ?? {
      principal: row.id,
      kind: row.kind,
      effect: 'allow' as const,
      applyTo: 'this-and-sub' as const,
      inherit: true,
      permissions: emptyWindowsAclPermissions(),
    };
    const nextVal = !existing.permissions[bit];
    let nextPerms: ShareWindowsAclPermissions = { ...existing.permissions, [bit]: nextVal };

    if (bit === 'fullControl') {
      nextPerms = nextVal
        ? presetToWindowsAclPermissions('full').permissions
        : emptyWindowsAclPermissions();
    } else if (bit === 'modify') {
      if (nextVal) {
        nextPerms = {
          ...nextPerms,
          modify: true,
          readExecute: true,
          listFolder: true,
          read: true,
          write: true,
          delete: true,
        };
      } else {
        nextPerms = {
          ...nextPerms,
          fullControl: false,
          modify: false,
          write: false,
          delete: false,
        };
      }
    } else if (bit === 'readExecute') {
      if (nextVal) {
        nextPerms = { ...nextPerms, readExecute: true, listFolder: true, read: true };
      } else {
        nextPerms = { ...nextPerms, fullControl: false, modify: false, readExecute: false };
      }
    } else {
      // Re-evaluate aggregate flags when toggling an individual bit
      if (!nextVal) {
        nextPerms.fullControl = false;
        if (bit === 'read' || bit === 'write' || bit === 'delete' || bit === 'listFolder') {
          nextPerms.modify = false;
        }
      } else {
        if (
          nextPerms.read &&
          nextPerms.write &&
          nextPerms.delete &&
          nextPerms.readExecute &&
          nextPerms.listFolder
        ) {
          nextPerms.modify = true;
          if (nextPerms.changePermissions) {
            nextPerms.fullControl = true;
          }
        }
      }
    }

    upsertRule(row, {
      ...existing,
      principal: row.id,
      kind: row.kind,
      permissions: nextPerms,
    });
  };

  const handleToggleEffect = (row: MatrixRow) => {
    const existing = row.rule;
    if (!existing || !hasAnyWindowsPermission(existing.permissions)) {
      const denied = presetToWindowsAclPermissions('deny');
      upsertRule(row, {
        principal: row.id,
        kind: row.kind,
        effect: 'deny',
        applyTo: 'this-and-sub',
        inherit: true,
        permissions: denied.permissions,
      });
      return;
    }
    const nextEffect = existing.effect === 'allow' ? 'deny' : 'allow';
    upsertRule(row, {
      ...existing,
      effect: nextEffect,
    });
  };

  const handleChangeApplyTo = (row: MatrixRow, applyTo: ShareAclEntry['applyTo']) => {
    const existing = row.rule ?? {
      principal: row.id,
      kind: row.kind,
      effect: 'allow' as const,
      applyTo,
      inherit: applyTo !== 'this-only',
      permissions: presetToWindowsAclPermissions('rx').permissions,
    };
    upsertRule(row, {
      ...existing,
      applyTo,
      inherit: applyTo !== 'this-only',
    });
  };

  const handleQuickPreset = (row: MatrixRow, preset: AclPresetId) => {
    if (preset === 'none') {
      upsertRule(row, null);
      return;
    }
    const built = presetToWindowsAclPermissions(preset);
    upsertRule(row, {
      principal: row.id,
      kind: row.kind,
      effect: built.effect,
      applyTo: row.rule?.applyTo || 'this-and-sub',
      inherit: (row.rule?.applyTo || 'this-and-sub') !== 'this-only',
      permissions: built.permissions,
    });
  };

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = addName.trim().replace(/^@/, '');
    if (!cleaned) return;
    const canonical = normalizePrincipalId(cleaned, addKind, prefixGroupWithAt);
    onAddCustomPrincipal?.(cleaned, addKind);
    const built = presetToWindowsAclPermissions(addPreset);
    const filtered = aclRules.filter(
      (r) => !(r.kind === addKind && r.principal.replace(/^@/, '').toLowerCase() === cleaned.toLowerCase())
    );
    if (addPreset !== 'none') {
      onChangeRules([
        ...filtered,
        {
          principal: canonical,
          kind: addKind,
          effect: built.effect,
          applyTo: 'this-and-sub',
          inherit: true,
          permissions: built.permissions,
        },
      ]);
    }
    setAddName('');
    setAddOpen(false);
    if (scope !== 'all' && scope !== addKind) setScope('all');
  };

  const renderEffectiveStatus = (rule?: ShareAclEntry) => {
    const eff = describeEffectiveAcl(rule);
    if (eff.tone === 'deny') {
      return (
        <div className="inline-flex flex-col items-end">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
            <Ban className="w-3 h-3 shrink-0" />
            {eff.label}
          </span>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">POSIX {eff.posix}</span>
        </div>
      );
    }
    if (eff.tone === 'admin') {
      return (
        <div className="inline-flex flex-col items-end">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
            <Crown className="w-3 h-3 shrink-0" />
            {eff.label}
          </span>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">POSIX {eff.posix}</span>
        </div>
      );
    }
    if (eff.tone === 'rw') {
      return (
        <div className="inline-flex flex-col items-end">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            <ShieldCheck className="w-3 h-3 shrink-0" />
            {eff.label}
          </span>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">POSIX {eff.posix}</span>
        </div>
      );
    }
    if (eff.tone === 'ro' || eff.tone === 'custom') {
      return (
        <div className="inline-flex flex-col items-end">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
            <Eye className="w-3 h-3 shrink-0" />
            {eff.label}
          </span>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">POSIX {eff.posix}</span>
        </div>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap">
        <Minus className="w-3 h-3 shrink-0" />
        Kein Zugriff
      </span>
    );
  };

  return (
    <div className="space-y-4 text-xs">
      <DualViewStudioBanner
        title={`Rechte-Matrix & ACL-Studio (${protocolName})`}
        subtitle="Interaktive Benutzer-, Gruppen- und AD/LDAP-Berechtigungsmatrix mit Windows-ACL- & POSIX-Mapping."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-acl-matrix-${protocolName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`}
        buildReportText={() =>
          [
            `ArctisOS Rechte-Matrix & ACL-Bericht`,
            `Protokoll: ${protocolName} · AD-Domäne: ${adDomain || 'Lokal'}`,
            `Aktive ACL-Regeln: ${aclRules.length} · Rekursive Vererbung: ${applyRecursive ? 'Ja' : 'Nein'}`,
            `Konten: ${localUsers.length} Benutzer · ${localGroups.length} Gruppen · ${adGroups.length} AD-Gruppen`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'ACL-Regeln',
            value: `${aclRules.length}`,
            sublabel: `Protokoll ${protocolName}`,
            tone: aclRules.length > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Lokale Konten',
            value: `${localUsers.length} / ${localGroups.length}`,
            sublabel: 'Benutzer / Gruppen',
          },
          {
            label: 'AD / LDAP-Gruppen',
            value: `${adGroups.length}`,
            sublabel: adDomain || 'Keine Domäne gekoppelt',
          },
          {
            label: 'Vererbung',
            value: applyRecursive ? 'Rekursiv' : 'Nur Stamm',
            sublabel: 'POSIX / NFSv4 ACL-Propagierung',
          },
        ]}
        templates={[
          {
            id: 'acl-filter-users',
            title: 'Nur lokale Benutzer prüfen',
            description: 'Filtert die Matrix auf lokale NAS-Benutzerkonten.',
            actionLabel: 'Benutzer zeigen',
            onApply: () => {
              setScope('user');
              onNotify?.('Rechte-Matrix auf lokale Benutzer gefiltert.');
            },
          },
          {
            id: 'acl-filter-ad',
            title: 'AD / LDAP-Gruppen prüfen',
            description: 'Zeigt gezielt gekoppelte Domänen-Gruppen und deren effektive Rechte.',
            actionLabel: 'AD-Gruppen zeigen',
            onApply: () => {
              setScope('ad-group');
              onNotify?.('Rechte-Matrix auf AD/LDAP-Gruppen gefiltert.');
            },
          },
          {
            id: 'acl-add-principal',
            title: 'Neues Konto / Gruppe hinzufügen',
            description: 'Öffnet den Dialog zum Hinzufügen eines Benutzers oder einer AD-Gruppe.',
            actionLabel: 'Konto ergänzen',
            onApply: () => setAddOpen(true),
          },
        ]}
        expertChecks={[
          {
            id: 'acl-getfacl',
            title: 'Effektive POSIX-ACLs auf Dateisystem prüfen',
            description: 'Zeigt gesetzte Benutzer-, Gruppen- und Default-Vererbungs-ACLs im Verzeichnis.',
            command: 'getfacl -p /srv/tank/projekte',
          },
          {
            id: 'acl-setfacl-rec',
            title: 'Gruppen-Schreibrechte rekursiv setzen',
            description: 'Setzt rwx-Rechte samt Default-Vererbung für neue Dateien und Ordner.',
            command: 'sudo setfacl -R -m g:nas-team:rwx -m d:g:nas-team:rwx /srv/tank/projekte',
          },
          {
            id: 'acl-samba-testparm',
            title: 'Samba-Freigaberechte & valid users prüfen',
            description: 'Validiert die wirksame smb.conf-Konfiguration inkl. ACL-VFS-Modulen.',
            command: 'sudo testparm -s --section-name=projekte',
          },
        ]}
      />

      {/* Top Toolbar: Account Scope Filter, Search & Add Principal */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as ScopeFilter)}
            aria-label="Kontoquelle filtern"
            className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100 font-medium text-xs"
          >
            <option value="all">Alle Konten ({counts.total})</option>
            <option value="user">Lokale Benutzer ({counts.user})</option>
            <option value="group">Lokale Gruppen ({counts.group})</option>
            <option value="ad-group">AD / LDAP-Gruppen ({counts.ad})</option>
          </select>

          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Benutzer, Gruppe oder AD-Gruppe suchen..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100 text-xs"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#0067C0]/40 bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/15 font-medium whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Konto / AD-Gruppe
          </button>
          {onResetAll && (
            <button
              type="button"
              onClick={onResetAll}
              title="Alle ACL-Regeln auf Kein Zugriff zurücksetzen"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Zurücksetzen
            </button>
          )}
        </div>
      </div>

      {/* Inline Add Custom User / Group / AD-LDAP Group Drawer */}
      {addOpen && (
        <form
          onSubmit={handleSubmitCustom}
          className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.1]"
        >
          <select
            value={addKind}
            onChange={(e) => setAddKind(e.target.value as PrincipalKind)}
            className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#161616] border border-slate-200 dark:border-white/[0.14] text-xs"
          >
            <option value="user">Lokaler Benutzer</option>
            <option value="group">Lokale Gruppe</option>
            <option value="ad-group">AD / LDAP-Gruppe</option>
          </select>
          <input
            type="text"
            value={addName}
            onChange={(e) => setAddName(e.target.value)}
            placeholder={
              addKind === 'user'
                ? 'z. B. tmueller'
                : addKind === 'group'
                ? 'z. B. media-editors'
                : adDomain
                ? `z. B. ${adDomain}\\Buchhaltung oder grp@corp.local`
                : 'z. B. CORP\\Domain Users oder grp@corp.local'
            }
            className="flex-1 min-w-[190px] px-2.5 py-1.5 font-mono rounded-md bg-white dark:bg-[#161616] border border-slate-200 dark:border-white/[0.14] text-xs"
          />
          <select
            value={addPreset}
            onChange={(e) => setAddPreset(e.target.value as AclPresetId)}
            className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#161616] border border-slate-200 dark:border-white/[0.14] text-xs"
          >
            <option value="full">Vollzugriff (Full Control)</option>
            <option value="modify">Ändern (Modify · RWXD)</option>
            <option value="rw">Lesen &amp; Schreiben</option>
            <option value="rx">Lesen &amp; Ausführen</option>
            <option value="ro">Nur Lesen</option>
            <option value="deny">Verweigern (Explicit Deny)</option>
          </select>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-md bg-[#0067C0] hover:bg-[#00549e] text-white font-semibold whitespace-nowrap shrink-0"
          >
            Hinzufügen
          </button>
        </form>
      )}

      {/* Granular Windows ACL Style Permission Matrix Table */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] overflow-hidden bg-white dark:bg-[#080808]">
        <div className="max-h-[380px] overflow-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-[#121212]/95 backdrop-blur-xs border-b border-slate-200 dark:border-white/[0.1] text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-2.5 px-3 min-w-[195px]">Benutzer / Gruppe</th>
                <th className="py-2.5 px-2 text-center w-24">Typ</th>
                {ACL_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    title={col.fullLabel}
                    className="py-2.5 px-1.5 text-center whitespace-nowrap"
                  >
                    {col.shortLabel}
                  </th>
                ))}
                <th className="py-2.5 px-2 text-left w-36 whitespace-nowrap">Gilt für</th>
                <th className="py-2.5 px-3 text-right w-36 whitespace-nowrap">Effektiv</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={ACL_COLUMNS.length + 4}
                    className="py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    Keine Konten für diesen Filter gefunden. Über „+ Konto / AD-Gruppe“ können Sie beliebige Benutzer, lokale Gruppen oder Active-Directory-/LDAP-Gruppen hinzufügen.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const active = Boolean(row.rule && hasAnyWindowsPermission(row.rule.permissions));
                  const isDeny = active && row.rule?.effect === 'deny';
                  const perms = row.rule?.permissions ?? emptyWindowsAclPermissions();

                  return (
                    <tr
                      key={`${row.kind}-${row.id}`}
                      className={`transition-colors ${
                        isDeny
                          ? 'bg-rose-500/[0.05] dark:bg-rose-500/[0.07]'
                          : active
                          ? 'bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.04]'
                          : 'hover:bg-slate-50 dark:hover:bg-white/[0.02]'
                      }`}
                    >
                      {/* Principal Identity + Quick Preset Strip */}
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                              row.kind === 'user'
                                ? 'bg-[#0067C0]/10 border-[#0067C0]/25 text-[#0067C0] dark:text-[#4CC2FF]'
                                : row.kind === 'group'
                                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                                : 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {row.kind === 'user' ? (
                              <User className="w-3.5 h-3.5" />
                            ) : row.kind === 'group' ? (
                              <Users className="w-3.5 h-3.5" />
                            ) : (
                              <Building2 className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {row.kind === 'group' ? `@${row.bare}` : row.bare}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                              <span className="truncate">{row.sourceLabel}</span>
                              {active && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickPreset(row, 'none')}
                                    className="text-slate-400 hover:text-rose-500 underline-offset-2 hover:underline shrink-0"
                                  >
                                    Entfernen
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Allow / Deny Type Toggle (Windows ACL Precedence) */}
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleEffect(row)}
                          title={
                            isDeny
                              ? 'Explizite Verweigerung (Deny) — überschreibt Zulassen-Regeln. Klicken für Zulassen.'
                              : active
                              ? 'Zulassen (Allow) — klicken für Explizite Verweigerung (Deny).'
                              : 'Klicken, um Explizite Verweigerung (Deny) zu setzen.'
                          }
                          className={`px-2 py-1 rounded-md text-[10.5px] font-semibold border transition-colors whitespace-nowrap ${
                            isDeny
                              ? 'bg-rose-600 text-white border-rose-600'
                              : active
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/20'
                              : 'border-slate-200 dark:border-white/[0.14] text-slate-400 hover:text-rose-600 hover:border-rose-400'
                          }`}
                        >
                          {isDeny ? 'Verweigern' : active ? 'Zulassen' : 'Inaktiv'}
                        </button>
                      </td>

                      {/* 8 Granular Windows ACL Permission Checkboxes */}
                      {ACL_COLUMNS.map((col) => {
                        const checked = perms[col.key];
                        return (
                          <td key={col.key} className="py-2 px-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleBit(row, col.key)}
                              aria-label={`${row.bare}: ${col.fullLabel}`}
                              title={`${row.bare} — ${col.fullLabel}`}
                              className={`w-5 h-5 rounded inline-flex items-center justify-center border transition-colors ${
                                checked
                                  ? isDeny
                                    ? 'bg-rose-600 border-rose-600 text-white'
                                    : col.key === 'fullControl' || col.key === 'changePermissions'
                                    ? 'bg-amber-500 border-amber-500 text-black'
                                    : col.key === 'write' || col.key === 'modify' || col.key === 'delete'
                                    ? 'bg-[#0067C0] dark:bg-[#0078D4] border-[#0067C0] dark:border-[#4CC2FF] text-white'
                                    : 'bg-sky-600 dark:bg-sky-500 border-sky-600 dark:border-sky-400 text-white'
                                  : 'border-slate-300 dark:border-white/[0.2] hover:border-[#0067C0] dark:hover:border-[#4CC2FF]'
                              }`}
                            >
                              {checked &&
                                (isDeny ? (
                                  <Ban className="w-3 h-3 stroke-[2.5]" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                                ))}
                            </button>
                          </td>
                        );
                      })}

                      {/* Inheritance Scope (Apply To) */}
                      <td className="py-2 px-2">
                        <select
                          value={row.rule?.applyTo || 'this-and-sub'}
                          disabled={!active}
                          onChange={(e) =>
                            handleChangeApplyTo(row, e.target.value as ShareAclEntry['applyTo'])
                          }
                          aria-label={`Vererbungsbereich für ${row.bare}`}
                          className="w-full px-1.5 py-1 rounded text-[11px] bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 disabled:opacity-40"
                        >
                          <option value="this-and-sub">Ordner &amp; Dateien (fd)</option>
                          <option value="this-only">Nur dieser Ordner</option>
                          <option value="folders-only">Nur Unterordner (d)</option>
                          <option value="files-only">Nur Dateien (f)</option>
                        </select>
                      </td>

                      {/* Effective Permission Preview */}
                      <td className="py-2 px-3 text-right">
                        {renderEffectiveStatus(row.rule)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom Precedence, Inheritance & Enforcement Bar */}
        <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#0D0D0D] border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <span>
                Windows-ACL-Priorität:{' '}
                <strong className="text-slate-700 dark:text-slate-200">Explizites Verweigern (Deny)</strong> &gt;{' '}
                <strong className="text-slate-700 dark:text-slate-200">Vollzugriff / Ändern</strong> &gt;{' '}
                <strong className="text-slate-700 dark:text-slate-200">Lesen</strong>
              </span>
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400">
              · {protocolName} + POSIX/NFSv4 ACL
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onChangeApplyRecursive && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                <input
                  type="checkbox"
                  checked={applyRecursive}
                  onChange={(e) => onChangeApplyRecursive(e.target.checked)}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Rekursiv auf Unterordner &amp; Dateien anwenden (-R)</span>
              </label>
            )}
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {counts.allowCount} Zulassen · {counts.fullCount} Vollzugriff · {counts.denyCount} Deny
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
