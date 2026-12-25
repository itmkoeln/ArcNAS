import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AuthSessionResult,
  configureWebUser,
  elevateSession,
  LiveAuthStatus,
  LiveConnectionMode,
  loginAdmin,
  logoutAdmin,
  setupAdminPassword,
  verifyLiveLoginTotp,
  verifyLiveRecoveryCode2fa,
  verifyLiveWebAuthnKey,
  verifyLiveYubiKeyPiv,
  WebAuthnRequestOptionsJson,
} from '../utils/liveHostClient';
import { YubiKeyPivBinding } from '../types/nas';

interface LiveHostAdminModalProps {
  open: boolean;
  connectionMode: LiveConnectionMode;
  hostname: string;
  apiVersion: string;
  authStatus: LiveAuthStatus | null;
  adminToken: string | null;
  onClose: () => void;
  onAuthenticated: (token: string, meta?: Partial<AuthSessionResult>) => void;
  onAuthStatusChanged?: (patch: Partial<LiveAuthStatus>) => void;
  onLoggedOut: () => void;
  onRefreshInventory: () => void;
}

const UPGRADE_SERVER_CMD = `sudo cp /opt/archvault-webui/dist/arctis-server.mjs /opt/archvault-webui/server.mjs && sudo chmod 755 /opt/archvault-webui/server.mjs && sudo systemctl restart archvault-webui`;
const RESERVED_USERNAMES = new Set([
  'root',
  'daemon',
  'bin',
  'sys',
  'nobody',
  'http',
  'nginx',
  'www-data',
]);

export const LiveHostAdminModal: React.FC<LiveHostAdminModalProps> = ({
  open,
  connectionMode,
  hostname,
  apiVersion,
  authStatus,
  adminToken,
  onClose,
  onAuthenticated,
  onAuthStatusChanged,
  onLoggedOut,
  onRefreshInventory,
}) => {
  const [username, setUsername] = useState(authStatus?.webUser || 'nasadmin');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [useSeparateSudoPass, setUseSeparateSudoPass] = useState(false);
  const [sudoPassword, setSudoPassword] = useState('');
  const [confirmSudoPassword, setConfirmSudoPassword] = useState('');
  const [runAsRootContext, setRunAsRootContext] = useState(true);

  // Active-session elevation & Web-User configuration state
  const [elevateSudoInput, setElevateSudoInput] = useState('');
  const [showWebUserForm, setShowWebUserForm] = useState(false);
  const [newWebUser, setNewWebUser] = useState(authStatus?.webUser || 'nasadmin');
  const [currentWebPass, setCurrentWebPass] = useState('');
  const [newSudoPass, setNewSudoPass] = useState('');
  const [newSudoPassConfirm, setNewSudoPassConfirm] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Unified 2FA Challenge state (TOTP, FIDO2/Passkey, SmartCard, Recovery)
  const [pending2fa, setPending2fa] = useState<{
    pending2faToken: string;
    sessionUser: string;
    webAuthnOptions: WebAuthnRequestOptionsJson | null;
    smartCardBindings: YubiKeyPivBinding[];
    allowedMethods: Array<'totp' | 'webauthn' | 'smartcard' | 'recovery'>;
  } | null>(null);
  const [totpCodeInput, setTotpCodeInput] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');

  useEffect(() => {
    if (authStatus?.webUser) {
      setUsername(authStatus.webUser);
      setNewWebUser(authStatus.webUser);
    }
    if (open) {
      setErrorMsg(null);
      setInfoMsg(null);
      setPending2fa(null);
      setTotpCodeInput('');
      setRecoveryCodeInput('');
      setShowWebUserForm(!authStatus?.webUser);
    }
  }, [authStatus?.webUser, open]);

  if (!open) return null;

  const isLive = connectionMode === 'live-host';
  const isSetupMode = isLive && authStatus && !authStatus.configured;
  const isAuthenticated = Boolean(adminToken && authStatus?.authenticated);
  const activeUser = authStatus?.sessionUser || authStatus?.webUser || 'admin';
  const activeRootContext = Boolean(authStatus?.rootContext);

  const validateUsernameClient = (raw: string): string | null => {
    const clean = raw.trim().toLowerCase();
    if (!/^[a-z_][a-z0-9_-]{1,30}$/.test(clean) || RESERVED_USERNAMES.has(clean)) {
      return 'Ungültiger Web-Benutzername (2–31 Zeichen: a-z, 0-9, _ oder -, kein Systemkonto wie root).';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const effectiveSudoPassword = useSeparateSudoPass ? sudoPassword : passcode;

    if (isSetupMode) {
      const uErr = validateUsernameClient(username);
      if (uErr) {
        setErrorMsg(uErr);
        return;
      }
      if (passcode.trim().length < 8) {
        setErrorMsg('Bitte mindestens 8 Zeichen als Admin- & Sudo-Passwort wählen.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setErrorMsg('Die beiden Passwörter stimmen nicht überein.');
        return;
      }
      if (useSeparateSudoPass) {
        if (sudoPassword.trim().length < 8) {
          setErrorMsg('Bitte mindestens 8 Zeichen als abweichendes Sudo-Passwort wählen.');
          return;
        }
        if (sudoPassword !== confirmSudoPassword) {
          setErrorMsg('Die beiden Sudo-Passwörter stimmen nicht überein.');
          return;
        }
      }
    } else if (isLive) {
      if (authStatus?.webUser && !username.trim()) {
        setErrorMsg('Bitte den konfigurierten Web-Benutzernamen eingeben.');
        return;
      }
      if (runAsRootContext && useSeparateSudoPass && sudoPassword.trim().length < 6) {
        setErrorMsg('Bitte das abweichende Sudo-Passwort für den Root-Kontext (sudo -i) eingeben.');
        return;
      }
    } else {
      // Preview mode simulation
      const cleanUser = username.trim().toLowerCase() || 'nasadmin';
      onAuthenticated('preview-session', {
        webUser: cleanUser,
        hasSudoPassword: true,
        sessionUser: cleanUser,
        rootContext: runAsRootContext,
      });
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      const res = isSetupMode
        ? await setupAdminPassword({
            username: username.trim().toLowerCase(),
            passcode,
            sudoPassword: effectiveSudoPassword,
            rootContext: runAsRootContext,
          })
        : await loginAdmin({
            username: username.trim().toLowerCase() || undefined,
            passcode,
            rootContext: runAsRootContext,
            sudoPassword: runAsRootContext ? effectiveSudoPassword : undefined,
          });
      setPasscode('');
      setConfirmPasscode('');
      setSudoPassword('');
      setConfirmSudoPassword('');
      if ((res.requiresTwoFactor || res.requiresHardware2fa || res.requiresTotp) && res.pending2faToken) {
        setPending2fa({
          pending2faToken: res.pending2faToken,
          sessionUser: res.sessionUser || username.trim().toLowerCase() || 'admin',
          webAuthnOptions: res.webAuthnOptions ?? null,
          smartCardBindings: res.smartCardBindings || [],
          allowedMethods: res.allowedMethods || ['totp', 'webauthn', 'recovery'],
        });
        setInfoMsg('Passwort bestätigt — bitte jetzt den 2. Faktor (TOTP-Code, Passkey oder Recovery-Code) verifizieren.');
        return;
      }
      onAuthenticated(res.token, res);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteTotp2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending2fa || !totpCodeInput.trim()) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await verifyLiveLoginTotp(pending2fa.pending2faToken, totpCodeInput.trim());
      if (!res.token) throw new Error('Server hat keine Sitzung nach TOTP-Prüfung ausgestellt.');
      setPending2fa(null);
      setTotpCodeInput('');
      onAuthenticated(res.token, res);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'TOTP-Code ungültig.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteWebAuthn2fa = async () => {
    if (!pending2fa) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await verifyLiveWebAuthnKey(null, {
        username: pending2fa.sessionUser,
        pending2faToken: pending2fa.pending2faToken,
        preloadedOptions: pending2fa.webAuthnOptions,
      });
      if (!res.session?.token) {
        throw new Error('Server hat keine Sitzung nach FIDO2-Verifizierung ausgestellt.');
      }
      setPending2fa(null);
      onAuthenticated(res.session.token, res.session);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'FIDO2/WebAuthn-Anmeldung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteSmartCard2fa = async (bindingId: string) => {
    if (!pending2fa) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await verifyLiveYubiKeyPiv(null, {
        bindingId,
        pending2faToken: pending2fa.pending2faToken,
      });
      if (!res.session?.token) {
        throw new Error('Server hat keine Sitzung nach YubiKey Smart-Card Prüfung ausgestellt.');
      }
      setPending2fa(null);
      onAuthenticated(res.session.token, res.session);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'YubiKey Smart-Card Prüfung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteRecovery2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending2fa || !recoveryCodeInput.trim()) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const sess = await verifyLiveRecoveryCode2fa(pending2fa.pending2faToken, recoveryCodeInput.trim());
      setPending2fa(null);
      setRecoveryCodeInput('');
      onAuthenticated(sess.token, sess);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Recovery-Code ungültig.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRootContext = async (targetRoot: boolean) => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!isLive) {
      onAuthStatusChanged?.({ rootContext: targetRoot });
      setInfoMsg(
        targetRoot
          ? `Vorschau: Sitzung auf Root-Kontext (sudo -i) erhöht.`
          : `Vorschau: Root-Kontext beendet — Standard-Kontext (${activeUser}) aktiv.`
      );
      return;
    }
    if (targetRoot && !elevateSudoInput.trim()) {
      setErrorMsg('Bitte dein Admin-/Sudo-Passwort eingeben, um sudo -i zu aktivieren.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await elevateSession(adminToken, targetRoot, targetRoot ? elevateSudoInput : undefined);
      setElevateSudoInput('');
      onAuthStatusChanged?.({ rootContext: res.rootContext });
      setInfoMsg(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kontextwechsel fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfigureWebUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const uErr = validateUsernameClient(newWebUser);
    if (uErr) {
      setErrorMsg(uErr);
      return;
    }
    const effectiveNewSudo = newSudoPass.trim().length > 0 ? newSudoPass : currentWebPass;
    if (effectiveNewSudo.trim().length < 8) {
      setErrorMsg('Das Admin-/Sudo-Passwort muss mindestens 8 Zeichen lang sein.');
      return;
    }
    if (newSudoPass.trim().length > 0 && newSudoPass !== newSudoPassConfirm) {
      setErrorMsg('Die beiden Sudo-Passwörter stimmen nicht überein.');
      return;
    }
    if (!isLive) {
      const clean = newWebUser.trim().toLowerCase();
      onAuthStatusChanged?.({ webUser: clean, sessionUser: clean, hasSudoPassword: true });
      setShowWebUserForm(false);
      setInfoMsg(`Vorschau: Web-Benutzer „${clean}“ mit sudoers-Rechten (sudo -i mit selbem Passwort) eingerichtet.`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await configureWebUser(adminToken, {
        username: newWebUser.trim().toLowerCase(),
        currentPasscode: currentWebPass,
        sudoPassword: effectiveNewSudo,
      });
      setCurrentWebPass('');
      setNewSudoPass('');
      setNewSudoPassConfirm('');
      setShowWebUserForm(false);
      onAuthStatusChanged?.({
        webUser: res.webUser,
        hasSudoPassword: true,
        sessionUser: res.sessionUser,
        rootContext: res.rootContext,
      });
      setInfoMsg(res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message === 'ROOT_CONTEXT_REQUIRED'
          ? 'Bitte aktiviere zuerst den Root-Kontext (sudo -i), um den bestehenden Web-Benutzer zu ändern.'
          : err instanceof Error
          ? err.message
          : 'Web-Benutzer konnte nicht angelegt werden.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (isLive) {
      await logoutAdmin(adminToken);
    }
    onLoggedOut();
  };

  const copyUpgradeCmd = async () => {
    try {
      await navigator.clipboard.writeText(UPGRADE_SERVER_CMD);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] shadow-2xl overflow-hidden my-auto"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Server className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {connectionMode === 'live-host'
                  ? `Arch Linux Live-Host (${hostname})`
                  : connectionMode === 'legacy-host'
                  ? `Live-Backend aktualisieren (${hostname})`
                  : 'Web-Anmeldung & Sudo-Kontext (Vorschau)'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                {connectionMode === 'live-host'
                  ? `Live-Management API v${apiVersion}${authStatus?.webUser ? ` · Webnutzer: ${authStatus.webUser}` : ''}`
                  : connectionMode === 'legacy-host'
                  ? `Erkannter Basis-Server (${apiVersion}) · Upgrade verfügbar`
                  : `Vorschau-Modus · API v${apiVersion}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08]"
            aria-label="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {connectionMode === 'legacy-host' && (
            <div className="space-y-3">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Diese WebUI läuft auf deinem echten Arch Linux NAS (<span className="font-mono text-slate-900 dark:text-white">{hostname}</span>), aber auf dem System ist noch eine ältere <span className="font-mono">server.mjs</span> aktiv. Die aktuelle Live-API liegt unter <span className="font-mono">/opt/archvault-webui/dist/arctis-server.mjs</span> bereit.
              </p>
              <div className="rounded-lg bg-slate-950 border border-white/[0.1] p-3 font-mono text-[11px] text-slate-200 break-all">
                {UPGRADE_SERVER_CMD}
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={copyUpgradeCmd}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0077e6] hover:bg-[#0062bd] text-white font-semibold transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Befehl kopiert' : 'Upgrade-Befehl kopieren'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRefreshInventory();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Erneut prüfen
                </button>
              </div>
            </div>
          )}

          {connectionMode !== 'legacy-host' && isAuthenticated && (
            <div className="space-y-4">
              {/* Active Session & Root Context Card */}
              <div
                className={`flex items-start gap-3 p-3.5 rounded-lg border ${
                  activeRootContext
                    ? 'bg-emerald-500/10 border-emerald-500/25'
                    : 'bg-amber-500/10 border-amber-500/25'
                }`}
              >
                {activeRootContext ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Angemeldet als <span className="font-mono">{activeUser}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold ${
                        activeRootContext
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {activeRootContext ? 'Root-Kontext (sudo -i) aktiv' : 'Standard-Benutzerkontext'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {activeRootContext
                      ? `Alle Prozesse dieser Sitzung laufen im Root-Kontext (sudo -i) im Auftrag von ${activeUser}.`
                      : `Sitzung läuft unprivilegiert als ${activeUser}. Für Systemänderungen, Speicher-Pools oder Pacman-Updates aktiviere unten den Root-Kontext (sudo -i).`}
                  </p>
                </div>
              </div>

              {/* Elevate / Drop sudo -i Context */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] space-y-2.5">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                  Sitzungs-Prozesskontext (<span className="font-mono">sudo -i</span>) umschalten
                </div>
                {activeRootContext ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Du kannst jederzeit wieder in den unprivilegierten Kontext von <span className="font-mono">{activeUser}</span> wechseln.
                    </span>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleToggleRootContext(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.16] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] font-medium"
                    >
                      sudo -i beenden
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      value={elevateSudoInput}
                      onChange={(e) => setElevateSudoInput(e.target.value)}
                      placeholder="2. Passwort (Linux/Sudo) für sudo -i..."
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleToggleRootContext(true)}
                      className="px-3.5 py-2 rounded-lg bg-[#0077e6] hover:bg-[#0062bd] disabled:opacity-50 text-white font-semibold whitespace-nowrap"
                    >
                      Root-Kontext (sudo -i) aktivieren
                    </button>
                  </div>
                )}
              </div>

              {/* Dedicated Sudoers Web-User Setup / Switch */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <UserCheck className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                    {authStatus?.webUser
                      ? `Dedizierter Sudoers-Webnutzer: ${authStatus.webUser}`
                      : 'Dedizierten Sudoers-Webnutzer (mit 2. Passwort) anlegen'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowWebUserForm((v) => !v)}
                    className="text-[11px] text-[#0077e6] dark:text-[#4CC2FF] hover:underline font-medium"
                  >
                    {showWebUserForm ? 'Ausblenden' : authStatus?.webUser ? 'Ändern' : 'Jetzt anlegen'}
                  </button>
                </div>

                {showWebUserForm && (
                  <form onSubmit={handleConfigureWebUser} className="space-y-2.5 pt-1">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Erstellt das Linux-Konto in der Gruppe <span className="font-mono">wheel</span> samt validierter <span className="font-mono">/etc/sudoers.d/90-arctis-webuser</span>-Regel und verwendet fortan diesen Webnutzer für alle Anmeldungen.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Web-Benutzername (sudoers)
                        </span>
                        <input
                          type="text"
                          value={newWebUser}
                          onChange={(e) => setNewWebUser(e.target.value)}
                          required
                          placeholder="z. B. nasadmin"
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Aktuelles WebUI-Passwort
                        </span>
                        <input
                          type="password"
                          value={currentWebPass}
                          onChange={(e) => setCurrentWebPass(e.target.value)}
                          required
                          placeholder="••••••••"
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Abweichendes Sudo-Passwort (optional)
                        </span>
                        <input
                          type="password"
                          value={newSudoPass}
                          onChange={(e) => setNewSudoPass(e.target.value)}
                          placeholder="Leer lassen = selbes Passwort"
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Abweichendes Sudo-Passwort bestätigen
                        </span>
                        <input
                          type="password"
                          value={newSudoPassConfirm}
                          onChange={(e) => setNewSudoPassConfirm(e.target.value)}
                          placeholder="Nur falls oben angegeben..."
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </label>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0077e6] hover:bg-[#0062bd] disabled:opacity-50 text-white font-semibold"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Webnutzer in sudoers anlegen &amp; nutzen
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {infoMsg && (
                <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                  {infoMsg}
                </div>
              )}
              {errorMsg && (
                <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onRefreshInventory();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Hardware neu einlesen
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sitzung sperren
                </button>
              </div>
            </div>
          )}

          {connectionMode !== 'legacy-host' && !isAuthenticated && pending2fa && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0067C0]/10 border border-[#0067C0]/25">
                <Fingerprint className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    2. Faktor erforderlich für <span className="font-mono">{pending2fa.sessionUser}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Bestätige die Anmeldung mit deinem 6-stelligen TOTP-Authenticator-Code, einem registrierten Passkey / FIDO2-Schlüssel oder einem Einmal-Recovery-Code.
                  </p>
                </div>
              </div>

              {pending2fa.allowedMethods.includes('totp') && (
                <form onSubmit={handleCompleteTotp2fa} className="space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08]">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Authenticator-App (6-stelliger TOTP-Code)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={totpCodeInput}
                      onChange={(e) => setTotpCodeInput(e.target.value.replace(/[^0-9A-Za-z-]/g, '').slice(0, 14))}
                      placeholder="123456"
                      className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-sm tracking-widest tabular-nums"
                    />
                    <button
                      type="submit"
                      disabled={submitting || totpCodeInput.trim().length < 6}
                      className="px-4 py-2 rounded-lg bg-[#0077e6] hover:bg-[#0062bd] disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Prüfen
                    </button>
                  </div>
                </form>
              )}

              {pending2fa.allowedMethods.includes('webauthn') && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleCompleteWebAuthn2fa()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0077e6] hover:bg-[#0062bd] disabled:opacity-50 text-white font-semibold"
                >
                  <KeyRound className="w-4 h-4" />
                  {submitting ? 'Warte auf Passkey / FIDO2-Schlüssel...' : 'Mit Passkey / FIDO2 Security Key bestätigen'}
                </button>
              )}

              {pending2fa.smartCardBindings.length > 0 && (
                <div className="space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08]">
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                    YubiKey Smart-Card (PIV) am NAS-Host prüfen
                  </div>
                  <div className="space-y-1.5">
                    {pending2fa.smartCardBindings.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleCompleteSmartCard2fa(b.id)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.14] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-left"
                      >
                        <span className="font-medium text-slate-900 dark:text-white truncate">
                          {b.label} <span className="font-mono text-[10px] text-slate-500">(Slot {b.pivSlot.toUpperCase()})</span>
                        </span>
                        <span className="text-[11px] font-semibold text-[#0077e6] dark:text-[#4CC2FF] shrink-0">
                          Prüfen
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleCompleteRecovery2fa} className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/[0.08]">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Notfall-Fallback: Einmal-Recovery-Code (XXXXX-XXXXX)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={recoveryCodeInput}
                    onChange={(e) => setRecoveryCodeInput(e.target.value.toUpperCase())}
                    placeholder="A1B2C-D3E4F"
                    className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !recoveryCodeInput.trim()}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/[0.16] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] font-semibold disabled:opacity-50"
                  >
                    Einlösen
                  </button>
                </div>
              </form>

              {errorMsg && (
                <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
                  {errorMsg}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setPending2fa(null);
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Zurück zur Passwort-Eingabe
                </button>
              </div>
            </div>
          )}

          {connectionMode !== 'legacy-host' && !isAuthenticated && !pending2fa && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08]">
                {isSetupMode ? (
                  <KeyRound className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                ) : (
                  <Lock className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                )}
                <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isSetupMode ? (
                    <>
                      <span className="font-semibold text-slate-900 dark:text-white">Ersteinrichtung:</span> Lege deinen Linux-Administrator (in <span className="font-mono">wheel</span> &amp; <span className="font-mono">/etc/sudoers.d/90-arctis-webuser</span>) fest. Standardmäßig erfolgt der Login direkt als Root (<span className="font-mono">sudo -i</span>) mit demselben Passwort.
                    </>
                  ) : !isLive ? (
                    <>
                      <span className="font-semibold text-slate-900 dark:text-white">Vorschau-Login:</span> Kein lokaler Arch-Host erreichbar — Standard-Root-Login (<span className="font-mono">sudo -i</span>) mit demselben Passwort kann hier direkt getestet werden.
                    </>
                  ) : (
                    <>
                      Melde dich als <span className="font-mono">{authStatus?.webUser || 'Administrator'}</span> an. Standardmäßig erfolgt der Login direkt im Root-Kontext (<span className="font-mono">sudo -i</span>) mit demselben Passwort.
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {(isSetupMode || authStatus?.webUser || !isLive) && (
                  <label className="block">
                    <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Web-Benutzername {isSetupMode ? '(wird in sudoers / wheel angelegt)' : ''}
                    </span>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required={Boolean(isSetupMode || authStatus?.webUser)}
                      autoComplete="username"
                      placeholder="z. B. nasadmin"
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0077e6] dark:focus:border-[#4CC2FF]"
                    />
                  </label>
                )}

                <div className={isSetupMode ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isSetupMode ? 'Admin- & Sudo-Passwort (mind. 8 Zeichen)' : 'Passwort (WebUI & Root sudo -i)'}
                    </span>
                    <input
                      type="password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      autoFocus={!isSetupMode}
                      required={isLive}
                      minLength={isLive ? (isSetupMode ? 8 : 6) : 0}
                      autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                      placeholder="••••••••••••"
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0077e6] dark:focus:border-[#4CC2FF]"
                    />
                  </label>

                  {isSetupMode && (
                    <label className="block">
                      <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Passwort bestätigen
                      </span>
                      <input
                        type="password"
                        value={confirmPasscode}
                        onChange={(e) => setConfirmPasscode(e.target.value)}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        placeholder="••••••••••••"
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0077e6] dark:focus:border-[#4CC2FF]"
                      />
                    </label>
                  )}
                </div>

                {/* Root-Context (sudo -i) Session Checkbox — ON by default using same password */}
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.1] cursor-pointer hover:border-[#0077e6]/50 transition-colors">
                  <input
                    type="checkbox"
                    checked={runAsRootContext}
                    onChange={(e) => setRunAsRootContext(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#0067C0] dark:accent-[#4CC2FF] shrink-0"
                  />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Standardmäßig als Root (<span className="font-mono">sudo -i</span>) mit demselben Passwort anmelden
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {runAsRootContext
                        ? 'Aktiv (Standard): Systemverwaltung, Speicher-Pools, Dienste, Updates und Terminal laufen sofort im Root-Kontext (sudo -i).'
                        : 'Deaktiviert: Sitzung läuft unprivilegiert im Kontext des Webnutzers (nur Diagnose & Lesezugriff).'}
                    </div>
                  </div>
                </label>

                {/* Optional separate 2nd sudo password (off by default) */}
                {runAsRootContext && (
                  <div className="space-y-2.5">
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useSeparateSudoPass}
                        onChange={(e) => setUseSeparateSudoPass(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                      />
                      <span>Abweichendes 2. Sudo-Passwort verwenden (optional · Standard: selbes Passwort)</span>
                    </label>

                    {useSeparateSudoPass && (
                      <div className={isSetupMode ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {isSetupMode
                              ? 'Abweichendes Sudo-Passwort (sudo -i)'
                              : 'Abweichendes Sudo-Passwort (für sudo -i)'}
                          </span>
                          <input
                            type="password"
                            value={sudoPassword}
                            onChange={(e) => setSudoPassword(e.target.value)}
                            required={Boolean(isLive && useSeparateSudoPass)}
                            minLength={isLive ? (isSetupMode ? 8 : 6) : 0}
                            autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                            placeholder="Abweichendes Sudo-Passwort..."
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0077e6] dark:focus:border-[#4CC2FF]"
                          />
                        </label>

                        {isSetupMode && (
                          <label className="block">
                            <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Abweichendes Sudo-Passwort bestätigen
                            </span>
                            <input
                              type="password"
                              value={confirmSudoPassword}
                              onChange={(e) => setConfirmSudoPassword(e.target.value)}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="Sudo-Passwort wiederholen..."
                              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0077e6] dark:focus:border-[#4CC2FF]"
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <Terminal className="w-3.5 h-3.5" />
                  Sitzung nur im RAM (kein LocalStorage)
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-[#0077e6] hover:bg-[#0062bd] disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {submitting
                    ? 'Prüfe...'
                    : isSetupMode
                    ? 'Webnutzer anlegen & entsperren'
                    : runAsRootContext
                    ? 'Anmelden (sudo -i)'
                    : 'Als Webnutzer anmelden'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
