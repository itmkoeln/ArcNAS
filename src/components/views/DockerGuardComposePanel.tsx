import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  ArrowDownCircle,
  CheckCircle2,
  FileCode2,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
} from 'lucide-react';
import {
  DockerGuardContainerItem,
  DockerGuardStatusResponse,
  fetchLiveDockerGuardStatus,
  runLiveDockerGuardAction,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface DockerGuardComposePanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_GUARD: DockerGuardStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  dockerAvailable: true,
  lastRegistryCheckAt: '2026-12-19T04:10:00Z',
  containers: [
    {
      id: '8f12c9a0e41b',
      name: 'immich-server',
      image: 'ghcr.io/immich-app/immich-server:release',
      state: 'running',
      statusText: 'Up 6 days (healthy)',
      cpuLimit: 4,
      memLimitMb: 4096,
      localDigest: 'sha256:9b34e2a011c8',
      composeDir: '/srv/docker-stacks/immich',
      updateStatus: 'update_available',
      remoteDigest: 'sha256:c10e77d94a21',
      checkedAt: '2026-12-19T04:10:00Z',
      rollbackImage: null,
      rollbackAt: null,
    },
    {
      id: '3c40a7d112ef',
      name: 'jellyfin',
      image: 'jellyfin/jellyfin:latest',
      state: 'running',
      statusText: 'Up 14 days',
      cpuLimit: 6,
      memLimitMb: 6144,
      localDigest: 'sha256:5e210fa119d2',
      composeDir: '/srv/docker-stacks/jellyfin',
      updateStatus: 'up_to_date',
      remoteDigest: 'sha256:5e210fa119d2',
      checkedAt: '2026-12-19T04:10:00Z',
      rollbackImage: 'sha256:1a99f8c012e4',
      rollbackAt: '2026-12-12T20:15:00Z',
    },
    {
      id: 'a901e4b308bc',
      name: 'paperless-ngx',
      image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
      state: 'running',
      statusText: 'Up 9 days',
      cpuLimit: 2,
      memLimitMb: 2048,
      localDigest: 'sha256:7d88a22cc31f',
      composeDir: '/srv/docker-stacks/paperless',
      updateStatus: 'up_to_date',
      remoteDigest: 'sha256:7d88a22cc31f',
      checkedAt: '2026-12-19T04:10:00Z',
      rollbackImage: null,
      rollbackAt: null,
    },
  ],
  stacks: [
    { name: 'immich', composeFile: 'compose.yaml', hasEnv: true, updatedAt: '2026-12-15T18:00:00Z' },
    { name: 'jellyfin', composeFile: 'compose.yaml', hasEnv: false, updatedAt: '2026-12-12T20:15:00Z' },
    { name: 'paperless', composeFile: 'compose.yaml', hasEnv: true, updatedAt: '2026-12-10T11:30:00Z' },
  ],
};

const PREVIEW_YAML = `services:
  immich-server:
    image: ghcr.io/immich-app/immich-server:release
    restart: unless-stopped
    ports:
      - "2283:2283"
    volumes:
      - /tank/fotos:/usr/src/app/upload
`;

export const DockerGuardComposePanel: React.FC<DockerGuardComposePanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [subTab, setSubTab] = useState<'guard' | 'compose'>('guard');
  const [data, setData] = useLiveDataState<DockerGuardStatusResponse>(liveConnected, PREVIEW_GUARD);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Limits editor inline state
  const [editLimitsFor, setEditLimitsFor] = useState<string | null>(null);
  const [cpuInput, setCpuInput] = useState('2');
  const [memInput, setMemInput] = useState('2048');

  // Compose editor state
  const [activeStack, setActiveStack] = useState(liveConnected ? '' : PREVIEW_GUARD.stacks[0]?.name || 'immich');
  const [composeYaml, setComposeYaml] = useState(liveConnected ? '' : PREVIEW_YAML);
  const [envKeys, setEnvKeys] = useState<string[]>(liveConnected ? [] : ['DB_PASSWORD', 'UPLOAD_LOCATION']);

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setData(PREVIEW_GUARD);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveDockerGuardStatus(liveAuthToken);
      setData(res);
      if (res.stacks[0] && !res.stacks.some((s) => s.name === activeStack)) {
        setActiveStack(res.stacks[0].name);
      }
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Docker-Status konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken, activeStack]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runAction = async (key: string, payload: Record<string, unknown>, previewFn?: () => string) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const msg = previewFn ? previewFn() : 'Aktion im Vorschaumodus ausgeführt.';
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'Docker-Guard', msg);
        return;
      }
      const res = await runLiveDockerGuardAction(liveAuthToken, payload);
      if (res.status) setData(res.status);
      if (typeof res.yaml === 'string') setComposeYaml(res.yaml);
      if (Array.isArray(res.envKeys)) setEnvKeys(res.envKeys);
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'Docker-Guard', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Docker-Aktion fehlgeschlagen.';
      setFeedback({ tone: 'err', text: msg });
      onAddLog?.('error', 'Docker-Guard', msg);
    } finally {
      setBusyKey(null);
    }
  };

  const openLimits = (c: DockerGuardContainerItem) => {
    setEditLimitsFor(c.name);
    setCpuInput(String(c.cpuLimit || 2));
    setMemInput(String(c.memLimitMb || 1024));
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  const updatesAvailable = data.containers.filter((c) => c.updateStatus === 'update_available').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Docker-Update-Wächter, Live-Limits & Compose-Studio"
        subtitle="Image-Digest-Prüfung, 1-Klick-Rollback, cgroups-CPU/RAM-Limits & YAML-Stack-Editor"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Container',
            value: String(data.containers.length),
            sublabel: liveConnected ? 'Live-Daemon' : 'Vorschau',
          },
          {
            label: 'Offene Updates',
            value: String(updatesAvailable),
            sublabel: 'Registry-Digests',
            tone: updatesAvailable > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Compose-Stacks',
            value: String(data.stacks.length),
            sublabel: `Aktiv: ${activeStack || '—'}`,
          },
          {
            label: 'Rollback-Images',
            value: String(data.containers.filter((c) => Boolean(c.rollbackImage)).length),
            sublabel: 'Sofort rückrollbar',
            tone: 'ok',
          },
        ]}
        templates={[
          {
            id: 'tpl-docker-check',
            title: 'Registry-Digest-Prüfung starten',
            description: 'Vergleicht lokale Image-Digests mit Upstream-Registries ohne Neustart.',
            actionLabel: 'Digests prüfen',
            onApply: () => {
              setSubTab('guard');
              void runAction('check', { action: 'check_updates' }, () => 'Registry-Prüfung abgeschlossen (Vorschau): 1 Update erkannt.');
            },
          },
          {
            id: 'tpl-docker-compose',
            title: 'Compose-YAML-Editor öffnen',
            description: 'Wechselt direkt in den verwalteten YAML- und .env-Stack-Editor.',
            actionLabel: 'YAML öffnen',
            onApply: () => {
              setSubTab('compose');
              onAddLog?.('info', 'Docker-Guard', `Compose-Editor für Stack „${activeStack || 'default'}“ geöffnet.`);
            },
          },
          {
            id: 'tpl-docker-limits',
            title: 'cgroups-Limits überprüfen',
            description: 'Zeigt Container-Übersicht mit sofortigem CPU-/RAM-Limit-Editor.',
            actionLabel: 'Limits anzeigen',
            onApply: () => {
              setSubTab('guard');
              if (data.containers[0]) {
                setEditLimitsFor(data.containers[0].name);
                setCpuInput(String(data.containers[0].cpuLimit || 2));
                setMemInput(String(data.containers[0].memLimitMb || 2048));
              }
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-docker-ps',
            title: 'Container-Health & Image-Digests prüfen',
            description: 'Zeigt Status, Laufzeit und exakte Image-IDs aller laufenden Container.',
            command: 'docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}"',
          },
          {
            id: 'cli-docker-stats',
            title: 'Echtzeit-CPU/RAM-Limits (cgroups v2)',
            description: 'Kontrolliert tatsächliche Container-Auslastung gegen konfigurierte Limits.',
            command: 'docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"',
          },
          {
            id: 'cli-compose-config',
            title: 'Compose-YAML-Syntax validieren',
            description: 'Validiert die aktive compose.yaml vor dem Deployment ohne Container-Neustart.',
            command: `docker compose -f /srv/docker-stacks/${activeStack || 'immich'}/compose.yaml config --quiet && echo "YAML OK"`,
          },
        ]}
        reportFilename="arctisos-docker-guard-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Docker-Guard & Compose Audit',
            `Container: ${data.containers.length} | Updates verfügbar: ${updatesAvailable} | Stacks: ${data.stacks.length}`,
            ...data.containers.map((c) => `- ${c.name} (${c.image}) [${c.updateStatus}] CPU:${c.cpuLimit} RAM:${c.memLimitMb}MB`),
          ].join('\n')
        }
        onNotify={(msg) => onAddLog?.('info', 'Docker-Guard', msg)}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Docker-Update-Wächter, Live-Limits &amp; Compose-Editor
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {data.containers.length} Container · {updatesAvailable} Updates verfügbar · {data.stacks.length} Compose-Stacks
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('guard')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'guard'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Update-Wächter &amp; Limits
            </button>
            <button
              type="button"
              onClick={() => setSubTab('compose')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'compose'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Compose-YAML-Editor ({data.stacks.length})
            </button>
          </div>
          {subTab === 'guard' && (
            <button
              type="button"
              disabled={busyKey === 'check'}
              onClick={() =>
                void runAction('check', { action: 'check_updates' }, () => 'Registry-Prüfung abgeschlossen (Vorschau): 1 Update erkannt.')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyKey === 'check' ? 'animate-spin' : ''}`} />
              Images jetzt prüfen
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            feedback.tone === 'ok'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subTab === 'guard' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02]">
                  <th className="py-2.5 px-4 font-medium">Container &amp; Image</th>
                  <th className="py-2.5 px-3 font-medium">Image-Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">CPU / RAM-Limit</th>
                  <th className="py-2.5 px-4 font-medium text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.containers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      {loading ? 'Container werden geladen…' : 'Keine Docker-Container gefunden.'}
                    </td>
                  </tr>
                ) : (
                  data.containers.map((c) => (
                    <React.Fragment key={c.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                          <div className="text-[11px] font-mono text-slate-500 truncate max-w-sm">
                            {c.image} · {c.statusText}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {c.updateStatus === 'update_available' ? (
                            <span className="font-medium text-amber-600 dark:text-amber-400">Update verfügbar</span>
                          ) : c.updateStatus === 'up_to_date' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Aktuell
                            </span>
                          ) : (
                            <span className="text-slate-500">Ungeprüft</span>
                          )}
                          {c.rollbackImage && (
                            <div className="text-[11px] font-mono text-slate-400">
                              Rollback bereit ({c.rollbackImage.slice(0, 14)})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {c.cpuLimit > 0 ? `${c.cpuLimit} vCPU` : 'unbegrenzt'} ·{' '}
                          {c.memLimitMb > 0 ? `${c.memLimitMb} MB` : 'unbegrenzt'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => openLimits(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                          >
                            <Sliders className="w-3 h-3" />
                            Limits
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `upd-${c.name}`}
                            onClick={() =>
                              void runAction(
                                `upd-${c.name}`,
                                { action: 'update_container', name: c.name },
                                () => {
                                  setData((prev) => ({
                                    ...prev,
                                    containers: prev.containers.map((item) =>
                                      item.name === c.name
                                        ? {
                                            ...item,
                                            updateStatus: 'up_to_date',
                                            rollbackImage: item.localDigest || 'sha256:prev991',
                                            rollbackAt: new Date().toISOString(),
                                          }
                                        : item
                                    ),
                                  }));
                                  return `Container „${c.name}“ aktualisiert und Rollback-Punkt gesichert (Vorschau).`;
                                }
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0067C0] dark:bg-[#0078D4] text-white font-medium disabled:opacity-50"
                          >
                            <ArrowDownCircle className="w-3 h-3" />
                            Update
                          </button>
                          {c.rollbackImage && (
                            <button
                              type="button"
                              disabled={busyKey === `rb-${c.name}`}
                              onClick={() =>
                                void runAction(
                                  `rb-${c.name}`,
                                  { action: 'rollback_container', name: c.name },
                                  () => `Container „${c.name}“ auf vorheriges Image zurückgerollt (Vorschau).`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Rollback
                            </button>
                          )}
                        </td>
                      </tr>
                      {editLimitsFor === c.name && (
                        <tr className="bg-slate-50/80 dark:bg-[#0D0D0D]">
                          <td colSpan={4} className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                Live-Limits für {c.name}:
                              </span>
                              <label className="inline-flex items-center gap-1.5">
                                <span className="text-slate-500">vCPU:</span>
                                <input
                                  type="number"
                                  step="0.25"
                                  min="0.25"
                                  max="64"
                                  value={cpuInput}
                                  onChange={(e) => setCpuInput(e.target.value)}
                                  className="w-20 px-2 py-1 font-mono rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414]"
                                />
                              </label>
                              <label className="inline-flex items-center gap-1.5">
                                <span className="text-slate-500">RAM (MB):</span>
                                <input
                                  type="number"
                                  step="64"
                                  min="64"
                                  max="131072"
                                  value={memInput}
                                  onChange={(e) => setMemInput(e.target.value)}
                                  className="w-24 px-2 py-1 font-mono rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414]"
                                />
                              </label>
                              <button
                                type="button"
                                disabled={busyKey === `lim-${c.name}`}
                                onClick={() => {
                                  const cpus = Number(cpuInput);
                                  const memoryMb = Number(memInput);
                                  void runAction(
                                    `lim-${c.name}`,
                                    { action: 'update_limits', name: c.name, cpus, memoryMb },
                                    () => {
                                      setData((prev) => ({
                                        ...prev,
                                        containers: prev.containers.map((item) =>
                                          item.name === c.name ? { ...item, cpuLimit: cpus, memLimitMb: memoryMb } : item
                                        ),
                                      }));
                                      return `Limits für „${c.name}“ (${cpus} vCPU · ${memoryMb} MB) live angewendet (Vorschau).`;
                                    }
                                  );
                                  setEditLimitsFor(null);
                                }}
                                className="px-3 py-1 rounded bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                              >
                                Live anwenden
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditLimitsFor(null)}
                                className="px-2 py-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                              >
                                Abbrechen
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'compose' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-white border-b border-slate-100 dark:border-white/[0.08] pb-2">
              Stacks (/srv/docker-stacks)
            </div>
            {data.stacks.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">Keine Compose-Stacks unter /srv/docker-stacks gefunden.</p>
            ) : (
              data.stacks.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => {
                    setActiveStack(s.name);
                    void runAction(
                      `read-${s.name}`,
                      { action: 'read_compose', stackName: s.name },
                      () => `Stack „${s.name}“ geladen (Vorschau).`
                    );
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                    activeStack === s.name
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/10 text-slate-950 dark:text-white font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="font-mono">{s.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.composeFile} · {s.hasEnv ? '.env geschützt' : 'ohne .env'}
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-3 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <FileCode2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                /srv/docker-stacks/{activeStack}/compose.yaml
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyKey === 'save-compose'}
                  onClick={() =>
                    void runAction(
                      'save-compose',
                      { action: 'validate_save_compose', stackName: activeStack, yaml: composeYaml, redeploy: false },
                      () => `Compose-YAML für „${activeStack}“ validiert & gespeichert (Vorschau).`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-100"
                >
                  <Save className="w-3.5 h-3.5" />
                  Validieren &amp; Speichern
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'deploy-compose'}
                  onClick={() =>
                    void runAction(
                      'deploy-compose',
                      { action: 'validate_save_compose', stackName: activeStack, yaml: composeYaml, redeploy: true },
                      () => `Stack „${activeStack}“ validiert und per docker compose up -d ausgerollt (Vorschau).`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white"
                >
                  Validieren &amp; Ausrollen
                </button>
              </div>
            </div>
            <textarea
              value={composeYaml}
              onChange={(e) => setComposeYaml(e.target.value)}
              rows={13}
              spellCheck={false}
              className="w-full p-3.5 font-mono text-xs bg-slate-950 text-slate-100 rounded-lg border border-white/[0.1] focus:outline-none focus:border-[#4CC2FF]"
            />
            {envKeys.length > 0 && (
              <div className="text-[11px] text-slate-500 font-mono">
                Maskierte .env-Variablen im Stack: {envKeys.join(' · ')} (Werte bleiben serverseitig geschützt)
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
