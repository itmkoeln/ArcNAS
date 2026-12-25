import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Play,
  Plus,
  Trash2,
  ShieldCheck,
  Clock,
  Mail,
  Save,
  FolderCheck,
} from 'lucide-react';
import {
  NasState,
  RestoreDrillConfig,
  RestoreDrillRun,
  RestoreDrillTarget,
} from '../../types/nas';
import { executeHostAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface RestoreDrillsPanelProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onUpdateRestoreDrills: (cfg: RestoreDrillConfig) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_EMPTY_DRILLS: RestoreDrillConfig = {
  enabled: false,
  schedule: 'weekly',
  alertOnFailure: true,
  alertEmail: '',
  maxSampleFiles: 10,
  verifySha256: true,
  targets: [],
  history: [],
};

export const RestoreDrillsPanel: React.FC<RestoreDrillsPanelProps> = ({
  state,
  connectionMode,
  adminToken,
  onUpdateRestoreDrills,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const cfg: RestoreDrillConfig = state.restoreDrills || DEFAULT_EMPTY_DRILLS;
  const defaultBase =
    state.pools.find((p) => p.mountpoint && p.mountpoint !== '/')?.mountpoint || '/srv';

  const [newLabel, setNewLabel] = useState('');
  const [newPath, setNewPath] = useState(defaultBase);
  const [newType, setNewType] = useState<RestoreDrillTarget['sourceType']>('backup-path');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const persistConfig = async (next: RestoreDrillConfig, toastMsg?: string) => {
    onUpdateRestoreDrills(next);
    if (!isLive) {
      if (toastMsg) onNotify(toastMsg);
      return;
    }
    setSaving(true);
    try {
      const res = await executeHostAction(adminToken, 'restore_drill_action', {
        subAction: 'save_config',
        config: next,
      });
      if (res.output) {
        try {
          const parsed = JSON.parse(res.output) as RestoreDrillConfig;
          if (parsed && typeof parsed === 'object') {
            onUpdateRestoreDrills(parsed);
          }
        } catch {
          // keep local sanitized state
        }
      }
      onNotify(res.message || toastMsg || 'Restore-Drill-Konfiguration gespeichert.');
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRunDrill = async (target: RestoreDrillTarget) => {
    setRunningId(target.id);
    if (!isLive) {
      window.setTimeout(() => {
        const fakeHash = Array.from({ length: 16 }, (_, i) =>
          ((Date.now() + i * 37) % 256).toString(16).padStart(2, '0')
        ).join('');
        const nextRun: RestoreDrillRun = {
          id: `drill-run-${Date.now()}`,
          timestamp: new Date().toISOString(),
          targetLabel: target.label,
          sourcePath: target.sourcePath,
          filesChecked: Math.min(cfg.maxSampleFiles, 8),
          bytesChecked: 4194304,
          sampleSha256: fakeHash,
          durationMs: 280,
          status: 'PASS',
          message: `Vorschau: ${Math.min(cfg.maxSampleFiles, 8)} Dateien in /tmp wiederhergestellt & per SHA-256 verifiziert.`,
        };
        onUpdateRestoreDrills({
          ...cfg,
          history: [nextRun, ...cfg.history].slice(0, 30),
        });
        onNotify(`Vorschau: Restore-Drill "${target.label}" bestanden (SHA-256 OK).`);
        setRunningId(null);
      }, 450);
      return;
    }

    try {
      const res = await executeHostAction(adminToken, 'restore_drill_action', {
        subAction: 'run_now',
        sourcePath: target.sourcePath,
        targetLabel: target.label,
        maxSampleFiles: cfg.maxSampleFiles,
      });
      if (res.output) {
        try {
          const runResult = JSON.parse(res.output) as RestoreDrillRun;
          if (runResult && runResult.id) {
            onUpdateRestoreDrills({
              ...cfg,
              history: [runResult, ...cfg.history].slice(0, 30),
            });
          }
        } catch {
          // ignore parse issue
        }
      }
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Restore-Test fehlgeschlagen.');
      }
    } finally {
      setRunningId(null);
    }
  };

  const passCount = cfg.history.filter((h) => h.status === 'PASS').length;
  const failCount = cfg.history.filter((h) => h.status === 'FAIL').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Restore-Drills & SHA-256-Verifikations-Studio"
        subtitle="Automatisierte Stichproben-Wiederherstellungstests in isoliertem /tmp-Sandbox-Pfad mit Bit-für-Bit-SHA-256-Nachweis."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Prüfziele',
            value: String(cfg.targets.length),
            sublabel: cfg.enabled ? 'Systemd-Timer aktiv' : 'Timer pausiert',
            tone: cfg.targets.length > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Verifikations-Bilanz',
            value: `${passCount} PASS · ${failCount} FAIL`,
            sublabel: `${cfg.history.length} Läufe protokolliert`,
            tone: failCount > 0 ? 'crit' : passCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'Drill-Intervall',
            value: cfg.schedule.toUpperCase(),
            sublabel: `Max. ${cfg.maxSampleFiles} Stichproben`,
          },
          {
            label: 'SHA-256 Bit-Check',
            value: cfg.verifySha256 ? 'Erzwungen' : 'Optional',
            sublabel: cfg.alertOnFailure ? 'Alarm bei Fehler aktiv' : 'Stille Protokollierung',
            tone: cfg.verifySha256 ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'drill-weekly-zt',
            title: 'Wöchentlicher Zero-Trust-Drill',
            description: 'Aktiviert wöchentliche Prüfung mit 15 Stichproben, erzwungenem SHA-256-Vergleich & Fehleralarm.',
            actionLabel: 'Zero-Trust-Profil',
            onApply: () =>
              void persistConfig(
                {
                  ...cfg,
                  enabled: true,
                  schedule: 'weekly',
                  maxSampleFiles: 15,
                  verifySha256: true,
                  alertOnFailure: true,
                },
                'Restore-Drill-Profil „Wöchentlicher Zero-Trust-Drill“ aktiviert.'
              ),
          },
          {
            id: 'drill-daily-critical',
            title: 'Täglicher Hochsicherheits-Drill',
            description: 'Prüft täglich bis zu 25 kritische Dateien direkt nach dem Nacht-Backup.',
            actionLabel: 'Täglich aktivieren',
            onApply: () =>
              void persistConfig(
                {
                  ...cfg,
                  enabled: true,
                  schedule: 'daily',
                  maxSampleFiles: 25,
                  verifySha256: true,
                  alertOnFailure: true,
                },
                'Restore-Drill-Profil „Täglicher Hochsicherheits-Drill“ aktiviert.'
              ),
          },
          {
            id: 'drill-run-first',
            title: 'Sofort-Verifikation auslösen',
            description: 'Startet direkt einen Restore-Test für das erste konfigurierte Prüfziel.',
            actionLabel: 'Drill jetzt starten',
            onApply: () => {
              if (cfg.targets[0]) {
                void handleRunDrill(cfg.targets[0]);
              } else {
                onNotify('Bitte zuerst unten mindestens ein Restore-Prüfziel hinzufügen.');
              }
            },
          },
        ]}
        expertChecks={[
          {
            id: 'drill-timer-unit',
            title: 'Restore-Drill systemd-Timer verifizieren',
            description: 'Zeigt die geplante nächste Ausführung und den letzten Exit-Code des Drills.',
            command: "systemctl list-timers '*restore-drill*' --all",
          },
          {
            id: 'drill-journal',
            title: 'Restore-Drill-Protokoll im Systemd-Journal lesen',
            description: 'Prüft SHA-256-Prüfsummen-Vergleiche und Aufräumstatus der letzten Läufe.',
            command: 'journalctl -u arctis-restore-drill.service -n 40 --no-pager',
          },
          {
            id: 'drill-manual-sha',
            title: 'Manuelle SHA-256-Stichprobe im Pool testen',
            description: 'Erstellt eine reproduzierbare Prüfsumme über Dateien im primären Speicherpfad.',
            command: `find ${defaultBase} -maxdepth 2 -type f | head -n 10 | xargs -r sha256sum`,
          },
        ]}
        reportFilename="arctis-restore-drills-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Restore-Drills & SHA-256 Verifikationsbericht',
            `Timer aktiv: ${cfg.enabled} · Intervall: ${cfg.schedule} · Stichproben: ${cfg.maxSampleFiles} · SHA-256: ${cfg.verifySha256}`,
            `Prüfziele: ${cfg.targets.length} · PASS: ${passCount} · FAIL: ${failCount}`,
            ...cfg.history
              .slice(0, 10)
              .map(
                (r) =>
                  `- [${r.status}] ${r.targetLabel} (${r.sourcePath}) | ${r.filesChecked} Dateien | SHA=${r.sampleSha256 || '—'}`
              ),
          ].join('\n')
        }
        onNotify={onNotify}
      />

      {/* Configuration & Schedule Card */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Automatisierte Snapshot- &amp; Backup-Wiederherstellungstests (Restore Verification Drills)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Stellt Stichproben in ein isoliertes temporäres Verzeichnis wieder her, verifiziert SHA-256-Prüfsummen und räumt rückstandslos auf.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void persistConfig({ ...cfg, enabled: !cfg.enabled }, 'Timer-Status aktualisiert.')}
              disabled={saving}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                cfg.enabled
                  ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {cfg.enabled ? 'Systemd-Timer Aktiv' : 'Timer Deaktiviert'}
            </button>
            <button
              type="button"
              onClick={() => void persistConfig(cfg, 'Restore-Drill-Einstellungen gespeichert.')}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Speichere...' : 'Konfiguration speichern'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-500 mb-1 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Prüf-Intervall (systemd)
            </label>
            <select
              value={cfg.schedule}
              onChange={(e) =>
                onUpdateRestoreDrills({
                  ...cfg,
                  schedule: e.target.value as RestoreDrillConfig['schedule'],
                })
              }
              className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            >
              <option value="daily">Täglich (OnCalendar=daily)</option>
              <option value="weekly">Wöchentlich (OnCalendar=weekly)</option>
              <option value="monthly">Monatlich (OnCalendar=monthly)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-500 mb-1">Stichproben-Dateien pro Test</label>
            <input
              type="number"
              min={1}
              max={50}
              value={cfg.maxSampleFiles}
              onChange={(e) =>
                onUpdateRestoreDrills({
                  ...cfg,
                  maxSampleFiles: Math.max(1, Math.min(50, Number(e.target.value) || 10)),
                })
              }
              className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
          </div>

          <div>
            <label className="block text-slate-500 mb-1 flex items-center gap-1">
              <Mail className="w-3 h-3" /> Alarm-E-Mail bei Fehler (msmtp)
            </label>
            <input
              type="email"
              value={cfg.alertEmail}
              onChange={(e) =>
                onUpdateRestoreDrills({ ...cfg, alertEmail: e.target.value })
              }
              placeholder="admin@example.local"
              className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
          </div>

          <div className="flex flex-col justify-end gap-2 pb-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.verifySha256}
                onChange={(e) =>
                  onUpdateRestoreDrills({ ...cfg, verifySha256: e.target.checked })
                }
                className="accent-[#0067C0]"
              />
              <span>SHA-256 Bit-Vergleich erzwingen</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.alertOnFailure}
                onChange={(e) =>
                  onUpdateRestoreDrills({ ...cfg, alertOnFailure: e.target.checked })
                }
                className="accent-[#0067C0]"
              />
              <span>E-Mail-Alarm bei fehlgeschlagenem Drill</span>
            </label>
          </div>
        </div>
      </section>

      {/* Targets List + Add Target */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Konfigurierte Prüfziele ({cfg.targets.length})
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Zulässige Pfade: /srv/..., /mnt/..., /data/..., /media/...
          </span>
        </div>

        {cfg.targets.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.12] rounded-lg">
            Noch keine Restore-Prüfziele definiert. Unten einen Snapshot-, Share- oder Backup-Pfad hinzufügen.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
            {cfg.targets.map((t) => (
              <div
                key={t.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {t.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] font-mono text-[10px] text-slate-600 dark:text-slate-300">
                      {t.sourceType}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 truncate mt-0.5">
                    {t.sourcePath}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={runningId === t.id}
                    onClick={() => void handleRunDrill(t)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {runningId === t.id ? 'Teste Wiederherstellung...' : 'Restore-Test jetzt starten'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void persistConfig(
                        { ...cfg, targets: cfg.targets.filter((x) => x.id !== t.id) },
                        `Prüfziel "${t.label}" entfernt.`
                      )
                    }
                    title="Prüfziel löschen"
                    className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newLabel.trim() || !newPath.trim()) return;
            const added: RestoreDrillTarget = {
              id: `drill-${Date.now()}`,
              label: newLabel.trim(),
              sourceType: newType,
              sourcePath: newPath.trim(),
              enabled: true,
            };
            void persistConfig(
              { ...cfg, targets: [...cfg.targets, added] },
              `Prüfziel "${added.label}" hinzugefügt.`
            );
            setNewLabel('');
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs pt-2"
        >
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Bezeichnung (z. B. Projekte ZFS Snapshot)"
            className="sm:col-span-3 px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as RestoreDrillTarget['sourceType'])}
            className="sm:col-span-2 px-2.5 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
          >
            <option value="backup-path">Backup-Pfad</option>
            <option value="snapshot">Snapshot</option>
            <option value="share">Freigabe</option>
          </select>
          <input
            type="text"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="/srv/storage/projekte"
            className="sm:col-span-5 px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
          />
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Prüfziel
          </button>
        </form>
      </section>

      {/* Verification History */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
            SHA-256 Verifikations-Protokoll ({cfg.history.length})
          </h3>
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="text-emerald-600 dark:text-emerald-400">PASS: {passCount}</span>
            <span className="text-rose-600 dark:text-rose-400">FAIL: {failCount}</span>
          </div>
        </div>

        {cfg.history.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            Noch kein Wiederherstellungstest protokolliert.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {cfg.history.map((run) => (
              <div
                key={run.id}
                className="px-6 py-3.5 flex flex-wrap items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    {run.status === 'PASS' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {run.targetLabel}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{run.sourcePath}</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{run.message}</div>
                  {run.sampleSha256 && (
                    <div className="font-mono text-[11px] text-slate-500">
                      SHA-256: {run.sampleSha256}
                    </div>
                  )}
                </div>

                <div className="text-right font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                  <div>{new Date(run.timestamp).toLocaleString('de-DE')}</div>
                  <div>
                    {run.filesChecked} Dateien · {(run.bytesChecked / 1024).toFixed(1)} KB · {run.durationMs} ms
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
