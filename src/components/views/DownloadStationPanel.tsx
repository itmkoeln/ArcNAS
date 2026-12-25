import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FolderOpen,
  Gauge,
  Loader2,
  Lock,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  addDownloadJob,
  DownloadStationJob,
  DownloadStationResponse,
  fetchDownloadStation,
  LiveConnectionMode,
  LiveFileRoot,
  runDownloadJobAction,
  saveDownloadSettings,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface DownloadStationPanelProps {
  roots: LiveFileRoot[];
  initialPath: string;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

function buildPreviewDownloadState(defaultDir: string): DownloadStationResponse {
  const dir = defaultDir || '/srv/downloads';
  return {
    ok: true,
    aria2Installed: true,
    defaultDestDir: dir,
    maxSpeedMbps: 0,
    nightScheduleOnly: false,
    nightStartHour: 23,
    nightEndHour: 6,
    jobs: [
      {
        id: 'dl-prev-1',
        url: 'https://geo.mirror.pkgbuild.com/iso/latest/archlinux-x86_64.iso',
        kind: 'http',
        fileName: 'archlinux-x86_64.iso',
        destDir: dir,
        targetPath: `${dir}/archlinux-x86_64.iso`,
        status: 'completed',
        downloadedBytes: 1_140_000_000,
        totalBytes: 1_140_000_000,
        progressPct: 100,
        speedBytesPerSec: 0,
        nightOnly: false,
        createdAt: new Date(Date.now() - 3600_000).toISOString(),
        updatedAt: new Date(Date.now() - 3300_000).toISOString(),
        completedAt: new Date(Date.now() - 3300_000).toISOString(),
        error: null,
      },
    ],
  };
}

export const DownloadStationPanel: React.FC<DownloadStationPanelProps> = ({
  roots,
  initialPath,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const fallbackDir = initialPath || roots[0]?.path || '/srv';

  const [data, setData] = useState<DownloadStationResponse | null>(() =>
    isLive ? null : buildPreviewDownloadState(fallbackDir)
  );
  const [urlInput, setUrlInput] = useState('');
  const [destDir, setDestDir] = useState(fallbackDir);
  const [nightOnlyNew, setNightOnlyNew] = useState(false);

  const [maxSpeedMbps, setMaxSpeedMbps] = useState(0);
  const [nightScheduleOnly, setNightScheduleOnly] = useState(false);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!destDir && fallbackDir) setDestDir(fallbackDir);
  }, [destDir, fallbackDir]);

  const loadList = useCallback(
    async (silent = false) => {
      if (!isLive) return;
      if (!adminToken) {
        setAuthNeeded(true);
        return;
      }
      if (!silent) setLoading(true);
      setAuthNeeded(false);
      try {
        const res = await fetchDownloadStation(adminToken);
        setData(res);
        setMaxSpeedMbps(res.maxSpeedMbps);
        setNightScheduleOnly(res.nightScheduleOnly);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          setAuthNeeded(true);
        } else if (!silent) {
          setErrorMsg(err instanceof Error ? err.message : 'Download-Station konnte nicht geladen werden.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isLive, adminToken]
  );

  useEffect(() => {
    void loadList(false);
  }, [loadList]);

  // Live progress polling while any job is active
  useEffect(() => {
    if (!isLive || !adminToken || !data) return;
    const hasActive = data.jobs.some((j) => j.status === 'downloading' || j.status === 'queued');
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void loadList(true);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isLive, adminToken, data, loadList]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (!isLive) {
        const isMagnet = raw.toLowerCase().startsWith('magnet:?');
        const fname = isMagnet
          ? 'Magnet-Download'
          : raw.split('/').pop()?.split('?')[0] || 'download.bin';
        const job: DownloadStationJob = {
          id: `dl-prev-${Date.now()}`,
          url: raw,
          kind: isMagnet ? 'magnet' : 'http',
          fileName: fname,
          destDir,
          targetPath: `${destDir}/${fname}`,
          status: nightOnlyNew ? 'scheduled' : 'completed',
          downloadedBytes: nightOnlyNew ? 0 : 420_000_000,
          totalBytes: 420_000_000,
          progressPct: nightOnlyNew ? 0 : 100,
          speedBytesPerSec: 0,
          nightOnly: nightOnlyNew,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          error: null,
        };
        setData((prev) =>
          prev ? { ...prev, jobs: [job, ...prev.jobs] } : buildPreviewDownloadState(destDir)
        );
        setUrlInput('');
        onNotify(
          nightOnlyNew
            ? `Download „${fname}“ für das Nachtfenster (23:00–06:00 Uhr) eingeplant (Vorschau).`
            : `Download „${fname}“ abgeschlossen (Vorschau).`
        );
        return;
      }
      const res = await addDownloadJob(adminToken, {
        url: raw,
        destDir,
        nightOnly: nightOnlyNew,
      });
      setUrlInput('');
      onNotify(res.message);
      await loadList(true);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Download konnte nicht hinzugefügt werden.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleJobAction = async (
    op: 'start' | 'pause' | 'cancel' | 'retry' | 'remove' | 'install_aria2',
    id?: string
  ) => {
    setErrorMsg(null);
    setBusyJobId(id || op);
    try {
      if (!isLive) {
        if (op === 'remove' && id) {
          setData((prev) => (prev ? { ...prev, jobs: prev.jobs.filter((j) => j.id !== id) } : prev));
          onNotify('Eintrag entfernt (Vorschau).');
        } else if (id) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  jobs: prev.jobs.map((j) =>
                    j.id === id
                      ? {
                          ...j,
                          status:
                            op === 'pause' ? 'paused' : op === 'cancel' ? 'cancelled' : 'completed',
                          progressPct: op === 'start' || op === 'retry' ? 100 : j.progressPct,
                        }
                      : j
                  ),
                }
              : prev
          );
          onNotify('Aktion ausgeführt (Vorschau).');
        }
        return;
      }
      const res = await runDownloadJobAction(adminToken, op, id);
      onNotify(res.message);
      await loadList(true);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Download-Aktion fehlgeschlagen.');
      }
    } finally {
      setBusyJobId(null);
    }
  };

  const handleSaveSettings = async (nextSpeed: number, nextNight: boolean) => {
    setMaxSpeedMbps(nextSpeed);
    setNightScheduleOnly(nextNight);
    if (!isLive) {
      setData((prev) =>
        prev ? { ...prev, maxSpeedMbps: nextSpeed, nightScheduleOnly: nextNight } : prev
      );
      onNotify('Download-Einstellungen aktualisiert (Vorschau).');
      return;
    }
    try {
      const res = await saveDownloadSettings(adminToken, {
        defaultDestDir: destDir,
        maxSpeedMbps: nextSpeed,
        nightScheduleOnly: nextNight,
      });
      onNotify(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Einstellungen konnten nicht gespeichert werden.');
    }
  };

  if (isLive && authNeeded) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] p-8 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <div className="max-w-md space-y-1">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Admin-Anmeldung für die Download-Station erforderlich
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Lade große Dateien, ISO-Images oder Magnet-Links direkt im Hintergrund auf dein NAS — dein PC kann
            danach ausgeschaltet bleiben.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4]"
        >
          <Lock className="w-3.5 h-3.5" />
          Als Administrator anmelden
        </button>
      </div>
    );
  }

  const jobs = data?.jobs || [];
  const activeCount = jobs.filter((j) => j.status === 'downloading' || j.status === 'queued').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Download-Station & Nacht-Scheduler Studio"
        subtitle="Autonome HTTP/HTTPS- und Magnet-Downloads über aria2 mit Bandbreiten-Drossel und Nachtfenster (23:00–06:00)."
        versionTag="v3.5.0 Arktika Paruo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-download-station-pruefbericht.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Download-Station Prüfbericht',
            `Zielordner: ${destDir} · aria2 installiert: ${data?.aria2Installed ? 'Ja' : 'Nein'}`,
            `Aktive Aufträge: ${activeCount} · Gesamt: ${jobs.length}`,
            `Tempo-Limit: ${maxSpeedMbps > 0 ? `${maxSpeedMbps} Mbit/s` : 'Unbegrenzt'} · Nachtfenster: ${nightScheduleOnly ? 'Nur nachts (23:00–06:00)' : 'Jederzeit'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktive Aufträge',
            value: `${activeCount}`,
            sublabel: `${jobs.length} Aufträge gesamt`,
            tone: activeCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'Tempo-Limit',
            value: maxSpeedMbps > 0 ? `${maxSpeedMbps} Mbit/s` : 'Unbegrenzt',
            sublabel: 'Globale Drossel',
          },
          {
            label: 'Nachtfenster',
            value: nightScheduleOnly || nightOnlyNew ? '23:00–06:00' : 'Sofortstart',
            sublabel: nightScheduleOnly ? 'Global aktiv' : 'Pro Auftrag wählbar',
          },
          {
            label: 'aria2 Engine',
            value: data?.aria2Installed ? 'Bereit' : 'Fehlt',
            sublabel: destDir,
            tone: data?.aria2Installed ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'dl-night',
            title: 'Nachtfenster (23:00–06:00)',
            description: 'Aktiviert den strom- und bandbreitenschonenden Nachtmodus für große Downloads.',
            actionLabel: 'Nachtmodus aktivieren',
            onApply: () => {
              setNightOnlyNew(true);
              void handleSaveSettings(maxSpeedMbps, true);
            },
          },
          {
            id: 'dl-limit50',
            title: 'Heimnetz-Limit 50 Mbit/s',
            description: 'Begrenzt Downloads auf 50 Mbit/s, damit Video-Calls und Streaming im LAN ruckelfrei bleiben.',
            actionLabel: '50 Mbit/s setzen',
            onApply: () => void handleSaveSettings(50, nightScheduleOnly),
          },
          {
            id: 'dl-fullspeed',
            title: 'Volle Geschwindigkeit + Sync',
            description: 'Hebt das Bandbreitenlimit auf und aktualisiert alle laufenden Download-Aufträge.',
            actionLabel: 'Unbegrenzt aktivieren',
            onApply: () => {
              setNightOnlyNew(false);
              void handleSaveSettings(0, false);
              void loadList(false);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'dl-aria2',
            title: 'aria2c Version & Protokoll-Support prüfen',
            description: 'Verifiziert installierte aria2c-Binaries inklusive BitTorrent-/Magnet-Unterstützung.',
            command: 'aria2c --version | head -n 6',
          },
          {
            id: 'dl-space',
            title: 'Freien Speicherplatz im Zielordner prüfen',
            description: 'Stellt sicher, dass ausreichend Platz vor dem Start großer ISO-Downloads frei ist.',
            command: `df -h "${destDir}"`,
          },
          {
            id: 'dl-sockets',
            title: 'Aktive Download-Verbindungen inspizieren',
            description: 'Zeigt offene TCP/UDP-Sockets von aria2c und dem ArctisOS Download-Worker.',
            command: 'ss -tulnp | grep -E "aria2|node" || true',
          },
          {
            id: 'dl-service',
            title: 'ArctisOS Hintergrunddienst prüfen',
            description: 'Kontrolliert Logs und Status des serverseitigen Download-Schedulers.',
            command: 'systemctl status arctis-server.service --no-pager',
          },
        ]}
      />
      {/* Add Download Form Card */}
      <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Download-Station — Hintergrund-Downloads direkt aufs NAS
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Füge eine HTTP/HTTPS-Adresse oder einen Magnet-Link ein. Das NAS lädt die Datei selbstständig herunter.
            </p>
          </div>
          {isLive && data && !data.aria2Installed && (
            <button
              type="button"
              disabled={busyJobId !== null}
              onClick={() => void handleJobAction('install_aria2')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              {busyJobId === 'install_aria2' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              aria2 für Magnet-Links installieren
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleAdd(e)} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://beispiel.de/datei.iso oder magnet:?xt=urn:btih:..."
              className="flex-1 px-3.5 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={submitting || !urlInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50 shrink-0"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Download starten
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <FolderOpen className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>Zielordner:</span>
              <select
                value={destDir}
                onChange={(e) => setDestDir(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12]"
              >
                {roots.map((r) => (
                  <option key={r.id} value={r.path}>
                    {r.label} ({r.path})
                  </option>
                ))}
                {!roots.some((r) => r.path === destDir) && destDir && (
                  <option value={destDir}>{destDir}</option>
                )}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={nightOnlyNew}
                onChange={(e) => setNightOnlyNew(e.target.checked)}
                className="rounded accent-[#0067C0]"
              />
              <Moon className="w-3.5 h-3.5 text-amber-500" />
              Erst nachts laden (23:00–06:00 Uhr)
            </label>
          </div>
        </form>

        {/* Global Speed Limit & Schedule Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
              <Gauge className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Tempo-Limit:
            </span>
            {[
              { label: 'Unbegrenzt', val: 0 },
              { label: '25 Mbit/s', val: 25 },
              { label: '50 Mbit/s', val: 50 },
              { label: '100 Mbit/s', val: 100 },
              { label: '250 Mbit/s', val: 250 },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => void handleSaveSettings(opt.val, nightScheduleOnly)}
                className={`px-2.5 py-1 rounded-md border transition-colors ${
                  maxSpeedMbps === opt.val
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white border-transparent font-semibold'
                    : 'bg-slate-50 dark:bg-[#111111] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadList(false)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Active & Past Downloads List */}
      <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Download-Aufträge ({jobs.length} gesamt · {activeCount} aktiv)
          </h3>
          {!isLive && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-500">
              Vorschau-Modus
            </span>
          )}
        </div>

        {jobs.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Noch keine Downloads angelegt. Füge oben eine Web-Adresse oder einen Magnet-Link ein.
          </div>
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => {
              const isActive = job.status === 'downloading' || job.status === 'queued';
              const isDone = job.status === 'completed';
              const isFailed = job.status === 'failed' || job.status === 'cancelled';
              const isScheduled = job.status === 'scheduled';
              const speedMb = job.speedBytesPerSec > 0 ? (job.speedBytesPerSec / (1024 * 1024)).toFixed(1) : null;

              return (
                <div
                  key={job.id}
                  className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : isFailed ? (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        ) : isScheduled ? (
                          <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                        ) : isActive ? (
                          <Loader2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] animate-spin shrink-0" />
                        ) : (
                          <Pause className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {job.fileName}
                        </span>
                        <span className="px-1.5 py-0.5 text-[10px] font-medium uppercase rounded bg-slate-200/80 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300">
                          {job.kind === 'magnet' ? 'Magnet' : 'HTTP/S'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        Ziel: {job.destDir} · Quelle: {job.url}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isActive ? (
                        <button
                          type="button"
                          disabled={busyJobId !== null}
                          onClick={() => void handleJobAction('cancel', job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]"
                        >
                          <Pause className="w-3 h-3" />
                          Stoppen
                        </button>
                      ) : !isDone ? (
                        <button
                          type="button"
                          disabled={busyJobId !== null}
                          onClick={() => void handleJobAction(isScheduled ? 'start' : 'retry', job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4]"
                        >
                          {isScheduled ? <Play className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                          {isScheduled ? 'Sofort starten' : 'Neu starten'}
                        </button>
                      ) : null}

                      <button
                        type="button"
                        disabled={busyJobId !== null}
                        onClick={() => void handleJobAction('remove', job.id)}
                        title="Aus Liste entfernen"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1">
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isDone
                            ? 'bg-emerald-500'
                            : isFailed
                            ? 'bg-rose-500'
                            : isScheduled
                            ? 'bg-amber-500'
                            : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
                        }`}
                        style={{ width: `${Math.max(isActive ? 4 : 0, Math.min(100, job.progressPct))}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {isDone
                          ? `Fertig (${formatBytes(job.totalBytes || job.downloadedBytes)})`
                          : isScheduled
                          ? 'Eingeplant für Nachtfenster (23:00–06:00 Uhr)'
                          : isFailed
                          ? job.error || 'Abgebrochen / Fehlgeschlagen'
                          : `${job.progressPct} % · ${formatBytes(job.downloadedBytes)}${
                              job.totalBytes > 0 ? ` / ${formatBytes(job.totalBytes)}` : ''
                            }${speedMb ? ` · ${speedMb} MB/s` : ''}`}
                      </span>
                      <span>{new Date(job.createdAt).toLocaleString('de-DE')}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
