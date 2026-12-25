import React, { useCallback, useEffect, useState } from 'react';
import {
  Mail,
  Plus,
  RefreshCw,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Download,
  Save,
  CheckCircle2,
} from 'lucide-react';
import {
  fetchLiveMailVaultStatus,
  LiveConnectionMode,
  MailVaultAccountItem,
  MailVaultStatus,
  saveLiveMailVaultAccount,
  syncLiveMailVault,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface MailVaultPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_MAIL_VAULT: MailVaultStatus = {
  ok: true,
  archiveDir: '/srv/tank/Mail-Archiv',
  autoScheduleDaily: true,
  timerInstalled: true,
  timerActive: true,
  totalArchivedEmails: 1842,
  accounts: [
    {
      id: 'mailv-prev-1',
      label: 'Privat (GMX / Mailbox)',
      email: 'familie@mailbox.org',
      imapHost: 'imap.mailbox.org',
      imapPort: 993,
      mailbox: 'INBOX',
      enabled: true,
      archivedCount: 1210,
      lastUid: 4820,
      lastSyncAt: new Date(Date.now() - 3600_000).toISOString(),
      lastStatus: 'OK',
      hasPassword: true,
    },
    {
      id: 'mailv-prev-2',
      label: 'Rechnungen & Verträge (Gmail)',
      email: 'belege@gmail.com',
      imapHost: 'imap.gmail.com',
      imapPort: 993,
      mailbox: 'INBOX',
      enabled: true,
      archivedCount: 632,
      lastUid: 1940,
      lastSyncAt: new Date(Date.now() - 7200_000).toISOString(),
      lastStatus: 'OK',
      hasPassword: true,
    },
  ],
  history: [
    {
      id: 'mrun-prev-1',
      accountLabel: 'Privat (GMX / Mailbox)',
      email: 'familie@mailbox.org',
      fetchedCount: 14,
      status: 'OK',
      finishedAt: new Date(Date.now() - 3600_000).toISOString(),
      message: '14 neue E-Mail(s) als .eml & durchsuchbaren Text archiviert.',
    },
  ],
};

const IMAP_PRESETS = [
  { label: 'Gmail', host: 'imap.gmail.com' },
  { label: 'Mailbox.org', host: 'imap.mailbox.org' },
  { label: 'Posteo', host: 'posteo.de' },
  { label: 'GMX', host: 'imap.gmx.net' },
  { label: 'WEB.DE', host: 'imap.web.de' },
  { label: 'iCloud', host: 'imap.mail.me.com' },
  { label: 'Outlook / 365', host: 'outlook.office365.com' },
];

export const MailVaultPanel: React.FC<MailVaultPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<MailVaultStatus | null>(isLive ? null : PREVIEW_MAIL_VAULT);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Settings
  const [archiveDir, setArchiveDir] = useState('/srv/tank/Mail-Archiv');
  const [autoScheduleDaily, setAutoScheduleDaily] = useState(true);

  // New account form
  const [label, setLabel] = useState('');
  const [email, setEmail] = useState('');
  const [imapHost, setImapHost] = useState('imap.mailbox.org');
  const [mailbox, setMailbox] = useState('INBOX');
  const [password, setPassword] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveMailVaultStatus(adminToken);
      setStatus(data);
      setArchiveDir(data.archiveDir);
      setAutoScheduleDaily(data.autoScheduleDaily);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich, um den E-Mail-Tresor zu öffnen.');
      } else {
        setError(err instanceof Error ? err.message : 'E-Mail-Tresor konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
  }, [isLive, loadStatus]);

  const handleSaveSettings = async () => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, archiveDir, autoScheduleDaily } : prev));
      onNotify('Vorschau: Archiv-Ordner & Zeitplan gespeichert.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveMailVaultAccount(adminToken, {
        settingsOnly: true,
        archiveDir,
        autoScheduleDaily,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Einstellungen konnten nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !email.trim() || !imapHost.trim() || !password) {
      onNotify('Bitte Postfach-Name, E-Mail, IMAP-Server und App-Passwort angeben.');
      return;
    }

    if (!isLive) {
      const acc: MailVaultAccountItem = {
        id: `mailv-prev-${Date.now()}`,
        label: label.trim(),
        email: email.trim(),
        imapHost: imapHost.trim().toLowerCase(),
        imapPort: 993,
        mailbox: mailbox.trim() || 'INBOX',
        enabled: true,
        archivedCount: 0,
        lastUid: 0,
        lastSyncAt: null,
        lastStatus: null,
        hasPassword: true,
      };
      setStatus((prev) => (prev ? { ...prev, accounts: [...prev.accounts, acc] } : prev));
      setLabel('');
      setEmail('');
      setPassword('');
      onNotify(`Vorschau: Postfach "${acc.label}" hinzugefügt.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveMailVaultAccount(adminToken, {
        label: label.trim(),
        email: email.trim(),
        imapHost: imapHost.trim().toLowerCase(),
        imapPort: 993,
        mailbox: mailbox.trim() || 'INBOX',
        password,
        archiveDir,
        autoScheduleDaily,
      });
      setStatus(res.status);
      setLabel('');
      setEmail('');
      setPassword('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Postfach konnte nicht gespeichert werden.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async (accountId?: string) => {
    if (!isLive) {
      onNotify('Vorschau: IMAPS-Archivierung simuliert abgeschlossen.');
      return;
    }
    setSyncingId(accountId || '__all__');
    setError(null);
    try {
      const res = await syncLiveMailVault(adminToken, accountId);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Archivierung fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setSyncingId(null);
    }
  };

  const handleDeleteAccount = async (acc: MailVaultAccountItem) => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, accounts: prev.accounts.filter((a) => a.id !== acc.id) } : prev));
      onNotify(`Vorschau: Postfach "${acc.label}" entfernt.`);
      return;
    }
    setBusy(true);
    try {
      const res = await saveLiveMailVaultAccount(adminToken, { deleteId: acc.id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const accounts = status?.accounts || [];
  const history = status?.history || [];

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="E-Mail-Archiv (IMAP) & CalDAV/CardDAV-Studio"
        subtitle="Revisionssichere IMAPS-Archivierung (.eml + Volltext-Index) mit täglichem Systemd-Timer im Dual-View-Studio."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-mail-vault-audit-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — E-Mail-Archiv (IMAPS) Audit-Bericht',
            `Archiv-Verzeichnis: ${archiveDir}`,
            `Täglicher Systemd-Timer: ${autoScheduleDaily ? 'aktiv' : 'inaktiv'} (${status?.timerActive ? 'läuft' : 'bereit'})`,
            `Konten: ${accounts.length} · Archivierte E-Mails gesamt: ${status?.totalArchivedEmails ?? 0}`,
            ...accounts.map((a) => ` - ${a.label} (${a.email} @ ${a.imapHost}:${a.imapPort}): ${a.archivedCount} Mails [${a.lastStatus}]`),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Archivierte E-Mails',
            value: `${status?.totalArchivedEmails ?? 0}`,
            sublabel: '.eml + Volltext',
            tone: 'ok',
          },
          {
            label: 'IMAP-Postfächer',
            value: `${accounts.length}`,
            sublabel: 'IMAPS :993 TLS',
          },
          {
            label: 'Täglicher Sync-Timer',
            value: autoScheduleDaily ? 'Aktiv' : 'Manuell',
            sublabel: status?.timerActive ? 'systemd aktiv' : 'bereit',
            tone: autoScheduleDaily ? 'ok' : 'warn',
          },
          {
            label: 'Archiv-Pfad',
            value: archiveDir,
            sublabel: 'Lokales NAS-Dataset',
          },
        ]}
        templates={[
          {
            id: 'mail-mailbox-org',
            title: 'Mailbox.org / Posteo (EU-Datenschutz)',
            description: 'Füllt IMAPS-Host (imap.mailbox.org:993) und täglichen Sicherungsplan für europäische Postfächer vor.',
            actionLabel: 'EU-Profil laden',
            onApply: () => {
              setImapHost('imap.mailbox.org');
              setMailbox('INBOX');
              setAutoScheduleDaily(true);
              onNotify('Mailbox.org IMAPS-Vorlage (Port 993 / TLS) geladen.');
            },
          },
          {
            id: 'mail-gmail-receipts',
            title: 'Gmail / Belege & Verträge',
            description: 'Konfiguriert imap.gmail.com mit App-Passwort für revisionssichere Rechnungs- & Vertragsarchivierung.',
            actionLabel: 'Gmail-Profil laden',
            onApply: () => {
              setImapHost('imap.gmail.com');
              setLabel('Rechnungen & Verträge');
              setMailbox('INBOX');
              onNotify('Gmail IMAPS-Vorlage geladen — bitte App-Passwort eintragen.');
            },
          },
          {
            id: 'mail-save-daily',
            title: 'Tägliche Auto-Archivierung sichern',
            description: 'Aktiviert den täglichen Systemd-Timer und speichert den aktuellen Archiv-Ordner direkt.',
            actionLabel: 'Timer aktivieren',
            onApply: () => {
              setAutoScheduleDaily(true);
              void handleSaveSettings();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'mail-imaps-tls',
            title: 'IMAPS TLS-Handshake (Port 993) prüfen',
            description: 'Testet die verschlüsselte Verbindung zum konfigurierten IMAP-Server.',
            command: `openssl s_client -connect ${imapHost || 'imap.mailbox.org'}:993 -servername ${imapHost || 'imap.mailbox.org'} </dev/null | head -n 20`,
          },
          {
            id: 'mail-eml-count',
            title: 'Archivierte .eml-Dateien & Speicherplatz prüfen',
            description: 'Zählt alle revisionssicher abgelegten E-Mail-Dateien im Zielverzeichnis.',
            command: `find "${archiveDir}" -name "*.eml" | wc -l && du -sh "${archiveDir}"`,
          },
          {
            id: 'mail-timer',
            title: 'Systemd-Timer für E-Mail-Archiv prüfen',
            description: 'Kontrolliert nächsten Ausführungszeitpunkt und letzte Sync-Logs.',
            command: 'systemctl list-timers "*arctis*mail*" --all',
          },
          {
            id: 'mail-sha256',
            title: 'Integritäts-Prüfsummen über Archiv erstellen',
            description: 'Erzeugt prüfbare SHA-256-Hashes aller gesicherten EML-Dateien.',
            command: `find "${archiveDir}" -name "*.eml" -exec sha256sum {} + > "${archiveDir}/SHA256SUMS.txt"`,
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                E-Mail-Tresor (IMAP-Postfach-Archiv)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sichert Ihre E-Mail-Postfächer automatisch per verschlüsseltem <span className="font-mono">IMAPS (Port 993 / TLS)</span> als revisionssichere <span className="font-mono">.eml</span>-Dateien samt durchsuchbarer Textkopie direkt auf Ihr NAS.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {accounts.length > 0 && (
              <button
                type="button"
                disabled={syncingId !== null || busy}
                onClick={() => void handleSync()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {syncingId === '__all__' ? 'Archiviere...' : 'Alle Postfächer sichern'}
              </button>
            )}
            {isLive && (
              <button
                type="button"
                onClick={() => void loadStatus()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Aktualisieren
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Verbundene Postfächer</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {accounts.length}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Archivierte E-Mails</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {(status?.totalArchivedEmails || 0).toLocaleString('de-DE')}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Tages-Automatik (02:15)</div>
            <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
              {status?.timerActive ? 'Aktiv (systemd Timer)' : autoScheduleDaily ? 'Aktiviert' : 'Manuell'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Passwort-Speicherung</div>
            <div className="text-xs font-semibold mt-1.5 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Getrennt (0600)
            </div>
          </div>
        </div>

        {/* Archive folder + daily schedule bar */}
        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
          <label className="flex-1 min-w-[220px] block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Ziel-Archivordner auf dem NAS</span>
            <input
              type="text"
              value={archiveDir}
              onChange={(e) => setArchiveDir(e.target.value)}
              className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            />
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pb-2">
            <input
              type="checkbox"
              checked={autoScheduleDaily}
              onChange={(e) => setAutoScheduleDaily(e.target.checked)}
              className="rounded border-slate-300"
            />
            Täglich um 02:15 Uhr automatisch sichern
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveSettings()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
          >
            <Save className="w-3.5 h-3.5" />
            Speichern
          </button>
        </div>
      </section>

      {/* Accounts List */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Gesicherte E-Mail-Postfächer
        </h3>

        {accounts.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
            Noch kein E-Mail-Postfach verbunden. Fügen Sie unten Ihr erstes Postfach mit App-Passwort hinzu.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {accounts.map((acc) => (
              <div key={acc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{acc.label}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">· {acc.email}</span>
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      · {acc.archivedCount.toLocaleString('de-DE')} archiviert
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {acc.imapHost}:{acc.imapPort} (TLS) · Ordner: {acc.mailbox}
                    {acc.lastSyncAt ? ` · Letzter Lauf: ${new Date(acc.lastSyncAt).toLocaleString('de-DE')}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={syncingId !== null || busy}
                    onClick={() => void handleSync(acc.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-lg disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {syncingId === acc.id ? 'Lade...' : 'Jetzt abrufen'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteAccount(acc)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                    title="Postfach entfernen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Account Form */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Neues IMAP-Postfach verbinden (nur IMAPS Port 993)
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {IMAP_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setImapHost(p.host)}
                className="px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-600 dark:text-slate-300 hover:border-[#0067C0]/50"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveAccount} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Postfach-Bezeichnung</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="z. B. Privat Hauptkonto"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">E-Mail-Adresse (Benutzername)</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@anbieter.de"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">IMAP-Server (TLS Port 993)</span>
            <input
              type="text"
              value={imapHost}
              onChange={(e) => setImapHost(e.target.value)}
              placeholder="imap.mailbox.org"
              className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">IMAP-Ordner</span>
            <input
              type="text"
              value={mailbox}
              onChange={(e) => setMailbox(e.target.value)}
              placeholder="INBOX"
              className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">App-Passwort (wird getrennt mit 0600 gespeichert)</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <div className="flex items-end justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {busy ? 'Speichere...' : 'Postfach verbinden'}
            </button>
          </div>
        </form>
      </section>

      {history.length > 0 && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Letzte Archivierungen
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {history.slice(0, 8).map((h) => (
              <div key={h.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0">
                  {h.status === 'OK' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-100">
                      {h.accountLabel} <span className="text-slate-400">· {h.email}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{h.message}</div>
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 font-mono shrink-0">
                  {new Date(h.finishedAt).toLocaleString('de-DE')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
