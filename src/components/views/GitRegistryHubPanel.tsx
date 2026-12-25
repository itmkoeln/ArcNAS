import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Copy,
  GitBranch,
  Play,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react';
import { GitRegistryConfig, GitRegistryStatus } from '../../types/nas';
import {
  fetchLiveGitRegistryStatus,
  LiveConnectionMode,
  runLiveGitRegistryAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface GitRegistryHubPanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_CONFIG: GitRegistryConfig = {
  forgejoEnabled: true,
  forgejoPort: 3005,
  forgejoSshPort: 2222,
  forgejoDataDir: '/srv/git-hub/forgejo',
  registryEnabled: true,
  registryPort: 5000,
  registryDataDir: '/srv/git-hub/registry',
  pullThroughCacheEnabled: true,
  pullThroughUpstream: 'https://registry-1.docker.io',
  gcSchedule: 'weekly',
};

export const GitRegistryHubPanel: React.FC<GitRegistryHubPanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<GitRegistryStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 3-Step DSM/QNAP Git & Registry Hub Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [form, setForm] = useState<GitRegistryConfig>(DEFAULT_CONFIG);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveGitRegistryStatus(token);
      setStatus(data);
      setForm(data.config);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Git- & Registry-Hub konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [connectionMode, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>, fallbackMsg: string) => {
    if (connectionMode !== 'live-host') {
      onNotify(`${fallbackMsg} (Vorschau-Modus)`);
      return true;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveGitRegistryAction(token, payload);
      if (res.status) {
        setStatus(res.status);
        setForm(res.status.config);
      } else {
        await loadStatus();
      }
      onNotify(res.message || fallbackMsg);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Git-/Registry-Aktion fehlgeschlagen.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const activeConfig = status?.config || form;
  const composePreview =
    status?.composePreview ||
    `# Vorschau ArctisOS Git- & Registry-Hub\nservices:\n  forgejo:\n    image: codeberg.org/forgejo/forgejo:9\n    ports:\n      - "${activeConfig.forgejoPort}:3000"\n      - "${activeConfig.forgejoSshPort}:22"\n  registry:\n    image: registry:2\n    ports:\n      - "${activeConfig.registryPort}:5000"`;

  const handleSaveWizard = async () => {
    const ok = await runAction(
      { action: 'save-config', config: form },
      'Git- & Registry-Konfiguration gespeichert.'
    );
    if (ok) {
      setShowWizard(false);
      setWizStep(0);
    }
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Reverse-Proxy, SSO-Portal & Privates Git-Hub"
        subtitle="Forgejo-Git-Server, lokale OCI-Container-Registry mit Pull-Through-Cache & LAN-HTTPS-Anbindung im Dual-View-Studio."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-git-registry-audit-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — Privates Git- & Registry-Hub Audit',
            `Forgejo HTTP/SSH: :${activeConfig.forgejoPort} / :${activeConfig.forgejoSshPort} (${activeConfig.forgejoEnabled ? 'aktiv' : 'inaktiv'})`,
            `OCI Registry Port: :${activeConfig.registryPort} (${activeConfig.registryEnabled ? 'aktiv' : 'inaktiv'})`,
            `Pull-Through-Cache: ${activeConfig.pullThroughCacheEnabled ? activeConfig.pullThroughUpstream : 'deaktiviert'}`,
            `GC-Zeitplan: ${activeConfig.gcSchedule}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Forgejo Git-Server',
            value: activeConfig.forgejoEnabled ? `:${activeConfig.forgejoPort}` : 'Inaktiv',
            sublabel: `SSH :${activeConfig.forgejoSshPort}`,
            tone: activeConfig.forgejoEnabled ? 'ok' : 'warn',
          },
          {
            label: 'Container-Registry',
            value: activeConfig.registryEnabled ? `:${activeConfig.registryPort}` : 'Inaktiv',
            sublabel: 'OCI v2 / Docker',
            tone: activeConfig.registryEnabled ? 'ok' : 'warn',
          },
          {
            label: 'Pull-Through-Cache',
            value: activeConfig.pullThroughCacheEnabled ? 'Aktiv' : 'Aus',
            sublabel: 'Rate-Limit-Schutz',
            tone: activeConfig.pullThroughCacheEnabled ? 'ok' : 'default',
          },
          {
            label: 'Garbage Collection',
            value: activeConfig.gcSchedule,
            sublabel: activeConfig.registryDataDir,
          },
        ]}
        templates={[
          {
            id: 'git-full-lan',
            title: 'Heimnetz Git + OCI-Registry',
            description: 'Aktiviert Forgejo (:3005 / SSH :2222) samt lokaler Container-Registry (:5000) & wöchentlicher GC.',
            actionLabel: 'Profil übernehmen',
            onApply: () => {
              const next: GitRegistryConfig = {
                ...DEFAULT_CONFIG,
                forgejoEnabled: true,
                registryEnabled: true,
                pullThroughCacheEnabled: true,
                gcSchedule: 'weekly',
              };
              setForm(next);
              void runAction({ action: 'save-config', config: next }, 'Profil „Heimnetz Git + OCI-Registry“ angewendet.');
            },
          },
          {
            id: 'git-mirror-only',
            title: 'Docker Pull-Through-Cache',
            description: 'Spiegelt Docker-Hub-Images lokal gegen Pull-Limits — ideal für K3s- & Compose-Stacks.',
            actionLabel: 'Cache aktivieren',
            onApply: () => {
              const next: GitRegistryConfig = {
                ...activeConfig,
                registryEnabled: true,
                pullThroughCacheEnabled: true,
                pullThroughUpstream: 'https://registry-1.docker.io',
              };
              setForm(next);
              void runAction({ action: 'save-config', config: next }, 'Docker Pull-Through-Cache aktiviert.');
            },
          },
          {
            id: 'git-wizard',
            title: '3-Schritte Hub-Assistent',
            description: 'Ports, Datenverzeichnisse und Upstream-Spiegel geführt im Detail konfigurieren.',
            actionLabel: 'Assistent öffnen',
            onApply: () => {
              setWizStep(0);
              setShowWizard(true);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'git-forgejo-doctor',
            title: 'Forgejo-Systemdiagnose & Datenbank-Prüfung',
            description: 'Verifiziert Repositories, SSH-Authorized-Keys und interne Hooks im Container.',
            command: 'docker exec -u git arctis-forgejo forgejo doctor check --all',
          },
          {
            id: 'git-registry-catalog',
            title: 'OCI-Registry Katalog & Erreichbarkeit testen',
            description: 'Fragt die lokale Docker-Registry-API auf gespeicherte Images ab.',
            command: `curl -fsS http://127.0.0.1:${activeConfig.registryPort}/v2/_catalog`,
          },
          {
            id: 'git-registry-gc',
            title: 'Registry Garbage-Collection (Dry-Run)',
            description: 'Prüft verwaiste Image-Blobs vor der eigentlichen Speicherfreigabe.',
            command: 'docker exec arctis-registry bin/registry garbage-collect --dry-run /etc/docker/registry/config.yml',
          },
          {
            id: 'git-ports',
            title: 'Offene Git-/Registry-Ports prüfen',
            description: 'Kontrolliert gebundene TCP-Sockets für Forgejo HTTP, SSH und OCI-Registry.',
            command: `ss -tulpn | grep -E ":${activeConfig.forgejoPort} |:${activeConfig.forgejoSshPort} |:${activeConfig.registryPort} "`,
          },
        ]}
      />

      {/* DSM/QNAP Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
            <GitBranch className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Privater Git- & Container-Registry-Hub
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Eigener Forgejo-Git-Server fürs Heimnetz plus lokale Docker-Registry mit Pull-Through-Cache gegen Docker-Hub-Rate-Limits.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Status
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setWizStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Hub einrichten
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Forgejo Git-Server</div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {status?.forgejoRunning ? 'Läuft' : activeConfig.forgejoEnabled ? 'Bereit' : 'Deaktiviert'}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
            HTTP :{activeConfig.forgejoPort} · SSH :{activeConfig.forgejoSshPort}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Docker Registry</div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {status?.registryRunning ? 'Läuft' : activeConfig.registryEnabled ? 'Bereit' : 'Deaktiviert'}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
            Port :{activeConfig.registryPort}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Pull-Through-Cache</div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {activeConfig.pullThroughCacheEnabled ? 'Aktiv' : 'Aus'}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {activeConfig.pullThroughUpstream}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Letzte Bereinigung (GC)</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
            {status?.lastGcAt ? new Date(status.lastGcAt).toLocaleDateString('de-DE') : 'Ausstehend'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Zeitplan: {activeConfig.gcSchedule}
          </div>
        </div>
      </div>

      {/* Stack Controls */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
          <div className="font-semibold text-slate-900 dark:text-white">Stack-Steuerung & Wartung</div>
          <div>
            Forgejo-Daten: <span className="font-mono">{activeConfig.forgejoDataDir}</span> · Registry:{' '}
            <span className="font-mono">{activeConfig.registryDataDir}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'deploy-stack' }, 'Forgejo & Docker-Registry-Hub gestartet.')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            Stack ausrollen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'stop-stack' }, 'Git- & Registry-Hub gestoppt.')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
          >
            <Square className="w-3.5 h-3.5" />
            Stoppen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'run-gc' }, 'Registry Garbage Collection ausgeführt.')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Registry GC
          </button>
        </div>
      </div>

      {/* Generated Compose Preview */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Box className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Generierte Compose-Definition ({status?.composeFilePath || '/etc/arctisos/git-registry-compose.yml'})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              if (navigator.clipboard) {
                void navigator.clipboard.writeText(composePreview);
                onNotify('Compose-YAML in die Zwischenablage kopiert.');
              }
            }}
            className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <Copy className="w-3.5 h-3.5" />
            Kopieren
          </button>
        </div>
        <pre className="p-4 bg-slate-950 text-slate-100 font-mono text-[11.5px] overflow-x-auto">
          {composePreview}
        </pre>
      </div>

      {/* 3-Step DSM/QNAP Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Git- & Container-Registry-Assistent"
          subtitle="Forgejo-Git-Server und Docker Pull-Through-Cache konfigurieren"
          icon={<GitBranch className="w-4 h-4" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={handleSaveWizard}
          submitLabel="Konfiguration speichern"
          busy={busy}
          steps={[
            {
              id: 'forgejo',
              title: 'Privater Git-Server',
              subtitle: 'Forgejo Ports & Speicherpfad',
              canProceed: form.forgejoDataDir.startsWith('/srv/') || form.forgejoDataDir.startsWith('/mnt/'),
              content: (
                <div className="space-y-4">
                  <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.forgejoEnabled}
                      onChange={(e) => setForm({ ...form, forgejoEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-[#0067C0]"
                    />
                    Forgejo Git-Server aktivieren (Open-Source Gitea-Fork)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Web-Port (HTTP)
                      </label>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={form.forgejoPort}
                        onChange={(e) => setForm({ ...form, forgejoPort: Number(e.target.value) || 3005 })}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Git SSH-Port
                      </label>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={form.forgejoSshPort}
                        onChange={(e) => setForm({ ...form, forgejoSshPort: Number(e.target.value) || 2222 })}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Datenverzeichnis (unter /mnt/ oder /srv/)
                    </label>
                    <input
                      type="text"
                      value={form.forgejoDataDir}
                      onChange={(e) => setForm({ ...form, forgejoDataDir: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'registry',
              title: 'Container-Registry & Cache',
              subtitle: 'Lokale Registry & Pull-Through-Proxy',
              canProceed:
                (form.registryDataDir.startsWith('/srv/') || form.registryDataDir.startsWith('/mnt/')) &&
                form.pullThroughUpstream.startsWith('https://'),
              content: (
                <div className="space-y-4">
                  <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.registryEnabled}
                      onChange={(e) => setForm({ ...form, registryEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-[#0067C0]"
                    />
                    Lokale Docker-Registry aktivieren
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Registry-Port
                      </label>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={form.registryPort}
                        onChange={(e) => setForm({ ...form, registryPort: Number(e.target.value) || 5000 })}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Garbage-Collection-Zeitplan
                      </label>
                      <select
                        value={form.gcSchedule}
                        onChange={(e) =>
                          setForm({ ...form, gcSchedule: e.target.value as GitRegistryConfig['gcSchedule'] })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      >
                        <option value="weekly">Wöchentlich</option>
                        <option value="monthly">Monatlich</option>
                        <option value="manual">Nur manuell</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Registry-Speicherpfad (unter /mnt/ oder /srv/)
                    </label>
                    <input
                      type="text"
                      value={form.registryDataDir}
                      onChange={(e) => setForm({ ...form, registryDataDir: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.pullThroughCacheEnabled}
                      onChange={(e) => setForm({ ...form, pullThroughCacheEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-[#0067C0]"
                    />
                    Pull-Through-Cache aktivieren (Images lokal zwischenspeichern)
                  </label>
                  {form.pullThroughCacheEnabled && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Upstream-Registry (HTTPS)
                      </label>
                      <input
                        type="url"
                        value={form.pullThroughUpstream}
                        onChange={(e) => setForm({ ...form, pullThroughUpstream: e.target.value })}
                        placeholder="https://registry-1.docker.io"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Einstellungen prüfen und sichern',
              content: (
                <div className="space-y-3">
                  <WizardSummaryGrid
                    items={[
                      {
                        label: 'Forgejo Git-Server',
                        value: form.forgejoEnabled ? `Aktiv (HTTP :${form.forgejoPort}, SSH :${form.forgejoSshPort})` : 'Deaktiviert',
                        mono: true,
                      },
                      { label: 'Forgejo-Datenpfad', value: form.forgejoDataDir, mono: true },
                      {
                        label: 'Docker Registry',
                        value: form.registryEnabled ? `Aktiv (Port :${form.registryPort})` : 'Deaktiviert',
                        mono: true,
                      },
                      { label: 'Registry-Datenpfad', value: form.registryDataDir, mono: true },
                      {
                        label: 'Pull-Through-Cache',
                        value: form.pullThroughCacheEnabled ? form.pullThroughUpstream : 'Deaktiviert',
                        mono: true,
                      },
                      { label: 'Bereinigung (GC)', value: form.gcSchedule },
                    ]}
                  />
                  <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Nach dem Speichern kannst du den Stack direkt per „Stack ausrollen“ starten.</span>
                  </div>
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
