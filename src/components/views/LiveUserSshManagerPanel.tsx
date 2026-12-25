import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  fetchLiveUsersSshStatus,
  runLiveUsersSshAction,
  type LiveConnectionMode,
  type LiveHostUserItem,
  type LiveUsersSshStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveUserSshManagerPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  theme?: 'dark' | 'light';
  initialViewMode?: DualViewMode;
}

export const LiveUserSshManagerPanel: React.FC<LiveUserSshManagerPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  theme,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const obs = new MutationObserver(() =>
      setDomDark(document.documentElement.classList.contains('dark'))
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  const isDark = theme ? theme === 'dark' : domDark;
  const isLiveMode = connectionMode === 'live-host';

  const [status, setStatus] = useState<LiveUsersSshStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newGroups, setNewGroups] = useState<string[]>(['users', 'sambashare']);
  const [enableSamba, setEnableSamba] = useState(true);

  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [newSshKey, setNewSshKey] = useState('');
  const [sambaPassInput, setSambaPassInput] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveUsersSshStatus(adminToken);
      setStatus(res);
      if (!selectedUser && res.users.length > 0) {
        setSelectedUser(res.users[0].username);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Benutzerstatus konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLiveMode, onRequireAuth, selectedUser]);

  useEffect(() => {
    if (isLiveMode) {
      void loadStatus();
    }
  }, [isLiveMode, loadStatus]);

  const runAction = async (key: string, payload: Record<string, unknown>, onSuccess?: () => void) => {
    if (!isLiveMode) return;
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      const res = await runLiveUsersSshAction(adminToken, payload);
      if (res.status) setStatus(res.status);
      setFeedback(res.message);
      onNotify?.(res.message);
      onSuccess?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Benutzeraktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const toggleCreateGroup = (group: string) => {
    setNewGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const surfaceCls = isDark
    ? 'bg-[#0A0A0A] border-white/[0.09] text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subtleBgCls = isDark ? 'bg-[#050505] border-white/[0.08]' : 'bg-slate-50 border-slate-200';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-black border-white/[0.14] text-slate-100 placeholder:text-slate-600 focus:border-sky-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-600';

  const users: LiveHostUserItem[] = status?.users || [];
  const activeUserObj = users.find((u) => u.username === selectedUser) || users[0] || null;
  const allowedGroups = status?.allowedGroups || [
    'wheel',
    'docker',
    'sambashare',
    'libvirt',
    'storage',
    'users',
  ];

  const sambaEnabledCount = users.filter((u) => u.sambaEnabled).length;
  const totalSshKeys = users.reduce((sum, u) => sum + u.sshKeys.length, 0);
  const lockedUsersCount = users.filter((u) => u.locked).length;

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Linux-Benutzer, Samba & SSH-Key-Studio"
        subtitle="Systemkonten (UID ≥ 1000), Gruppen-RBAC, smbpasswd-Synchronisation & SSH-Public-Key-Governance."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Systemkonten',
            value: String(users.length),
            sublabel: isLiveMode ? 'UID ≥ 1000 aktiv' : 'Vorschau-Modus',
          },
          {
            label: 'Samba-Konten',
            value: String(sambaEnabledCount),
            sublabel: status?.smbpasswdAvailable ? 'smbpasswd bereit' : 'SMB3-Sync',
            tone: sambaEnabledCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'SSH-Public-Keys',
            value: String(totalSshKeys),
            sublabel: '~/.ssh/authorized_keys',
            tone: totalSshKeys > 0 ? 'ok' : 'default',
          },
          {
            label: 'Gesperrte Konten',
            value: String(lockedUsersCount),
            sublabel: lockedUsersCount > 0 ? 'Konto-Lock aktiv' : 'Alle entsperrt',
            tone: lockedUsersCount > 0 ? 'warn' : 'ok',
          },
        ]}
        templates={[
          {
            id: 'tpl-smb-standard',
            title: 'Standard-NAS-Freigabekonto',
            description: 'Belegt Gruppen users + sambashare sowie aktive Samba-Sync für ein neues Benutzerkonto vor.',
            actionLabel: 'Profil anwenden',
            onApply: () => {
              setNewGroups(['users', 'sambashare']);
              setEnableSamba(true);
              setFeedback('Vorlage „Standard-NAS-Freigabekonto“ (users, sambashare + SMB) vorbelegt.');
              onNotify?.('Benutzer-Vorlage „Standard-NAS-Freigabekonto“ aktiviert.');
            },
          },
          {
            id: 'tpl-admin-devops',
            title: 'Operator-Konto (wheel + docker)',
            description: 'Konfiguriert Gruppen wheel, docker & storage für SSH-Key-basierte Administration.',
            actionLabel: 'Operator vorbelegen',
            onApply: () => {
              setNewGroups(['wheel', 'docker', 'storage', 'users']);
              setEnableSamba(false);
              setFeedback('Vorlage „Operator-Konto“ (wheel, docker, storage) vorbelegt.');
              onNotify?.('Operator-Gruppenprofil geladen.');
            },
          },
          {
            id: 'tpl-sync-users',
            title: 'Host-Konten live abgleichen',
            description: 'Liest /etc/passwd, Gruppen, Samba-Datenbank und SSH-Keys frisch vom Arch-Host.',
            actionLabel: 'Konten abgleichen',
            onApply: () => {
              if (isLiveMode) void loadStatus();
              else onNotify?.('Vorschau: Live-Synchronisation der Host-Konten im Live-Host-Modus verfügbar.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'usr-passwd-audit',
            title: 'Alle regulären Linux-Konten (UID ≥ 1000) listen',
            description: 'Prüft UIDs, Home-Verzeichnisse und Login-Shells auf unerwünschte Konten.',
            command: "awk -F: '$3>=1000 && $1!=\"nobody\" {print $1,$3,$6,$7}' /etc/passwd",
          },
          {
            id: 'usr-smb-audit',
            title: 'Samba-Konten & Kontostatus prüfen',
            description: 'Kontrolliert synchronisierte Samba-Benutzer und Sperr-Flags in tdbsam.',
            command: "pdbedit -L -v | grep -E 'Unix username|Account Flags'",
          },
          {
            id: 'usr-sshd-hardening',
            title: 'SSH-Daemon auf Key-Only-Härtung prüfen',
            description: 'Validiert PermitRootLogin, PasswordAuthentication und PubkeyAuthentication.',
            command: "sshd -T | grep -E 'permitrootlogin|passwordauthentication|pubkeyauthentication'",
          },
        ]}
        reportFilename="arctis-users-ssh-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Linux-, Samba- & SSH-Key-Audit',
            `Betriebsmodus: ${isLiveMode ? 'Live-Host' : 'Vorschau'}`,
            `Systemkonten: ${users.length} · Samba aktiv: ${sambaEnabledCount} · SSH-Keys: ${totalSshKeys} · Gesperrt: ${lockedUsersCount}`,
            ...users.map(
              (u) =>
                `- ${u.username} (UID ${u.uid}) | Gruppen: ${u.groups.join(', ') || '—'} | SMB=${u.sambaEnabled} | Keys=${u.sshKeys.length} | Locked=${u.locked}`
            ),
          ].join('\n')
        }
        onNotify={onNotify}
      />

      <section className={`rounded-xl border overflow-hidden ${surfaceCls}`}>
      <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#050505] flex items-center justify-center">
            <Users className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Echter Linux-, Samba- &amp; SSH-Key-Benutzermanager
            </h2>
            <p className={`text-xs ${mutedCls}`}>
              Direkte Verwaltung von Systemkonten (UID ≥ 1000), Gruppen, smbpasswd &amp; ~/.ssh/authorized_keys
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!isLiveMode || loading}
          onClick={() => void loadStatus()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Aktualisieren
        </button>
      </div>

      {!isLiveMode ? (
        <div className="p-6 text-sm text-slate-600 dark:text-slate-400 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Im Vorschau-Modus inaktiv. Verbinde das WebUI mit deinem Arch-Host, um reale
            Linux-Benutzer, Samba-Passwörter und SSH-Public-Keys direkt zu pflegen.
          </span>
        </div>
      ) : (
        <div className="p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Create User Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(
                'create_user',
                {
                  action: 'create_user',
                  username: newUsername.trim().toLowerCase(),
                  password: newPassword,
                  groups: newGroups,
                  enableSamba,
                },
                () => {
                  setSelectedUser(newUsername.trim().toLowerCase());
                  setNewUsername('');
                  setNewPassword('');
                }
              );
            }}
            className={`p-4 rounded-lg border space-y-3 ${subtleBgCls}`}
          >
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-sky-500" />
              Neuen Arch-Host-Benutzer anlegen
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Benutzername (z. B. anna)"
                className={`px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Passwort (min. 8 Zeichen)"
                className={`px-3 py-2 text-xs rounded-lg border outline-none ${inputCls}`}
              />
              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={enableSamba}
                    onChange={(e) => setEnableSamba(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/20 accent-sky-500"
                  />
                  <span>Samba aktivieren</span>
                </label>
                <button
                  type="submit"
                  disabled={busyKey !== null || !status?.useraddAvailable}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {busyKey === 'create_user' ? 'Lege an…' : 'Anlegen'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className={`text-[11px] mr-1 ${mutedCls}`}>Gruppen:</span>
              {allowedGroups.map((g) => {
                const active = newGroups.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleCreateGroup(g)}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded-md border transition-colors ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-600 dark:text-sky-400'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400 hover:border-slate-400'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </form>

          {/* Users Table + Detail Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
            <div className="xl:col-span-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Benutzer (UID)</th>
                    <th className="py-2.5 px-3 font-medium">Samba</th>
                    <th className="py-2.5 px-3 font-medium">SSH-Keys</th>
                    <th className="py-2.5 px-4 font-medium text-right">Konto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className={`py-6 px-4 text-center ${mutedCls}`}>
                        Keine regulären Host-Benutzer (UID ≥ 1000) gefunden.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const selected = activeUserObj?.username === u.username;
                      return (
                        <tr
                          key={u.username}
                          onClick={() => setSelectedUser(u.username)}
                          className={`cursor-pointer transition-colors ${
                            selected
                              ? 'bg-sky-500/10'
                              : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {u.username}{' '}
                              <span className={`font-normal ${mutedCls}`}>({u.uid})</span>
                            </div>
                            <div className={`text-[11px] font-mono ${mutedCls}`}>
                              {u.groups.length > 0 ? u.groups.join(', ') : 'keine Zusatzgruppen'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono">
                            <span className={u.sambaEnabled ? 'text-emerald-500' : mutedCls}>
                              {u.sambaEnabled ? 'Aktiv' : 'Aus'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">{u.sshKeys.length}</td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={(e) => {
                                e.stopPropagation();
                                void runAction(`lock_${u.username}`, {
                                  action: 'toggle_lock',
                                  username: u.username,
                                  lock: !u.locked,
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                                u.locked
                                  ? 'border-amber-500/40 text-amber-500 hover:bg-amber-500/10'
                                  : 'border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                              }`}
                            >
                              {u.locked ? (
                                <>
                                  <Unlock className="w-3 h-3" /> Entsperren
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3" /> Sperren
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Selected User Detail: Groups, Samba Password & SSH Keys */}
            <div className={`xl:col-span-2 p-4 rounded-lg border space-y-4 ${subtleBgCls}`}>
              {!activeUserObj ? (
                <div className={`text-xs ${mutedCls}`}>
                  Wähle links einen Benutzer aus, um Gruppen, Samba-Passwort und SSH-Keys zu verwalten.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08] pb-2.5">
                    <div>
                      <div className="font-mono text-sm font-semibold">{activeUserObj.username}</div>
                      <div className={`text-[11px] font-mono ${mutedCls}`}>
                        {activeUserObj.home} · {activeUserObj.shell}
                      </div>
                    </div>
                    <Shield className="w-4 h-4 text-sky-500" />
                  </div>

                  {/* Inline Group Toggles */}
                  <div className="space-y-2">
                    <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>
                      Gruppen-Mitgliedschaften (live)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {allowedGroups.map((g) => {
                        const member = activeUserObj.groups.includes(g);
                        return (
                          <button
                            key={g}
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runAction(`grp_${activeUserObj.username}_${g}`, {
                                action: 'toggle_group',
                                username: activeUserObj.username,
                                group: g,
                                add: !member,
                              })
                            }
                            className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors ${
                              member
                                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'border-slate-200 dark:border-white/[0.1] text-slate-500 hover:border-slate-400'
                            }`}
                          >
                            {member ? '✓ ' : '+ '}
                            {g}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Samba Password */}
                  <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/[0.08]">
                    <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>
                      Samba-Passwort setzen (smbpasswd)
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={sambaPassInput}
                        onChange={(e) => setSambaPassInput(e.target.value)}
                        placeholder="Neues SMB-Passwort (min. 8)"
                        className={`flex-1 px-2.5 py-1.5 text-xs rounded-lg border outline-none ${inputCls}`}
                      />
                      <button
                        type="button"
                        disabled={
                          busyKey !== null ||
                          sambaPassInput.length < 8 ||
                          !status?.smbpasswdAvailable
                        }
                        onClick={() =>
                          void runAction(
                            'set_samba',
                            {
                              action: 'set_samba_password',
                              username: activeUserObj.username,
                              password: sambaPassInput,
                            },
                            () => setSambaPassInput('')
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
                      >
                        Setzen
                      </button>
                    </div>
                  </div>

                  {/* SSH Keys */}
                  <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/[0.08]">
                    <div className={`text-[11px] uppercase tracking-wider flex items-center gap-1.5 ${mutedCls}`}>
                      <KeyRound className="w-3.5 h-3.5" />
                      SSH authorized_keys ({activeUserObj.sshKeys.length})
                    </div>
                    {activeUserObj.sshKeys.length === 0 ? (
                      <div className={`text-xs ${mutedCls}`}>Keine SSH-Public-Keys hinterlegt.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {activeUserObj.sshKeys.map((k) => (
                          <div
                            key={`${k.index}_${k.fingerprint}`}
                            className="flex items-center justify-between gap-2 p-2 rounded-md border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-black"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium truncate">{k.comment}</div>
                              <div className={`text-[10px] font-mono truncate ${mutedCls}`}>
                                {k.algo} · {k.fingerprint}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void runAction(`rm_key_${k.index}`, {
                                  action: 'remove_ssh_key',
                                  username: activeUserObj.username,
                                  keyIndex: k.index,
                                })
                              }
                              className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                              title="SSH-Key entfernen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={newSshKey}
                        onChange={(e) => setNewSshKey(e.target.value)}
                        placeholder="ssh-ed25519 AAAA… user@host"
                        className={`flex-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                      />
                      <button
                        type="button"
                        disabled={busyKey !== null || !newSshKey.trim()}
                        onClick={() =>
                          void runAction(
                            'add_ssh_key',
                            {
                              action: 'add_ssh_key',
                              username: activeUserObj.username,
                              publicKey: newSshKey.trim(),
                            },
                            () => setNewSshKey('')
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40"
                      >
                        + Key
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      </section>
    </div>
  );
};
