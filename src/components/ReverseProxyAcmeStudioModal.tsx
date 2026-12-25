import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileCheck2,
  Globe,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveProxyAcmeStatus,
  runLiveEvidenceVaultAction,
  runLiveProxyAcmeAction,
} from '../utils/liveHostClient';
import {
  buildProxyAcmeReport,
  buildSeedProxyRoutes,
  renderProxyEngineConfig,
  validateProxyRoutes,
  type ProxyAccessScope,
  type ProxyAcmeRoute,
  type ProxyEngineKind,
  type ProxyTlsMode,
} from '../utils/reverseProxyAcmeEngine';

interface ReverseProxyAcmeStudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const ReverseProxyAcmeStudioModal: React.FC<ReverseProxyAcmeStudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [engine, setEngine] = useState<ProxyEngineKind>('caddy');
  const [routes, setRoutes] = useState<ProxyAcmeRoute[]>(() => buildSeedProxyRoutes(nasState));
  const [domainInput, setDomainInput] = useState('app.lan.arctis.local');
  const [upstreamInput, setUpstreamInput] = useState('127.0.0.1:8081');
  const [tlsMode, setTlsMode] = useState<ProxyTlsMode>('acme-dns01');
  const [scope, setScope] = useState<ProxyAccessScope>('lan');
  const [rateLimitRpm, setRateLimitRpm] = useState(240);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const validation = useMemo(() => validateProxyRoutes(routes), [routes]);
  const generatedConfig = useMemo(() => renderProxyEngineConfig(engine, routes), [engine, routes]);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    fetchLiveProxyAcmeStatus(adminToken)
      .then((res) => {
        if (res.ok) {
          setEngine(res.engine);
          setLiveStatus(
            `Live-Host ${res.hostname}: ${res.routes.length} gespeicherte Routen · Caddy=${res.caddyDetected ? 'OK' : 'N/A'} · Nginx=${res.nginxDetected ? 'OK' : 'N/A'}`
          );
        }
      })
      .catch(() => setLiveStatus(null));
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleAddRoute = async () => {
    const cleanDomain = domainInput.trim().toLowerCase();
    const cleanUpstream = upstreamInput.trim();
    if (!cleanDomain || !cleanUpstream) return;
    const nextRoute: ProxyAcmeRoute = {
      id: `prx-${Date.now().toString(36)}`,
      domain: cleanDomain,
      upstream: cleanUpstream,
      tlsMode,
      scope,
      rateLimitRpm,
      hstsEnabled: true,
      websocket: true,
      certDaysLeft: 90,
      status: 'active',
    };
    const candidate = [nextRoute, ...routes.filter((r) => r.domain !== cleanDomain)];
    const check = validateProxyRoutes(candidate);
    if (!check.valid) {
      onNotify?.(check.errors[0]);
      return;
    }
    setRoutes(candidate);
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        await runLiveProxyAcmeAction(adminToken, {
          action: 'save_route',
          engine,
          domain: cleanDomain,
          upstream: cleanUpstream,
          tlsMode,
          scope,
          rateLimitRpm,
        });
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Live-Speicherung fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    }
    onNotify?.(`Reverse-Proxy-Route ${cleanDomain} hinzugefügt.`);
  };

  const handleRenewCert = async (domain: string) => {
    setRoutes((prev) =>
      prev.map((r) => (r.domain === domain ? { ...r, certDaysLeft: 90, status: 'active' } : r))
    );
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        await runLiveProxyAcmeAction(adminToken, { action: 'renew_cert', domain });
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'ACME-Erneuerung fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    }
    onNotify?.(`ACME-Zertifikat für ${domain} auf 90 Tage erneuert.`);
  };

  const handleArchiveReport = async () => {
    const report = buildProxyAcmeReport(nasState.hostname || 'arctis-nas', engine, routes);
    appendEvidenceRecord({
      kind: 'proxy-acme',
      title: `Reverse-Proxy & ACME-TLS Audit (${engine.toUpperCase()})`,
      hostname: nasState.hostname || 'arctis-nas',
      actor: 'admin',
      filename: report.filename,
      summary: `${routes.length} Routen · Engine ${engine.toUpperCase()} · Validierung ${validation.valid ? 'OK' : 'FEHLER'}`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveEvidenceVaultAction(adminToken, {
        action: 'record',
        kind: 'proxy-acme',
        title: `Reverse-Proxy & ACME-TLS Audit (${engine.toUpperCase()})`,
        filename: report.filename,
        summary: `${routes.length} Routen geprüft`,
        contentText: report.text,
        sha256: report.sha256,
      }).catch(() => {});
    }
    onNotify?.(`SHA-256 Nachweis (${report.sha256.slice(0, 12)}…) im Tresor archiviert.`);
  };

  const copyConfig = () => {
    navigator.clipboard?.writeText(generatedConfig).catch(() => {});
    onNotify?.(`${engine.toUpperCase()}-Konfiguration in die Zwischenablage kopiert.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09090b] text-neutral-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06]">
              <Globe className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Reverse-Proxy- & ACME-TLS-Studio</h2>
              <p className="text-xs text-neutral-400">
                LAN/WAN-Routen, DNS-01/HTTP-01 Wildcard-Zertifikate, mTLS & Port-3000-Schutz
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {liveStatus && (
              <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-neutral-300">
                {liveStatus}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(['caddy', 'traefik', 'nginx'] as ProxyEngineKind[]).map((eng) => (
                  <button
                    key={eng}
                    type="button"
                    onClick={() => setEngine(eng)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium uppercase ${
                      engine === eng
                        ? 'border-white bg-white text-black'
                        : 'border-white/15 bg-white/[0.04] text-neutral-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {eng}
                  </button>
                ))}
              </div>
              <span className="text-xs font-mono text-neutral-400">{routes.length} aktive Routen</span>
            </div>

            {/* Add route form */}
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 sm:grid-cols-2">
              <input
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="service.lan.arctis.local"
                className="rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
              <input
                value={upstreamInput}
                onChange={(e) => setUpstreamInput(e.target.value)}
                placeholder="127.0.0.1:8081"
                className="rounded-lg border border-white/15 bg-black/60 px-3 py-2 font-mono text-xs text-white"
              />
              <select
                value={tlsMode}
                onChange={(e) => setTlsMode(e.target.value as ProxyTlsMode)}
                className="rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              >
                <option value="acme-dns01">ACME DNS-01 (Wildcard)</option>
                <option value="acme-http01">ACME HTTP-01</option>
                <option value="lan-ca">Interne LAN-CA</option>
              </select>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as ProxyAccessScope)}
                className="rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              >
                <option value="lan">Nur LAN (Private Ranges)</option>
                <option value="wan-mtls">WAN + mTLS Client-Zertifikat</option>
                <option value="wan-rate-limited">WAN + Rate-Limit</option>
              </select>
              <div className="flex items-center gap-2 sm:col-span-2">
                <label className="text-xs text-neutral-400">Rate-Limit (req/min):</label>
                <input
                  type="number"
                  min={10}
                  max={6000}
                  value={rateLimitRpm}
                  onChange={(e) => setRateLimitRpm(Number(e.target.value) || 180)}
                  className="w-24 rounded-lg border border-white/15 bg-black/60 px-2 py-1 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAddRoute}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Route sichern
                </button>
              </div>
            </div>

            {validation.warnings.length > 0 && (
              <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {validation.warnings.map((w, i) => (
                  <p key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {w}
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {routes.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                >
                  <div>
                    <p className="font-mono text-xs font-semibold text-white">{r.domain}</p>
                    <p className="font-mono text-[11px] text-neutral-400">
                      → {r.upstream} · {r.tlsMode} · {r.scope} · {r.rateLimitRpm} req/m
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                        r.certDaysLeft <= 21
                          ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                          : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" /> {r.certDaysLeft}d
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRenewCert(r.domain)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[11px] text-neutral-200 hover:bg-white/10"
                    >
                      <RefreshCw className="h-3 w-3" /> Renew
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <ShieldCheck className="h-4 w-4" /> Generierte {engine.toUpperCase()}-Konfiguration
              </span>
              <button
                type="button"
                onClick={copyConfig}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-neutral-200 hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" /> Kopieren
              </button>
            </div>
            <pre className="flex-1 overflow-auto rounded-xl border border-white/10 bg-black/80 p-3 font-mono text-[11px] leading-relaxed text-neutral-300">
              {generatedConfig}
            </pre>
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.15]"
            >
              <FileCheck2 className="h-4 w-4" /> SHA-256 Nachweis im Tresor sichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
