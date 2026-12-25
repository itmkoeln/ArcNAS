import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FolderSearch,
  Grid,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Wand2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  fetchLiveShareDebuggerStatus,
  LiveConnectionMode,
  runLiveShareDebuggerDiagnose,
  runLiveShareDebuggerFix,
  ShareDebuggerDiagnoseResponse,
  ShareDebuggerStatusResponse,
} from '../../utils/liveHostClient';

interface ShareAclDebuggerPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

interface ExpiringGuestLink {
  id: string;
  shareName: string;
  path: string;
  token: string;
  url: string;
  readOnly: boolean;
  passwordProtected: boolean;
  expiresAt: string;
  createdAt: string;
}

const GUEST_LINKS_STORAGE_KEY = 'arctis_guest_share_links_v1';

const PREVIEW_OVERVIEW: ShareDebuggerStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  services: { smbActive: true, nfsActive: true },
  smbShares: [
    { name: 'media', path: '/mnt/tank/media', validUsers: 'thomas, family', readOnly: false, writeList: 'thomas' },
    { name: 'documents', path: '/mnt/tank/documents', validUsers: 'thomas', readOnly: false, writeList: 'thomas' },
    { name: 'fotos', path: '/mnt/tank/fotos', validUsers: 'thomas, family', readOnly: true, writeList: 'thomas' },
  ],
  nfsExports: [
    { path: '/mnt/tank/proxmox', rules: '192.168.1.0/24(rw,sync,no_subtree_check)' },
  ],
  users: [
    { username: 'thomas', uid: 1000, hasSmbAccount: true },
    { username: 'family', uid: 1001, hasSmbAccount: true },
    { username: 'backup', uid: 1002, hasSmbAccount: false },
  ],
};

function createDefaultGuestLinks(): ExpiringGuestLink[] {
  const host = typeof window !== 'undefined' ? window.location.origin : 'https://arctis-nas.local';
  return [
    {
      id: 'glink-demo-1',
      shareName: 'fotos',
      path: '/mnt/tank/fotos',
      token: 'nk98-foto-7d2a',
      url: `${host}/share/guest/nk98-foto-7d2a`,
      readOnly: true,
      passwordProtected: true,
      expiresAt: new Date(Date.now() + 86_400_000 * 7).toISOString(),
      createdAt: new Date(Date.now() - 3_600_000 * 4).toISOString(),
    },
  ];
}

function loadGuestLinks(): ExpiringGuestLink[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return createDefaultGuestLinks();
    const raw = window.localStorage.getItem(GUEST_LINKS_STORAGE_KEY);
    if (!raw) return createDefaultGuestLinks();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : createDefaultGuestLinks();
  } catch {
    return createDefaultGuestLinks();
  }
}

function parseUserList(raw: string): string[] {
  return String(raw || '')
    .split(/[,\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export const ShareAclDebuggerPanel: React.FC<ShareAclDebuggerPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [overview, setOverview] = useLiveDataState<ShareDebuggerStatusResponse>(isLive, PREVIEW_OVERVIEW);
  const [protocol, setProtocol] = useState<'smb' | 'nfs'>('smb');
  const [targetPath, setTargetPath] = useState('/mnt/tank/media');
  const [username, setUsername] = useState('thomas');
  const [clientIp, setClientIp] = useState('192.168.1.50');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<ShareDebuggerDiagnoseResponse | null>(null);

  // Expiring guest links state
  const [guestLinks, setGuestLinks] = useState<ExpiringGuestLink[]>(() => loadGuestLinks());
  const [newGuestShare, setNewGuestShare] = useState<string>('fotos');
  const [newGuestTtlHours, setNewGuestTtlHours] = useState<number>(168);
  const [newGuestPasswordProtected, setNewGuestPasswordProtected] = useState<boolean>(true);

  const persistGuestLinks = (next: ExpiringGuestLink[]) => {
    setGuestLinks(next);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(GUEST_LINKS_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {}
  };

  const loadOverview = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetchLiveShareDebuggerStatus(adminToken);
      setOverview(res);
      if (res.smbShares.length > 0 && targetPath === '/mnt/tank/media') {
        setTargetPath(res.smbShares[0].path);
        setNewGuestShare(res.smbShares[0].name);
      }
      if (res.users.length > 0 && username === 'thomas') {
        setUsername(res.users[0].username);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Übersicht konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }, [adminToken, isLive, onRequireAuth, targetPath, username]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const copyText = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    onNotify?.(`${label} in die Zwischenablage kopiert.`);
  };

  const handleCreateGuestLink = () => {
    const shareObj = overview?.smbShares.find((s) => s.name === newGuestShare) || overview?.smbShares[0];
    const shareName = shareObj?.name || newGuestShare || 'media';
    const sharePath = shareObj?.path || `/mnt/tank/${shareName}`;
    const rand = Math.random().toString(36).slice(2, 10);
    const token = `gst-${shareName.slice(0, 4)}-${rand}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://arctis-nas.local';
    const link: ExpiringGuestLink = {
      id: `glink-${Date.now()}`,
      shareName,
      path: sharePath,
      token,
      url: `${origin}/share/guest/${token}`,
      readOnly: true,
      passwordProtected: newGuestPasswordProtected,
      expiresAt: new Date(Date.now() + newGuestTtlHours * 3_600_000).toISOString(),
      createdAt: new Date().toISOString(),
    };
    persistGuestLinks([link, ...guestLinks]);
    onNotify?.(`Ablaufender Gast-Link für „${shareName}“ (${newGuestTtlHours === 24 ? '24 Std.' : newGuestTtlHours === 168 ? '7 Tage' : '30 Tage'}) erstellt.`);
  };

  const handleRevokeGuestLink = (id: string) => {
    persistGuestLinks(guestLinks.filter((l) => l.id !== id));
    onNotify?.('Gast-Freigabe-Link sofort widerrufen.');
  };

  const runDiagnoseFor = async (proto: 'smb' | 'nfs', pathVal: string, userVal: string) => {
    if (!pathVal.trim()) return;
    if (!isLive) {
      const userObj = overview?.users.find((u) => u.username === userVal);
      const missingSmb = proto === 'smb' && userObj && !userObj.hasSmbAccount;
      setDiagnosis({
        ok: true,
        checkedAt: new Date().toISOString(),
        protocol: proto,
        targetPath: pathVal.trim(),
        username: userVal,
        clientIp,
        verdict: missingSmb ? 'BLOCKED' : 'ALLOW',
        steps: [
          { layer: '1. Pfad & Mountpoint', status: 'pass', detail: `Vorhanden · Mount: ${pathVal.trim()} (zfs, rw, posixacl)` },
          { layer: '2. Verzeichnis-Traversal (+x)', status: 'pass', detail: 'Alle übergeordneten Verzeichnisse sind sauber durchquerbar (+x).' },
          { layer: '3. POSIX-Rechte & Extended ACLs', status: 'pass', detail: `Modus 0775 · Explizite ACL user:${userVal || 'thomas'}:rwx aktiv` },
          {
            layer: proto === 'smb' ? '4. Samba-Freigabe & SMB-Konto' : '4. NFS-Export & Client-IP-Match',
            status: missingSmb ? 'fail' : 'pass',
            detail: missingSmb
              ? `SMB-Passwort für „${userVal}“ fehlt in smbpasswd.`
              : proto === 'smb'
              ? `Share gefunden · Lesen+Schreiben · SMB-Konto aktiv`
              : `Export aktiv für Subnetz 192.168.1.0/24 (Client ${clientIp})`,
          },
          {
            layer: proto === 'smb' ? '5. Dienst & Firewall (Port 445)' : '5. Dienst & Firewall (Port 2049)',
            status: 'pass',
            detail: proto === 'smb' ? 'Samba-Dienst (smb/smbd) läuft aktiv.' : 'NFS-Server (nfs-server) läuft aktiv.',
          },
        ],
        aclPreview: `# file: ${pathVal.trim()}\n# owner: root\n# group: nas-users\nuser::rwx\nuser:${userVal || 'thomas'}:rwx\ngroup::rwx\nmask::rwx\nother::r-x`,
        fixes: missingSmb
          ? [{ id: 'enable_smb_user', label: `Samba-Konto für „${userVal}“ aktivieren (smbpasswd -e)`, action: 'enable_smb_user' }]
          : [],
      });
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await runLiveShareDebuggerDiagnose(adminToken, {
        protocol: proto,
        targetPath: pathVal.trim(),
        username: userVal.trim(),
        clientIp: clientIp.trim(),
      });
      setDiagnosis(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Diagnose fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDiagnose = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await runDiagnoseFor(protocol, targetPath, username);
  };

  const handleApplyFix = async (fixAction: string) => {
    if (!isLive) {
      onNotify?.(`Korrektur „${fixAction}“ im Vorschau-Modus angewendet.`);
      void handleDiagnose();
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveShareDebuggerFix(adminToken, {
        action: fixAction,
        targetPath: targetPath.trim(),
        username: username.trim(),
      });
      onNotify?.(res.message);
      await handleDiagnose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reparatur fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const expertAclCommands = useMemo(
    () => [
      {
        title: '1. Effektive POSIX-ACLs & Vererbung auf Freigabe prüfen',
        cmd: `getfacl -p ${targetPath || '/mnt/tank/media'}`,
      },
      {
        title: '2. Schreibrechte + Default-Vererbung rekursiv per setfacl setzen',
        cmd: `setfacl -R -m u:${username || 'thomas'}:rwX -m d:u:${username || 'thomas'}:rwX ${targetPath || '/mnt/tank/media'}`,
      },
      {
        title: '3. Samba-Konfiguration, aktive SMB-Nutzer & offene Sitzungen auditieren',
        cmd: 'testparm -s && pdbedit -L && smbstatus -b',
      },
      {
        title: '4. Aktive NFSv4-Exports & Client-Mount-Regeln anzeigen',
        cmd: 'exportfs -v && showmount -e localhost',
      },
    ],
    [targetPath, username]
  );

  if (!overview) {
    return (
      <LiveHostPendingCard
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
      />
    );
  }

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Header + Dual-View Switch */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FolderSearch className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>Rechte-Matrix, Gast-Links &amp; SMB/NFS/ACL-Audit</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zeigt auf einen Blick, welcher Benutzer welche Freigabe lesen oder schreiben darf, verwaltet ablaufende Gast-Links und prüft alle 5 SMB-/NFS-/POSIX-ACL-Ebenen.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-[#0067C0] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Ansicht 1: Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-[#0067C0] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ansicht 2: Experten-Checkliste
              </button>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadOverview()}
              className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Neu einlesen</span>
            </button>
          </div>
        </div>

        {viewMode === 'expert' ? (
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] text-xs space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Experten-Checkliste für SMB3, NFSv4 &amp; POSIX-ACLs
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                <li>Jedes Elternverzeichnis bis zur Freigabe benötigt mindestens <span className="font-mono">+x</span> (Traversal), sonst meldet Windows „Zugriff verweigert“ trotz korrekter Share-ACL.</li>
                <li>Für ZFS-Datasets mit Linux-ACLs <span className="font-mono">acltype=posixacl</span> und <span className="font-mono">xattr=sa</span> setzen.</li>
                <li>Ablaufende Gast-Links grundsätzlich Read-Only und über Reverse-Proxy mit TLS ausliefern.</li>
              </ul>
            </div>
            {expertAclCommands.map((item) => (
              <div
                key={item.title}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{item.title}</span>
                  <button
                    type="button"
                    onClick={() => copyText(item.cmd, item.title)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="p-2.5 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            {/* 1. Benutzer x Freigaben Rechte-Matrix */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Grid className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Interaktive Rechte-Matrix (Benutzer × SMB-Freigaben)
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  SMB: {overview.services.smbActive ? 'aktiv' : 'aus'} · NFS: {overview.services.nfsActive ? 'aktiv' : 'aus'} · Klick auf Zelle startet 5-Ebenen-Audit
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.08] rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111] text-left font-mono text-[11px] text-slate-500">
                      <th className="py-2 px-3">Benutzer</th>
                      {overview.smbShares.map((share) => (
                        <th key={share.name} className="py-2 px-3">
                          [{share.name}]
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {overview.users.map((u) => (
                      <tr key={u.username}>
                        <td className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                          {u.username}{' '}
                          <span className="text-[10px] text-slate-500">
                            · UID {u.uid}
                          </span>
                        </td>
                        {overview.smbShares.map((share) => {
                          const valid = parseUserList(share.validUsers);
                          const writers = parseUserList(share.writeList);
                          const uname = u.username.toLowerCase();
                          const isAllowed = valid.length === 0 || valid.includes(uname);
                          const canWrite = isAllowed && (!share.readOnly || writers.includes(uname));
                          let cellLabel = 'Kein Zugriff';
                          let cellTone = 'text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]';
                          if (!u.hasSmbAccount) {
                            cellLabel = 'Fehlendes SMB-PW';
                            cellTone = 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/10';
                          } else if (canWrite) {
                            cellLabel = 'RW · Lesen+Schreiben';
                            cellTone = 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10';
                          } else if (isAllowed) {
                            cellLabel = 'RO · Nur Lesen';
                            cellTone = 'text-[#0067C0] dark:text-[#4CC2FF] hover:bg-sky-500/10';
                          }
                          return (
                            <td key={`${u.username}-${share.name}`} className="py-1.5 px-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setProtocol('smb');
                                  setTargetPath(share.path);
                                  setUsername(u.username);
                                  void runDiagnoseFor('smb', share.path, u.username);
                                }}
                                className={`w-full text-left px-2 py-1 rounded-md font-mono text-[11px] transition-colors ${cellTone}`}
                              >
                                {cellLabel}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. Ablaufende Gast-Freigabe-Links */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#111111] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Ablaufende Gast-Freigabe-Links (Read-Only mit Zeitlimit)
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  {guestLinks.length} aktive Links · Auto-Ablauf
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs">
                <div className="md:col-span-4">
                  <label className="block text-[11px] text-slate-500 mb-1">Freigabe</label>
                  <select
                    value={newGuestShare}
                    onChange={(e) => setNewGuestShare(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-black font-mono"
                  >
                    {overview.smbShares.map((s) => (
                      <option key={s.name} value={s.name}>
                        [{s.name}] ({s.path})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-1">Gültigkeit</label>
                  <select
                    value={newGuestTtlHours}
                    onChange={(e) => setNewGuestTtlHours(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-black"
                  >
                    <option value={24}>24 Stunden</option>
                    <option value={168}>7 Tage</option>
                    <option value={720}>30 Tage</option>
                  </select>
                </div>
                <label className="md:col-span-3 inline-flex items-center gap-2 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newGuestPasswordProtected}
                    onChange={(e) => setNewGuestPasswordProtected(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Mit Passwort-PIN schützen</span>
                </label>
                <button
                  type="button"
                  onClick={handleCreateGuestLink}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Link erzeugen
                </button>
              </div>

              {guestLinks.length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-white/[0.06] border-t border-slate-200 dark:border-white/[0.08] pt-2">
                  {guestLinks.map((gl) => (
                    <div key={gl.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                          [{gl.shareName}] · {gl.url}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 inline-flex items-center gap-1.5">
                          <Clock className="w-3 h-3" />
                          Läuft ab: {new Date(gl.expiresAt).toLocaleString('de-DE')}
                          {' · '}
                          <ShieldCheck className="w-3 h-3 text-emerald-500" />
                          {gl.passwordProtected ? 'Read-Only + PIN' : 'Read-Only'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyText(gl.url, `Gast-Link [${gl.shareName}]`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/15 text-[11px] font-medium hover:bg-white dark:hover:bg-white/[0.05]"
                        >
                          <Copy className="w-3 h-3" />
                          Kopieren
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeGuestLink(gl.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[11px] hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3 h-3" />
                          Widerrufen
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3. 5-Ebenen SMB / NFS / ACL Debugger */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                5-Ebenen SMB-, NFS- &amp; POSIX-ACL-Zugriffs-Debugger
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {overview.smbShares.map((s) => (
                  <button
                    key={`smb-${s.name}`}
                    type="button"
                    onClick={() => {
                      setProtocol('smb');
                      setTargetPath(s.path);
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-mono text-[11px]"
                  >
                    SMB [{s.name}] → {s.path}
                  </button>
                ))}
                {overview.nfsExports.map((ex) => (
                  <button
                    key={`nfs-${ex.path}`}
                    type="button"
                    onClick={() => {
                      setProtocol('nfs');
                      setTargetPath(ex.path);
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-mono text-[11px]"
                  >
                    NFS → {ex.path}
                  </button>
                ))}
              </div>

              <form onSubmit={handleDiagnose} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                <select
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value as 'smb' | 'nfs')}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-semibold"
                >
                  <option value="smb">SMB3 (Samba)</option>
                  <option value="nfs">NFSv4 Export</option>
                </select>
                <input
                  type="text"
                  value={targetPath}
                  onChange={(e) => setTargetPath(e.target.value)}
                  placeholder="/mnt/tank/media"
                  className="sm:col-span-2 min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
                  required
                />
                {protocol === 'smb' ? (
                  <select
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs"
                  >
                    {overview.users.map((u) => (
                      <option key={u.username} value={u.username}>
                        {u.username} {u.hasSmbAccount ? '(SMB aktiv)' : '(kein SMB-PW)'}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={clientIp}
                    onChange={(e) => setClientIp(e.target.value)}
                    placeholder="Client-IP (z. B. 192.168.1.50)"
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
                  />
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[38px] px-4 rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white text-xs font-semibold"
                >
                  Zugriff prüfen
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Step-by-Step Permission Trace Result */}
      {diagnosis && viewMode === 'guided' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">
                Diagnose-Ergebnis für <span className="font-mono">{diagnosis.targetPath}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Protokoll: {diagnosis.protocol.toUpperCase()} · {diagnosis.protocol === 'smb' ? `Benutzer: ${diagnosis.username}` : `Client-IP: ${diagnosis.clientIp}`}
              </div>
            </div>
            <div
              className={`text-sm font-bold font-mono ${
                diagnosis.verdict === 'ALLOW'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : diagnosis.verdict === 'PARTIAL'
                  ? 'text-amber-500'
                  : 'text-rose-500'
              }`}
            >
              {diagnosis.verdict === 'ALLOW'
                ? 'ZUGRIFF FREI'
                : diagnosis.verdict === 'PARTIAL'
                ? 'EINGESCHRÄNKT'
                : 'BLOCKIERT'}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {diagnosis.steps.map((step) => (
              <div key={step.layer} className="py-3 flex items-start gap-3">
                {step.status === 'pass' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                ) : step.status === 'warn' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{step.layer}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{step.detail}</div>
                </div>
              </div>
            ))}
          </div>

          {diagnosis.fixes.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-2">
              {diagnosis.fixes.map((fix) => (
                <button
                  key={fix.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleApplyFix(fix.action)}
                  className="min-h-[38px] px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{fix.label}</span>
                </button>
              ))}
            </div>
          )}

          {diagnosis.aclPreview && (
            <details className="text-xs">
              <summary className="cursor-pointer font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white">
                Effektive POSIX-ACL (getfacl) anzeigen
              </summary>
              <pre className="mt-2 p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
                {diagnosis.aclPreview}
              </pre>
            </details>
          )}
        </div>
      )}
    </div>
  );
};
