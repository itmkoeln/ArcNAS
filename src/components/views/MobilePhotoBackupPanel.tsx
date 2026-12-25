import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Check,
  Copy,
  FolderCheck,
  Lock,
  QrCode,
  RefreshCw,
  Smartphone,
  Wifi,
} from 'lucide-react';
import {
  fetchLiveMobilePhotoBackup,
  LiveConnectionMode,
  MobileBackupProtocol,
  MobilePhotoBackupStatus,
  setupLiveMobilePhotoBackup,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface MobilePhotoBackupPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_MOBILE_STATUS: MobilePhotoBackupStatus = {
  ok: true,
  config: {
    enabled: true,
    protocol: 'webdav',
    targetDir: '/srv/fotos/handy',
    yearMonthFolders: true,
    wifiOnlyRecommended: true,
    accountHint: 'familie',
    updatedAt: new Date().toISOString(),
  },
  lanIp: '192.168.178.42',
  hostname: 'arctis-nas',
  folderExists: true,
  matchingSmbShare: 'fotos',
  activeQrUrl: 'https://192.168.178.42/webdav/fotos/handy',
  connectionUrls: {
    webdav: 'https://192.168.178.42/webdav/fotos/handy',
    smb: 'smb://192.168.178.42/fotos/handy',
    syncthing: 'http://192.168.178.42:8384',
  },
  totalPhotoCount: 384,
  totalPhotoBytes: 1_940_000_000,
  recentPhotos: [
    {
      path: '/srv/fotos/handy/2026/12/IMG_4821.JPG',
      name: 'IMG_4821.JPG',
      kind: 'image',
      sizeBytes: 3_840_000,
      mtimeIso: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
      takenAtIso: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
      cameraModel: 'iPhone 16 Pro',
      streamTicket: null,
    },
    {
      path: '/srv/fotos/handy/2026/12/PXL_20261215_1842.jpg',
      name: 'PXL_20261215_1842.jpg',
      kind: 'image',
      sizeBytes: 4_120_000,
      mtimeIso: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      takenAtIso: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      cameraModel: 'Google Pixel 9 Pro',
      streamTicket: null,
    },
  ],
  availableRoots: ['/srv/fotos', '/srv/daten'],
};

function formatMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export const MobilePhotoBackupPanel: React.FC<MobilePhotoBackupPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<MobilePhotoBackupStatus | null>(isLive ? null : PREVIEW_MOBILE_STATUS);
  const [protocol, setProtocol] = useState<MobileBackupProtocol>('webdav');
  const [targetDir, setTargetDir] = useState('/srv/fotos/handy');
  const [yearMonthFolders, setYearMonthFolders] = useState(true);
  const [wifiOnlyRecommended, setWifiOnlyRecommended] = useState(true);
  const [accountHint, setAccountHint] = useState('');

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_MOBILE_STATUS);
      setProtocol(PREVIEW_MOBILE_STATUS.config.protocol);
      setTargetDir(PREVIEW_MOBILE_STATUS.config.targetDir);
      setYearMonthFolders(PREVIEW_MOBILE_STATUS.config.yearMonthFolders);
      setWifiOnlyRecommended(PREVIEW_MOBILE_STATUS.config.wifiOnlyRecommended);
      setAccountHint(PREVIEW_MOBILE_STATUS.config.accountHint);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setAuthNeeded(false);
    try {
      const data = await fetchLiveMobilePhotoBackup(adminToken);
      setStatus(data);
      setProtocol(data.config.protocol);
      setTargetDir(data.config.targetDir);
      setYearMonthFolders(data.config.yearMonthFolders);
      setWifiOnlyRecommended(data.config.wifiOnlyRecommended);
      setAccountHint(data.config.accountHint || '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const activeQrUrl = status?.connectionUrls?.[protocol] || status?.activeQrUrl || '';

  useEffect(() => {
    let active = true;
    if (!activeQrUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(activeQrUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 224,
      color: { dark: '#0B1220', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [activeQrUrl]);

  const handleSetup = async () => {
    if (!isLive) {
      const next: MobilePhotoBackupStatus = {
        ...PREVIEW_MOBILE_STATUS,
        config: {
          enabled: true,
          protocol,
          targetDir,
          yearMonthFolders,
          wifiOnlyRecommended,
          accountHint,
          updatedAt: new Date().toISOString(),
        },
        activeQrUrl: PREVIEW_MOBILE_STATUS.connectionUrls[protocol],
      };
      setStatus(next);
      onNotify(`Handy-Foto-Zielordner „${targetDir}“ (${protocol.toUpperCase()}) übernommen.`);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await setupLiveMobilePhotoBackup(adminToken, {
        protocol,
        targetDir,
        yearMonthFolders,
        wifiOnlyRecommended,
        accountHint,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Einrichtung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!activeQrUrl) return;
    try {
      await navigator.clipboard.writeText(activeQrUrl);
      setCopied(true);
      onNotify('NAS-Verbindungsadresse in die Zwischenablage kopiert.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Kopieren nicht möglich — bitte Adresse manuell markieren.');
    }
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Smartphone-Foto-Tresor & Medien-Sync-Studio"
        subtitle="Automatische iOS-/Android-Fotosicherung per WebDAV, SMB3 oder Syncthing mit Jahr/Monat-EXIF-Sortierung im Dual-View-Studio."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-photo-vault-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — Smartphone-Foto-Tresor Verbindungs- & Audit-Blatt',
            `Protokoll: ${protocol.toUpperCase()} · Zielordner: ${targetDir}`,
            `Aktive Verbindungs-URL: ${activeQrUrl || 'noch nicht generiert'}`,
            `Jahr/Monat-Sortierung: ${yearMonthFolders ? 'aktiv' : 'aus'} · WLAN-Empfehlung: ${wifiOnlyRecommended ? 'aktiv' : 'aus'}`,
            `Archivierte Fotos: ${status?.totalPhotoCount ?? 0} (${formatMb(status?.totalPhotoBytes ?? 0)})`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Gesicherte Fotos',
            value: `${status?.totalPhotoCount ?? 0}`,
            sublabel: formatMb(status?.totalPhotoBytes ?? 0),
            tone: 'ok',
          },
          {
            label: 'Sync-Protokoll',
            value: protocol.toUpperCase(),
            sublabel: wifiOnlyRecommended ? 'WLAN-Only Profil' : 'WLAN + Mobilfunk',
          },
          {
            label: 'Ziel-Dataset',
            value: targetDir,
            sublabel: yearMonthFolders ? 'Struktur YYYY/MM' : 'Flacher Ordner',
          },
          {
            label: 'Zielordner-Status',
            value: status?.folderExists ? 'Bereit' : 'Wird angelegt',
            sublabel: status?.lanIp || 'LAN-Auto',
            tone: status?.folderExists ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'photo-ios-webdav',
            title: 'iOS / PhotoSync (WebDAV HTTPS)',
            description: 'Aktiviert WebDAV-HTTPS mit automatischer YYYY/MM-Sortierung und WLAN-Only-Empfehlung für iPhone & iPad.',
            actionLabel: 'iOS-Profil laden',
            onApply: () => {
              setProtocol('webdav');
              setYearMonthFolders(true);
              setWifiOnlyRecommended(true);
              onNotify('iOS WebDAV-Profil (YYYY/MM + WLAN-Only) voreingestellt — zum Speichern Setup bestätigen.');
            },
          },
          {
            id: 'photo-android-syncthing',
            title: 'Android / Syncthing Dauer-Sync',
            description: 'Wechselt auf Peer-to-Peer Syncthing-Sync im Heimnetz ohne Cloud-Grenzen — ideal für RAW/4K-Videos.',
            actionLabel: 'Android-Profil laden',
            onApply: () => {
              setProtocol('syncthing');
              setYearMonthFolders(true);
              onNotify('Android Syncthing-Sync voreingestellt — QR-Code direkt aktualisiert.');
            },
          },
          {
            id: 'photo-smb-fast',
            title: 'High-Speed LAN SMB3-Import',
            description: 'Nutzt natives SMB3-Multichannel für schnelle Erst-Sicherungen großer Foto-Mediatheken im LAN.',
            actionLabel: 'SMB3 aktivieren',
            onApply: () => {
              setProtocol('smb');
              setYearMonthFolders(true);
              onNotify('SMB3-Foto-Import-Profil ausgewählt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'photo-exif',
            title: 'EXIF-Aufnahmedatum & HEIC/RAW-Sortierung prüfen',
            description: 'Liest Metadaten der zuletzt gesicherten Fotos zur Verifikation der Datumsstruktur.',
            command: `exiftool -DateTimeOriginal -Model -r "${targetDir}" | head -n 24`,
          },
          {
            id: 'photo-dupes',
            title: 'Foto-Duplikate per SHA-256 Stichprobe prüfen',
            description: 'Findet versehentlich doppelt hochgeladene Smartphone-Aufnahmen.',
            command: `find "${targetDir}" -type f \\( -iname "*.jpg" -o -iname "*.heic" \\) -exec sha256sum {} + | sort | uniq -w64 -d`,
          },
          {
            id: 'photo-zfs-quota',
            title: 'ZFS-/Speicherbelegung des Foto-Tresors prüfen',
            description: 'Kontrolliert freien Speicherplatz und Kompressionsrate des Foto-Ziels.',
            command: `df -h "${targetDir}" && du -sh "${targetDir}"`,
          },
          {
            id: 'photo-webdav-curl',
            title: 'WebDAV-Endpunkt per PROPFIND testen',
            description: 'Verifiziert, dass der konfigurierte WebDAV-Pfad sauber erreichbar ist.',
            command: `curl -k -I "${activeQrUrl || 'https://127.0.0.1/webdav/fotos'}"`,
          },
        ]}
      />

      {authNeeded && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            Admin-Anmeldung erforderlich, um den Handy-Foto-Backup-Assistenten auf dem NAS zu laden.
          </span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-3 py-1.5 bg-[#0067C0] text-white rounded-md font-medium whitespace-nowrap"
          >
            Jetzt anmelden
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Wizard Configuration */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Handy-Foto-Backup-Assistent (iPhone & Android)
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sichere alle Fotos und Videos vom Smartphone automatisch im heimischen WLAN direkt auf dein NAS — ohne Cloud-Abo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
          </div>

          {/* Protocol cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              {
                id: 'webdav' as const,
                title: 'WebDAV / HTTPS',
                sub: 'Ideal für PhotoSync, Owlfiles & iOS/Android',
              },
              {
                id: 'smb' as const,
                title: 'SMB-Freigabe',
                sub: 'Direkt in iPhone Dateien-App & Android',
              },
              {
                id: 'syncthing' as const,
                title: 'Syncthing',
                sub: 'Vollautomatischer Hintergrund-Sync',
              },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setProtocol(item.id)}
                className={`text-left p-3.5 rounded-xl border transition-all ${
                  protocol === item.id
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12'
                    : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/[0.16]'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {item.title}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {item.sub}
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Zielordner auf dem NAS
              </label>
              <input
                type="text"
                value={targetDir}
                onChange={(e) => setTargetDir(e.target.value)}
                placeholder="/srv/fotos/handy"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                NAS-Benutzername (Hinweis)
              </label>
              <input
                type="text"
                value={accountHint}
                onChange={(e) => setAccountHint(e.target.value)}
                placeholder="z. B. familie oder dein NAS-Konto"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={yearMonthFolders}
                onChange={(e) => setYearMonthFolders(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-[#0067C0]"
              />
              Unterordner automatisch nach Jahr/Monat (YYYY/MM) anlegen
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={wifiOnlyRecommended}
                onChange={(e) => setWifiOnlyRecommended(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-[#0067C0]"
              />
              Empfehlung: Nur im heimischen WLAN sichern
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <FolderCheck className="w-4 h-4 text-emerald-500" />
              {status?.folderExists
                ? `Zielordner bereit (${status.totalPhotoCount} Fotos · ${formatMb(status.totalPhotoBytes)})`
                : 'Ordner wird mit einem Klick sicher auf dem NAS angelegt'}
            </div>
            <button
              type="button"
              onClick={handleSetup}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] text-white rounded-lg transition-colors disabled:opacity-60"
            >
              {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Zielordner anlegen & QR aktualisieren
            </button>
          </div>

          {/* Step-by-step phone instructions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-1.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                iPhone / iPad (iOS)
              </div>
              <ol className="text-[11px] text-slate-600 dark:text-slate-400 list-decimal pl-4 space-y-1">
                <li>QR-Code mit der Kamera scannen oder Adresse kopieren.</li>
                <li>
                  {protocol === 'smb'
                    ? 'In der iOS „Dateien“-App: „Mit Server verbinden“ → SMB-Adresse einfügen.'
                    : protocol === 'webdav'
                    ? 'In PhotoSync oder Immich/Nextcloud WebDAV-Ziel wählen & NAS-Konto eingeben.'
                    : 'Möbius Sync (Syncthing) öffnen und den NAS-Fotoordner koppeln.'}
                </li>
                <li>Option „Nur über WLAN“ & Hintergrund-Upload aktivieren.</li>
              </ol>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-1.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Android (Pixel, Samsung & Co.)
              </div>
              <ol className="text-[11px] text-slate-600 dark:text-slate-400 list-decimal pl-4 space-y-1">
                <li>QR-Code mit der Smartphone-Kamera scannen.</li>
                <li>
                  {protocol === 'smb'
                    ? 'Mit FolderSync oder CX Datei Explorer SMB-Ordner verbinden.'
                    : protocol === 'webdav'
                    ? 'In PhotoSync / FolderSync WebDAV-Verbindung anlegen & Ordner DCIM/Camera wählen.'
                    : 'Syncthing-Fork App öffnen, Gerät koppeln & Kamera-Ordner freigeben.'}
                </li>
                <li>„Beim Laden im WLAN automatisch sichern“ einschalten.</li>
              </ol>
            </div>
          </div>
        </section>

        {/* Right: Scannable Local QR Code */}
        <section className="lg:col-span-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col items-center justify-between text-center space-y-4">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <QrCode className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Verbindungs-QR-Code
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              <Wifi className="w-3.5 h-3.5" />
              Lokal im LAN ({status?.lanIp || '—'})
            </span>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR-Code für Handy-Foto-Backup zum NAS"
                className="w-52 h-52 block"
              />
            ) : (
              <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400">
                QR-Code wird erzeugt…
              </div>
            )}
          </div>

          <div className="w-full space-y-2">
            <div className="text-[11px] font-mono break-all px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.09] text-slate-700 dark:text-slate-300">
              {activeQrUrl || '—'}
            </div>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Adresse kopiert' : 'Adresse kopieren'}
            </button>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Der QR-Code wird lokal im Browser erzeugt — es werden keine NAS-Daten an externe Dienste übertragen.
            </p>
          </div>
        </section>
      </div>

      {/* Live Recent Incoming Photos */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Zuletzt eingetroffene Handy-Fotos ({status?.totalPhotoCount ?? 0} gesamt · {formatMb(status?.totalPhotoBytes ?? 0)})
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {status?.config.targetDir || targetDir}
          </span>
        </div>

        {!status || status.recentPhotos.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 dark:bg-[#111111] border border-dashed border-slate-200 dark:border-white/[0.1] text-center text-xs text-slate-500 dark:text-slate-400">
            Noch keine Fotos im Zielordner gefunden. Scanne oben den QR-Code und starte das erste Backup auf deinem Smartphone.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {status.recentPhotos.map((photo) => (
              <div
                key={photo.path}
                className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]"
              >
                {photo.streamTicket && photo.kind === 'image' ? (
                  <img
                    src={`/api/media/stream?ticket=${encodeURIComponent(photo.streamTicket)}`}
                    alt={photo.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 flex items-center justify-center shrink-0">
                    <Camera className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {photo.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {photo.cameraModel || 'Smartphone'} · {formatMb(photo.sizeBytes)}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                    {new Date(photo.takenAtIso || photo.mtimeIso).toLocaleString('de-DE')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
