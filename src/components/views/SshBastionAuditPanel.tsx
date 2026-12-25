import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FolderLock,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
  Wand2,
} from 'lucide-react';
import {
  LiveConnectionMode,
  SshBastionAuditReport,
  SshBastionStatusResponse,
  fetchLiveSshBastionStatus,
  runLiveSshBastionAction,
} from '../../utils/liveHostClient';

interface SshBastionAuditPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_SSH_BASTION: SshBastionStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  authorizedKeysPath: '/root/.ssh/authorized_keys',
  sshKeys: [
    {
      index: 0,
      type: 'ssh-ed25519',
      comment: 'admin@workstation-arch',
      fingerprint: 'SHA256:9xK2vR4pL8mQ1zT6wN3bH7cY5dF',
      preview: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5…',
    },
  ],
  fail2banActive: true,
  jails: [
    {
      name: 'sshd',
      currentlyBanned: 1,
      totalBanned: 14,
      bannedIps: ['185.220.101.42'],
    },
  ],
  dropboxes: [
    {
      id: 'sftp-prev-1',
      label: 'Steuerberater Beleg-Upload Q4',
      path: '/srv/sftp-dropboxes/steuer-q4',
      sftpUser: 'drop-a7f9c1',
      readOnly: false,
      createdAt: '2026-12-10T10:00:00Z',
      expiresAt: '2026-12-24T10:00:00Z',
      active: true,
    },
  ],
  sshd: {
    port: '22',
    permitRootLogin: 'prohibit-password',
    passwordAuthentication: 'no',
    pubkeyAuthentication: 'yes',
  },
  hardeningDropinActive: true,
  auditScore: 100,
  auditChecks: [
    { id: 'ssh-pw', title: 'SSH-Passwort-Login deaktiviert', status: 'pass', detail: 'Nur kryptografische SSH-Schlüssel erlaubt.' },
    { id: 'ssh-root', title: 'Root-SSH abgesichert', status: 'pass', detail: 'PermitRootLogin = prohibit-password' },
    { id: 'ssh-keys', title: '1 SSH-Schlüssel hinterlegt', status: 'pass', detail: 'Datei: /root/.ssh/authorized_keys' },
    { id: 'f2b', title: 'Fail2ban aktiv (1 Jail)', status: 'pass', detail: 'Brute-Force-Schutz blockiert fehlerhafte SSH-Logins automatisch.' },
    { id: 'vpn', title: 'VPN-Fernzugriff aktiv', status: 'pass', detail: 'WireGuard-Tunnel erkannt' },
  ],
};

const SSH_EXPERT_CHECKLIST = [
  {
    id: 'pw-auth-no',
    title: 'PasswordAuthentication no & KbdInteractiveAuthentication no erzwingen',
    detail: 'Verhindert Passwort-Brute-Force-Angriffe vollständig und erzwingt Ed25519- oder FIDO2-SSH-Schlüssel.',
  },
  {
    id: 'root-prohibit',
    title: 'PermitRootLogin auf prohibit-password setzen',
    detail: 'Root-Anmeldung bleibt per validiertem Admin-Key für Notfallwartung nutzbar, ohne Passwort-Angriffsfläche.',
  },
  {
    id: 'sshd-test',
    title: 'Vor jedem sshd-Reload Konfiguration mit sshd -t prüfen',
    detail: 'ArctisOS rollt fehlerhafte Drop-ins automatisch zurück, damit bestehende Admin-Sitzungen nie ausgesperrt werden.',
  },
  {
    id: 'fail2ban-jail',
    title: 'Fail2ban sshd-Jail aktiv halten & gesperrte IPs regelmäßig prüfen',
    detail: 'Blockiert automatisierte Port-Scanner direkt auf Firewall-Ebene.',
  },
  {
    id: 'sftp-chroot',
    title: 'Temporäre SFTP-Dropboxes mit ChrootDirectory & Ablaufdatum begrenzen',
    detail: 'Externe Partner erhalten ausschließlich Zugriff auf ihr eigenes /files-Unterverzeichnis ohne Shell-Zugang.',
  },
];

const SSH_CLI_SNIPPETS = [
  {
    label: 'Effektive OpenSSH-Härtung prüfen (sshd -T)',
    cmd: "sudo sshd -T | grep -E '^(port|passwordauthentication|permitrootlogin|pubkeyauthentication|maxauthtries) '",
  },
  {
    label: 'Neuen Ed25519-Schlüssel auf der Workstation erzeugen (100 KDF-Runden)',
    cmd: 'ssh-keygen -t ed25519 -a 100 -C "admin@arctisos-nas"',
  },
  {
    label: 'Fail2ban sshd-Jail Status & gesperrte IPs abfragen',
    cmd: 'sudo fail2ban-client status sshd',
  },
  {
    label: 'Letzte 50 SSH-Anmeldeversuche im Systemd-Journal prüfen',
    cmd: 'sudo journalctl -u sshd -n 50 --no-pager',
  },
];

export const SshBastionAuditPanel: React.FC<SshBastionAuditPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<SshBastionStatusResponse>(isLive, PREVIEW_SSH_BASTION);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastReport, setLastReport] = useState<SshBastionAuditReport | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'pw-auth-no': true,
    'sshd-test': true,
  });

  const [newKeyText, setNewKeyText] = useState('');
  const [dropLabel, setDropLabel] = useState('');
  const [dropPath, setDropPath] = useState('/srv/sftp-dropboxes/gast-upload');
  const [dropDays, setDropDays] = useState('14');
  const [dropReadOnly, setDropReadOnly] = useState(false);

  const refresh = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    try {
      const res = await fetchLiveSshBastionStatus(adminToken);
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SSH-Bastion konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive, onNotify]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = async (
    action: string,
    payload: Record<string, unknown>,
    previewPatch: (prev: SshBastionStatusResponse) => SshBastionStatusResponse,
    previewMsg: string
  ) => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(action);
    try {
      if (isLive && adminToken) {
        const res = await runLiveSshBastionAction(adminToken, { action, ...payload });
        setData(res.status);
        if (res.auditReport) setLastReport(res.auditReport);
        onNotify(res.message);
      } else {
        setData((prev) => previewPatch(prev));
        onNotify(previewMsg);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const downloadAuditReportTxt = (report: SshBastionAuditReport, current: SshBastionStatusResponse) => {
    const lines = [
      'ArctisOS NAS — SSH-Bastion & Fernzugriff-Sicherheitsbericht',
      `Berichts-ID: ${report.reportId}`,
      `Erstellt: ${new Date(report.generatedAt).toLocaleString('de-DE')} · Host: ${report.hostname}`,
      `Release: v${report.version} (${report.codename})`,
      `Audit-Score: ${report.auditScore}/100 (${report.checksPassed}/${report.checksTotal} Prüfungen bestanden)`,
      `SHA-256 Integritäts-Hash: ${report.sha256Digest}`,
      '--------------------------------------------------------------------',
      `SSH-Härtungs-Drop-in aktiv: ${report.hardeningDropinActive ? 'JA' : 'NEIN'}`,
      `Passwort-Auth: ${current.sshd.passwordAuthentication} · Root-Login: ${current.sshd.permitRootLogin} · Port: ${current.sshd.port}`,
      `Autorisierte Schlüssel: ${report.keyCount} · Fail2ban aktiv gesperrt: ${report.bannedCount} · SFTP-Dropboxes: ${report.dropboxCount}`,
      '--------------------------------------------------------------------',
      ...current.auditChecks.map((c) => `[${c.status.toUpperCase()}] ${c.title} — ${c.detail}`),
    ];
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-ssh-audit-${report.reportId.toLowerCase()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleGenerateAuditReport = async () => {
    if (!data) return;
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy('audit_report');
    try {
      if (isLive && adminToken) {
        const res = await runLiveSshBastionAction(adminToken, { action: 'audit_report' });
        setData(res.status);
        if (res.auditReport) {
          setLastReport(res.auditReport);
          downloadAuditReportTxt(res.auditReport, res.status);
        }
        onNotify(res.message);
      } else {
        const previewReport: SshBastionAuditReport = {
          reportId: `SSH-AUDIT-${Date.now().toString(36).toUpperCase()}`,
          generatedAt: new Date().toISOString(),
          hostname: 'arctisos-preview',
          version: '3.1.0',
          codename: 'Arktika Piko',
          auditScore: data.auditScore,
          keyCount: data.sshKeys.length,
          bannedCount: data.jails.reduce((acc, j) => acc + j.currentlyBanned, 0),
          dropboxCount: data.dropboxes.length,
          hardeningDropinActive: data.hardeningDropinActive,
          passwordAuthEnabled: data.sshd.passwordAuthentication === 'yes',
          rootLogin: data.sshd.permitRootLogin,
          checksPassed: data.auditChecks.filter((c) => c.status === 'pass').length,
          checksTotal: data.auditChecks.length,
          sha256Digest: '5f19b82a4e7c03d9a16f4b28e0c7d51a94b3e6f2c8d10a74e5b9c2f3a81d604e',
        };
        setLastReport(previewReport);
        downloadAuditReportTxt(previewReport, data);
        onNotify(`SSH-Bastion-Sicherheitsbericht ${previewReport.reportId} (.txt) erstellt.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Audit-Bericht konnte nicht erstellt werden.');
    } finally {
      setBusy(null);
    }
  };

  const copyCmd = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      onNotify('SSH-Befehl in die Zwischenablage kopiert.');
    } catch {
      onNotify('Kopieren fehlgeschlagen.');
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void refresh()}
      />
    );
  }

  const completedChecks = SSH_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              SSH-Bastion, Fail2ban, SFTP-Dropboxes &amp; Fernzugriff-Audit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Verwaltet autorisierte OpenSSH-Schlüssel, härtet sshd per validiertem Drop-in, entsperrt Fail2ban-IPs und erstellt signierte SHA-256-Audit-Berichte.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#141414] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                Experten-Checkliste
              </button>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              Score: {data.auditScore}/100
            </span>
            <button
              type="button"
              onClick={() => void handleGenerateAuditReport()}
              disabled={busy === 'audit_report'}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Audit-Bericht (.txt)
            </button>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Prüfen
            </button>
          </div>
        </div>

        {lastReport && (
          <div className="mt-3 p-3 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
              Bericht {lastReport.reportId} · Score {lastReport.auditScore}/100 · SHA-256: {lastReport.sha256Digest.slice(0, 20)}…
            </div>
            <button
              type="button"
              onClick={() => void copyCmd(lastReport.sha256Digest)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-500/40 text-[11px] text-emerald-800 dark:text-emerald-200"
            >
              <Copy className="w-3 h-3" />
              Hash kopieren
            </button>
          </div>
        )}

        {viewMode === 'guided' && (
          <>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <button
                type="button"
                disabled={busy === 'harden_ssh_dropin'}
                onClick={() =>
                  void act(
                    'harden_ssh_dropin',
                    { enable: true },
                    (prev) => ({
                      ...prev,
                      hardeningDropinActive: true,
                      sshd: { ...prev.sshd, passwordAuthentication: 'no' },
                    }),
                    'SSH-Härtung (nur Ed25519/FIDO2-Keys) aktiviert.'
                  )
                }
                className="text-left p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
              >
                <div className="font-semibold text-slate-900 dark:text-white">Nur Ed25519 / FIDO2-Keys</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Deaktiviert Passwort-Logins via sshd -t geprüftem Drop-in.</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDropLabel('Gast-Download 7 Tage (RO)');
                  setDropPath('/srv/sftp-dropboxes/gast-ro');
                  setDropDays('7');
                  setDropReadOnly(true);
                  onNotify('Vorlage „Gast-Dropbox 7 Tage Nur-Lesen“ in das Formular geladen.');
                }}
                className="text-left p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
              >
                <div className="font-semibold text-slate-900 dark:text-white">Gast-Dropbox 7T (Nur Lesen)</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Chroot-SFTP für sichere Dateifreigabe ohne Schreibrechte.</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDropLabel('Steuerberater / Partner Upload');
                  setDropPath('/srv/sftp-dropboxes/partner-upload');
                  setDropDays('14');
                  setDropReadOnly(false);
                  onNotify('Vorlage „Partner-Upload 14 Tage“ in das Formular geladen.');
                }}
                className="text-left p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
              >
                <div className="font-semibold text-slate-900 dark:text-white">Partner-Upload 14T (Chroot)</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Isolierter SFTP-Briefkasten mit automatischem Kontoablauf.</div>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {data.auditChecks.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111] flex items-start gap-2.5"
                >
                  {c.status === 'pass' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : c.status === 'fail' ? (
                    <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{c.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-mono text-[11px] text-slate-500">
                SSH Port {data.sshd.port} · Passwort-Auth: {data.sshd.passwordAuthentication} · Root: {data.sshd.permitRootLogin}
              </div>
              <button
                type="button"
                onClick={() =>
                  void act(
                    'harden_ssh_dropin',
                    { enable: !data.hardeningDropinActive },
                    (prev) => ({
                      ...prev,
                      hardeningDropinActive: !prev.hardeningDropinActive,
                      sshd: {
                        ...prev.sshd,
                        passwordAuthentication: prev.hardeningDropinActive ? 'yes' : 'no',
                      },
                    }),
                    data.hardeningDropinActive
                      ? 'SSH-Härtungs-Drop-in entfernt.'
                      : 'SSH-Härtung aktiviert (nur SSH-Keys erlaubt, sshd -t bestanden).'
                  )
                }
                disabled={busy === 'harden_ssh_dropin'}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] text-white"
              >
                {data.hardeningDropinActive ? 'SSH-Härtung zurücksetzen' : 'SSH härten (Passwort-Auth aus)'}
              </button>
            </div>
          </>
        )}
      </div>

      {viewMode === 'expert' ? (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-white/[0.08]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: OpenSSH-Bastion &amp; Fail2ban-Härtung
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {completedChecks}/{SSH_EXPERT_CHECKLIST.length} geprüft
            </span>
          </div>

          <div className="space-y-2">
            {SSH_EXPERT_CHECKLIST.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[item.id])}
                  onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              OpenSSH &amp; Fail2ban CLI-Befehle
            </div>
            {SSH_CLI_SNIPPETS.map((snippet) => (
              <div
                key={snippet.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{snippet.label}</span>
                  <button
                    type="button"
                    onClick={() => void copyCmd(snippet.cmd)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                  {snippet.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* SSH Authorized Keys */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Autorisierte SSH-Schlüssel ({data.sshKeys.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {data.sshKeys.length === 0 ? (
                <p className="text-slate-500 py-2">Noch keine SSH-Public-Keys eingetragen.</p>
              ) : (
                data.sshKeys.map((k) => (
                  <div key={`${k.index}-${k.fingerprint}`} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {k.comment} <span className="font-mono text-[11px] text-slate-500">· {k.type}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 truncate">{k.fingerprint}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void act(
                          'remove_ssh_key',
                          { index: k.index },
                          (prev) => ({ ...prev, sshKeys: prev.sshKeys.filter((x) => x.index !== k.index) }),
                          'SSH-Schlüssel entfernt.'
                        )
                      }
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      title="Schlüssel entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-white/[0.08] space-y-2">
              <textarea
                rows={2}
                value={newKeyText}
                onChange={(e) => setNewKeyText(e.target.value)}
                placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... benutzer@geraet"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = newKeyText.trim();
                  if (!trimmed) return;
                  void act(
                    'add_ssh_key',
                    { publicKey: trimmed },
                    (prev) => ({
                      ...prev,
                      sshKeys: [
                        ...prev.sshKeys,
                        {
                          index: prev.sshKeys.length,
                          type: trimmed.split(/\s+/)[0] || 'ssh-ed25519',
                          comment: trimmed.split(/\s+/)[2] || 'neu',
                          fingerprint: 'SHA256:preview-fingerprint',
                          preview: trimmed.slice(0, 36) + '…',
                        },
                      ],
                    }),
                    'SSH-Public-Key sicher hinzugefügt.'
                  );
                  setNewKeyText('');
                }}
                disabled={busy === 'add_ssh_key' || !newKeyText.trim()}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] disabled:opacity-50 text-white inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                SSH-Schlüssel hinzufügen
              </button>
            </div>
          </div>

          {/* Fail2ban + SFTP Dropboxes */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Fail2ban Brute-Force-Wächter
              </h3>
              {data.jails.length === 0 ? (
                <p className="text-xs text-slate-500">Keine aktiven Fail2ban-Jails erkannt.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {data.jails.map((j) => (
                    <div key={j.name} className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111]">
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-semibold text-slate-900 dark:text-white">Jail: {j.name}</span>
                        <span className="text-slate-500 tabular-nums">
                          Aktiv gesperrt: {j.currentlyBanned} · Gesamt: {j.totalBanned}
                        </span>
                      </div>
                      {j.bannedIps.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {j.bannedIps.map((ip) => (
                            <button
                              key={ip}
                              type="button"
                              onClick={() =>
                                void act(
                                  'unban_ip',
                                  { jail: j.name, ip },
                                  (prev) => ({
                                    ...prev,
                                    jails: prev.jails.map((x) =>
                                      x.name === j.name
                                        ? {
                                            ...x,
                                            currentlyBanned: Math.max(0, x.currentlyBanned - 1),
                                            bannedIps: x.bannedIps.filter((b) => b !== ip),
                                          }
                                        : x
                                    ),
                                  }),
                                  `IP ${ip} entsperrt.`
                                )
                              }
                              className="px-2 py-1 rounded border border-rose-300 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 font-mono text-[11px] inline-flex items-center gap-1 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                              title="IP entsperren"
                            >
                              <span>{ip}</span>
                              <Unlock className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <FolderLock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Temporäre SFTP-Dropboxes ({data.dropboxes.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {data.dropboxes.map((d) => (
                  <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {d.label} <span className="font-mono text-[11px] text-slate-500">· {d.sftpUser}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 truncate">
                        {d.path} · bis {new Date(d.expiresAt).toLocaleDateString('de-DE')} · {d.readOnly ? 'Nur Lesen' : 'Upload'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void act(
                          'revoke_dropbox',
                          { id: d.id },
                          (prev) => ({ ...prev, dropboxes: prev.dropboxes.filter((x) => x.id !== d.id) }),
                          'SFTP-Dropbox widerrufen.'
                        )
                      }
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
                      title="Dropbox widerrufen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  value={dropLabel}
                  onChange={(e) => setDropLabel(e.target.value)}
                  placeholder="Bezeichnung (z. B. Fotograf)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414]"
                />
                <input
                  type="text"
                  value={dropPath}
                  onChange={(e) => setDropPath(e.target.value)}
                  placeholder="/srv/sftp-dropboxes/..."
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono text-[11px]"
                />
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span>Tage:</span>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={dropDays}
                      onChange={(e) => setDropDays(e.target.value)}
                      className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={dropReadOnly}
                      onChange={(e) => setDropReadOnly(e.target.checked)}
                    />
                    <span>Nur Lesen</span>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!dropLabel.trim()) return;
                    void act(
                      'create_dropbox',
                      { label: dropLabel.trim(), path: dropPath.trim(), expiresDays: Number(dropDays) || 14, readOnly: dropReadOnly },
                      (prev) => ({
                        ...prev,
                        dropboxes: [
                          {
                            id: `sftp-${Date.now()}`,
                            label: dropLabel.trim(),
                            path: dropPath.trim(),
                            sftpUser: `drop-${Math.random().toString(16).slice(2, 8)}`,
                            readOnly: dropReadOnly,
                            createdAt: new Date().toISOString(),
                            expiresAt: new Date(Date.now() + (Number(dropDays) || 14) * 86400000).toISOString(),
                            active: true,
                          },
                          ...prev.dropboxes,
                        ],
                      }),
                      `SFTP-Dropbox „${dropLabel.trim()}“ erstellt.`
                    );
                    setDropLabel('');
                  }}
                  disabled={busy === 'create_dropbox' || !dropLabel.trim()}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] disabled:opacity-50 text-white"
                >
                  SFTP-Dropbox anlegen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
