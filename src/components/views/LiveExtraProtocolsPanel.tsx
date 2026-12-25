import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  RefreshCw,
  Server,
  Settings2,
  Share2,
  Square,
} from 'lucide-react';
import {
  fetchLiveExtraProtocolsStatus,
  runLiveExtraProtocolsAction,
  type LiveConnectionMode,
  type LiveExtraProtocolsStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveExtraProtocolsPanelProps {
  mode: 's3-webdav' | 'apple-media';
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

export const LiveExtraProtocolsPanel: React.FC<LiveExtraProtocolsPanelProps> = ({
  mode,
  connectionMode = 'preview',
  authToken = null,
  theme,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isDark = useResolvedDark(theme);
  const isLive = connectionMode === 'live-host';
  const [data, setData] = useState<LiveExtraProtocolsStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // WebDAV (rclone) config form
  const [webdavRoot, setWebdavRoot] = useState('/srv/nas');
  const [webdavPort, setWebdavPort] = useState(8088);
  const [webdavUser, setWebdavUser] = useState('webdav');
  const [webdavPass, setWebdavPass] = useState('');

  // Time Machine form
  const [tmShareName, setTmShareName] = useState('TimeMachine');
  const [tmPath, setTmPath] = useState('/srv/nas/timemachine');
  const [tmMaxGb, setTmMaxGb] = useState(1000);

  // MiniDLNA form
  const [dlnaName, setDlnaName] = useState('ArctisOS Media');
  const [dlnaDir, setDlnaDir] = useState('/srv/nas/media');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveExtraProtocolsStatus(authToken);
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

  const execute = async (busyId: string, payload: Record<string, unknown>) => {
    if (!isLive) return;
    setBusyKey(busyId);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveExtraProtocolsAction(authToken, payload);
      setData(res.status);
      setNotice(res.message);
      if (payload.action === 'configure_webdav') setWebdavPass('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setBusyKey(null);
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

  const keysForMode = mode === 's3-webdav' ? ['minio', 'webdav'] : ['timemachine', 'afp', 'minidlna'];
  const services = (data?.services || []).filter((s) => keysForMode.includes(s.key));
  const runningServices = services.filter((s) => s.active === 'active').length;

  const studioBanner = (
    <DualViewStudioBanner
      title={
        mode === 's3-webdav'
          ? 'Live S3 Object Storage & WebDAV Studio'
          : 'Live Time Machine, AFP & MiniDLNA Studio'
      }
      subtitle="Echte systemd-Protokolldienste für MinIO S3, rclone WebDAV, Avahi/Samba Fruit & DLNA-Streaming"
      versionTag="v3.10.0 Norda Tetrao"
      mode={viewMode}
      onModeChange={setViewMode}
      kpis={[
        {
          label: 'Protokoll-Suite',
          value: mode === 's3-webdav' ? 'S3 / WebDAV' : 'Apple / DLNA',
          sublabel: isLive ? 'Live-Host' : 'Vorschau',
        },
        {
          label: 'Aktive Dienste',
          value: `${runningServices}/${services.length || keysForMode.length}`,
          sublabel: 'systemd-Units',
          tone: runningServices > 0 ? 'ok' : 'default',
        },
        {
          label: mode === 's3-webdav' ? 'WebDAV-Port' : 'Time Machine Limit',
          value: mode === 's3-webdav' ? String(webdavPort) : `${tmMaxGb} GB`,
          sublabel: mode === 's3-webdav' ? webdavRoot : tmPath,
        },
        {
          label: mode === 's3-webdav' ? 'WebDAV-User' : 'DLNA-Server',
          value: mode === 's3-webdav' ? webdavUser : dlnaName,
          sublabel: mode === 's3-webdav' ? 'TLS-Proxy empfohlen' : dlnaDir,
        },
      ]}
      templates={[
        {
          id: 'tpl-proto-webdav',
          title: 'WebDAV Standard-Mount (/srv/nas)',
          description: 'Setzt gehärtetes WebDAV-Root auf /srv/nas mit Port 8088.',
          actionLabel: 'WebDAV laden',
          onApply: () => {
            setWebdavRoot('/srv/nas');
            setWebdavPort(8088);
            setNotice('WebDAV-Standardprofil (/srv/nas:8088) vorgemerkt.');
          },
        },
        {
          id: 'tpl-proto-tm',
          title: 'macOS Time Machine (2 TB Quota)',
          description: 'Bereitet Samba-Fruit Time Machine Share mit 2000 GB Limit vor.',
          actionLabel: 'Time Machine laden',
          onApply: () => {
            setTmShareName('TimeMachine');
            setTmMaxGb(2000);
            setNotice('Time Machine 2-TB-Profil vorgemerkt.');
          },
        },
        {
          id: 'tpl-proto-dlna',
          title: 'MiniDLNA Wohnzimmer-Profil',
          description: 'Setzt Medienverzeichnis /srv/nas/media für Smart-TVs & Hi-Fi.',
          actionLabel: 'DLNA laden',
          onApply: () => {
            setDlnaName('ArctisOS Media');
            setDlnaDir('/srv/nas/media');
            setNotice('MiniDLNA Medien-Profil vorgemerkt.');
          },
        },
      ]}
      expertChecks={[
        {
          id: 'cli-proto-avahi',
          title: 'Avahi / Bonjour mDNS-Ankündigungen prüfen',
          description: 'Verifiziert, dass Time Machine (_smb._tcp / _adisk._tcp) im LAN sichtbar ist.',
          command: 'systemctl status avahi-daemon --no-pager && avahi-browse -at | head -n 20 || true',
        },
        {
          id: 'cli-proto-webdav',
          title: 'MinIO S3 & WebDAV Listening-Ports prüfen',
          description: 'Kontrolliert gebundene Sockets für S3 (9000/9001) und WebDAV (8088).',
          command: 'ss -tlnp | grep -E ":9000|:9001|:8088|:8200" || true',
        },
        {
          id: 'cli-proto-dlna',
          title: 'MiniDLNA-Datenbank & Status prüfen',
          description: 'Zeigt systemd-Status und Medien-Index von minidlna.service.',
          command: 'systemctl status minidlna --no-pager 2>/dev/null || true',
        },
      ]}
      reportFilename={`arctisos-extra-protocols-${mode}.txt`}
      buildReportText={() =>
        [
          `ArctisOS v3.10.0 Norda Tetrao — Extra Protocols (${mode})`,
          `Modus: ${isLive ? 'Live-Host' : 'Vorschau'} | WebDAV: ${webdavRoot}:${webdavPort} | TM: ${tmShareName} (${tmMaxGb} GB) | DLNA: ${dlnaName}`,
        ].join('\n')
      }
      onNotify={(msg) => setNotice(msg)}
    />
  );

  if (!isLive) {
    return (
      <section className={`${cardCls} rounded-lg p-5 space-y-4`}>
        {studioBanner}
        <div className="text-xs text-slate-500 dark:text-zinc-400">
          Live-Steuerung der Zusatzprotokolle ({mode}) wird aktiv, sobald ein Arch-Host verbunden ist.
        </div>
      </section>
    );
  }

  return (
    <section className={`${cardCls} rounded-lg p-5 space-y-5`}>
      {studioBanner}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold tracking-tight">
              {mode === 's3-webdav'
                ? 'Live Object Storage (MinIO S3) & WebDAV Daemons'
                : 'Live Apple Time Machine (Avahi + Samba Fruit), AFP & MiniDLNA'}
            </h3>
          </div>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            Steuert echte <span className="font-mono">systemd</span>-Units und Konfigurationsdateien auf dem Arch-Host.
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

      {/* Live Service Control Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {services.map((svc) => {
          const running = svc.active === 'active';
          return (
            <div key={svc.key} className={`${subCardCls} rounded p-4 flex flex-col justify-between gap-3`}>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-sky-400" />
                    {svc.label}
                  </span>
                  <span
                    className={`text-[11px] font-mono uppercase ${
                      running ? 'text-emerald-400' : mutedCls
                    }`}
                  >
                    {svc.active}
                  </span>
                </div>
                <div className={`text-[11px] font-mono ${mutedCls}`}>
                  Unit: {svc.unit} · Port {svc.defaultPort}
                </div>
                <div className={`text-[11px] font-mono ${mutedCls}`}>
                  Binary: {svc.binaryAvailable ? 'installiert' : 'fehlt (pacman)'} · Autostart: {svc.enabled}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={busyKey !== null || !svc.installed}
                  onClick={() =>
                    void execute(`${svc.key}-start`, {
                      action: 'service_control',
                      service: svc.key,
                      op: running ? 'restart' : 'start',
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
                >
                  <Play className="w-3 h-3" />
                  {running ? 'Neustart' : 'Start'}
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null || !running}
                  onClick={() =>
                    void execute(`${svc.key}-stop`, {
                      action: 'service_control',
                      service: svc.key,
                      op: 'stop',
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-40"
                >
                  <Square className="w-3 h-3" />
                  Stopp
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null || !svc.installed}
                  onClick={() =>
                    void execute(`${svc.key}-enable`, {
                      action: 'service_control',
                      service: svc.key,
                      op: svc.enabled === 'enabled' ? 'disable' : 'enable',
                    })
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border disabled:opacity-40 ${
                    isDark
                      ? 'bg-white/[0.04] hover:bg-white/[0.09] text-zinc-200 border-white/[0.08]'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {svc.enabled === 'enabled' ? 'Autostart aus' : 'Autostart an'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mode-specific real host configuration */}
      {mode === 's3-webdav' ? (
        <div className={`${subCardCls} rounded p-4 space-y-3`}>
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-sky-400" />
            <h4 className="text-xs font-semibold uppercase tracking-wider">
              WebDAV Live-Daemon einrichten (rclone serve webdav + 0600 EnvironmentFile)
            </h4>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1 text-xs">
              <span className={mutedCls}>Freigabe-Pfad (/srv oder /mnt)</span>
              <input value={webdavRoot} onChange={(e) => setWebdavRoot(e.target.value)} className={`w-full ${inputCls}`} />
            </label>
            <label className="space-y-1 text-xs">
              <span className={mutedCls}>Port</span>
              <input
                type="number"
                value={webdavPort}
                onChange={(e) => setWebdavPort(Number(e.target.value))}
                className={`w-full ${inputCls}`}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className={mutedCls}>WebDAV-Benutzer</span>
              <input value={webdavUser} onChange={(e) => setWebdavUser(e.target.value)} className={`w-full ${inputCls}`} />
            </label>
            <label className="space-y-1 text-xs">
              <span className={mutedCls}>Passwort (mind. 8 Zeichen)</span>
              <input
                type="password"
                value={webdavPass}
                onChange={(e) => setWebdavPass(e.target.value)}
                placeholder="••••••••"
                className={`w-full ${inputCls}`}
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busyKey !== null || webdavPass.length < 8}
              onClick={() =>
                void execute('cfg-webdav', {
                  action: 'configure_webdav',
                  rootPath: webdavRoot,
                  port: webdavPort,
                  username: webdavUser,
                  password: webdavPass,
                })
              }
              className="px-3.5 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              WebDAV systemd-Unit schreiben & starten
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className={`${subCardCls} rounded p-4 space-y-3`}>
            <h4 className="text-xs font-semibold uppercase tracking-wider">
              Apple Time Machine (Samba vfs_fruit + Avahi mDNS)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Freigabename</span>
                <input value={tmShareName} onChange={(e) => setTmShareName(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Zielpfad (/srv|/mnt)</span>
                <input value={tmPath} onChange={(e) => setTmPath(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Max. Größe (GB)</span>
                <input
                  type="number"
                  value={tmMaxGb}
                  onChange={(e) => setTmMaxGb(Number(e.target.value))}
                  className={`w-full ${inputCls}`}
                />
              </label>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void execute('cfg-tm', {
                  action: 'configure_timemachine',
                  shareName: tmShareName,
                  path: tmPath,
                  maxSizeGb: tmMaxGb,
                })
              }
              className="px-3 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              Time-Machine-Konfiguration aktivieren
            </button>
          </div>

          <div className={`${subCardCls} rounded p-4 space-y-3`}>
            <h4 className="text-xs font-semibold uppercase tracking-wider">
              MiniDLNA Medienserver (/etc/minidlna.conf)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Anzeigename im LAN</span>
                <input value={dlnaName} onChange={(e) => setDlnaName(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Medienverzeichnis (/srv|/mnt)</span>
                <input value={dlnaDir} onChange={(e) => setDlnaDir(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void execute('cfg-dlna', {
                  action: 'configure_minidlna',
                  friendlyName: dlnaName,
                  mediaDir: dlnaDir,
                })
              }
              className="px-3 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              MiniDLNA schreiben & neu starten
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
