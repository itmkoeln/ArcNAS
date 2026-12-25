import React, { useEffect, useState } from 'react';
import {
  Package,
  Download,
  Play,
  Square,
  RotateCw,
  Trash2,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  FolderOpen,
  Image,
  Cloud,
  FileText,
  KeyRound,
  Globe,
  Film,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { AppStoreConfig, InstalledAppEntry, NasState } from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface AppStorePanelProps {
  state: NasState;
  onUpdateAppStore: (cfg: AppStoreConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

interface CatalogItem {
  id: string;
  name: string;
  category: InstalledAppEntry['category'];
  tagline: string;
  defaultPort: number;
  image: string;
  subDirs: string[];
  docsUrl: string;
  installed?: boolean;
  installedEntry?: InstalledAppEntry | null;
  portInUse?: boolean;
  portConflict?: boolean;
}

const DEFAULT_CATALOG: CatalogItem[] = [
  {
    id: 'immich',
    name: 'Immich Fotos',
    category: 'Fotos & Medien',
    tagline: 'Private Google-Fotos-Alternative mit Handy-Auto-Upload & KI-Suche.',
    defaultPort: 2283,
    image: 'ghcr.io/immich-app/immich-server:release',
    subDirs: ['upload', 'postgres'],
    docsUrl: 'https://immich.app',
  },
  {
    id: 'jellyfin',
    name: 'Jellyfin Medienserver',
    category: 'Fotos & Medien',
    tagline: 'Filme, Serien & Musik auf Smart-TV, Handy und Browser streamen.',
    defaultPort: 8096,
    image: 'jellyfin/jellyfin:latest',
    subDirs: ['config', 'cache', 'media'],
    docsUrl: 'https://jellyfin.org',
  },
  {
    id: 'nextcloud',
    name: 'Nextcloud Private Cloud',
    category: 'Cloud & Dateien',
    tagline: 'Eigene Dropbox- & Kalender-Cloud für Familie oder Team.',
    defaultPort: 8080,
    image: 'nextcloud:stable',
    subDirs: ['html', 'data'],
    docsUrl: 'https://nextcloud.com',
  },
  {
    id: 'paperless-ngx',
    name: 'Paperless-ngx Archiv',
    category: 'Dokumente & Passwörter',
    tagline: 'Rechnungen & Briefe scannen, automatisch per OCR durchsuchbar machen.',
    defaultPort: 8010,
    image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
    subDirs: ['data', 'media', 'consume', 'export'],
    docsUrl: 'https://docs.paperless-ngx.com',
  },
  {
    id: 'vaultwarden',
    name: 'Vaultwarden Passwort-Tresor',
    category: 'Dokumente & Passwörter',
    tagline: 'Bitwarden-kompatibler Passwort-Manager komplett auf deinem eigenen NAS.',
    defaultPort: 8222,
    image: 'vaultwarden/server:latest',
    subDirs: ['data'],
    docsUrl: 'https://github.com/dani-garcia/vaultwarden',
  },
  {
    id: 'adguard-home',
    name: 'AdGuard Home Schutz',
    category: 'Netzwerk & Schutz',
    tagline: 'Netzwerkweiter Werbe- & Tracker-Blocker für alle Geräte im WLAN.',
    defaultPort: 3080,
    image: 'adguard/adguardhome:latest',
    subDirs: ['work', 'conf'],
    docsUrl: 'https://adguard.com',
  },
];

function appIcon(id: string) {
  switch (id) {
    case 'immich':
      return <Image className="w-5 h-5 text-cyan-400" />;
    case 'jellyfin':
      return <Film className="w-5 h-5 text-violet-400" />;
    case 'nextcloud':
      return <Cloud className="w-5 h-5 text-sky-400" />;
    case 'paperless-ngx':
      return <FileText className="w-5 h-5 text-emerald-400" />;
    case 'vaultwarden':
      return <KeyRound className="w-5 h-5 text-amber-400" />;
    default:
      return <Globe className="w-5 h-5 text-teal-400" />;
  }
}

export const AppStorePanel: React.FC<AppStorePanelProps> = ({
  state,
  onUpdateAppStore,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const installedApps = state.appStore?.installedApps || [];
  const [catalog, setCatalog] = useState<CatalogItem[]>(DEFAULT_CATALOG);
  const [dockerInstalled, setDockerInstalled] = useState<boolean>(true);
  const [dockerActive, setDockerActive] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('Alle');
  const [showTech, setShowTech] = useState(false);

  // Install modal wizard state
  const [wizardApp, setWizardApp] = useState<CatalogItem | null>(null);
  const [wizardPort, setWizardPort] = useState<number>(8080);
  const [wizardDir, setWizardDir] = useState<string>('/srv/apps/app');
  const [wizardAutoFw, setWizardAutoFw] = useState<boolean>(true);

  const loadCatalog = async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await executeLiveAction(adminToken, 'app_store_action', { subAction: 'catalog' });
      const d = res.data;
      if (d) {
        if (Array.isArray(d.catalog)) setCatalog(d.catalog);
        setDockerInstalled(Boolean(d.dockerInstalled));
        setDockerActive(Boolean(d.dockerActive));
        if (Array.isArray(d.installedApps)) {
          onUpdateAppStore({ installedApps: d.installedApps });
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'App-Store Katalog konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode]);

  const openInstallWizard = (item: CatalogItem) => {
    setWizardApp(item);
    setWizardPort(item.defaultPort);
    setWizardDir(`/srv/apps/${item.id}`);
    setWizardAutoFw(true);
  };

  const handleInstallConfirm = async () => {
    if (!wizardApp) return;
    const app = wizardApp;
    setBusyAppId(app.id);
    if (connectionMode !== 'live-host') {
      const entry: InstalledAppEntry = {
        id: app.id,
        name: app.name,
        category: app.category,
        port: wizardPort,
        dataDir: wizardDir,
        composePath: `${wizardDir}/docker-compose.yml`,
        status: 'running',
        installedAt: new Date().toLocaleDateString('de-DE'),
        autoOpenFirewall: wizardAutoFw,
      };
      onUpdateAppStore({
        installedApps: [...installedApps.filter((a) => a.id !== app.id), entry],
      });
      setWizardApp(null);
      setBusyAppId(null);
      onNotify(`${app.name} wurde in der Vorschau auf Port ${wizardPort} installiert.`);
      return;
    }

    try {
      const res = await executeLiveAction(adminToken, 'app_store_action', {
        subAction: 'install',
        appId: app.id,
        port: wizardPort,
        dataDir: wizardDir,
        autoOpenFirewall: wizardAutoFw,
      });
      if (Array.isArray(res.data?.installedApps)) {
        onUpdateAppStore({ installedApps: res.data.installedApps });
      }
      setWizardApp(null);
      onNotify(res.message || `${app.name} erfolgreich installiert.`);
      await loadCatalog();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : `Installation von ${app.name} fehlgeschlagen.`);
      }
    } finally {
      setBusyAppId(null);
    }
  };

  const handleLifecycle = async (appId: string, subAction: 'start' | 'stop' | 'restart' | 'uninstall') => {
    setBusyAppId(appId);
    if (connectionMode !== 'live-host') {
      if (subAction === 'uninstall') {
        onUpdateAppStore({ installedApps: installedApps.filter((a) => a.id !== appId) });
        onNotify('App in der Vorschau deinstalliert (Datenordner bleibt erhalten).');
      } else {
        onUpdateAppStore({
          installedApps: installedApps.map((a) =>
            a.id === appId ? { ...a, status: subAction === 'stop' ? 'stopped' : 'running' } : a
          ),
        });
        onNotify(`App-Status aktualisiert (${subAction}).`);
      }
      setBusyAppId(null);
      return;
    }

    try {
      const res = await executeLiveAction(adminToken, 'app_store_action', {
        subAction,
        appId,
      });
      if (Array.isArray(res.data?.installedApps)) {
        onUpdateAppStore({ installedApps: res.data.installedApps });
      }
      onNotify(res.message || 'Aktion ausgeführt.');
      await loadCatalog();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'App-Aktion fehlgeschlagen.');
      }
    } finally {
      setBusyAppId(null);
    }
  };

  const categories = ['Alle', 'Fotos & Medien', 'Cloud & Dateien', 'Dokumente & Passwörter', 'Netzwerk & Schutz'];
  const filteredCatalog = catalog.filter(
    (item) => categoryFilter === 'Alle' || item.category === categoryFilter
  );
  const hostAddr = typeof window !== 'undefined' && window.location.hostname ? window.location.hostname : 'nas.local';

  const runningAppCount = installedApps.filter((a) => a.status === 'running').length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="1-Klick App-Store & Paket-Zentrum Studio"
        subtitle="Kuratierte Self-Hosting-Stacks (Immich, Jellyfin, Nextcloud, Paperless, Vaultwarden) mit Port-Prüfung."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-app-store-inventory.txt"
        buildReportText={() =>
          [
            `ArctisOS 1-Klick App-Store Inventar`,
            `Katalog: ${catalog.length} Apps · Installiert: ${installedApps.length} · Laufend: ${runningAppCount} · Docker: ${dockerActive ? 'Aktiv' : 'Inaktiv'}`,
            ...catalog.map((c) => `  ${c.name} (${c.category}) -> Port ${c.defaultPort} · Image ${c.image}`),
          ].join('\n')
        }
        kpis={[
          { label: 'Katalog-Apps', value: `${catalog.length}`, sublabel: 'Geprüfte Stacks' },
          { label: 'Installiert', value: `${installedApps.length}`, sublabel: `${runningAppCount} aktiv`, tone: runningAppCount > 0 ? 'ok' : 'default' },
          { label: 'Docker-Engine', value: dockerActive ? 'Aktiv' : 'Bereit', sublabel: dockerInstalled ? 'Compose v2 bereit' : 'Nicht installiert', tone: dockerActive ? 'ok' : 'warn' },
          { label: 'Filter', value: categoryFilter, sublabel: showTech ? 'Inkl. Docker-Details' : 'Kompakt' },
        ]}
        templates={[
          {
            id: 'app-tpl-media',
            title: 'Fotos & Medien (Immich / Jellyfin)',
            description: 'Filtert den App-Store direkt auf Familien-Foto-Cloud und 4K-Medienstreaming.',
            actionLabel: 'Medien-Apps zeigen',
            onApply: () => {
              setCategoryFilter('Fotos & Medien');
              onNotify('App-Store auf Kategorie „Fotos & Medien“ gefiltert.');
            },
          },
          {
            id: 'app-tpl-docs',
            title: 'Dokumente & Passwörter',
            description: 'Zeigt Paperless-ngx OCR-Archiv und Vaultwarden Passwort-Tresor für den Alltag.',
            actionLabel: 'Tresor-Apps zeigen',
            onApply: () => {
              setCategoryFilter('Dokumente & Passwörter');
              onNotify('App-Store auf „Dokumente & Passwörter“ gefiltert.');
            },
          },
          {
            id: 'app-tpl-tech',
            title: 'Container-Images & Pfade anzeigen',
            description: 'Blendet Docker-Image-Tags, Mount-Unterordner und Port-Konflikte ein.',
            actionLabel: 'Technik umschalten',
            onApply: () => setShowTech((prev) => !prev),
          },
        ]}
        expertChecks={[
          {
            id: 'app-docker-ps',
            title: 'Laufende App-Container & Ports anzeigen',
            description: 'Gibt einen kompakten Überblick über alle aktiven Container und Port-Bindings.',
            command: 'docker ps --format "table {{.Names}}\\t{{.Image}}\\t{{.Status}}\\t{{.Ports}}"',
          },
          {
            id: 'app-docker-stats',
            title: 'Live-CPU- & RAM-Verbrauch der Apps messen',
            description: 'Zeigt den aktuellen Ressourcenverbrauch pro Self-Hosting-Container.',
            command: 'docker stats --no-stream',
          },
          {
            id: 'app-ports',
            title: 'Standard-App-Ports auf Konflikte prüfen',
            description: 'Kontrolliert gebundene Listener für Immich, Jellyfin, Paperless & Vaultwarden.',
            command: 'ss -tlnp | grep -E ":(2283|8096|8010|8222)"',
          },
        ]}
      />

      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/30 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">1-Klick App-Store (Paket-Zentrum)</h2>
              <p className="text-sm text-slate-400 mt-0.5">
                Beliebte NAS-Apps ohne Konsole installieren — Ordner, Port-Prüfung und Firewall werden automatisch eingerichtet.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs text-slate-200">
              {installedApps.length} installiert
            </span>
            {connectionMode === 'live-host' && (
              <button
                onClick={() => void loadCatalog()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Aktualisieren
              </button>
            )}
          </div>
        </div>

        {/* Friendly Docker & Firewall status strip */}
        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
          {dockerInstalled ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span>
                App-Engine (Docker) {dockerActive ? 'läuft und ist einsatzbereit' : 'installiert (startet automatisch bei Installation)'}
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
              <AlertTriangle className="w-4 h-4" />
              <span>Docker ist noch nicht installiert — Konfiguration wird vorbereitet, Start nach Docker-Installation.</span>
            </div>
          )}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/70 border border-slate-700 text-slate-300">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <span>Installierte App-Ports werden automatisch im Firewall-Erreichbarkeitscheck geprüft.</span>
          </div>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition border ${
              categoryFilter === cat
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Curated App Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredCatalog.map((app) => {
          const inst = installedApps.find((a) => a.id === app.id) || app.installedEntry || null;
          const isBusy = busyAppId === app.id;
          const activePort = inst ? inst.port : app.defaultPort;

          return (
            <div
              key={app.id}
              className={`rounded-xl border p-4 transition flex flex-col justify-between gap-4 ${
                inst
                  ? 'bg-slate-900/90 border-cyan-500/30'
                  : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-slate-800 border border-slate-700">
                      {appIcon(app.id)}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{app.name}</h3>
                      <span className="text-[11px] text-slate-400">{app.category}</span>
                    </div>
                  </div>

                  {inst ? (
                    <span
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                        inst.status === 'running'
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : inst.status === 'error'
                          ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {inst.status === 'running' ? 'Läuft' : inst.status === 'error' ? 'Prüfen' : 'Gestoppt'}
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-md text-[11px] bg-slate-800/80 border border-slate-700 text-slate-400">
                      Port {app.defaultPort}
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-300 mt-3 leading-relaxed">{app.tagline}</p>

                {!inst && app.portConflict && (
                  <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Standard-Port {app.defaultPort} ist belegt — im Assistenten einfach freien Port wählen.</span>
                  </div>
                )}

                {inst && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                      {inst.dataDir}
                    </span>
                    <span>Port: <strong className="text-slate-200">{activePort}</strong></span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
                {!inst ? (
                  <button
                    onClick={() => openInstallWizard(app)}
                    disabled={isBusy}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium transition disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    {isBusy ? 'Installiert...' : '1-Klick Installieren'}
                  </button>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      {inst.status === 'running' ? (
                        <a
                          href={`http://${hostAddr}:${inst.port}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Öffnen
                        </a>
                      ) : (
                        <button
                          onClick={() => void handleLifecycle(app.id, 'start')}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition disabled:opacity-50"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Starten
                        </button>
                      )}
                      {inst.status === 'running' && (
                        <>
                          <button
                            onClick={() => void handleLifecycle(app.id, 'restart')}
                            disabled={isBusy}
                            title="Neu starten"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition disabled:opacity-50"
                          >
                            <RotateCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                          </button>
                          <button
                            onClick={() => void handleLifecycle(app.id, 'stop')}
                            disabled={isBusy}
                            title="Stoppen"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition disabled:opacity-50"
                          >
                            <Square className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                    <button
                      onClick={() => void handleLifecycle(app.id, 'uninstall')}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 hover:text-rose-300 text-slate-400 border border-slate-700 text-xs transition disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Entfernen
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Collapsible technical details */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50">
        <button
          onClick={() => setShowTech((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 text-xs text-slate-400 hover:text-slate-200"
        >
          <span>Technische Details (Compose-Dateien & Datenordner)</span>
          {showTech ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showTech && (
          <div className="px-4 pb-4 space-y-2 text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <p>
              Jede App erhält ein eigenes Verzeichnis unter <code className="text-slate-200">/srv/apps/&lt;app&gt;</code> mit einer sauber erzeugten{' '}
              <code className="text-slate-200">docker-compose.yml</code>. Beim Entfernen wird nur der Container gestoppt — deine Nutzerdaten bleiben geschützt erhalten.
            </p>
            {installedApps.length > 0 && (
              <div className="mt-2 space-y-1 font-mono text-[11px] text-slate-300">
                {installedApps.map((a) => (
                  <div key={a.id} className="flex flex-wrap justify-between gap-2 bg-slate-950/70 px-3 py-1.5 rounded-lg border border-slate-800">
                    <span>{a.name}</span>
                    <span className="text-slate-400">{a.composePath} (Port {a.port})</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 1-Click Install Wizard Modal */}
      {wizardApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-slate-800 border border-slate-700">
                  {appIcon(wizardApp.id)}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">{wizardApp.name} installieren</h3>
                  <p className="text-xs text-slate-400">Einfache Einrichtung in einem Schritt</p>
                </div>
              </div>
              <button
                onClick={() => setWizardApp(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-300">{wizardApp.tagline}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Web-Port</label>
                  <input
                    type="number"
                    min={1024}
                    max={65535}
                    value={wizardPort}
                    onChange={(e) => setWizardPort(Number(e.target.value) || wizardApp.defaultPort)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Erreichbar unter http://{hostAddr}:{wizardPort}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Speicherordner auf NAS</label>
                  <input
                    type="text"
                    value={wizardDir}
                    onChange={(e) => setWizardDir(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Wird automatisch angelegt</p>
                </div>
              </div>

              <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wizardAutoFw}
                  onChange={(e) => setWizardAutoFw(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-900 text-cyan-500"
                />
                <div className="text-xs">
                  <div className="font-medium text-slate-200">Firewall-Port automatisch freigeben</div>
                  <div className="text-slate-400 mt-0.5">
                    Stellt sicher, dass {wizardApp.name} direkt im Heimnetz erreichbar ist und nicht blockiert wird.
                  </div>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-950/60 border-t border-slate-800">
              <button
                onClick={() => setWizardApp(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
              >
                Abbrechen
              </button>
              <button
                onClick={() => void handleInstallConfirm()}
                disabled={busyAppId === wizardApp.id}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {busyAppId === wizardApp.id ? 'Wird installiert...' : 'Jetzt installieren'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
