import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FolderOpen,
  FolderSync,
  Play,
  Plus,
  Power,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveFolderAutopilotStatus,
  FolderAutopilotAction,
  FolderAutopilotRule,
  FolderAutopilotStatus,
  LiveConnectionMode,
  runLiveFolderAutopilot,
  saveLiveFolderAutopilotRule,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface FolderAutopilotPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  onOpenFolder?: (dirPath: string) => void;
  initialViewMode?: DualViewMode;
}

const ACTION_META: Record<FolderAutopilotAction, { label: string; hint: string }> = {
  'sort-by-date': {
    label: 'Nach Datum sortieren (JJJJ/MM)',
    hint: 'Sortiert Dateien automatisch in Unterordner nach Jahr und Monat.',
  },
  'extract-archives': {
    label: 'ZIP & TAR automatisch entpacken',
    hint: 'Entpackt Archive sicher mit Zip-Slip-Schutz in einen eigenen Unterordner.',
  },
  'archive-old': {
    label: 'Alte Dateien ins Archiv verschieben',
    hint: 'Verschiebt Dateien älter als X Tage automatisch in einen Archiv-Ordner.',
  },
  'move-by-ext': {
    label: 'Nach Dateityp verschieben',
    hint: 'Verschiebt bestimmte Dateiendungen (z. B. .pdf, .mp4) in den Zielordner.',
  },
  'clean-filenames': {
    label: 'Dateinamen bereinigen',
    hint: 'Ersetzt Sonderzeichen, Umlaute und Leerzeichen sauber ohne Überschreiben.',
  },
};

function buildPreviewStatus(): FolderAutopilotStatus {
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    schedule: 'hourly',
    rules: [
      {
        id: 'fauto-prev-1',
        name: 'Handy-Uploads nach Jahr/Monat ordnen',
        enabled: true,
        action: 'sort-by-date',
        sourceDir: '/srv/daten/Uploads_Neu',
        targetDir: '/srv/daten/Fotos_Archiv',
        extensions: ['.jpg', '.jpeg', '.heic', '.mp4'],
        minAgeDays: 0,
        keepArchiveCopy: true,
        createdAt: nowIso,
        lastRunAt: nowIso,
        lastMatchedCount: 14,
        totalProcessed: 248,
      },
      {
        id: 'fauto-prev-2',
        name: 'Downloads: ZIPs entpacken & alte Dateien archivieren',
        enabled: true,
        action: 'extract-archives',
        sourceDir: '/srv/daten/Downloads',
        targetDir: '/srv/daten/Downloads/Entpackt',
        extensions: ['.zip', '.tgz'],
        minAgeDays: 0,
        keepArchiveCopy: true,
        createdAt: nowIso,
        lastRunAt: nowIso,
        lastMatchedCount: 2,
        totalProcessed: 31,
      },
    ],
    runs: [
      {
        id: 'fa-run-prev-1',
        ranAt: nowIso,
        rulesExecuted: 2,
        filesProcessed: 16,
        summary: '2 Regel(n) geprüft · 16 Datei(en) verarbeitet',
      },
    ],
    counts: {
      totalRules: 2,
      enabledRules: 2,
      totalProcessed: 279,
    },
    tools: {
      bsdtar: true,
      unzip: true,
      exiftool: true,
    },
    availableRoots: [
      { path: '/srv/daten', label: 'Daten-Pool (/srv/daten)' },
      { path: '/mnt/tank', label: 'ZFS Tank (/mnt/tank)' },
    ],
    timerActive: true,
  };
}

function formatTime(iso: string | null): string {
  if (!iso) return 'Noch nie';
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return iso;
  }
}

export const FolderAutopilotPanel: React.FC<FolderAutopilotPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  onOpenFolder,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<FolderAutopilotStatus | null>(() =>
    isLive ? null : buildPreviewStatus()
  );
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dryRunPreview, setDryRunPreview] = useState<
    Array<{ ruleName: string; action: string; from: string; to: string }>
  >([]);

  // New rule form
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [action, setAction] = useState<FolderAutopilotAction>('sort-by-date');
  const [sourceDir, setSourceDir] = useState('/srv/daten/Eingang');
  const [targetDir, setTargetDir] = useState('/srv/daten/Archiv');
  const [extensionsRaw, setExtensionsRaw] = useState('.jpg, .png, .pdf');
  const [minAgeDays, setMinAgeDays] = useState(90);
  const [keepArchiveCopy, setKeepArchiveCopy] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLiveFolderAutopilotStatus(adminToken);
      setStatus(data);
      const root = data.availableRoots[0]?.path;
      if (root) {
        setSourceDir((cur) => (cur.startsWith('/srv/daten/') ? `${root}/Eingang` : cur));
        setTargetDir((cur) => (cur.startsWith('/srv/daten/') ? `${root}/Archiv` : cur));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleScheduleChange = async (schedule: 'off' | '15min' | 'hourly' | 'daily') => {
    setBusy('schedule');
    setErrorMsg(null);
    try {
      if (!isLive) {
        setStatus((prev) =>
          prev ? { ...prev, schedule, timerActive: schedule !== 'off' } : prev
        );
        onNotify(`Autopilot-Zeitplan auf „${schedule}“ umgestellt (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await saveLiveFolderAutopilotRule(adminToken, { scheduleOnly: true, schedule });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Zeitplan konnte nicht gespeichert werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sourceDir.trim()) {
      setErrorMsg('Bitte Regel-Namen und Quellordner angeben.');
      return;
    }
    setBusy('create');
    setErrorMsg(null);
    try {
      const exts = extensionsRaw
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .map((s) => (s.startsWith('.') ? s : `.${s}`));

      if (!isLive) {
        const nowIso = new Date().toISOString();
        const created: FolderAutopilotRule = {
          id: `fauto-demo-${Date.now()}`,
          name: name.trim(),
          enabled: true,
          action,
          sourceDir: sourceDir.trim(),
          targetDir: action === 'clean-filenames' ? sourceDir.trim() : targetDir.trim(),
          extensions: exts,
          minAgeDays: action === 'archive-old' ? Math.max(1, minAgeDays) : 0,
          keepArchiveCopy,
          createdAt: nowIso,
          lastRunAt: null,
          lastMatchedCount: 0,
          totalProcessed: 0,
        };
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                rules: [...prev.rules, created],
                counts: {
                  ...prev.counts,
                  totalRules: prev.counts.totalRules + 1,
                  enabledRules: prev.counts.enabledRules + 1,
                },
              }
            : prev
        );
        setName('');
        setShowForm(false);
        onNotify(`Regel „${created.name}“ gespeichert (Vorschau).`);
        return;
      }

      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await saveLiveFolderAutopilotRule(adminToken, {
        name: name.trim(),
        action,
        sourceDir: sourceDir.trim(),
        targetDir: action === 'clean-filenames' ? sourceDir.trim() : targetDir.trim(),
        extensions: exts,
        minAgeDays: action === 'archive-old' ? minAgeDays : 0,
        keepArchiveCopy,
      });
      setStatus(res.status);
      setName('');
      setShowForm(false);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Regel konnte nicht gespeichert werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleToggleOrDelete = async (mode: 'toggle' | 'delete', id: string) => {
    setBusy(`${mode}-${id}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        setStatus((prev) => {
          if (!prev) return prev;
          const nextRules =
            mode === 'delete'
              ? prev.rules.filter((r) => r.id !== id)
              : prev.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
          return {
            ...prev,
            rules: nextRules,
            counts: {
              ...prev.counts,
              totalRules: nextRules.length,
              enabledRules: nextRules.filter((r) => r.enabled).length,
            },
          };
        });
        onNotify(mode === 'delete' ? 'Regel gelöscht (Vorschau).' : 'Regel-Status geändert.');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await saveLiveFolderAutopilotRule(
        adminToken,
        mode === 'delete' ? { deleteId: id } : { toggleId: id }
      );
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleRun = async (opts: { ruleId?: string; dryRun: boolean }) => {
    setBusy(opts.dryRun ? 'dry-run' : opts.ruleId ? `run-${opts.ruleId}` : 'run-all');
    setErrorMsg(null);
    try {
      if (!isLive) {
        if (opts.dryRun) {
          setDryRunPreview([
            {
              ruleName: status?.rules[0]?.name || 'Regel',
              action: 'sort-by-date',
              from: '/srv/daten/Uploads_Neu/IMG_20261215.jpg',
              to: '/srv/daten/Fotos_Archiv/2026/12/IMG_20261215.jpg',
            },
          ]);
          onNotify('Testlauf (Vorschau): 1 Datei würde verschoben — nichts verändert.');
        } else {
          setDryRunPreview([]);
          onNotify('Ordner-Autopilot in der Vorschau ausgeführt.');
        }
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveFolderAutopilot(adminToken, opts);
      setStatus(res.status);
      setDryRunPreview(opts.dryRun ? res.previewActions : []);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ausführung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  if (loading && !status) {
    return (
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
        <RefreshCw className="w-4 h-4 animate-spin text-[#0067C0] dark:text-[#4CC2FF]" />
        Lade Ordner-Autopilot Regeln…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Ordner-Autopilot & Regel-Engine Studio"
        subtitle="Zeitgesteuerte Wenn-Dann-Regeln zum Sortieren, Entpacken mit Zip-Slip-Schutz, Archivieren & Dateinamen-Bereinigen."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-folder-autopilot.txt"
        buildReportText={() =>
          [
            `ArctisOS Ordner-Autopilot Bericht`,
            `Zeitplan: ${status?.schedule || 'off'} · Aktive Regeln: ${status?.counts.enabledRules ?? 0}/${status?.counts.totalRules ?? 0}`,
            `Verarbeitete Dateien gesamt: ${status?.counts.totalProcessed ?? 0}`,
            ...(status?.rules || []).map(
              (r) => `  [${r.enabled ? 'AKTIV' : 'PAUSE'}] ${r.name}: ${r.action} (${r.sourceDir} -> ${r.targetDir})`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'Aktive Regeln', value: `${status?.counts.enabledRules ?? 0}/${status?.counts.totalRules ?? 0}`, sublabel: status?.timerActive ? 'Timer aktiv' : 'Manuell', tone: (status?.counts.enabledRules ?? 0) > 0 ? 'ok' : 'default' },
          { label: 'Verarbeitet gesamt', value: `${status?.counts.totalProcessed ?? 0}`, sublabel: 'Dateien geordnet' },
          { label: 'Automatik-Takt', value: status?.schedule || 'off', sublabel: status?.tools.bsdtar ? 'bsdtar + Zip-Slip-Schutz' : 'Standard' },
          { label: 'Modus', value: isLive ? 'Live-Host' : 'Vorschau', sublabel: `${dryRunPreview.length} Dry-Run Aktionen` },
        ]}
        templates={[
          {
            id: 'fauto-photos',
            title: 'Fotos automatisch nach JJJJ/MM ordnen',
            description: 'Legt eine Regel für Kamera-/Handy-Uploads (.jpg, .heic, .mp4) im Datums-Baum an.',
            actionLabel: 'Foto-Regel vorbereiten',
            onApply: () => {
              setName('Fotos nach Jahr/Monat ordnen');
              setAction('sort-by-date');
              setSourceDir('/srv/daten/Uploads_Neu');
              setTargetDir('/srv/daten/Fotos_Archiv');
              setExtensionsRaw('.jpg, .jpeg, .heic, .mp4');
              setShowForm(true);
              onNotify('Foto-Sortierregel im Formular vorbelegt.');
            },
          },
          {
            id: 'fauto-unzip',
            title: 'Downloads sicher entpacken (Zip-Slip-Schutz)',
            description: 'Entpackt eingehende ZIP/TAR-Archive in einen Zielordner und sichert das Original.',
            actionLabel: 'Entpack-Regel laden',
            onApply: () => {
              setName('Downloads sicher entpacken');
              setAction('extract-archives');
              setSourceDir('/srv/daten/Downloads');
              setTargetDir('/srv/daten/Downloads/Entpackt');
              setExtensionsRaw('.zip, .tar.gz, .tgz');
              setKeepArchiveCopy(true);
              setShowForm(true);
              onNotify('Archiv-Entpackregel mit Zip-Slip-Schutz vorbelegt.');
            },
          },
          {
            id: 'fauto-dryrun',
            title: 'Sicherer Dry-Run Testlauf',
            description: 'Prüft alle aktiven Regeln ohne eine einzige Datei zu verschieben oder zu verändern.',
            actionLabel: 'Testlauf starten',
            onApply: () => {
              void handleRun({ dryRun: true });
            },
          },
        ]}
        expertChecks={[
          {
            id: 'fauto-timers',
            title: 'Autopilot Systemd-Timer prüfen',
            command: 'systemctl list-timers arctis-autopilot* --all',
            description: 'Zeigt die nächste geplante Ausführung und den Status des Ordner-Autopilot-Timers.',
          },
          {
            id: 'fauto-bsdtar',
            title: 'Archivinhalt gefahrlos inspizieren',
            command: 'bsdtar -tf /srv/daten/Downloads/archiv.zip',
            description: 'Prüft Pfade im Archiv auf relative Traversierungen (../) vor dem Entpacken.',
          },
          {
            id: 'fauto-find',
            title: 'Alte Dateien (>90 Tage) vorab auflisten',
            command: 'find /srv/daten -maxdepth 3 -mtime +90',
            description: 'Ermittelt Kandidaten für automatische Archivierungsregeln direkt auf Dateisystem-Ebene.',
          },
        ]}
      />

      {/* Kopfzeile */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FolderSync className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Ordner-Autopilot (Wenn-Dann-Regeln für Dateien)
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Räumt deine NAS-Ordner vollautomatisch nach Zeitplan auf: sortiert Fotos nach Jahr/Monat, entpackt ZIP-Archive mit Zip-Slip-Schutz, verschiebt alte Dateien ins Archiv oder bereinigt Dateinamen — inklusive sicherer Testlauf-Vorschau.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRun({ dryRun: true })}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              Testlauf (Vorschau)
            </button>
            <button
              type="button"
              onClick={() => void handleRun({ dryRun: false })}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Jetzt ausführen
            </button>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Neue Regel
            </button>
          </div>
        </div>

        {/* Status- & Zeitplan-Leiste */}
        {status && (
          <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span>
                Aktive Regeln:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {status.counts.enabledRules}/{status.counts.totalRules}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-white/20">·</span>
              <span>
                Verarbeitet gesamt:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {status.counts.totalProcessed}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-white/20">·</span>
              <span className="inline-flex items-center gap-1">
                {status.tools.bsdtar || status.tools.unzip ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                )}
                Archiv-Entpacker
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>Automatik:</span>
              <select
                value={status.schedule}
                onChange={(e) =>
                  void handleScheduleChange(
                    e.target.value as 'off' | '15min' | 'hourly' | 'daily'
                  )
                }
                disabled={busy !== null}
                className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              >
                <option value="off">Aus (nur manuell)</option>
                <option value="15min">Alle 15 Minuten</option>
                <option value="hourly">Stündlich</option>
                <option value="daily">Täglich (03:15 Uhr)</option>
              </select>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Testlauf-Vorschau */}
      {dryRunPreview.length > 0 && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-amber-300 dark:border-amber-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              Testlauf-Vorschau ({dryRunPreview.length} geplante Datei-Aktionen — noch nichts verändert)
            </div>
            <button
              type="button"
              onClick={() => setDryRunPreview([])}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Schließen
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-[11px] font-mono max-h-48 overflow-y-auto">
            {dryRunPreview.map((item, idx) => (
              <div key={`${item.from}-${idx}`} className="py-1.5 flex flex-wrap items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="truncate">{item.from}</span>
                <ArrowRight className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                <span className="truncate text-slate-900 dark:text-slate-100">{item.to}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Neue Regel erstellen */}
      {showForm && (
        <form
          onSubmit={handleCreateRule}
          className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Neue Wenn-Dann-Regel anlegen
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Regel-Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z.B. Scans nach Monat ordnen"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Aktion (Dann…)
              </label>
              <select
                value={action}
                onChange={(e) => setAction(e.target.value as FolderAutopilotAction)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              >
                {(Object.keys(ACTION_META) as FolderAutopilotAction[]).map((k) => (
                  <option key={k} value={k}>
                    {ACTION_META[k].label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {ACTION_META[action].hint}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Quellordner (Wenn neue Datei in…)
              </label>
              <input
                type="text"
                value={sourceDir}
                onChange={(e) => setSourceDir(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
            </div>
            {action !== 'clean-filenames' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Zielordner
                </label>
                <input
                  type="text"
                  value={targetDir}
                  onChange={(e) => setTargetDir(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Dateiendungen-Filter (optional, kommagetrennt)
              </label>
              <input
                type="text"
                value={extensionsRaw}
                onChange={(e) => setExtensionsRaw(e.target.value)}
                placeholder="Leer = alle Dateien, oder z.B. .jpg, .pdf, .zip"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
            </div>

            {action === 'archive-old' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Mindestalter (Tage)
                </label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={minAgeDays}
                  onChange={(e) => setMinAgeDays(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            {action === 'extract-archives' && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepArchiveCopy}
                  onChange={(e) => setKeepArchiveCopy(e.target.checked)}
                  className="rounded border-slate-300 dark:border-white/20 accent-[#0067C0]"
                />
                Original-Archiv nach Entpacken in `_entpackt/` aufbewahren
              </label>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy !== null}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50"
            >
              Regel speichern
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              Abbrechen
            </button>
          </div>
        </form>
      )}

      {/* Regel-Liste */}
      <div className="space-y-3">
        {status && status.rules.length > 0 ? (
          status.rules.map((rule) => (
            <div
              key={rule.id}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rule.name}
                    </span>
                    <span className="text-xs text-slate-400">·</span>
                    <span
                      className={`text-xs font-medium ${
                        rule.enabled
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {rule.enabled ? 'Aktiv' : 'Pausiert'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {ACTION_META[rule.action]?.label || rule.action}
                    {rule.action === 'archive-old' ? ` (ab ${rule.minAgeDays} Tagen)` : ''}
                    {rule.extensions.length > 0 ? ` · Filter: ${rule.extensions.join(', ')}` : ' · Alle Dateitypen'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                    {rule.sourceDir}
                    {rule.targetDir !== rule.sourceDir ? ` → ${rule.targetDir}` : ''}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Letzter Lauf: {formatTime(rule.lastRunAt)} · Gesamt verarbeitet: {rule.totalProcessed}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {onOpenFolder && (
                    <button
                      type="button"
                      onClick={() => onOpenFolder(rule.sourceDir)}
                      title="Quellordner öffnen"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRun({ ruleId: rule.id, dryRun: false })}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
                  >
                    <Play className="w-3 h-3" />
                    Ausführen
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleOrDelete('toggle', rule.id)}
                    disabled={busy !== null}
                    title={rule.enabled ? 'Regel pausieren' : 'Regel aktivieren'}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleOrDelete('delete', rule.id)}
                    disabled={busy !== null}
                    title="Regel löschen"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="bg-white dark:bg-[#0A0A0A] border border-dashed border-slate-200 dark:border-white/[0.12] rounded-xl p-6 text-center space-y-1.5">
            <FolderSync className="w-6 h-6 mx-auto text-slate-400" />
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Noch keine Autopilot-Regel angelegt
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Erstelle oben eine Wenn-Dann-Regel, damit dein NAS Ordner automatisch aufräumt.
            </p>
          </div>
        )}
      </div>

      {/* Letzte Durchläufe */}
      {status && status.runs.length > 0 && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Letzte Autopilot-Durchläufe
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {status.runs.slice(0, 6).map((run) => (
              <div
                key={run.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-400"
              >
                <span className="text-slate-800 dark:text-slate-200">{run.summary}</span>
                <span className="font-mono tabular-nums text-[11px]">{formatTime(run.ranAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
