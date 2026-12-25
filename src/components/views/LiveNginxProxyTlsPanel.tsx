import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  RotateCw,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  fetchLiveNginxProxyStatus,
  LiveNginxProxyStatusResponse,
  NginxVhostProbeResult,
  runLiveNginxProxyAction,
} from '../../utils/liveHostClient';

interface LiveNginxProxyTlsPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

function buildPreviewNginxStatus(): LiveNginxProxyStatusResponse {
  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    nginxAvailable: true,
    opensslAvailable: true,
    localCaReady: true,
    configValid: true,
    confPath: '/etc/nginx/conf.d/arctis-v287-vhosts.conf',
    lastReloadAt: new Date(Date.now() - 1800_000).toISOString(),
    vhosts: [
      {
        id: 'prev-vhost-1',
        domain: 'jellyfin.nas.local',
        upstream: 'http://127.0.0.1:8096',
        tlsEnabled: true,
        websockets: true,
        signedByLocalCa: true,
        crtPath: '/etc/arctisos/proxy-certs/jellyfin.nas.local.crt',
        keyPath: '/etc/arctisos/proxy-certs/jellyfin.nas.local.key',
        createdAt: new Date(Date.now() - 86400_000 * 5).toISOString(),
      },
      {
        id: 'prev-vhost-2',
        domain: 'vault.nas.local',
        upstream: 'http://127.0.0.1:8080',
        tlsEnabled: true,
        websockets: true,
        signedByLocalCa: true,
        crtPath: '/etc/arctisos/proxy-certs/vault.nas.local.crt',
        keyPath: '/etc/arctisos/proxy-certs/vault.nas.local.key',
        createdAt: new Date(Date.now() - 86400_000 * 2).toISOString(),
      },
    ],
  };
}

const NGINX_EXPERT_CHECKLIST = [
  {
    id: 'cfg_test',
    title: 'Nginx-Konfigurationssyntax verifizieren',
    detail: 'Vor jedem Reload sicherstellen, dass alle Server-Blöcke und TLS-Pfade fehlerfrei sind.',
    command: 'sudo nginx -t',
  },
  {
    id: 'reload_graceful',
    title: 'Zero-Downtime-Reload ausführen',
    detail: 'Bestehende HTTP/2- und WebSocket-Verbindungen bleiben während des Reloads erhalten.',
    command: 'sudo systemctl reload nginx',
  },
  {
    id: 'cert_expiry',
    title: 'Zertifikatslaufzeiten (Local-CA / ACME) prüfen',
    detail: 'Restlaufzeit der aktiven Proxy-Zertifikate kontrollieren.',
    command: 'openssl x509 -in /etc/arctisos/proxy-certs/jellyfin.nas.local.crt -noout -subject -dates',
  },
  {
    id: 'port_listeners',
    title: 'Offene Upstream- & Proxy-Ports prüfen',
    detail: 'Verifizieren, dass Nginx auf :80/:443 lauscht und alle Backends auf 127.0.0.1 antworten.',
    command: 'ss -tulpn | grep -E ":80 |:443 |nginx"',
  },
];

export const LiveNginxProxyTlsPanel: React.FC<LiveNginxProxyTlsPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<LiveNginxProxyStatusResponse | null>(() =>
    isLive ? null : buildPreviewNginxStatus()
  );
  const [busy, setBusy] = useState(false);
  const [probingKey, setProbingKey] = useState<string | null>(null);
  const [probeResults, setProbeResults] = useState<Record<string, NginxVhostProbeResult>>({});
  const [domain, setDomain] = useState('jellyfin.nas.local');
  const [upstream, setUpstream] = useState('http://127.0.0.1:8096');
  const [tlsMode, setTlsMode] = useState<'local-ca' | 'acme' | 'http'>('local-ca');
  const [websockets, setWebsockets] = useState(true);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const load = async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    try {
      const res = await fetchLiveNginxProxyStatus(adminToken);
      setStatus(res);
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      if (payload.action === 'add_vhost') {
        const cleanDomain = String(payload.domain || '').trim().toLowerCase();
        const cleanUpstream = String(payload.upstream || '').trim();
        if (!cleanDomain || !cleanUpstream) return;
        const tlsOn = Boolean(payload.tlsEnabled);
        setStatus((prev) => {
          const base = prev || buildPreviewNginxStatus();
          return {
            ...base,
            vhosts: [
              {
                id: `prev-vhost-${Date.now()}`,
                domain: cleanDomain,
                upstream: cleanUpstream,
                tlsEnabled: tlsOn,
                websockets: Boolean(payload.websockets),
                signedByLocalCa: tlsOn,
                crtPath: tlsOn ? `/etc/arctisos/proxy-certs/${cleanDomain}.crt` : null,
                keyPath: tlsOn ? `/etc/arctisos/proxy-certs/${cleanDomain}.key` : null,
                createdAt: new Date().toISOString(),
              },
              ...base.vhosts.filter((v) => v.domain !== cleanDomain),
            ],
          };
        });
        onNotify(`Nginx Vhost „${cleanDomain}“ → ${cleanUpstream} angelegt (Vorschau).`);
        return;
      }
      if (payload.action === 'delete_vhost') {
        const id = String(payload.id || '');
        setStatus((prev) => (prev ? { ...prev, vhosts: prev.vhosts.filter((v) => v.id !== id) } : prev));
        onNotify('Reverse-Proxy-Vhost entfernt (Vorschau).');
        return;
      }
      if (payload.action === 'test_reload') {
        onNotify('nginx -t erfolgreich bestanden und Reverse-Proxy neu geladen (Vorschau).');
        return;
      }
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveNginxProxyAction(adminToken, payload);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleProbeTarget = async (key: string, targetUrl: string, id?: string) => {
    setProbingKey(key);
    if (!isLive) {
      const isHttps = targetUrl.startsWith('https://');
      const mockProbe: NginxVhostProbeResult = {
        targetUrl,
        reachable: true,
        statusCode: 200,
        statusMessage: 'OK',
        latencyMs: 9,
        tlsEnabled: isHttps,
        tlsAuthorized: isHttps ? true : null,
        tlsSubject: isHttps ? domain : null,
        tlsValidTo: isHttps ? '2027-12-21' : null,
        checkedAt: new Date().toISOString(),
        error: null,
      };
      setProbeResults((prev) => ({ ...prev, [key]: mockProbe }));
      onNotify(`Erreichbarkeitstest OK: HTTP 200 in 9 ms (${targetUrl} · Vorschau).`);
      setProbingKey(null);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      setProbingKey(null);
      return;
    }
    try {
      const res = await runLiveNginxProxyAction(adminToken, {
        action: 'probe_vhost',
        id,
        targetUrl,
      });
      if (res.probeResult) {
        setProbeResults((prev) => ({ ...prev, [key]: res.probeResult! }));
      }
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setProbingKey(null);
    }
  };

  const generatedServerBlock = [
    `server {`,
    `    listen ${tlsMode === 'http' ? '80' : '443 ssl http2'};`,
    `    server_name ${domain || 'app.nas.local'};`,
    ...(tlsMode !== 'http'
      ? [
          `    ssl_certificate     /etc/arctisos/proxy-certs/${domain || 'app.nas.local'}.crt;`,
          `    ssl_certificate_key /etc/arctisos/proxy-certs/${domain || 'app.nas.local'}.key;`,
          `    ssl_protocols       TLSv1.2 TLSv1.3;`,
        ]
      : []),
    `    location / {`,
    `        proxy_pass ${upstream || 'http://127.0.0.1:8096'};`,
    `        proxy_set_header Host $host;`,
    `        proxy_set_header X-Forwarded-Proto $scheme;`,
    ...(websockets
      ? [
          `        proxy_http_version 1.1;`,
          `        proxy_set_header Upgrade $http_upgrade;`,
          `        proxy_set_header Connection "upgrade";`,
        ]
      : []),
    `    }`,
    `}`,
  ].join('\n');

  const copyText = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      onNotify(`${label} in die Zwischenablage kopiert.`);
    }
  };

  const vhosts = status?.vhosts || [];

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Nginx Reverse-Proxy-Studio mit Auto-TLS &amp; Erreichbarkeitstest
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            {status?.confPath || '/etc/nginx/conf.d/arctis-v287-vhosts.conf'} ·{' '}
            {status?.localCaReady
              ? 'Auto-TLS bereit (Lokale Root-CA + SAN-Signatur)'
              : 'Self-Signed Fallback (Root-CA unter Sicherheit initialisierbar)'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'guided'
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ansicht 1: Geführter Assistent</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'expert'
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Ansicht 2: Experten-Konfig</span>
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'test_reload' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14]"
          >
            <RotateCw className="w-3.5 h-3.5" />
            nginx -t &amp; Reload
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-4">
          {/* v3.4.0 1-Klick SSO-Portal & Alltags-App Proxy-Vorlagen */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                v3.4.0 1-Klick SSO-Portal &amp; App-Routen-Vorlagen
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {vhosts.length} aktive VHosts · Local-CA {status?.localCaReady ? 'bereit' : 'Fallback'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    label: 'SSO-Portal (Authelia / Authentik)',
                    domain: 'auth.nas.local',
                    upstream: 'http://127.0.0.1:9091',
                  },
                  {
                    label: 'Privates Git-Hub (Forgejo)',
                    domain: 'git.nas.local',
                    upstream: 'http://127.0.0.1:3005',
                  },
                  {
                    label: 'OCR-Archiv & Foto-Tresor',
                    domain: 'docs.nas.local',
                    upstream: 'http://127.0.0.1:8000',
                  },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.domain}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDomain(preset.domain);
                    setUpstream(preset.upstream);
                    setTlsMode('local-ca');
                    setWebsockets(true);
                    void runAction({
                      action: 'add_vhost',
                      domain: preset.domain,
                      upstream: preset.upstream,
                      tlsEnabled: true,
                      websockets: true,
                    });
                  }}
                  className="text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D0D0D] hover:border-sky-500/60 transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {preset.label}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                    https://{preset.domain} → {preset.upstream}
                  </div>
                </button>
              ))}
            </div>
          </div>
          {/* Guided Add Vhost + Auto-TLS + Pre-Check Probe */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction({
                action: 'add_vhost',
                domain,
                upstream,
                tlsEnabled: tlsMode !== 'http',
                websockets,
              });
            }}
            className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-black/60 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-slate-500 mb-1">1. Wunsch-Domain (Hostname)</label>
                <input
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="jellyfin.nas.local"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">2. Lokales Ziel (Upstream)</label>
                <input
                  type="text"
                  value={upstream}
                  onChange={(e) => setUpstream(e.target.value)}
                  placeholder="http://127.0.0.1:8096"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">3. Auto-TLS Modus</label>
                <select
                  value={tlsMode}
                  onChange={(e) => setTlsMode(e.target.value as 'local-ca' | 'acme' | 'http')}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
                >
                  <option value="local-ca">Auto-TLS: Lokale Root-CA (LAN HTTPS)</option>
                  <option value="acme">Auto-TLS: ACME / Let’s Encrypt (Extern)</option>
                  <option value="http">Nur HTTP (Port 80, ohne TLS)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={websockets}
                  onChange={(e) => setWebsockets(e.target.checked)}
                />
                <span>WebSocket-Upgrade aktivieren (erforderlich für Home Assistant, Jellyfin, Portainer)</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={probingKey === 'draft' || !upstream.trim()}
                  onClick={() => void handleProbeTarget('draft', upstream.trim())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-semibold"
                >
                  <Activity className={`w-3.5 h-3.5 ${probingKey === 'draft' ? 'animate-pulse' : ''}`} />
                  <span>Upstream testen</span>
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Vhost + Auto-TLS anlegen</span>
                </button>
              </div>
            </div>

            {probeResults.draft && (
              <div
                className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 font-mono text-[11px] ${
                  probeResults.draft.reachable
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {probeResults.draft.reachable ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  {probeResults.draft.reachable
                    ? `Erreichbar: HTTP ${probeResults.draft.statusCode} · ${probeResults.draft.latencyMs} ms`
                    : `Nicht erreichbar: ${probeResults.draft.error || 'Timeout'} · ${probeResults.draft.latencyMs} ms`}
                </span>
                <span>{probeResults.draft.targetUrl}</span>
              </div>
            )}
          </form>

          {/* Active Vhosts with Live Reachability Test */}
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {!vhosts.length ? (
              <div className="p-4 text-xs text-slate-500">
                Noch keine Nginx Reverse-Proxy-Vhosts über diesen Manager angelegt.
              </div>
            ) : (
              vhosts.map((v) => {
                const probe = probeResults[v.id];
                return (
                  <div key={v.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="font-mono space-y-1">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {v.tlsEnabled ? 'https://' : 'http://'}
                          {v.domain}
                        </span>{' '}
                        <span className="text-slate-500">→ {v.upstream}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        {v.tlsEnabled && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <Lock className="w-3 h-3" />
                            {v.signedByLocalCa ? 'Local-CA Auto-TLS' : 'Self-Signed TLS'}
                          </span>
                        )}
                        {v.websockets && <span>· WebSockets</span>}
                        {probe && (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              probe.reachable ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            ·{' '}
                            {probe.reachable
                              ? `HTTP ${probe.statusCode} (${probe.latencyMs} ms)`
                              : `Fehler: ${probe.error || 'nicht erreichbar'}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={probingKey === v.id}
                        onClick={() => void handleProbeTarget(v.id, v.upstream, v.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-semibold"
                      >
                        <Activity className="w-3.5 h-3.5" />
                        <span>Erreichbarkeitstest</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: 'delete_vhost', id: v.id })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/50 text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Entfernen</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Expert View: Generated Nginx Server Block + Checkable Arch CLI Checklist */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
                <Terminal className="w-4 h-4 text-sky-500" />
                <span>Generierter Nginx Server-Block</span>
              </div>
              <button
                type="button"
                onClick={() => copyText(generatedServerBlock, 'Nginx-Konfiguration')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-white/15"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Kopieren</span>
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto leading-relaxed">
              {generatedServerBlock}
            </pre>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
            <div className="font-semibold text-slate-900 dark:text-white">
              Experten-Checkliste &amp; direkte Nginx-/TLS-Befehle
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {NGINX_EXPERT_CHECKLIST.map((item, idx) => {
                const done = Boolean(checkedItems[item.id]);
                return (
                  <div key={item.id} className="py-2.5 space-y-1.5">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                        className="mt-0.5 rounded"
                      />
                      <div>
                        <div className={`font-semibold ${done ? 'line-through text-slate-400' : ''}`}>
                          {idx + 1}. {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{item.detail}</div>
                      </div>
                    </label>
                    <div className="flex items-center gap-1.5 pl-5">
                      <code className="flex-1 px-2 py-1 rounded bg-slate-100 dark:bg-black border border-slate-200 dark:border-white/10 font-mono text-[11px] truncate">
                        {item.command}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText(item.command, 'Befehl')}
                        className="p-1 rounded border border-slate-200 dark:border-white/15"
                        title="Befehl kopieren"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
