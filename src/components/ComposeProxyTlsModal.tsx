import React, { useEffect, useMemo, useState } from 'react';
import { Globe, Lock, ShieldCheck, Plus, X } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  AutoTlsMode,
  ComposeProxyRoute,
  DEFAULT_COMPOSE_PROXY_ROUTES,
  buildComposeProxyEvidenceReport,
  generateReverseProxyConfig,
  isValidProxyDomain,
} from '../utils/composeProxyTlsEngine';
import {
  fetchLiveComposeProxyStatus,
  runLiveComposeProxyAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface ComposeProxyTlsModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const ComposeProxyTlsModal: React.FC<ComposeProxyTlsModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [proxyEngine, setProxyEngine] = useState<'caddy' | 'nginx'>('caddy');
  const [routes, setRoutes] = useState<ComposeProxyRoute[]>(DEFAULT_COMPOSE_PROXY_ROUTES);
  const [stackName, setStackName] = useState('vaultwarden');
  const [domain, setDomain] = useState('vault.nas.home.arpa');
  const [upstreamHost, setUpstreamHost] = useState('127.0.0.1');
  const [upstreamPort, setUpstreamPort] = useState(8088);
  const [tlsMode, setTlsMode] = useState<AutoTlsMode>('acme-letsencrypt');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveComposeProxyStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        setProxyEngine(res.proxyEngine);
        if (Array.isArray(res.routes) && res.routes.length > 0) setRoutes(res.routes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const generatedConfig = useMemo(
    () => generateReverseProxyConfig(proxyEngine, routes),
    [proxyEngine, routes]
  );

  if (!open) return null;

  const handleAddRoute = async () => {
    if (!isValidProxyDomain(domain)) {
      setFeedback('Bitte eine gültige Ziel-Domain angeben (z. B. app.nas.home.arpa).');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveComposeProxyAction(adminToken, {
          action: 'upsert_proxy_route',
          stackName,
          domain,
          upstreamHost,
          upstreamPort,
          tlsMode,
          proxyEngine,
        });
        if (Array.isArray(res.routes)) setRoutes(res.routes as ComposeProxyRoute[]);
        const msg = String(res.message || `Route https://${domain} gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const next: ComposeProxyRoute = {
          id: `rt-${Date.now().toString(36)}`,
          stackName: stackName.trim() || 'custom-stack',
          domain: domain.trim().toLowerCase(),
          upstreamHost: upstreamHost.trim() || '127.0.0.1',
          upstreamPort,
          tlsMode,
          hstsEnabled: true,
          websocketEnabled: true,
          status: 'active',
        };
        setRoutes((prev) => [next, ...prev.filter((r) => r.domain !== next.domain)]);
        const msg = `Auto-TLS-Route https://${next.domain} -> ${next.upstreamHost}:${next.upstreamPort} hinzugefügt.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Route konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildComposeProxyEvidenceReport(nasState.hostname, proxyEngine, routes);
    appendEvidenceRecord({
      kind: 'compose-proxy-tls',
      title: `Docker-Compose & Reverse-Proxy Auto-TLS (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${proxyEngine.toUpperCase()} · ${routes.length} HTTPS-Routen mit Auto-TLS`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveComposeProxyAction(adminToken, { action: 'proxy_report' }).catch(() => {});
    }
    const msg = `Proxy- & Auto-TLS-Nachweis archiviert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Docker-Compose- und Reverse-Proxy-Studio mit Auto-TLS"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Docker-Compose- &amp; Reverse-Proxy-Studio mit Auto-TLS
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · Caddy / Nginx Auto-HTTPS, HSTS &amp; isolierte LAN-Upstreams
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111114] border border-slate-200/80 dark:border-white/[0.06]">
              {(['caddy', 'nginx'] as const).map((eng) => (
                <button
                  key={eng}
                  type="button"
                  onClick={() => setProxyEngine(eng)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    proxyEngine === eng
                      ? 'bg-white dark:bg-white text-slate-900 dark:text-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {eng === 'caddy' ? 'Caddy Auto-TLS' : 'Nginx + ACME'}
                </button>
              ))}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Aktive HTTPS-Routen: {routes.length} · Upstream-Zielschutz aktiv
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-[#0B0B0E] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Compose-Stack</th>
                  <th className="px-4 py-2.5 font-medium">HTTPS-Domain</th>
                  <th className="px-4 py-2.5 font-medium">Lokaler Upstream</th>
                  <th className="px-4 py-2.5 font-medium">Auto-TLS</th>
                  <th className="px-4 py-2.5 font-medium text-right">Schutz</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {routes.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-medium">{r.stackName}</td>
                    <td className="px-4 py-3 font-mono text-sky-700 dark:text-sky-400">https://{r.domain}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{r.upstreamHost}:{r.upstreamPort}</td>
                    <td className="px-4 py-3 font-mono">{r.tlsMode}</td>
                    <td className="px-4 py-3 text-right text-slate-500 dark:text-slate-400">
                      {r.hstsEnabled ? 'HSTS' : 'Standard'} · {r.websocketEnabled ? 'WS' : 'HTTP'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Globe className="w-4 h-4 text-sky-500" />
                Neue Compose-App freischalten
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Compose-Stack</span>
                  <input
                    type="text"
                    value={stackName}
                    onChange={(e) => setStackName(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">HTTPS-Domain</span>
                  <input
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Upstream-Host (LAN / Container)</span>
                  <input
                    type="text"
                    value={upstreamHost}
                    onChange={(e) => setUpstreamHost(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Port</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={upstreamPort}
                    onChange={(e) => setUpstreamPort(Math.max(1, Math.min(65535, Number(e.target.value) || 8080)))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
                <label className="block col-span-2">
                  <span className="text-slate-600 dark:text-slate-400">Zertifikats-Modus</span>
                  <select
                    value={tlsMode}
                    onChange={(e) => setTlsMode(e.target.value as AutoTlsMode)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="acme-letsencrypt">Let’s Encrypt ACME Auto-TLS</option>
                    <option value="internal-ca">Interne ArctisOS Root-CA (Heimnetz)</option>
                    <option value="dns-01-wildcard">DNS-01 Wildcard-Zertifikat</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleAddRoute}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {busy ? 'Speichere Route…' : 'Reverse-Proxy-Route speichern'}
              </button>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Lock className="w-4 h-4 text-sky-500" />
                Erzeugte {proxyEngine === 'caddy' ? 'Caddyfile' : 'Nginx'}-Konfiguration
              </div>
              <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-60 whitespace-pre-wrap leading-relaxed">
                {generatedConfig}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
