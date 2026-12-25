import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Cpu,
  FileCheck2,
  Layers,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveSelfHostedCatalogStatus,
  runLiveEvidenceVaultAction,
  runLiveSelfHostedCatalogAction,
} from '../utils/liveHostClient';
import {
  buildSelfHostedBundle,
  GPU_PROFILE_META,
  SELFHOSTED_APP_CATALOG,
  type GpuAccelerationProfile,
  type SelfHostedAppBlueprint,
} from '../utils/selfHostedCatalogEngine';

interface SelfHostedCatalogModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const SelfHostedCatalogModal: React.FC<SelfHostedCatalogModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const defaultPool = nasState.pools[0]?.name || 'tank';
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Alle' | SelfHostedAppBlueprint['category']>('Alle');
  const [selectedAppId, setSelectedAppId] = useState<SelfHostedAppBlueprint['id']>('jellyfin');
  const [gpuProfile, setGpuProfile] = useState<GpuAccelerationProfile>('intel-quicksync');
  const [poolName, setPoolName] = useState(defaultPool);
  const [domain, setDomain] = useState(`media.${nasState.hostname}.lan`);
  const [wanEnabled, setWanEnabled] = useState(false);
  const [activeTab, setActiveTab] = useState<'compose' | 'zfs' | 'caddy'>('compose');
  const [busy, setBusy] = useState(false);
  const [liveStatus, setLiveStatus] = useState<{
    driDetected: boolean;
    nvidiaDetected: boolean;
    dockerDetected: boolean;
    deployments: Array<{ id: string; appId: string; dataset: string; domain: string; gpuProfile: string; deployedAtIso: string }>;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedApp = useMemo(
    () => SELFHOSTED_APP_CATALOG.find((a) => a.id === selectedAppId) || SELFHOSTED_APP_CATALOG[0],
    [selectedAppId]
  );

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SELFHOSTED_APP_CATALOG.filter((app) => {
      if (categoryFilter !== 'Alle' && app.category !== categoryFilter) return false;
      if (!q) return true;
      return `${app.name} ${app.tagline} ${app.gpuWorkloadNote} ${app.id}`.toLowerCase().includes(q);
    });
  }, [searchQuery, categoryFilter]);

  const bundle = useMemo(
    () => buildSelfHostedBundle(selectedApp, poolName, domain, gpuProfile, wanEnabled),
    [selectedApp, poolName, domain, gpuProfile, wanEnabled]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveSelfHostedCatalogStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setLiveStatus({
          driDetected: res.driDetected,
          nvidiaDetected: res.nvidiaDetected,
          dockerDetected: res.dockerDetected,
          deployments: res.deployments || [],
        });
        setGpuProfile(res.gpuProfile);
      })
      .catch(() => {
        if (!cancelled) setLiveStatus(null);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleSelectApp = (app: SelfHostedAppBlueprint) => {
    setSelectedAppId(app.id);
    setDomain(`${app.defaultSubdomain}.${nasState.hostname}.lan`);
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(`${label} in die Zwischenablage kopiert.`);
    } catch {
      setFeedback(`${label} bereit zur manuellen Übernahme.`);
    }
  };

  const handleDeployBlueprint = async () => {
    setErrorMsg(null);
    setFeedback(null);
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveSelfHostedCatalogAction(adminToken, {
          action: 'deploy_blueprint',
          appId: selectedApp.id,
          pool: poolName,
          domain,
          gpuProfile,
          wanEnabled,
        });
        const msg = String(res.message || `Blueprint ${selectedApp.name} gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
        const refreshed = await fetchLiveSelfHostedCatalogStatus(adminToken);
        setLiveStatus({
          driDetected: refreshed.driDetected,
          nvidiaDetected: refreshed.nvidiaDetected,
          dockerDetected: refreshed.dockerDetected,
          deployments: refreshed.deployments || [],
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Bereitstellung fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const msg = `Blueprint „${selectedApp.name}“ (${poolName}/apps/${selectedApp.id} · ${GPU_PROFILE_META[gpuProfile].label}) im Demo-Modus validiert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `selfhosted-${selectedApp.id}-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'selfhosted-catalog',
      title: `Self-Hosted Blueprint: ${selectedApp.name} (${GPU_PROFILE_META[gpuProfile].label})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${poolName}/apps/${selectedApp.id} · ${domain} · ${wanEnabled ? 'WAN' : 'LAN'}`,
      contentText: bundle.fullText,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'selfhosted-catalog',
          title: `Self-Hosted Blueprint: ${selectedApp.name}`,
          hostname: nasState.hostname,
          filename,
          summary: `${poolName}/apps/${selectedApp.id} · ${domain}`,
          contentText: bundle.fullText,
          sha256: bundle.sha256,
        });
      } catch {
        // Local archive already succeeded
      }
    }
    const msg = `SHA-256 Nachweis (${bundle.sha256.slice(0, 12)}…) im Tresor archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const previewCode =
    activeTab === 'zfs' ? bundle.zfsCommands : activeTab === 'caddy' ? bundle.caddyRoute : bundle.composeYaml;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Self-Hosted App-Katalog & GPU-Media-Acceleration"
    >
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-50">
              Self-Hosted App-Katalog &amp; GPU-Media-Acceleration
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>One-Click ZFS-Datasets, Hardware-Transcoding &amp; Reverse-Proxy</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">
                DRI: {liveStatus ? (liveStatus.driDetected ? 'Aktiv' : 'Simuliert') : 'Bereit'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveVault}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-slate-800 p-2 text-slate-400 transition-colors hover:bg-slate-900 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 divide-y divide-slate-800 overflow-y-auto lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left: Curated App Catalog */}
          <div className="flex flex-col gap-4 p-5 lg:col-span-5">
            <div className="flex flex-col gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="App oder GPU-Funktion suchen…"
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1 rounded-lg bg-slate-900 p-1">
                {(['Alle', 'Medien & KI', 'Fotos & Cloud', 'Dokumente & Tresor'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      categoryFilter === cat
                        ? 'bg-slate-800 text-slate-50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {filteredApps.length === 0 ? (
              <div className="rounded-lg border border-slate-800 p-5 text-center text-xs text-slate-400">
                Keine passende App im Katalog gefunden. Filter zurücksetzen, um alle sechs Dienste anzuzeigen.
              </div>
            ) : (
              <div className="divide-y divide-slate-800 border-y border-slate-800">
                {filteredApps.map((app) => {
                  const active = app.id === selectedApp.id;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => handleSelectApp(app)}
                      className={`flex w-full flex-col gap-1 px-3 py-3 text-left transition-colors ${
                        active ? 'bg-slate-900' : 'hover:bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-100">{app.name}</span>
                        <span className="font-mono text-xs tabular-nums text-slate-400">
                          :{app.internalPort} · {app.zfsRecordsize}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{app.tagline}</p>
                      <div className="text-xs text-slate-500">
                        <span>{app.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{app.supportsGpu ? 'GPU-Beschleunigung unterstützt' : 'CPU-optimiert'}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">ab {app.minRamGb} GB RAM</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {liveStatus && liveStatus.deployments.length > 0 && (
              <div className="pt-1">
                <h3 className="text-xs font-medium text-slate-400">Vorgemerkte Host-Blueprints</h3>
                <div className="mt-2 divide-y divide-slate-800 border-t border-slate-800 text-xs">
                  {liveStatus.deployments.slice(0, 4).map((dep) => (
                    <div key={dep.id} className="flex items-center justify-between py-2">
                      <span className="font-medium text-slate-200">{dep.appId}</span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {dep.dataset} · {dep.domain}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: GPU, ZFS & Proxy Configurator */}
          <div className="flex flex-col gap-4 p-5 lg:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400">Ziel-ZFS-Pool</label>
                <input
                  type="text"
                  value={poolName}
                  onChange={(e) => setPoolName(e.target.value)}
                  className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1 sm:col-span-2">
                <label className="text-xs text-slate-400">Reverse-Proxy Domain</label>
                <input
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Cpu className="h-3.5 w-3.5 text-sky-400" />
                  GPU-Media-Acceleration Profil
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  +{GPU_PROFILE_META[gpuProfile].estimatedWatts} W geschätzte Transcode-Last
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(Object.keys(GPU_PROFILE_META) as GpuAccelerationProfile[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setGpuProfile(key)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      gpuProfile === key
                        ? 'border-sky-500 bg-sky-950/40 text-sky-100'
                        : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-medium truncate">{GPU_PROFILE_META[key].label}</div>
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-400">{selectedApp.gpuWorkloadNote}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-800 py-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={wanEnabled}
                  onChange={(e) => setWanEnabled(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-sky-500"
                />
                ACME-TLS &amp; Rate-Limited WAN-Route erzeugen (statt nur LAN-CA)
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeployBlueprint}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Blueprint auf Host vormerken
              </button>
            </div>

            {feedback && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{feedback}</span>
              </div>
            )}
            {errorMsg && (
              <div className="rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-1 flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1">
                  {[
                    { id: 'compose', label: 'Docker Compose + GPU' },
                    { id: 'zfs', label: 'ZFS-Datasets' },
                    { id: 'caddy', label: 'Reverse-Proxy (Caddy)' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as 'compose' | 'zfs' | 'caddy')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        activeTab === tab.id
                          ? 'bg-slate-800 text-slate-50'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(previewCode, 'Konfiguration')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Kopieren
                </button>
              </div>
              <pre className="flex-1 overflow-x-auto rounded-lg border border-slate-800 bg-black/60 p-4 font-mono text-xs leading-relaxed text-slate-200">
                {previewCode}
              </pre>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5" />
                  Datasets: {selectedApp.datasets.map((d) => `${poolName}/apps/${selectedApp.id}/${d}`).join(' · ')}
                </span>
                <span className="font-mono tabular-nums">SHA-256: {bundle.sha256.slice(0, 16)}…</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
