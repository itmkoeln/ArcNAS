import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CalendarDays,
  UserPlus,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  Save,
  Smartphone,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import {
  CalDavServerStatus,
  fetchLiveCalDavStatus,
  LiveConnectionMode,
  manageLiveCalDavUser,
  saveLiveCalDavConfig,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface CalDavServerPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_CALDAV_STATUS: CalDavServerStatus = {
  ok: true,
  radicaleInstalled: true,
  serviceActive: true,
  lanIp: '192.168.178.42',
  baseUrl: 'http://192.168.178.42:5232',
  appleCaldavUrl: 'http://192.168.178.42:5232/<benutzer>/',
  davx5Url: 'http://192.168.178.42:5232',
  config: {
    enabled: true,
    port: 5232,
    storageDir: '/srv/tank/radicale-kalender',
    allowSharedFamilyCalendar: true,
    users: [
      { username: 'caldav-prev-1', displayName: 'Familie (Gemeinsam)', createdAt: new Date().toISOString() },
      { username: 'thomas', displayName: 'Thomas', createdAt: new Date().toISOString() },
    ],
  },
};

export const CalDavServerPanel: React.FC<CalDavServerPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<CalDavServerStatus | null>(isLive ? null : PREVIEW_CALDAV_STATUS);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Server config form
  const [enabled, setEnabled] = useState(true);
  const [port, setPort] = useState('5232');
  const [storageDir, setStorageDir] = useState('/srv/tank/radicale-kalender');
  const [allowShared, setAllowShared] = useState(true);

  // User form
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveCalDavStatus(adminToken);
      setStatus(data);
      setEnabled(data.config.enabled);
      setPort(String(data.config.port));
      setStorageDir(data.config.storageDir);
      setAllowShared(data.config.allowSharedFamilyCalendar);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich, um Kalender & Kontakte zu verwalten.');
      } else {
        setError(err instanceof Error ? err.message : 'CalDAV/CardDAV Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
  }, [isLive, loadStatus]);

  useEffect(() => {
    const url = status?.baseUrl;
    if (!url) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(url, { width: 164, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [status?.baseUrl]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const portNum = Math.max(1024, Math.min(65535, Number(port) || 5232));
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              serviceActive: enabled,
              baseUrl: `http://${prev.lanIp}:${portNum}`,
              appleCaldavUrl: `http://${prev.lanIp}:${portNum}/<benutzer>/`,
              davx5Url: `http://${prev.lanIp}:${portNum}`,
              config: {
                ...prev.config,
                enabled,
                port: portNum,
                storageDir,
                allowSharedFamilyCalendar: allowShared,
              },
            }
          : prev
      );
      onNotify(`Vorschau: CalDAV/CardDAV-Server auf Port ${portNum} gespeichert.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveCalDavConfig(adminToken, {
        enabled,
        port: portNum,
        storageDir,
        allowSharedFamilyCalendar: allowShared,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Konfiguration konnte nicht gespeichert werden.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || password.length < 8) {
      onNotify('Bitte Benutzernamen und ein Passwort mit mindestens 8 Zeichen angeben.');
      return;
    }

    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              config: {
                ...prev.config,
                users: [
                  ...prev.config.users.filter((u) => u.username !== cleanUser),
                  { username: cleanUser, displayName: displayName.trim() || cleanUser, createdAt: new Date().toISOString() },
                ],
              },
            }
          : prev
      );
      setUsername('');
      setDisplayName('');
      setPassword('');
      onNotify(`Vorschau: Familien-Konto "${cleanUser}" angelegt.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await manageLiveCalDavUser(adminToken, {
        username: cleanUser,
        displayName: displayName.trim() || cleanUser,
        password,
      });
      setStatus(res.status);
      setUsername('');
      setDisplayName('');
      setPassword('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Benutzer konnte nicht angelegt werden.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (targetUsername: string) => {
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? { ...prev, config: { ...prev.config, users: prev.config.users.filter((u) => u.username !== targetUsername) } }
          : prev
      );
      onNotify(`Vorschau: Konto "${targetUsername}" entfernt.`);
      return;
    }
    setBusy(true);
    try {
      const res = await manageLiveCalDavUser(adminToken, { username: targetUsername, delete: true });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const copyServerUrl = () => {
    if (!status?.baseUrl) return;
    if (navigator.clipboard) void navigator.clipboard.writeText(status.baseUrl);
    setCopiedUrl(true);
    onNotify(`Server-Adresse ${status.baseUrl} kopiert.`);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const users = status?.config.users || [];

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="E-Mail-Archiv (IMAP) & CalDAV/CardDAV-Studio"
        subtitle="Privater Radicale CalDAV/CardDAV-Kalender- & Adressbuch-Server für iOS, Android (DAVx5) und Thunderbird im Dual-View-Studio."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-caldav-setup-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — CalDAV/CardDAV Client-Einrichtungsblatt',
            `Dienst-Status: ${status?.serviceActive ? 'aktiv' : 'inaktiv'} (Port ${port})`,
            `Basis-URL (DAVx5 / Thunderbird): ${status?.baseUrl || `http://nas.local:${port}`}`,
            `Apple iOS / macOS URL: ${status?.appleCaldavUrl || `http://nas.local:${port}/<benutzer>/`}`,
            `Speicherpfad: ${storageDir} · Familien-Kalender: ${allowShared ? 'aktiv' : 'aus'}`,
            `Konten (${users.length}): ${users.map((u) => u.username).join(', ')}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Radicale Dienst',
            value: status?.serviceActive ? 'ONLINE' : 'Gestoppt',
            sublabel: `Port :${port}`,
            tone: status?.serviceActive ? 'ok' : 'warn',
          },
          {
            label: 'Kalender-Konten',
            value: `${users.length}`,
            sublabel: allowShared ? 'Inkl. Familien-Kalender' : 'Einzelkonten',
          },
          {
            label: 'Basis-Endpunkt',
            value: status?.lanIp ? `${status.lanIp}:${port}` : `:${port}`,
            sublabel: 'CalDAV + CardDAV',
          },
          {
            label: 'Speicher-Pfad',
            value: storageDir,
            sublabel: 'ICS / VCF Dateien',
          },
        ]}
        templates={[
          {
            id: 'caldav-family',
            title: 'Familien-Kalender & Kontakte',
            description: 'Aktiviert Port 5232 samt geteiltem Familien-Kalender für alle Haushaltsgeräte im LAN.',
            actionLabel: 'Familien-Profil laden',
            onApply: () => {
              setEnabled(true);
              setPort('5232');
              setAllowShared(true);
              onNotify('Familien-Kalender-Profil (Port 5232 + geteilter Kalender) voreingestellt.');
            },
          },
          {
            id: 'caldav-copy-url',
            title: 'DAVx5 / Thunderbird URL kopieren',
            description: 'Kopiert die sofort nutzbare CalDAV/CardDAV-Basisadresse in die Zwischenablage.',
            actionLabel: 'URL kopieren',
            onApply: () => {
              const target = status?.baseUrl || `http://127.0.0.1:${port}`;
              navigator.clipboard?.writeText(target).catch(() => {});
              setCopiedUrl(true);
              onNotify(`CalDAV-URL kopiert: ${target}`);
              window.setTimeout(() => setCopiedUrl(false), 1800);
            },
          },
          {
            id: 'caldav-private',
            title: 'Einzel-Arbeitsplatz (Privat)',
            description: 'Deaktiviert geteilte Familien-Sammlungen für strikt getrennte Einzelpostfächer & Kontakte.',
            actionLabel: 'Privat-Profil laden',
            onApply: () => {
              setEnabled(true);
              setAllowShared(false);
              onNotify('Privat-Profil ohne geteilten Familien-Kalender geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'caldav-verify',
            title: 'Radicale-Speicherintegrität prüfen',
            description: 'Validiert alle gespeicherten .ics- und .vcf-Sammlungen auf Konsistenz.',
            command: `radicale --verify-storage --storage-filesystem-folder "${storageDir}"`,
          },
          {
            id: 'caldav-service',
            title: 'Systemd-Dienststatus & Journal prüfen',
            description: 'Zeigt laufenden Radicale-Daemon und aktuelle Client-Sync-Verbindungen.',
            command: 'systemctl status radicale --no-pager && journalctl -u radicale -n 25 --no-pager',
          },
          {
            id: 'caldav-probe',
            title: 'CalDAV-HTTP-Endpunkt lokal testen',
            description: 'Prüft Antwortverhalten auf dem konfigurierten Port.',
            command: `curl -fsSI "http://127.0.0.1:${port}/.web/"`,
          },
          {
            id: 'caldav-backup',
            title: 'Kompaktes Kalender-/Kontakt-Archiv erstellen',
            description: 'Erstellt eine sofort rückspielbare Sicherung aller ICS-/VCF-Dateien.',
            command: `tar -czf "/tmp/radicale-backup-$(date +%F).tar.gz" "${storageDir}"`,
          },
        ]}
      />

      {/* Header & QR Code Setup Card */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Privater Familien-Kalender &amp; Adressbuch-Server (CalDAV / CardDAV)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Synchronisieren Sie Kalender und Kontakte direkt zwischen iPhone, Android (DAVx5), Thunderbird und macOS — 100 % privat auf Ihrem NAS ohne Google- oder iCloud-Zwang.
            </p>
          </div>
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

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Server Configuration */}
          <form onSubmit={handleSaveConfig} className="lg:col-span-2 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Radicale Dienst</div>
                <div className={`text-xs font-semibold mt-1 ${status?.serviceActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {status?.serviceActive ? 'Aktiv & erreichbar' : status?.radicaleInstalled ? 'Installiert (gestoppt)' : 'Nicht installiert'}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Familien-Konten</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {users.length}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Passwort-Schutz</div>
                <div className="text-xs font-semibold mt-1 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  SHA-512 Hash
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Speicherort für Kalender &amp; Kontakte</span>
                <input
                  type="text"
                  value={storageDir}
                  onChange={(e) => setStorageDir(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Server-Port</span>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                  Server aktivieren
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={allowShared} onChange={(e) => setAllowShared(e.target.checked)} />
                  Gemeinsamer Familien-Kalender (alle angemeldeten Konten)
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Speichere...' : 'Server speichern'}
              </button>
            </div>
          </form>

          {/* Smartphone QR & Direct Connect Box */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-col items-center justify-between gap-3 text-center">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Smartphone className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Handy-Einrichtung (iOS / Android)
            </div>
            {qrDataUrl ? (
              <div className="p-2 bg-white rounded-lg border border-slate-200">
                <img src={qrDataUrl} alt="CalDAV / CardDAV QR-Code" className="w-36 h-36 block" />
              </div>
            ) : (
              <div className="w-36 h-36 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.15] flex items-center justify-center text-[11px] text-slate-400">
                QR-Code wird erzeugt…
              </div>
            )}
            <div className="w-full space-y-1.5">
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
                {status?.baseUrl || 'http://<nas-ip>:5232'}
              </div>
              <button
                type="button"
                onClick={copyServerUrl}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06]"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                Server-URL kopieren
              </button>
              <p className="text-[10px] text-slate-400">
                iPhone: Einstellungen → Kalender → Accounts → CalDAV · Android: DAVx5
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Family Accounts Management */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Familien-Konten für Kalender &amp; Kontakte
          </h3>
        </div>

        <form onSubmit={handleAddUser} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Benutzername (z. B. anna)"
            className="px-3 py-2 text-xs rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            required
          />
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Anzeigename (z. B. Anna Müller)"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Passwort (mind. 8 Zeichen)"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            minLength={8}
            required
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Konto anlegen
          </button>
        </form>

        {users.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
            Noch keine Familien-Konten angelegt.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {users.map((u) => (
              <div key={u.username} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {u.displayName}{' '}
                    <span className="font-mono font-normal text-slate-500 dark:text-slate-400">({u.username})</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {status?.baseUrl}/{u.username}/
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteUser(u.username)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                  title="Konto entfernen"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
