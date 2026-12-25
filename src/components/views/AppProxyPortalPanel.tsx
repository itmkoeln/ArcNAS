import React, { useCallback, useEffect, useState } from 'react';
import {
  Globe,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Copy,
  Check,
  AlertTriangle,
  Sparkles,
  Server,
} from 'lucide-react';
import {
  AppProxyRouteItem,
  AppProxyStatus,
  fetchLiveAppProxyStatus,
  issueLiveAppProxySsl,
  LiveConnectionMode,
  saveLiveAppProxyRoute,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface AppProxyPortalPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_PROXY_STATUS: AppProxyStatus = {
  ok: true,
  defaultEmail: 'admin@arctis.local',
  configPath: '/etc/nginx/conf.d/arctis-app-proxy.conf',
  tools: {
    nginx: true,
    nginxActive: true,
    certbot: true,
    openssl: true,
  },
  detectedApps: [
    { name: 'immich-server', image: 'ghcr.io/immich-app/immich-server:release', upstreamHost: '127.0.0.1', upstreamPort: 2283 },
    { name: 'jellyfin-media', image: 'jellyfin/jellyfin:latest', upstreamHost: '127.0.0.1', upstreamPort: 8096 },
    { name: 'paperless-ngx', image: 'ghcr.io/paperless-ngx/paperless-ngx:latest', upstreamHost: '127.0.0.1', upstreamPort: 8010 },
  ],
  routes: [
    {
      id: 'proxy-prev-1',
      name: 'Familien-Fotos (Immich)',
      domain: 'fotos.arctis.local',
      upstreamHost: '127.0.0.1',
      upstreamPort: 2283,
      sslMode: 'selfsigned',
      websockets: true,
      enabled: true,
      updatedAt: new Date().toISOString(),
      hasHttps: true,
      activeSsl: 'selfsigned',
      portalUrl: 'https://fotos.arctis.local',
    },
    {
      id: 'proxy-prev-2',
      name: 'Medien-Server (Jellyfin)',
      domain: 'kino.arctis.local',
      upstreamHost: '127.0.0.1',
      upstreamPort: 8096,
      sslMode: 'selfsigned',
      websockets: true,
      enabled: true,
      updatedAt: new Date().toISOString(),
      hasHttps: true,
      activeSsl: 'selfsigned',
      portalUrl: 'https://kino.arctis.local',
    },
  ],
};

export const AppProxyPortalPanel: React.FC<AppProxyPortalPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<AppProxyStatus | null>(isLive ? null : PREVIEW_PROXY_STATUS);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Route form
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [upstreamHost, setUpstreamHost] = useState('127.0.0.1');
  const [upstreamPort, setUpstreamPort] = useState('8096');
  const [sslMode, setSslMode] = useState<'selfsigned' | 'letsencrypt' | 'none'>('selfsigned');
  const [websockets, setWebsockets] = useState(true);
  const [acmeEmail, setAcmeEmail] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveAppProxyStatus(adminToken);
      setStatus(data);
      if (data.defaultEmail) setAcmeEmail((prev) => prev || data.defaultEmail);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich, um den Reverse-Proxy zu verwalten.');
      } else {
        setError(err instanceof Error ? err.message : 'App-Portal konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
  }, [isLive, loadStatus]);

  const handleApplyDetectedApp = (appName: string, port: number, host: string) => {
    const cleanSlug = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'app';
    setName(appName);
    setDomain(`${cleanSlug}.arctis.local`);
    setUpstreamHost(host);
    setUpstreamPort(String(port));
    setSslMode('selfsigned');
    onNotify(`App "${appName}" (Port ${port}) ins Formular übernommen.`);
  };

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    const portNum = Number(upstreamPort);
    if (!name.trim() || !domain.trim() || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      onNotify('Bitte App-Name, gültige Domain und Ziel-Port eingeben.');
      return;
    }

    if (!isLive) {
      const newRoute: AppProxyRouteItem = {
        id: `proxy-prev-${Date.now()}`,
        name: name.trim(),
        domain: domain.trim().toLowerCase(),
        upstreamHost: upstreamHost.trim() || '127.0.0.1',
        upstreamPort: portNum,
        sslMode,
        websockets,
        enabled: true,
        updatedAt: new Date().toISOString(),
        hasHttps: sslMode !== 'none',
        activeSsl: sslMode,
        portalUrl: `${sslMode !== 'none' ? 'https' : 'http'}://${domain.trim().toLowerCase()}`,
      };
      setStatus((prev) => (prev ? { ...prev, routes: [...prev.routes, newRoute] } : prev));
      setName('');
      setDomain('');
      onNotify(`Vorschau: App-Route "${newRoute.name}" angelegt.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveAppProxyRoute(adminToken, {
        name: name.trim(),
        domain: domain.trim().toLowerCase(),
        upstreamHost: upstreamHost.trim() || '127.0.0.1',
        upstreamPort: portNum,
        sslMode,
        websockets,
        enabled: true,
      });
      setStatus(res.status);
      setName('');
      setDomain('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'App-Route konnte nicht gespeichert werden.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoute = async (route: AppProxyRouteItem) => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, routes: prev.routes.filter((r) => r.id !== route.id) } : prev));
      onNotify(`Vorschau: Route "${route.name}" entfernt.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveAppProxyRoute(adminToken, { deleteId: route.id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueSsl = async (route: AppProxyRouteItem, targetMode: 'selfsigned' | 'letsencrypt') => {
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              routes: prev.routes.map((r) =>
                r.id === route.id
                  ? { ...r, sslMode: targetMode, activeSsl: targetMode, hasHttps: true, portalUrl: `https://${r.domain}` }
                  : r
              ),
            }
          : prev
      );
      onNotify(`Vorschau: SSL (${targetMode === 'letsencrypt' ? "Let's Encrypt" : 'Lokal'}) für ${route.domain} ausgestellt.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await issueLiveAppProxySsl(adminToken, {
        routeId: route.id,
        sslMode: targetMode,
        email: acmeEmail.trim() || undefined,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'SSL-Ausstellung fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = (route: AppProxyRouteItem) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(route.portalUrl);
    }
    setCopiedId(route.id);
    onNotify(`Adresse ${route.portalUrl} kopiert.`);
    setTimeout(() => setCopiedId((cur) => (cur === route.id ? null : cur)), 1800);
  };

  const routes = status?.routes || [];
  const httpsCount = routes.filter((r) => r.hasHttps).length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="App-Proxy-Portal & Auto-SSL Studio"
        subtitle="Sprechende HTTPS-Adressen für Docker-Apps, Nginx-Auto-Routing, WebSockets & Certbot-TLS."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-app-proxy-portal.txt"
        buildReportText={() =>
          [
            `ArctisOS App-Proxy-Portal Status`,
            `Routen: ${routes.length} · HTTPS aktiv: ${httpsCount} · Erkannte Apps: ${status?.detectedApps.length ?? 0}`,
            ...routes.map(
              (r) => `  ${r.name}: ${r.portalUrl} -> ${r.upstreamHost}:${r.upstreamPort} [SSL=${r.activeSsl}]`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'Portal-Routen', value: `${routes.length}`, sublabel: `${httpsCount} mit HTTPS`, tone: httpsCount > 0 ? 'ok' : 'warn' },
          { label: 'Erkannte Apps', value: `${status?.detectedApps.length ?? 0}`, sublabel: 'Docker Auto-Scan' },
          { label: 'Nginx-Proxy', value: status?.tools.nginxActive ? 'Aktiv' : 'Bereit', sublabel: status?.tools.certbot ? 'Certbot bereit' : 'OpenSSL', tone: status?.tools.nginxActive ? 'ok' : 'warn' },
          { label: 'Modus', value: isLive ? 'Live-Host' : 'Vorschau', sublabel: status?.configPath || '/etc/nginx' },
        ]}
        templates={[
          {
            id: 'apx-immich',
            title: 'Immich Foto-Portal (fotos.arctis.local)',
            description: 'Belegt Route, Port 2283, WebSockets und lokales HTTPS-Zertifikat sofort vor.',
            actionLabel: 'Immich vorbelegen',
            onApply: () => {
              setName('Familien-Fotos (Immich)');
              setDomain('fotos.arctis.local');
              setUpstreamHost('127.0.0.1');
              setUpstreamPort('2283');
              setSslMode('selfsigned');
              setWebsockets(true);
              onNotify('App-Portal-Vorlage für Immich (fotos.arctis.local) geladen.');
            },
          },
          {
            id: 'apx-paperless',
            title: 'Paperless-ngx Dokumenten-Portal',
            description: 'Bereitet eine HTTPS-Domain für das OCR-Dokumentenarchiv auf Port 8010 vor.',
            actionLabel: 'Paperless vorbelegen',
            onApply: () => {
              setName('Dokumenten-Archiv (Paperless)');
              setDomain('docs.arctis.local');
              setUpstreamHost('127.0.0.1');
              setUpstreamPort('8010');
              setSslMode('selfsigned');
              setWebsockets(true);
              onNotify('App-Portal-Vorlage für Paperless-ngx (docs.arctis.local) geladen.');
            },
          },
          {
            id: 'apx-refresh',
            title: 'Nginx & Zertifikate prüfen',
            description: 'Lädt aktive Proxy-Routen, laufende Docker-Upstreams und SSL-Status neu.',
            actionLabel: 'Status aktualisieren',
            onApply: () => {
              void loadStatus();
              onNotify('App-Proxy-Portal Status aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'apx-nginx',
            title: 'Aktive Nginx-Proxy-Routen prüfen',
            description: 'Listet alle server_name- und proxy_pass-Direktiven der laufenden Konfiguration.',
            command: 'sudo nginx -T | grep -E "server_name|proxy_pass"',
          },
          {
            id: 'apx-certbot',
            title: 'Let’s Encrypt Zertifikatslaufzeiten anzeigen',
            description: 'Zeigt alle verwalteten ACME-Zertifikate inkl. Erneuerungsdatum.',
            command: 'sudo certbot certificates',
          },
          {
            id: 'apx-openssl',
            title: 'Lokales Proxy-Zertifikat inspizieren',
            description: 'Prüft Gültigkeitszeitraum des lokalen OpenSSL-Zertifikats.',
            command: 'openssl x509 -in /etc/arctisos/proxy-certs/cert.pem -noout -dates',
          },
        ]}
      />

      {/* Header & Status Strip */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                1-Klick App-Portal &amp; Reverse-Proxy mit Auto-SSL
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Statt unhandlicher Port-Nummern (z. B. <span className="font-mono">:2283</span> oder <span className="font-mono">:8096</span>) erreichen Sie jede NAS-App über sprechende HTTPS-Adressen — mit automatischer <span className="font-mono">nginx -t</span> Prüfung und Rollback-Schutz.
            </p>
          </div>
          {isLive && (
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading || busy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg disabled:opacity-50"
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

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktive App-Routen</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {routes.length}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">HTTPS geschützt</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {httpsCount} / {routes.length}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Nginx Reverse-Proxy</div>
            <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
              {status?.tools.nginxActive ? 'Aktiv & bereit' : status?.tools.nginx ? 'Installiert (inaktiv)' : 'Nicht installiert'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">SSL-Werkzeuge</div>
            <div className="text-xs font-medium mt-1.5 text-slate-700 dark:text-slate-300">
              {status?.tools.openssl ? 'OpenSSL' : '–'} · {status?.tools.certbot ? "Let's Encrypt (Certbot)" : 'Lokal (OpenSSL)'}
            </div>
          </div>
        </div>
      </section>

      {/* Auto-Detected Docker Apps Quick-Pick */}
      {status && status.detectedApps.length > 0 && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Laufende NAS-Apps per 1-Klick übernehmen
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {status.detectedApps.map((app) => (
              <button
                key={`${app.name}-${app.upstreamPort}`}
                type="button"
                onClick={() => handleApplyDetectedApp(app.name, app.upstreamPort, app.upstreamHost)}
                className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] hover:border-[#0067C0]/50 dark:hover:border-[#4CC2FF]/40 bg-slate-50/60 dark:bg-white/[0.02] text-left transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{app.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                    {app.upstreamHost}:{app.upstreamPort}
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
                  + Route
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Active App Portal Cards */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            App-Portal Übersicht
          </h3>
          {status?.configPath && (
            <span className="text-[11px] font-mono text-slate-400">{status.configPath}</span>
          )}
        </div>

        {loading && !status ? (
          <div className="py-8 text-center text-xs text-slate-500">Lade App-Portal &amp; Nginx-Status...</div>
        ) : routes.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
            Noch keine App-Routen angelegt. Wählen Sie oben eine erkannte App oder tragen Sie unten eine neue Domain ein.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {routes.map((route) => (
              <div
                key={route.id}
                className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Server className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{route.name}</span>
                    <span
                      className={`text-[11px] font-medium ${
                        route.hasHttps
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      · {route.activeSsl === 'letsencrypt' ? "Let's Encrypt HTTPS" : route.activeSsl === 'selfsigned' ? 'Lokales HTTPS' : 'Nur HTTP'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-[#0067C0] dark:text-[#4CC2FF]">{route.portalUrl}</span>
                    <span>→</span>
                    <span>
                      {route.upstreamHost}:{route.upstreamPort}
                    </span>
                    {route.websockets && <span className="text-slate-400">· WebSockets</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyUrl(route)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    {copiedId === route.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    URL kopieren
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleIssueSsl(route, 'selfsigned')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
                  >
                    <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Lokales SSL
                  </button>
                  {!route.domain.endsWith('.local') && !route.domain.endsWith('.lan') && !route.domain.endsWith('.home') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleIssueSsl(route, 'letsencrypt')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 rounded-lg text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Let&apos;s Encrypt
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteRoute(route)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                    title="Route entfernen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* New Route Form */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Neue App-Domain &amp; Auto-SSL einrichten
          </h3>
        </div>

        <form onSubmit={handleSaveRoute} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">App-Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Familien-Fotos (Immich)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Wunsch-Domain</span>
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="fotos.arctis.local oder cloud.beispiel.de"
              className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Ziel-Host (LAN)</span>
              <input
                type="text"
                value={upstreamHost}
                onChange={(e) => setUpstreamHost(e.target.value)}
                placeholder="127.0.0.1"
                className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Port</span>
              <input
                type="number"
                min={1}
                max={65535}
                value={upstreamPort}
                onChange={(e) => setUpstreamPort(e.target.value)}
                className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                required
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">HTTPS / SSL-Modus</span>
            <select
              value={sslMode}
              onChange={(e) => setSslMode(e.target.value as 'selfsigned' | 'letsencrypt' | 'none')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            >
              <option value="selfsigned">Lokales HTTPS-Zertifikat (825 Tage, Heimnetz)</option>
              <option value="letsencrypt">Let&apos;s Encrypt Auto-SSL (öffentliche Domain)</option>
              <option value="none">Nur HTTP (ohne Verschlüsselung)</option>
            </select>
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">E-Mail für Let&apos;s Encrypt (optional)</span>
            <input
              type="email"
              value={acmeEmail}
              onChange={(e) => setAcmeEmail(e.target.value)}
              placeholder="admin@meinedomain.de"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            />
          </label>

          <div className="flex items-end justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pb-2">
              <input
                type="checkbox"
                checked={websockets}
                onChange={(e) => setWebsockets(e.target.checked)}
                className="rounded border-slate-300"
              />
              WebSockets aktiv
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {busy ? 'Speichere...' : 'Route anlegen'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
