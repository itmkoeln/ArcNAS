import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  Shield,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  fetchLiveDirectoryPamStatus,
  runLiveDirectoryPamAction,
  type LiveConnectionMode,
  type LiveDirectoryPamStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveDirectoryPamPanelProps {
  mode: 'directories' | '2fa';
  connectionMode?: LiveConnectionMode;
  authToken?: string | null;
  theme?: 'dark' | 'light';
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

function useResolvedDark(theme?: 'dark' | 'light'): boolean {
  const [domDark, setDomDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const sync = () => setDomDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  return theme ? theme === 'dark' : domDark;
}

export const LiveDirectoryPamPanel: React.FC<LiveDirectoryPamPanelProps> = ({
  mode,
  connectionMode = 'preview',
  authToken = null,
  theme,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isDark = useResolvedDark(theme);
  const isLive = connectionMode === 'live-host';
  const [data, setData] = useState<LiveDirectoryPamStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [output, setOutput] = useState('');

  // LDAP test
  const [ldapUri, setLdapUri] = useState('ldaps://dc01.corp.local:636');
  const [baseDn, setBaseDn] = useState('dc=corp,dc=local');

  // Realm join
  const [realmDomain, setRealmDomain] = useState('');
  const [realmAdmin, setRealmAdmin] = useState('Administrator');
  const [realmPass, setRealmPass] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveDirectoryPamStatus(authToken);
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [isLive, authToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveDirectoryPamAction(authToken, payload);
      setData(res.status);
      setNotice(res.message);
      if (res.output) setOutput(res.output);
      if (payload.action === 'join_realm') setRealmPass('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const cardCls = isDark
    ? 'bg-[#0A0A0A] border border-white/[0.08] text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900 shadow-xs';
  const subCardCls = isDark
    ? 'bg-[#050505] border border-white/[0.07]'
    : 'bg-slate-50 border border-slate-200';
  const inputCls = isDark
    ? 'bg-black border border-white/[0.12] text-zinc-100 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-400'
    : 'bg-white border border-slate-300 text-slate-900 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-500';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  const studioBanner = (
    <DualViewStudioBanner
      title={
        mode === 'directories'
          ? 'Verzeichnisdienste & Kerberos/LDAP-Studio'
          : 'Zero-Trust PAM-2FA & SSH-Studio'
      }
      subtitle={
        mode === 'directories'
          ? 'Active Directory, realmd, LDAPS-Handshake & SSSD/Winbind-Steuerung im geführten oder CLI-Modus.'
          : 'PAM TOTP (pam_google_authenticator) & FIDO2/YubiKey-Absicherung für SSH mit automatischem Konfigurations-Backup.'
      }
      versionTag="v3.9.0 Glacia Pandiono"
      mode={studioMode}
      onModeChange={setStudioMode}
      kpis={
        mode === 'directories'
          ? [
              {
                label: 'SSSD-Dienst',
                value: data?.sssd?.active === 'active' ? 'Aktiv' : isLive ? 'Inaktiv' : 'Vorschau',
                sublabel: `Autostart: ${data?.sssd?.enabled || 'standby'}`,
                tone: data?.sssd?.active === 'active' ? 'ok' : 'default',
              },
              {
                label: 'Winbind-Dienst',
                value: data?.winbind?.active === 'active' ? 'Aktiv' : isLive ? 'Inaktiv' : 'Vorschau',
                sublabel: `Installiert: ${data?.winbind?.installed ? 'Ja' : 'Optional'}`,
                tone: data?.winbind?.active === 'active' ? 'ok' : 'default',
              },
              {
                label: 'LDAP-Client',
                value: data?.ldapsearchAvailable ? 'Bereit' : isLive ? 'Fehlt' : 'LDAPS :636',
                sublabel: ldapUri,
              },
              {
                label: 'AD realmd',
                value: data?.realmAvailable ? 'Bereit' : isLive ? 'Optional' : 'Kerberos v5',
                sublabel: baseDn,
              },
            ]
          : [
              {
                label: 'PAM SSH-2FA',
                value: data?.pamSsh2faEnabled ? 'AKTIV' : isLive ? 'INAKTIV' : 'Bereit (nullok)',
                sublabel: '/etc/pam.d/sshd',
                tone: data?.pamSsh2faEnabled ? 'ok' : 'warn',
              },
              {
                label: 'TOTP-Modul',
                value: data?.pamGaInstalled ? 'Installiert' : isLive ? 'Fehlt' : 'pam_ga.so',
                sublabel: 'libpam-google-authenticator',
                tone: data?.pamGaInstalled ? 'ok' : 'default',
              },
              {
                label: 'FIDO2 / YubiKey',
                value: data?.pamU2fInstalled ? 'Installiert' : 'Optional',
                sublabel: 'pam_u2f.so',
              },
              {
                label: 'Betriebsmodus',
                value: isLive ? 'Live-Host' : 'Vorschau',
                sublabel: 'Rollback-Backup aktiv',
              },
            ]
      }
      templates={
        mode === 'directories'
          ? [
              {
                id: 'ldaps-strict',
                title: 'LDAPS Port 636 (TLS) vorbelegen',
                description: 'Setzt sichere verschlüsselte LDAPS-URI und Standard-Base-DN für den Verbindungstest.',
                actionLabel: 'LDAPS setzen',
                onApply: () => {
                  setLdapUri('ldaps://dc01.corp.local:636');
                  setBaseDn('dc=corp,dc=local');
                  setNotice('LDAPS-Vorlage (Port 636, TLS) in Testformular übernommen.');
                },
              },
              {
                id: 'ad-realm-prep',
                title: 'AD-Domänenbeitritt vorbereiten',
                description: 'Konfiguriert Administrator-Konto und Ziel-Domäne für sicheren realm-join via stdin.',
                actionLabel: 'AD-Profil laden',
                onApply: () => {
                  setRealmDomain('corp.local');
                  setRealmAdmin('Administrator');
                  setNotice('Active-Directory-Beitrittsprofil für corp.local vorbelegt.');
                },
              },
              {
                id: 'dir-refresh',
                title: 'Verzeichnisstatus abgleichen',
                description: 'Prüft SSSD-, Winbind- und realmd-Dienststatus auf dem Arch-Host.',
                actionLabel: 'Status prüfen',
                onApply: () => {
                  if (isLive) void loadStatus();
                  else setNotice('Vorschau: SSSD/Winbind-Prüfung erfordert Live-Host-Verbindung.');
                },
              },
            ]
          : [
              {
                id: 'pam-audit-check',
                title: 'PAM-Status neu einlesen',
                description: 'Verifiziert /etc/pam.d/sshd sowie installierte TOTP- und FIDO2-Bibliotheken.',
                actionLabel: 'PAM prüfen',
                onApply: () => {
                  if (isLive) void loadStatus();
                  else setNotice('Vorschau: PAM SSH-2FA (nullok) bereit für Live-Host-Aktivierung.');
                },
              },
              {
                id: 'pam-enable-safe',
                title: 'Safe-Mode TOTP (nullok) prüfen',
                description: 'Verhindert Admin-Aussperrung durch nullok-Fallback bis zur Token-Kopplung.',
                actionLabel: 'Hinweis anzeigen',
                onApply: () =>
                  setNotice(
                    'Safe-Mode aktiv: pam_google_authenticator.so nutzt nullok + automatisches Backup von /etc/pam.d/sshd.'
                  ),
              },
              {
                id: 'pam-cli-mode',
                title: 'SSH/PAM CLI-Checkliste öffnen',
                description: 'Wechselt direkt zu den Arch-Linux-Prüfbefehlen für PAM, TOTP & FIDO2.',
                actionLabel: 'Experten-CLI öffnen',
                onApply: () => setStudioMode('expert'),
              },
            ]
      }
      expertChecks={[
        {
          id: 'dir-realm-sssd',
          title: 'realmd, SSSD & Winbind-Status verifizieren',
          description: 'Prüft aktive Domänenbindungen und Systemd-Units für Kerberos/AD-Authentifizierung.',
          command: 'realm list && systemctl status sssd winbind --no-pager',
        },
        {
          id: 'dir-ldap-tls',
          title: 'LDAPS-TLS-Handshake gegen Domain-Controller testen',
          description: 'Validiert Zertifikatskette und RootDSE-Erreichbarkeit über Port 636.',
          command: `ldapsearch -H ${ldapUri} -b ${baseDn} -s base -x`,
        },
        {
          id: 'pam-sshd-2fa',
          title: 'SSH PAM-Stack auf TOTP & FIDO2 auditieren',
          description: 'Kontrolliert pam_google_authenticator.so und pam_u2f.so in /etc/pam.d/sshd.',
          command: "grep -En 'pam_google_authenticator|pam_u2f' /etc/pam.d/sshd",
        },
      ]}
      reportFilename={mode === 'directories' ? 'arctis-directory-ldap-audit.txt' : 'arctis-pam-ssh-2fa-audit.txt'}
      buildReportText={() =>
        [
          `ArctisOS NAS v3.9.0 (Glacia Pandiono) — ${mode === 'directories' ? 'Verzeichnisdienste & LDAP' : 'PAM SSH-2FA'} Prüfbericht`,
          `Modus: ${isLive ? 'Live-Host' : 'Vorschau'}`,
          `SSSD: ${data?.sssd?.active || 'unbekannt'} (enabled: ${data?.sssd?.enabled || '—'})`,
          `Winbind: ${data?.winbind?.active || 'unbekannt'} (enabled: ${data?.winbind?.enabled || '—'})`,
          `LDAP-URI: ${ldapUri} · Base DN: ${baseDn}`,
          `PAM SSH-2FA: ${data?.pamSsh2faEnabled ? 'AKTIV (nullok)' : 'INAKTIV'} · GA=${Boolean(data?.pamGaInstalled)} · U2F=${Boolean(data?.pamU2fInstalled)}`,
        ].join('\n')
      }
      onNotify={(msg) => setNotice(msg)}
    />
  );

  if (!isLive) {
    return (
      <div className="space-y-4">
        {studioBanner}
        <section className={`${cardCls} rounded-lg p-5 flex items-center gap-3 text-xs ${mutedCls}`}>
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Im Vorschau-Modus inaktiv. Verbinde das WebUI mit deinem Arch-Host, um echte
            Active-Directory-/LDAP-Verbindungen und PAM SSH-2FA live zu steuern.
          </span>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {studioBanner}
      <section className={`${cardCls} rounded-lg p-5 space-y-5`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            {mode === 'directories' ? (
              <Users className="w-4 h-4 text-sky-400" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-sky-400" />
            )}
            <h3 className="text-sm font-semibold tracking-tight">
              {mode === 'directories'
                ? 'Live Verzeichnisdienste (Active Directory · realmd · LDAP · SSSD · Winbind)'
                : 'Live PAM SSH-2FA (pam_google_authenticator & pam_u2f)'}
            </h3>
          </div>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            {mode === 'directories'
              ? 'Echte Domänenabfragen, LDAP-Verbindungstests und systemd-Steuerung für SSSD/Winbind.'
              : 'Aktiviert oder deaktiviert pam_google_authenticator.so (nullok) sicher mit Backup von /etc/pam.d/sshd.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
            isDark
              ? 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 border border-white/[0.1]'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Status prüfen
        </button>
      </header>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-red-500/30 bg-red-500/10 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {mode === 'directories' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { key: 'sssd', label: 'SSSD (Kerberos / AD / LDAP)', svc: data?.sssd },
              { key: 'winbind', label: 'Samba Winbind (NT/AD Mapping)', svc: data?.winbind },
            ].map(({ key, label, svc }) => {
              const active = svc?.active === 'active';
              return (
                <div key={key} className={`${subCardCls} rounded p-4 flex items-center justify-between gap-3`}>
                  <div>
                    <div className="text-xs font-semibold">{label}</div>
                    <div className={`text-[11px] font-mono mt-0.5 ${mutedCls}`}>
                      Status: <span className={active ? 'text-emerald-400' : ''}>{svc?.active || 'unbekannt'}</span> · Autostart: {svc?.enabled || '—'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy || !svc?.installed}
                      onClick={() => void runAction({ action: 'toggle_directory_service', service: key, op: active ? 'restart' : 'start' })}
                      className="px-2.5 py-1 rounded text-xs bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
                    >
                      {active ? 'Neustart' : 'Start'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !active}
                      onClick={() => void runAction({ action: 'toggle_directory_service', service: key, op: 'stop' })}
                      className="px-2.5 py-1 rounded text-xs bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-40"
                    >
                      Stopp
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`${subCardCls} rounded p-4 space-y-3`}>
              <div className="text-xs font-semibold uppercase tracking-wider">LDAP-Verbindung live testen (ldapsearch)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className={mutedCls}>LDAP/LDAPS URI</span>
                  <input value={ldapUri} onChange={(e) => setLdapUri(e.target.value)} className={`w-full ${inputCls}`} />
                </label>
                <label className="space-y-1 text-xs">
                  <span className={mutedCls}>Base DN</span>
                  <input value={baseDn} onChange={(e) => setBaseDn(e.target.value)} className={`w-full ${inputCls}`} />
                </label>
              </div>
              <button
                type="button"
                disabled={busy || !data?.ldapsearchAvailable}
                onClick={() => void runAction({ action: 'test_ldap', uri: ldapUri, baseDn })}
                className="px-3 py-1.5 rounded text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
              >
                LDAP-Handshake testen
              </button>
            </div>

            <div className={`${subCardCls} rounded p-4 space-y-3`}>
              <div className="text-xs font-semibold uppercase tracking-wider">Active Directory Domänenbeitritt (realm join)</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={realmDomain}
                  onChange={(e) => setRealmDomain(e.target.value)}
                  placeholder="corp.local"
                  className={inputCls}
                />
                <input
                  value={realmAdmin}
                  onChange={(e) => setRealmAdmin(e.target.value)}
                  placeholder="Administrator"
                  className={inputCls}
                />
                <input
                  type="password"
                  value={realmPass}
                  onChange={(e) => setRealmPass(e.target.value)}
                  placeholder="Domänen-Passwort"
                  className={inputCls}
                />
              </div>
              <button
                type="button"
                disabled={busy || !data?.realmAvailable || !realmDomain || !realmPass}
                onClick={() =>
                  void runAction({
                    action: 'join_realm',
                    domain: realmDomain,
                    adminUser: realmAdmin,
                    password: realmPass,
                  })
                }
                className="px-3 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
              >
                Domäne via stdin beitreten
              </button>
            </div>
          </div>

          <pre className={`rounded p-3 text-[11px] font-mono overflow-x-auto max-h-52 whitespace-pre-wrap ${isDark ? 'bg-black border border-white/[0.08]' : 'bg-slate-950 text-slate-100'}`}>
            {output || data?.realmOutput || 'Kein aktives realmd-Verzeichnis ermittelt.'}
          </pre>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className={`${subCardCls} rounded p-3.5`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>SSH PAM-2FA (/etc/pam.d/sshd)</div>
              <div className={`mt-1 text-sm font-mono font-semibold ${data?.pamSsh2faEnabled ? 'text-emerald-400' : 'text-amber-400'}`}>
                {data?.pamSsh2faEnabled ? 'AKTIV (nullok)' : 'INAKTIV'}
              </div>
            </div>
            <div className={`${subCardCls} rounded p-3.5`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>pam_google_authenticator.so</div>
              <div className="mt-1 text-sm font-mono font-semibold">
                {data?.pamGaInstalled ? 'Installiert' : 'Fehlt (libpam-google-authenticator)'}
              </div>
            </div>
            <div className={`${subCardCls} rounded p-3.5`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>pam_u2f.so (FIDO2 / YubiKey)</div>
              <div className="mt-1 text-sm font-mono font-semibold">
                {data?.pamU2fInstalled ? 'Installiert' : 'Optional (pam-u2f)'}
              </div>
            </div>
          </div>

          <div className={`${subCardCls} rounded p-4 flex flex-wrap items-center justify-between gap-3`}>
            <div className="space-y-1 max-w-2xl">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                SSH TOTP-Pflicht via PAM umschalten
              </div>
              <p className={`text-xs ${mutedCls}`}>
                Verwendet <span className="font-mono">nullok</span>, damit bestehende Administratoren ohne eingerichtete <span className="font-mono">~/.google_authenticator</span> nicht ausgesperrt werden. Vor der Änderung wird ein Backup angelegt.
              </p>
            </div>
            <button
              type="button"
              disabled={busy || (!data?.pamSsh2faEnabled && !data?.pamGaInstalled)}
              onClick={() => void runAction({ action: 'toggle_pam_ssh_2fa', enable: !data?.pamSsh2faEnabled })}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-medium disabled:opacity-40 ${
                data?.pamSsh2faEnabled
                  ? 'bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30'
                  : 'bg-sky-500 hover:bg-sky-400 text-black'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              {data?.pamSsh2faEnabled ? 'PAM SSH-2FA deaktivieren' : 'PAM SSH-2FA aktivieren'}
            </button>
          </div>
        </div>
      )}
      </section>
    </div>
  );
};
