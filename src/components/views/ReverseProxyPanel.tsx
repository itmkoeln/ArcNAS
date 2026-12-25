import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  CheckCircle2,
  Code2,
  Globe,
  Lock,
  Plus,
  Power,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveReverseProxyStatus,
  ReverseProxyRouteItem,
  ReverseProxyStatusResponse,
  runLiveReverseProxyAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ReverseProxyPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_PROXY: ReverseProxyStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  engine: 'caddy',
  caddyInstalled: true,
  caddyActive: true,
  nginxInstalled: true,
  nginxActive: false,
  configPath: '/etc/caddy/conf.d/arctis-routes.caddy',
  routes: [
    {
      id: 'px-arctis',
      label: 'ArctisOS NAS WebUI',
      domain: 'nas.home.lan',
      upstreamHost: '127.0.0.1',
      upstreamPort: 3000,
      tlsMode: 'internal-ca',
      websockets: true,
      hsts: true,
      lanOnly: true,
      enabled: true,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'px-immich',
      label: 'Immich Foto-Cloud',
      domain: 'fotos.home.lan',
      upstreamHost: '127.0.0.1',
      upstreamPort: 2283,
      tlsMode: 'auto-acme',
      websockets: true,
      hsts: true,
      lanOnly: false,
      enabled: true,
      updatedAt: new Date().toISOString(),
    },
  ],
  discoveredUpstreams: [
    { label: 'ArctisOS NAS WebUI', upstreamHost: '127.0.0.1', upstreamPort: 3000 },
    { label: 'Immich Foto-Cloud', upstreamHost: '127.0.0.1', upstreamPort: 2283 },
    { label: 'Jellyfin Medienserver', upstreamHost: '127.0.0.1', upstreamPort: 8096 },
    { label: 'Vaultwarden / Web-App', upstreamHost: '127.0.0.1', upstreamPort: 8080 },
  ],
  configPreview:
    '# Generiert von ArctisOS NAS v2.81.0 (Frosta Pluvio) Reverse-Proxy-Zentrale\nnas.home.lan {\n  tls internal\n  header Strict-Transport-Security "max-age=31536000; includeSubDomains"\n  @blocked not remote_ip private_ranges\n  respond @blocked "Forbidden (LAN only)" 403\n  reverse_proxy 127.0.0.1:3000\n}\n\nfotos.home.lan {\n  header Strict-Transport-Security "max-age=31536000; includeSubDomains"\n  reverse_proxy 127.0.0.1:2283\n}\n',
};

export const ReverseProxyPanel: React.FC<ReverseProxyPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [data, setData] = useLiveDataState<ReverseProxyStatusResponse>(liveConnected, PREVIEW_PROXY);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Route form
  const [label, setLabel] = useState('');
  const [domain, setDomain] = useState('');
  const [upstreamHost, setUpstreamHost] = useState('127.0.0.1');
  const [upstreamPort, setUpstreamPort] = useState('8096');
  const [tlsMode, setTlsMode] = useState<ReverseProxyRouteItem['tlsMode']>('internal-ca');
  const [lanOnly, setLanOnly] = useState(true);
  const [websockets, setWebsockets] = useState(true);
  const [hsts, setHsts] = useState(true);

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setData(PREVIEW_PROXY);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveReverseProxyStatus(liveAuthToken);
      setData(res);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Status konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const execAction = async (key: string, payload: Record<string, unknown>, previewUpdater?: () => string) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const msg = previewUpdater ? previewUpdater() : 'Aktion im Vorschaumodus ausgeführt.';
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'Reverse-Proxy', msg);
        return;
      }
      const res = await runLiveReverseProxyAction(liveAuthToken, payload);
      setData(res.status);
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'Reverse-Proxy', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reverse-Proxy-Aktion fehlgeschlagen.';
      setFeedback({ tone: 'err', text: msg });
      onAddLog?.('error', 'Reverse-Proxy', msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domain.trim()) return;
    const portNum = Number(upstreamPort) || 0;
    await execAction(
      'upsert',
      {
        action: 'upsert_route',
        label: label.trim() || domain.trim(),
        domain: domain.trim().toLowerCase(),
        upstreamHost: upstreamHost.trim(),
        upstreamPort: portNum,
        tlsMode,
        websockets,
        hsts,
        lanOnly,
      },
      () => {
        const nextRoute: ReverseProxyRouteItem = {
          id: `px-${Date.now().toString(36)}`,
          label: label.trim() || domain.trim(),
          domain: domain.trim().toLowerCase(),
          upstreamHost: upstreamHost.trim(),
          upstreamPort: portNum,
          tlsMode,
          websockets,
          hsts,
          lanOnly,
          enabled: true,
          updatedAt: new Date().toISOString(),
        };
        setData((prev) => ({ ...prev, routes: [nextRoute, ...prev.routes] }));
        return `Proxy-Route https://${nextRoute.domain} → ${nextRoute.upstreamHost}:${nextRoute.upstreamPort} gespeichert (Vorschau).`;
      }
    );
    setLabel('');
    setDomain('');
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  const activeRoutesCount = data.routes.filter((r) => r.enabled).length;
  const hstsRoutesCount = data.routes.filter((r) => r.hsts).length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="HTTPS Reverse-Proxy & Subdomain-Router Studio"
        subtitle="Caddy/Nginx Subdomain-Routing, interne CA & ACME-TLS, WebSockets, HSTS & LAN-Schutz."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={(msg) => onAddLog?.('info', 'Reverse-Proxy', msg)}
        reportFilename="arctisos-reverse-proxy-routes.txt"
        buildReportText={() =>
          [
            `ArctisOS Reverse-Proxy Konfiguration (${data.engine.toUpperCase()})`,
            `Aktive Routen: ${activeRoutesCount}/${data.routes.length} · HSTS: ${hstsRoutesCount} · Pfad: ${data.configPath}`,
            ...data.routes.map(
              (r) => `  https://${r.domain} -> ${r.upstreamHost}:${r.upstreamPort} [TLS=${r.tlsMode}, LAN-Only=${r.lanOnly}]`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'Proxy-Engine', value: data.engine.toUpperCase(), sublabel: data.caddyActive || data.nginxActive ? 'Aktiv' : 'Bereit', tone: data.caddyActive || data.nginxActive ? 'ok' : 'warn' },
          { label: 'Aktive Routen', value: `${activeRoutesCount} / ${data.routes.length}`, sublabel: `${data.discoveredUpstreams.length} Upstreams erkannt` },
          { label: 'HSTS geschützt', value: `${hstsRoutesCount}`, sublabel: 'Strict-Transport-Security' },
          { label: 'Konfigurationsdatei', value: data.engine === 'caddy' ? 'Caddyfile' : 'Nginx conf', sublabel: data.configPath },
        ]}
        templates={[
          {
            id: 'px-tpl-jellyfin',
            title: 'Jellyfin Medien-Subdomain',
            description: 'Füllt Domain, Port 8096, WebSockets und interne LAN-TLS-Einstellungen vor.',
            actionLabel: 'Jellyfin vorbelegen',
            onApply: () => {
              setLabel('Jellyfin Medienserver');
              setDomain('media.home.lan');
              setUpstreamHost('127.0.0.1');
              setUpstreamPort('8096');
              setTlsMode('internal-ca');
              setWebsockets(true);
              setHsts(true);
              setLanOnly(true);
              onAddLog?.('info', 'Reverse-Proxy', 'Vorlage für Jellyfin (media.home.lan -> :8096) geladen.');
            },
          },
          {
            id: 'px-tpl-vaultwarden',
            title: 'Vaultwarden Passwort-Tresor',
            description: 'Erstellt eine gehärtete HTTPS-Route mit HSTS & WebSocket-Sync auf Port 8080.',
            actionLabel: 'Vaultwarden vorbelegen',
            onApply: () => {
              setLabel('Vaultwarden Tresor');
              setDomain('vault.home.lan');
              setUpstreamHost('127.0.0.1');
              setUpstreamPort('8080');
              setTlsMode('internal-ca');
              setWebsockets(true);
              setHsts(true);
              setLanOnly(true);
              onAddLog?.('info', 'Reverse-Proxy', 'Vorlage für Vaultwarden (vault.home.lan -> :8080) geladen.');
            },
          },
          {
            id: 'px-tpl-config',
            title: 'Live-Konfiguration einblenden',
            description: 'Öffnet die generierte Caddyfile-/Nginx-Konfigurationsvorschau zur Prüfung.',
            actionLabel: 'Config umschalten',
            onApply: () => setShowConfig((prev) => !prev),
          },
        ]}
        expertChecks={[
          {
            id: 'px-caddy',
            title: 'Caddyfile-Syntax prüfen',
            description: 'Validiert die generierten Routen und TLS-Blöcke ohne Dienstunterbrechung.',
            command: 'caddy validate --config /etc/caddy/Caddyfile',
          },
          {
            id: 'px-nginx',
            title: 'Nginx-Konfiguration testen',
            description: 'Überprüft alle Reverse-Proxy-Serverblöcke und Zertifikatspfade.',
            command: 'sudo nginx -t',
          },
          {
            id: 'px-ports',
            title: 'HTTPS-Listener auf Port 80/443 prüfen',
            description: 'Kontrolliert, welcher Proxy-Daemon aktiv auf HTTP und HTTPS gebunden ist.',
            command: 'ss -tlnp | grep -E ":(80|443)"',
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              1-Klick HTTPS-Reverse-Proxy &amp; Subdomain-Router
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            Engine: {data.engine.toUpperCase()} ({data.caddyActive || data.nginxActive ? 'Aktiv' : 'Bereit'}) · {data.routes.filter((r) => r.enabled).length} aktive Routen · {data.configPath}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <Code2 className="w-3.5 h-3.5" />
            {showConfig ? 'Config ausblenden' : 'Config-Vorschau'}
          </button>
          <button
            type="button"
            disabled={busyKey === 'apply'}
            onClick={() =>
              void execAction(
                'apply',
                { action: 'apply_config' },
                () => `${data.engine.toUpperCase()}-Konfiguration geprüft und atomar neu geladen (Vorschau).`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Anwenden &amp; Reload
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Discovered Local Services Quick-Fill */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">
            Erkannte lokale NAS- &amp; Docker-Dienste (1-Klick-Übernahme)
          </span>
          <span className="text-slate-500 dark:text-slate-400 font-mono">
            {data.discoveredUpstreams.length} Ports erkannt
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.discoveredUpstreams.map((u) => (
            <button
              key={`${u.upstreamHost}:${u.upstreamPort}`}
              type="button"
              onClick={() => {
                setLabel(u.label);
                setUpstreamHost(u.upstreamHost);
                setUpstreamPort(String(u.upstreamPort));
                const slug = u.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18) || 'app';
                setDomain(`${slug}.home.lan`);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] text-xs text-slate-700 dark:text-slate-200 font-mono transition-colors"
            >
              {u.label} <span className="text-slate-400">:{u.upstreamPort}</span>
            </button>
          ))}
        </div>

        {/* Create Route Form */}
        <form onSubmit={handleSaveRoute} className="pt-3 border-t border-slate-100 dark:border-white/[0.08] grid grid-cols-1 md:grid-cols-6 gap-3 text-xs">
          <div className="md:col-span-2">
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Subdomain / Hostname</label>
            <input
              type="text"
              required
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="jellyfin.home.lan"
              className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Upstream-IP</label>
            <input
              type="text"
              required
              value={upstreamHost}
              onChange={(e) => setUpstreamHost(e.target.value)}
              className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Port</label>
            <input
              type="number"
              required
              min={1}
              max={65535}
              value={upstreamPort}
              onChange={(e) => setUpstreamPort(e.target.value)}
              className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">TLS-Modus</label>
            <select
              value={tlsMode}
              onChange={(e) => setTlsMode(e.target.value as ReverseProxyRouteItem['tlsMode'])}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            >
              <option value="internal-ca">Lokale CA (HTTPS LAN)</option>
              <option value="auto-acme">Auto Let&apos;s Encrypt</option>
              <option value="http-only">Nur HTTP (Port 80)</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busyKey === 'upsert'}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Route anlegen
            </button>
          </div>
          <div className="md:col-span-6 flex flex-wrap items-center gap-4 pt-1 text-slate-600 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={lanOnly} onChange={(e) => setLanOnly(e.target.checked)} className="accent-[#0067C0]" />
              <span>Nur privates LAN erlauben (RFC1918)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={websockets} onChange={(e) => setWebsockets(e.target.checked)} className="accent-[#0067C0]" />
              <span>WebSocket-Upgrade</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={hsts} onChange={(e) => setHsts(e.target.checked)} className="accent-[#0067C0]" />
              <span>HSTS erzwingen</span>
            </label>
          </div>
        </form>
      </section>

      {/* Active Routes Table */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.07]">
        {data.routes.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Noch keine Reverse-Proxy-Routen angelegt. Wähle oben einen erkannten Dienst für den 1-Klick-Start.
          </div>
        ) : (
          data.routes.map((route) => (
            <div key={route.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Lock className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {route.tlsMode === 'http-only' ? 'http://' : 'https://'}
                    {route.domain}
                  </span>
                  <span className="text-slate-400">→</span>
                  <span className="font-mono text-xs text-[#0067C0] dark:text-[#4CC2FF]">
                    {route.upstreamHost}:{route.upstreamPort}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {route.label} · {route.tlsMode === 'auto-acme' ? 'ACME/Let’s Encrypt' : route.tlsMode === 'internal-ca' ? 'Interne CA' : 'HTTP'} · {route.lanOnly ? 'Nur LAN' : 'Öffentlich'}
                  {route.hsts ? ' · HSTS' : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className={route.enabled ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'}>
                  {route.enabled ? 'Aktiv' : 'Aus'}
                </span>
                <button
                  type="button"
                  disabled={busyKey === `tog-${route.id}`}
                  onClick={() =>
                    void execAction(
                      `tog-${route.id}`,
                      { action: 'toggle_route', id: route.id },
                      () => {
                        setData((prev) => ({
                          ...prev,
                          routes: prev.routes.map((r) => (r.id === route.id ? { ...r, enabled: !r.enabled } : r)),
                        }));
                        return `Route ${route.domain} umgeschaltet.`;
                      }
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300"
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={busyKey === `del-${route.id}`}
                  onClick={() =>
                    void execAction(
                      `del-${route.id}`,
                      { action: 'delete_route', id: route.id },
                      () => {
                        setData((prev) => ({ ...prev, routes: prev.routes.filter((r) => r.id !== route.id) }));
                        return `Route ${route.domain} gelöscht.`;
                      }
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-500 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {showConfig && (
        <section className="bg-[#06080B] border border-white/[0.1] rounded-xl overflow-hidden">
          <div className="px-4 py-2 border-b border-white/[0.08] flex items-center justify-between text-xs font-mono text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#4CC2FF]" />
              {data.configPath}
            </span>
            <span>{data.engine.toUpperCase()}</span>
          </div>
          <pre className="p-4 text-[11px] font-mono text-slate-200 overflow-x-auto leading-relaxed">
            {data.configPreview}
          </pre>
        </section>
      )}
    </div>
  );
};
