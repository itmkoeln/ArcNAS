import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Copy,
  FileCheck2,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveObservabilityStackStatus,
  runLiveEvidenceVaultAction,
  runLiveObservabilityStackAction,
} from '../utils/liveHostClient';
import {
  buildObservabilityEvidenceReport,
  DEFAULT_OBSERVABILITY_CONFIG,
  generatePrometheusAndOtelYaml,
  type ObservabilityConfigDraft,
  type ObservabilityScrapeTarget,
} from '../utils/observabilityStackEngine';

interface ObservabilityStackModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const ObservabilityStackModal: React.FC<ObservabilityStackModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [config, setConfig] = useState<ObservabilityConfigDraft>(DEFAULT_OBSERVABILITY_CONFIG);
  const [newJobName, setNewJobName] = useState('arctis-cadvisor');
  const [newEndpoint, setNewEndpoint] = useState('127.0.0.1:8080');
  const [newExporter, setNewExporter] = useState<ObservabilityScrapeTarget['exporter']>('cadvisor');
  const [alertDrills, setAlertDrills] = useState<
    Array<{ id: string; alertName: string; receiver: string; severity: string; otelSpanId: string; triggeredAtIso: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const yamlBundle = useMemo(() => generatePrometheusAndOtelYaml(config), [config]);
  const evidence = useMemo(
    () => buildObservabilityEvidenceReport(nasState.hostname, config),
    [nasState.hostname, config]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveObservabilityStackStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setConfig((prev) => ({
          ...prev,
          scrapeIntervalSec: res.scrapeIntervalSec || prev.scrapeIntervalSec,
          retentionDays: res.retentionDays || prev.retentionDays,
          targets:
            Array.isArray(res.targets) && res.targets.length > 0
              ? res.targets.map((t) => ({
                  id: t.id,
                  jobName: t.jobName,
                  endpoint: t.endpoint,
                  exporter: (['node_exporter', 'zfs_exporter', 'smartctl_exporter', 'cadvisor', 'otel_collector'].includes(
                    t.exporter
                  )
                    ? t.exporter
                    : 'node_exporter') as ObservabilityScrapeTarget['exporter'],
                  tlsVerify: t.tlsVerify,
                }))
              : prev.targets,
        }));
        setAlertDrills(Array.isArray(res.alertDrills) ? res.alertDrills : []);
      })
      .catch(() => {
        // Keep defaults
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleAddTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    const job = newJobName.trim();
    const ep = newEndpoint.trim();
    if (!/^[a-zA-Z0-9._-]{2,48}$/.test(job) || !/^[a-zA-Z0-9._-]+:\d{2,5}$/.test(ep) || ep.startsWith('169.254.169.254:')) {
      setErrorMsg('Gültiger Job-Name und host:port Endpunkt erforderlich (Metadata-IPs blockiert).');
      return;
    }
    const target: ObservabilityScrapeTarget = {
      id: `obs-${Date.now().toString(36)}`,
      jobName: job,
      endpoint: ep,
      exporter: newExporter,
      tlsVerify: true,
    };
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveObservabilityStackAction(adminToken, {
          action: 'save_scrape_target',
          ...target,
        });
        setConfig((prev) => ({
          ...prev,
          targets: [target, ...prev.targets.filter((t) => t.jobName !== target.jobName)],
        }));
        const msg = String(res.message || `Prometheus-Target „${job}“ gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Scrape-Target konnte nicht gespeichert werden.');
      } finally {
        setBusy(false);
      }
    } else {
      setConfig((prev) => ({
        ...prev,
        targets: [target, ...prev.targets.filter((t) => t.jobName !== target.jobName)],
      }));
      const msg = `Prometheus-Target „${job}“ (${ep}) registriert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleAlertDrill = async () => {
    setErrorMsg(null);
    setFeedback(null);
    if (config.webhookUrl.trim()) {
      try {
        const u = new URL(config.webhookUrl.trim());
        if (u.protocol !== 'https:' || u.hostname === '169.254.169.254') {
          setErrorMsg('Nur HTTPS-Alertmanager-Webhooks ohne Link-Local-Metadata-Adressen zulässig.');
          return;
        }
      } catch {
        setErrorMsg('Ungültige Alertmanager-Webhook-URL.');
        return;
      }
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveObservabilityStackAction(adminToken, {
          action: 'trigger_alert_drill',
          alertName: 'ArctisZfsPoolDegradedDrill',
          receiver: config.alertmanagerReceiver,
          webhookUrl: config.webhookUrl,
          severity: 'warning',
        });
        const refreshed = await fetchLiveObservabilityStackStatus(adminToken);
        setAlertDrills(refreshed.alertDrills || []);
        const msg = String(res.message || 'Alertmanager-Testalarm ausgelöst.');
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Alert-Drill fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const drill = {
        id: `alrt-${Date.now().toString(36)}`,
        alertName: 'ArctisZfsPoolDegradedDrill',
        receiver: config.alertmanagerReceiver,
        severity: 'warning',
        otelSpanId: evidence.sha256.slice(0, 16),
        triggeredAtIso: new Date().toISOString(),
      };
      setAlertDrills((prev) => [drill, ...prev].slice(0, 10));
      const msg = `Alertmanager-Testalarm an ${drill.receiver} (OTel Span ${drill.otelSpanId}) ausgelöst.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `observability-stack-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'observability-stack',
      title: `Prometheus, Alertmanager & OTel Nachweis (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${config.targets.length} Targets · ${config.scrapeIntervalSec}s Scrape · OTel :${config.otelOtlpGrpcPort}`,
      contentText: evidence.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'observability-stack',
          title: `Prometheus, Alertmanager & OTel Nachweis (${nasState.hostname})`,
          hostname: nasState.hostname,
          filename,
          summary: `${config.targets.length} Scrape-Targets`,
          contentText: evidence.text,
          sha256: evidence.sha256,
        });
      } catch {
        // Local archive already saved
      }
    }
    const msg = `Observability-Nachweis (${evidence.sha256.slice(0, 12)}…) archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const handleCopyYaml = async () => {
    try {
      await navigator.clipboard.writeText(yamlBundle);
      setFeedback('prometheus.yml & otel-collector.yaml kopiert.');
    } catch {
      setFeedback('YAML-Konfiguration bereit zur Übernahme.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Prometheus, Alertmanager und OpenTelemetry Observability-Studio"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0A0A0A] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">
              Prometheus, Alertmanager &amp; OpenTelemetry Observability-Studio
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>Exporter-Targets, TSDB-Retention, OTLP-Collector &amp; HTTPS-Alert-Drills</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleArchiveVault()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1C1C1C] whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-white/[0.1] p-2 text-slate-400 hover:bg-[#161616] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div className="grid grid-cols-1 gap-3 border-b border-white/[0.08] pb-4 md:grid-cols-12">
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] text-slate-400">Scrape (Sek.)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={config.scrapeIntervalSec}
                onChange={(e) => setConfig({ ...config, scrapeIntervalSec: Number(e.target.value) })}
                className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs tabular-nums text-white"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] text-slate-400">Retention (Tage)</label>
              <input
                type="number"
                min={7}
                max={365}
                value={config.retentionDays}
                onChange={(e) => setConfig({ ...config, retentionDays: Number(e.target.value) })}
                className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs tabular-nums text-white"
              />
            </div>
            <div className="md:col-span-5">
              <label className="mb-1 block text-[11px] text-slate-400">Alertmanager HTTPS Webhook</label>
              <input
                type="url"
                value={config.webhookUrl}
                onChange={(e) => setConfig({ ...config, webhookUrl: e.target.value })}
                className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <div className="flex items-end md:col-span-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAlertDrill()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0078D4] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0067C0] disabled:opacity-50 whitespace-nowrap"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
                Alert-Test auslösen
              </button>
            </div>
          </div>

          <form onSubmit={handleAddTarget} className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <input
              type="text"
              value={newJobName}
              onChange={(e) => setNewJobName(e.target.value)}
              placeholder="job_name"
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-3"
            />
            <input
              type="text"
              value={newEndpoint}
              onChange={(e) => setNewEndpoint(e.target.value)}
              placeholder="127.0.0.1:9100"
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-3"
            />
            <select
              value={newExporter}
              onChange={(e) => setNewExporter(e.target.value as ObservabilityScrapeTarget['exporter'])}
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-3"
            >
              <option value="node_exporter">node_exporter</option>
              <option value="zfs_exporter">zfs_exporter</option>
              <option value="smartctl_exporter">smartctl_exporter</option>
              <option value="cadvisor">cadvisor</option>
              <option value="otel_collector">otel_collector</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#141414] px-3 py-2 text-xs font-medium text-white hover:bg-[#1E1E1E] md:col-span-3"
            >
              <Plus className="h-3.5 w-3.5" />
              Target hinzufügen
            </button>
          </form>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#111111] text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Job-Name</th>
                  <th className="px-3 py-2.5 font-medium">Endpunkt</th>
                  <th className="px-3 py-2.5 font-medium">Exporter</th>
                  <th className="px-3 py-2.5 text-right font-medium">TLS / Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {config.targets.map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-2.5 font-mono text-white">{t.jobName}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">{t.endpoint}</td>
                    <td className="px-3 py-2.5 font-mono text-sky-400">{t.exporter}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-400">
                      {t.tlsVerify ? 'TLS verifiziert' : 'Lokal Loopback'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Activity className="h-3.5 w-3.5 text-sky-400" />
                  prometheus.yml &amp; otel-collector.yaml
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyYaml()}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Kopieren
                </button>
              </div>
              <pre className="max-h-48 overflow-auto rounded-lg border border-white/[0.08] bg-black p-3 font-mono text-xs text-slate-200">
                {yamlBundle}
              </pre>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-300">Alertmanager-Drills &amp; OpenTelemetry Spans</span>
              {alertDrills.length === 0 ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#050505] p-4 text-xs text-slate-400">
                  Noch kein Testalarm ausgelöst. Nutze „Alert-Test auslösen“, um die Webhook-Kette und OTel-Span-ID zu verifizieren.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#050505] text-xs">
                  {alertDrills.slice(0, 5).map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <span className="truncate font-mono text-slate-200">
                        {d.alertName} → {d.receiver}
                      </span>
                      <span className="font-mono tabular-nums text-emerald-400">
                        Span {d.otelSpanId}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
