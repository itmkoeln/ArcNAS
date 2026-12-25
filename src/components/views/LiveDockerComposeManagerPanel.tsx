import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Container,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveDockerComposeStatus,
  runLiveDockerComposeAction,
  type LiveDockerComposeStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveDockerComposeManagerPanelProps {
  theme?: 'dark' | 'light';
  isLiveMode: boolean;
  liveAuthToken: string | null;
  onLog: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

interface EnvVarRow {
  key: string;
  value: string;
}

const DEFAULT_STACK_TEMPLATE = `services:
  app:
    image: nginx:alpine
    restart: unless-stopped
    env_file:
      - .env
    ports:
      - "127.0.0.1:8088:80"
`;

const PREVIEW_DOCKER_STATUS: LiveDockerComposeStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  dockerAvailable: true,
  dockerRunning: true,
  composeAvailable: true,
  stacksDir: '/srv/docker-stacks',
  containers: [
    {
      id: 'c8f192ab44d1',
      name: 'immich-server',
      image: 'ghcr.io/immich-app/immich-server:release',
      state: 'running',
      status: 'Up 6 days (healthy)',
      ports: '127.0.0.1:2283->2283/tcp',
      cpuPerc: '1.8%',
      memUsage: '412 MiB / 16 GiB',
    },
    {
      id: '9e2a41bc7710',
      name: 'paperless-ngx',
      image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
      state: 'running',
      status: 'Up 14 days (healthy)',
      ports: '127.0.0.1:8000->8000/tcp',
      cpuPerc: '0.4%',
      memUsage: '268 MiB / 16 GiB',
    },
    {
      id: '3a7b91de204f',
      name: 'jellyfin-media',
      image: 'jellyfin/jellyfin:latest',
      state: 'running',
      status: 'Up 3 days (healthy)',
      ports: '0.0.0.0:8096->8096/tcp',
      cpuPerc: '3.2%',
      memUsage: '684 MiB / 16 GiB',
    },
  ],
  projects: [
    { name: 'immich', status: 'running(2)', configFiles: '/srv/docker-stacks/immich/compose.yml' },
    { name: 'paperless', status: 'running(2)', configFiles: '/srv/docker-stacks/paperless/compose.yml' },
  ],
  savedStacks: [
    {
      name: 'immich',
      filePath: '/srv/docker-stacks/immich/compose.yml',
      status: 'running(2)',
      updatedAt: new Date().toISOString(),
      yaml: `services:\n  immich-server:\n    image: ghcr.io/immich-app/immich-server:release\n    restart: unless-stopped\n    env_file:\n      - .env\n    ports:\n      - "127.0.0.1:2283:2283"\n`,
    },
    {
      name: 'paperless',
      filePath: '/srv/docker-stacks/paperless/compose.yml',
      status: 'running(2)',
      updatedAt: new Date().toISOString(),
      yaml: `services:\n  webserver:\n    image: ghcr.io/paperless-ngx/paperless-ngx:latest\n    restart: unless-stopped\n    env_file:\n      - .env\n    ports:\n      - "127.0.0.1:8000:8000"\n`,
    },
  ],
  lastUpdateCheckAt: new Date().toISOString(),
  updateReport: [
    {
      image: 'ghcr.io/immich-app/immich-server:release',
      container: 'immich-server',
      localDigest: 'sha256:94ab81f2c0',
      remoteDigest: 'sha256:d1e0449a7f',
      updateState: 'update_verfuegbar',
    },
    {
      image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
      container: 'paperless-ngx',
      localDigest: 'sha256:41cc02be88',
      remoteDigest: 'sha256:41cc02be88',
      updateState: 'aktuell',
    },
    {
      image: 'jellyfin/jellyfin:latest',
      container: 'jellyfin-media',
      localDigest: 'sha256:7f12881a3e',
      remoteDigest: 'sha256:7f12881a3e',
      updateState: 'aktuell',
    },
  ],
};

const PREVIEW_ENV_MAP: Record<string, EnvVarRow[]> = {
  immich: [
    { key: 'TZ', value: 'Europe/Berlin' },
    { key: 'UPLOAD_LOCATION', value: '/mnt/tank/fotos/immich' },
    { key: 'DB_PASSWORD', value: 'arctis-immich-secret-2026' },
  ],
  paperless: [
    { key: 'PAPERLESS_OCR_LANGUAGE', value: 'deu+eng' },
    { key: 'PAPERLESS_SECRET_KEY', value: 'arctis-paperless-key-9921' },
  ],
};

function isSecretKey(key: string): boolean {
  return /(PASS|SECRET|TOKEN|KEY|AUTH|JWT)/i.test(key);
}

export const LiveDockerComposeManagerPanel: React.FC<LiveDockerComposeManagerPanelProps> = ({
  theme,
  isLiveMode,
  liveAuthToken,
  onLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const obs = new MutationObserver(() => setDomDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  const isDark = theme ? theme === 'dark' : domDark;

  const [status, setStatus] = useState<LiveDockerComposeStatusResponse | null>(() =>
    isLiveMode ? null : PREVIEW_DOCKER_STATUS
  );
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'containers' | 'stacks' | 'updates'>('containers');
  const [search, setSearch] = useState('');

  // Compose & .env Studio state
  const [stackName, setStackName] = useState('immich');
  const [yamlText, setYamlText] = useState(
    PREVIEW_DOCKER_STATUS.savedStacks[0]?.yaml || DEFAULT_STACK_TEMPLATE
  );
  const [stackEditorSubTab, setStackEditorSubTab] = useState<'compose' | 'env'>('compose');
  const [envRows, setEnvRows] = useState<EnvVarRow[]>(PREVIEW_ENV_MAP.immich);
  const [previewEnvStore, setPreviewEnvStore] = useState<Record<string, EnvVarRow[]>>(PREVIEW_ENV_MAP);
  const [revealSecrets, setRevealSecrets] = useState<boolean>(false);
  const [confirmDeleteStack, setConfirmDeleteStack] = useState<string | null>(null);

  // Live log viewer
  const [logContainer, setLogContainer] = useState<string | null>(null);
  const [logOutput, setLogOutput] = useState<string>('');
  const [logTail, setLogTail] = useState<number>(80);
  const [logFilter, setLogFilter] = useState<string>('');

  const surface = isDark
    ? 'bg-[#0A0A0A] border border-zinc-800/90 text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900';
  const subtle = isDark ? 'text-zinc-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-black border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:border-sky-500'
    : 'bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-600';
  const btnSecondary = isDark
    ? 'bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200'
    : 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800';

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) {
      setStatus(PREVIEW_DOCKER_STATUS);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveDockerComposeStatus(liveAuthToken);
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Docker-Compose-Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLiveMode, liveAuthToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const execute = async (
    key: string,
    payload: Record<string, unknown>,
    onDone?: (res: Awaited<ReturnType<typeof runLiveDockerComposeAction>>) => void
  ) => {
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      if (!isLiveMode) {
        const act = String(payload.action || '');
        let previewMsg = `Aktion „${act}“ im Vorschaumodus ausgeführt.`;
        let mockLogs = '';
        if (act === 'container_logs') {
          const cname = String(payload.container || 'container');
          mockLogs = [
            `2026-12-21T09:12:01Z [INFO] ${cname}: Worker gestartet (PID 14)`,
            `2026-12-21T09:12:04Z [INFO] ${cname}: Datenbank-Pool verbunden (12 ms)`,
            `2026-12-21T09:13:18Z [WARN] ${cname}: Cache-Bereinigung aktiv (342 Objekte)`,
            `2026-12-21T09:14:02Z [INFO] ${cname}: Healthcheck HTTP 200 OK`,
          ].join('\n');
          previewMsg = `Letzte ${payload.tail || 80} Logzeilen von „${cname}“ geladen (Vorschau).`;
        } else if (act === 'save_env') {
          const targetStack = String(payload.stackName || stackName).trim().toLowerCase();
          const entries = (Array.isArray(payload.entries) ? payload.entries : []) as EnvVarRow[];
          setPreviewEnvStore((prev) => ({ ...prev, [targetStack]: entries }));
          previewMsg = `.env für Stack „${targetStack}“ mit ${entries.length} Variable(n) sicher (0600) gespeichert (Vorschau).`;
        } else if (act === 'read_env') {
          const targetStack = String(payload.stackName || stackName).trim().toLowerCase();
          const found = previewEnvStore[targetStack] || [];
          setEnvRows(found.length > 0 ? found : [{ key: 'TZ', value: 'Europe/Berlin' }]);
          previewMsg = `${found.length} .env-Variable(n) für Stack „${targetStack}“ geladen (Vorschau).`;
        } else if (act === 'save_stack') {
          const targetStack = String(payload.stackName || stackName).trim().toLowerCase();
          setStatus((prev) => {
            if (!prev) return prev;
            const exists = prev.savedStacks.some((s) => s.name === targetStack);
            const nextStacks = exists
              ? prev.savedStacks.map((s) => (s.name === targetStack ? { ...s, yaml: String(payload.yaml || yamlText) } : s))
              : [
                  ...prev.savedStacks,
                  {
                    name: targetStack,
                    filePath: `/srv/docker-stacks/${targetStack}/compose.yml`,
                    status: payload.deployNow ? 'running(1)' : 'gespeichert',
                    updatedAt: new Date().toISOString(),
                    yaml: String(payload.yaml || yamlText),
                  },
                ];
            return { ...prev, savedStacks: nextStacks };
          });
          previewMsg = payload.deployNow
            ? `Stack „${targetStack}“ validiert & gestartet (Vorschau).`
            : `compose.yml für „${targetStack}“ validiert & gespeichert (Vorschau).`;
        }
        setFeedback(previewMsg);
        onLog(`[Docker Stack-Studio] ${previewMsg}`);
        onDone?.({ ok: true, logs: mockLogs, message: previewMsg });
        return;
      }

      const res = await runLiveDockerComposeAction(liveAuthToken, payload);
      if (res.status) setStatus(res.status);
      if (res.message) {
        setFeedback(res.message);
        onLog(`[Docker Stack-Studio] ${res.message}`);
      }
      onDone?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Docker-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const loadStackEnv = (targetStack: string) => {
    void execute(`read_env:${targetStack}`, { action: 'read_env', stackName: targetStack }, (res) => {
      if (Array.isArray(res.entries)) {
        setEnvRows(res.entries.length > 0 ? res.entries : [{ key: 'TZ', value: 'Europe/Berlin' }]);
      }
    });
  };

  const openLogs = async (containerName: string, tail = logTail) => {
    setLogContainer(containerName);
    await execute(`logs:${containerName}`, { action: 'container_logs', container: containerName, tail }, (res) => {
      setLogOutput(res.logs || '(keine Log-Ausgaben)');
    });
  };

  const filteredContainers = (status?.containers || []).filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.image.toLowerCase().includes(q) || c.state.toLowerCase().includes(q);
  });

  const filteredLogText = useMemo(() => {
    if (!logOutput) return '';
    const q = logFilter.trim().toLowerCase();
    if (!q) return logOutput;
    const matched = logOutput
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q));
    return matched.length > 0 ? matched.join('\n') : `(Keine Logzeilen passen zu „${logFilter}“.)`;
  }, [logOutput, logFilter]);

  const updateCount = (status?.updateReport || []).filter((r) => r.updateState === 'update_verfuegbar').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Live Docker-Compose & Stack-Studio"
        subtitle="YAML-Stack-Editor, maskierter .env-Tresor, Live-Container-Logs und Registry-Digest-Update-Check."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onLog}
        reportFilename="arctis-docker-compose-audit.txt"
        buildReportText={() =>
          [
            `ArctisOS Docker-Compose Studio Bericht`,
            `Stacks-Verzeichnis: ${status?.stacksDir || '/srv/docker-stacks'}`,
            `Daemon aktiv: ${status?.dockerRunning ? 'Ja' : 'Nein'} · Container: ${status?.containers.length ?? 0}`,
            `Gespeicherte Stacks: ${status?.savedStacks.length ?? 0} · Image-Updates verfügbar: ${updateCount}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Docker Daemon',
            value: status?.dockerRunning ? 'Aktiv' : 'Inaktiv',
            sublabel: status?.composeAvailable ? 'docker compose v2 bereit' : 'Compose prüfen',
            tone: status?.dockerRunning ? 'ok' : 'warn',
          },
          {
            label: 'Container',
            value: `${status?.containers.length ?? 0}`,
            sublabel: `${status?.projects.length ?? 0} aktive Compose-Projekte`,
          },
          {
            label: 'Gespeicherte Stacks',
            value: `${status?.savedStacks.length ?? 0}`,
            sublabel: status?.stacksDir || '/srv/docker-stacks',
          },
          {
            label: 'Image-Updates',
            value: `${updateCount}`,
            sublabel: updateCount > 0 ? 'Neuer Registry-Digest erkannt' : 'Alle Images aktuell',
            tone: updateCount > 0 ? 'warn' : 'ok',
          },
        ]}
        templates={[
          {
            id: 'compose-open-updates',
            title: 'Image-Update-Report prüfen',
            description: 'Wechselt auf den Digest-Vergleich für veraltete Container-Images.',
            actionLabel: 'Updates zeigen',
            onApply: () => {
              setActiveTab('updates');
              onLog('Docker Image-Update-Bericht geöffnet.');
            },
          },
          {
            id: 'compose-open-env',
            title: '.env-Geheimnisse & Variablen bearbeiten',
            description: 'Öffnet den maskierten .env-Editor für den aktiven Compose-Stack.',
            actionLabel: '.env öffnen',
            onApply: () => {
              setActiveTab('stacks');
              setStackEditorSubTab('env');
              onLog('.env-Konfigurationseditor geöffnet.');
            },
          },
          {
            id: 'compose-new-template',
            title: 'Neuen Nginx-Basis-Stack laden',
            description: 'Lädt eine gehärtete Localhost-Bindung-Vorlage in den Stack-Editor.',
            actionLabel: 'Vorlage laden',
            onApply: () => {
              setStackName('web-edge');
              setYamlText(DEFAULT_STACK_TEMPLATE);
              setActiveTab('stacks');
              setStackEditorSubTab('compose');
              onLog('Gehärtete Compose-Basisvorlage „web-edge“ geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'compose-ls-cli',
            title: 'Alle Compose-Projekte & Config-Pfade auflisten',
            description: 'Zeigt laufende Stacks, Container-Anzahlen und YAML-Dateipfade.',
            command: 'docker compose ls -a',
          },
          {
            id: 'compose-pull-up',
            title: 'Stack sicher aktualisieren (Pull + Up -d)',
            description: 'Lädt neue Images vorab und startet geänderte Dienste ohne Datenverlust neu.',
            command: 'docker compose -f /srv/docker-stacks/immich/compose.yml pull && docker compose -f /srv/docker-stacks/immich/compose.yml up -d',
          },
          {
            id: 'docker-prune-dry',
            title: 'Verwaiste Images & Build-Cache prüfen',
            description: 'Zeigt rückgewinnbaren Speicherplatz von Docker-Images und Volumes.',
            command: 'docker system df -v',
          },
        ]}
      />

      <section className={`rounded-xl p-5 space-y-5 ${surface}`}>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/60 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Container className="w-5 h-5 text-sky-400 shrink-0" />
            <h3 className="text-base font-semibold tracking-tight">
              Docker Stack-Studio (.env-Editor, Live-Logs &amp; Image-Update-Check)
            </h3>
          </div>
          <p className={`text-xs ${subtle}`}>
            Echte Steuerung via docker &amp; docker compose · Stammverzeichnis{' '}
            <span className="font-mono">{status?.stacksDir || '/srv/docker-stacks'}</span>
            {status && (
              <>
                {' · '}Daemon: {status.dockerRunning ? 'Aktiv' : status.dockerAvailable ? 'Gestoppt' : 'Nicht installiert'}
                {' · '}Container: <span className="font-mono tabular-nums">{status.containers.length}</span>
                {' · '}Stacks: <span className="font-mono tabular-nums">{status.savedStacks.length}</span>
                {updateCount > 0 && (
                  <span className="text-amber-400 font-semibold"> · {updateCount} Image-Update(s)</span>
                )}
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void execute('check_updates', { action: 'check_updates' }, () => setActiveTab('updates'))}
            className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${btnSecondary} disabled:opacity-50`}
          >
            <Download className="w-3.5 h-3.5" />
            {busyKey === 'check_updates' ? 'Prüfe Images…' : 'Image-Updates prüfen'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${btnSecondary} disabled:opacity-50`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs rounded-lg p-3 border border-red-500/40 bg-red-500/10 text-red-400">
          Fehler: {error}
        </div>
      )}
      {feedback && (
        <div className="text-xs rounded-lg p-3 border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
          {feedback}
        </div>
      )}

      {status && !status.dockerAvailable && (
        <div className={`text-xs rounded-lg p-3 border ${isDark ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
          Docker-CLI wurde auf diesem Host noch nicht gefunden. Installation auf Arch Linux:{' '}
          <span className="font-mono">pacman -S docker docker-compose &amp;&amp; systemctl enable --now docker</span>
        </div>
      )}

      {/* Segmented Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={`inline-flex items-center gap-1 p-1 rounded-lg ${isDark ? 'bg-black border border-zinc-800' : 'bg-slate-100'}`}>
          {(
            [
              ['containers', `Container (${status?.containers.length ?? 0})`],
              ['stacks', `Compose-Stacks & .env (${status?.savedStacks.length ?? 0})`],
              ['updates', `Image-Digests (${status?.updateReport.length ?? 0})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === id
                  ? 'bg-sky-600 text-white'
                  : isDark
                    ? 'text-zinc-400 hover:text-zinc-100'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'containers' && (
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Container oder Image filtern…"
            className={`px-3 py-1.5 rounded-lg text-xs w-64 outline-none ${inputCls}`}
          />
        )}
      </div>

      {/* TAB 1: Live Container & Filterable Logs */}
      {activeTab === 'containers' && (
        <div className="space-y-4">
          {filteredContainers.length === 0 ? (
            <div className={`text-xs py-8 text-center border border-dashed rounded-lg ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
              Keine Docker-Container erkannt. Lege im Tab „Compose-Stacks &amp; .env“ deinen ersten Stack an oder starte Docker auf dem Host.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className={`border-b ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-500'}`}>
                    <th className="py-2 pr-3 font-medium">Container</th>
                    <th className="py-2 pr-3 font-medium">Image</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium text-right">CPU</th>
                    <th className="py-2 pr-3 font-medium text-right">RAM</th>
                    <th className="py-2 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-zinc-900' : 'divide-slate-100'}`}>
                  {filteredContainers.map((c) => {
                    const running = c.state.toLowerCase() === 'running';
                    return (
                      <tr key={c.id} className={isDark ? 'hover:bg-zinc-900/50' : 'hover:bg-slate-50'}>
                        <td className="py-2.5 pr-3 font-medium">
                          <div>{c.name}</div>
                          <div className={`text-[11px] font-mono ${subtle}`}>{c.id}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] max-w-[220px] truncate" title={c.image}>
                          {c.image}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className={running ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                            {running ? 'Läuft' : c.state}
                          </span>
                          <span className={`block text-[11px] ${subtle}`}>{c.status}</span>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{c.cpuPerc}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{c.memUsage}</td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {running ? (
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void execute(`stop:${c.id}`, { action: 'container_action', container: c.name, op: 'stop' })}
                                className={`p-1.5 rounded ${btnSecondary}`}
                                title="Container stoppen"
                              >
                                <Square className="w-3.5 h-3.5 text-amber-400" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void execute(`start:${c.id}`, { action: 'container_action', container: c.name, op: 'start' })}
                                className={`p-1.5 rounded ${btnSecondary}`}
                                title="Container starten"
                              >
                                <Play className="w-3.5 h-3.5 text-emerald-400" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void execute(`restart:${c.id}`, { action: 'container_action', container: c.name, op: 'restart' })}
                              className={`p-1.5 rounded ${btnSecondary}`}
                              title="Neu starten"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void openLogs(c.name)}
                              className={`px-2 py-1.5 rounded text-[11px] inline-flex items-center gap-1 ${btnSecondary}`}
                              title="Live-Logs anzeigen"
                            >
                              <ScrollText className="w-3.5 h-3.5 text-sky-400" />
                              Logs
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {logContainer && (
            <div className={`rounded-lg border p-3 space-y-2 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium">
                  Live-Log-Tail: <span className="font-mono text-sky-400">{logContainer}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={logFilter}
                      onChange={(e) => setLogFilter(e.target.value)}
                      placeholder="Logzeilen filtern (z. B. WARN, ERROR)…"
                      className={`pl-7 pr-2.5 py-1 rounded text-xs w-52 outline-none ${inputCls}`}
                    />
                  </div>
                  <select
                    value={logTail}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setLogTail(next);
                      void openLogs(logContainer, next);
                    }}
                    className={`px-2 py-1 rounded text-xs ${inputCls}`}
                  >
                    <option value={50}>50 Zeilen</option>
                    <option value={80}>80 Zeilen</option>
                    <option value={150}>150 Zeilen</option>
                    <option value={300}>300 Zeilen</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void openLogs(logContainer, logTail)}
                    className={`px-2.5 py-1 rounded text-xs ${btnSecondary}`}
                  >
                    Neu laden
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLogContainer(null);
                      setLogOutput('');
                      setLogFilter('');
                    }}
                    className={`px-2.5 py-1 rounded text-xs ${btnSecondary}`}
                  >
                    Schließen
                  </button>
                </div>
              </div>
              <pre className="text-[11px] font-mono leading-relaxed max-h-64 overflow-auto whitespace-pre-wrap text-zinc-300 bg-[#050505] p-3 rounded border border-zinc-900">
                {filteredLogText || 'Lade Container-Logs…'}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Compose-Stacks Editor & .env / Secrets Editor */}
      {activeTab === 'stacks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold">Gespeicherte Compose-Stacks</h4>
              <button
                type="button"
                onClick={() => {
                  setStackName('neuer-stack');
                  setYamlText(DEFAULT_STACK_TEMPLATE);
                  setEnvRows([{ key: 'TZ', value: 'Europe/Berlin' }]);
                }}
                className={`px-2.5 py-1 rounded text-xs inline-flex items-center gap-1 ${btnSecondary}`}
              >
                <Plus className="w-3.5 h-3.5" />
                Neu
              </button>
            </div>

            {(status?.savedStacks || []).length === 0 ? (
              <div className={`text-xs p-4 rounded-lg border border-dashed ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
                Noch keine Compose-Dateien unter {status?.stacksDir || '/srv/docker-stacks'} gefunden. Bearbeite rechts die Vorlage und speichere deinen ersten Stack.
              </div>
            ) : (
              <div className={`divide-y rounded-lg border ${isDark ? 'border-zinc-800 divide-zinc-900' : 'border-slate-200 divide-slate-100'}`}>
                {(status?.savedStacks || []).map((st) => (
                  <div key={st.name} className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setStackName(st.name);
                          setYamlText(st.yaml || DEFAULT_STACK_TEMPLATE);
                          loadStackEnv(st.name);
                        }}
                        className="text-left group"
                      >
                        <div className="text-xs font-semibold group-hover:text-sky-400 transition-colors">
                          {st.name}
                        </div>
                        <div className={`text-[11px] font-mono ${subtle}`}>
                          {st.status}
                        </div>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void execute(`up:${st.name}`, { action: 'stack_up', stackName: st.name })}
                          className={`p-1.5 rounded ${btnSecondary}`}
                          title="docker compose up -d"
                        >
                          <Play className="w-3.5 h-3.5 text-emerald-400" />
                        </button>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void execute(`pull:${st.name}`, { action: 'stack_pull', stackName: st.name })}
                          className={`p-1.5 rounded ${btnSecondary}`}
                          title="docker compose pull"
                        >
                          <Download className="w-3.5 h-3.5 text-sky-400" />
                        </button>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void execute(`down:${st.name}`, { action: 'stack_down', stackName: st.name })}
                          className={`p-1.5 rounded ${btnSecondary}`}
                          title="docker compose down"
                        >
                          <Square className="w-3.5 h-3.5 text-amber-400" />
                        </button>
                        {confirmDeleteStack === st.name ? (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => {
                              setConfirmDeleteStack(null);
                              void execute(`del:${st.name}`, { action: 'delete_stack', stackName: st.name, confirmDelete: true });
                            }}
                            className="px-2 py-1 rounded text-[11px] font-medium bg-red-600 text-white"
                          >
                            Entfernen?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStack(st.name)}
                            className={`p-1.5 rounded ${btnSecondary}`}
                            title="Stack löschen"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-400" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={`inline-flex items-center gap-1 p-0.5 rounded-lg border ${isDark ? 'bg-black border-zinc-800' : 'bg-slate-100 border-slate-200'}`}>
                <button
                  type="button"
                  onClick={() => setStackEditorSubTab('compose')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 ${
                    stackEditorSubTab === 'compose'
                      ? 'bg-sky-600 text-white'
                      : subtle
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  compose.yml
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStackEditorSubTab('env');
                    loadStackEnv(stackName);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 ${
                    stackEditorSubTab === 'env'
                      ? 'bg-sky-600 text-white'
                      : subtle
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  .env &amp; Secrets ({envRows.length})
                </button>
              </div>

              <input
                type="text"
                value={stackName}
                onChange={(e) => setStackName(e.target.value)}
                placeholder="stack-name"
                className={`px-3 py-1.5 rounded-lg text-xs font-mono w-44 outline-none ${inputCls}`}
              />
            </div>

            {stackEditorSubTab === 'compose' ? (
              <>
                <textarea
                  value={yamlText}
                  onChange={(e) => setYamlText(e.target.value)}
                  rows={11}
                  spellCheck={false}
                  className={`w-full rounded-lg p-3 text-xs font-mono leading-relaxed outline-none ${inputCls}`}
                />

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void execute('save_stack', { action: 'save_stack', stackName, yaml: yamlText, deployNow: false })}
                    className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${btnSecondary} disabled:opacity-50`}
                  >
                    <Save className="w-3.5 h-3.5" />
                    Validieren &amp; Speichern
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void execute('deploy_stack', { action: 'save_stack', stackName, yaml: yamlText, deployNow: true })}
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busyKey === 'deploy_stack' ? 'Starte Stack…' : 'Speichern & up -d'}
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className={subtle}>
                    Datei: <code className="font-mono">{status?.stacksDir || '/srv/docker-stacks'}/{stackName}/.env</code> (Dateirechte <code className="font-mono">0600</code>)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRevealSecrets((v) => !v)}
                      className={`px-2.5 py-1 rounded text-xs inline-flex items-center gap-1 ${btnSecondary}`}
                    >
                      {revealSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {revealSecrets ? 'Secrets maskieren' : 'Secrets anzeigen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnvRows((prev) => [...prev, { key: '', value: '' }])}
                      className={`px-2.5 py-1 rounded text-xs inline-flex items-center gap-1 ${btnSecondary}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Variable
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {envRows.map((row, idx) => {
                    const masked = !revealSecrets && isSecretKey(row.key);
                    return (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={row.key}
                          onChange={(e) =>
                            setEnvRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, key: e.target.value.toUpperCase() } : item))
                            )
                          }
                          placeholder="KEY_NAME"
                          className={`col-span-5 px-2.5 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
                        />
                        <input
                          type={masked ? 'password' : 'text'}
                          value={row.value}
                          onChange={(e) =>
                            setEnvRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                            )
                          }
                          placeholder="Wert"
                          className={`col-span-6 px-2.5 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() => setEnvRows((prev) => prev.filter((_, i) => i !== idx))}
                          className={`col-span-1 p-1.5 rounded flex items-center justify-center ${btnSecondary}`}
                          title="Zeile entfernen"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-400" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      void execute('save_env', {
                        action: 'save_env',
                        stackName,
                        entries: envRows.filter((r) => r.key.trim().length > 0),
                      })
                    }
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {busyKey === 'save_env' ? 'Speichere .env…' : '.env sicher speichern (0600)'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Image-Digest Update-Report */}
      {activeTab === 'updates' && (
        <div className="space-y-3">
          <div className={`text-xs ${subtle}`}>
            Letzte Digest-Prüfung:{' '}
            <span className="font-mono tabular-nums">
              {status?.lastUpdateCheckAt ? new Date(status.lastUpdateCheckAt).toLocaleString('de-DE') : 'Noch nicht durchgeführt'}
            </span>
          </div>
          {(status?.updateReport || []).length === 0 ? (
            <div className={`text-xs py-8 text-center border border-dashed rounded-lg ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
              Klicke oben auf „Image-Updates prüfen“, um lokale Image-Digests gegen die Registry zu vergleichen.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className={`border-b ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-500'}`}>
                    <th className="py-2 pr-3 font-medium">Image</th>
                    <th className="py-2 pr-3 font-medium">Container</th>
                    <th className="py-2 pr-3 font-medium">Lokal</th>
                    <th className="py-2 pr-3 font-medium">Registry</th>
                    <th className="py-2 font-medium text-right">Ergebnis</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-zinc-900' : 'divide-slate-100'}`}>
                  {(status?.updateReport || []).map((row) => (
                    <tr key={`${row.container}-${row.image}`}>
                      <td className="py-2 pr-3 font-mono text-[11px]">{row.image}</td>
                      <td className="py-2 pr-3">{row.container}</td>
                      <td className="py-2 pr-3 font-mono text-[11px]">{row.localDigest}</td>
                      <td className="py-2 pr-3 font-mono text-[11px]">{row.remoteDigest}</td>
                      <td className="py-2 text-right font-medium">
                        {row.updateState === 'update_verfuegbar' ? (
                          <span className="text-amber-400">Update verfügbar</span>
                        ) : row.updateState === 'aktuell' ? (
                          <span className="text-emerald-400">Aktuell</span>
                        ) : (
                          <span className={subtle}>{row.updateState}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      </section>
    </div>
  );
};
