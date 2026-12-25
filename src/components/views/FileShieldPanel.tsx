import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Trash2,
  RefreshCw,
  Plus,
  Save,
  AlertTriangle,
  CheckCircle2,
  FolderLock,
} from 'lucide-react';
import {
  fetchLiveFileShieldStatus,
  FileShieldStatus,
  LiveConnectionMode,
  purgeLiveFileShieldRecycle,
  saveLiveFileShieldConfig,
  scanLiveFileShield,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface FileShieldPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_FILE_SHIELD: FileShieldStatus = {
  ok: true,
  timerInstalled: true,
  timerActive: true,
  availableRoots: [{ path: '/srv/tank', label: 'tank (/srv/tank)' }],
  config: {
    enabled: true,
    autoEmergencySnapshot: true,
    autoFreezeSmb: true,
    recycleMaxAgeDays: 30,
  },
  counts: {
    totalDirs: 2,
    intactCanaries: 2,
    alarmCanaries: 0,
    totalRecycleFiles: 47,
    totalRecycleMb: 312.4,
  },
  protectedDirs: [
    {
      id: 'fshield-prev-1',
      label: 'Dokumente & Finanzen',
      path: '/srv/tank/Dokumente',
      expectedSha256: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
      deployedAt: new Date(Date.now() - 86400_000).toISOString(),
      canaryStatus: 'INTAKT',
      recycleFiles: 18,
      recycleSizeMb: 44.2,
    },
    {
      id: 'fshield-prev-2',
      label: 'Familien-Fotos',
      path: '/srv/tank/Fotos',
      expectedSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4',
      deployedAt: new Date(Date.now() - 86400_000).toISOString(),
      canaryStatus: 'INTAKT',
      recycleFiles: 29,
      recycleSizeMb: 268.2,
    },
  ],
  events: [
    {
      id: 'fsev-prev-1',
      kind: 'OK',
      createdAt: new Date(Date.now() - 600_000).toISOString(),
      message: 'Alle 2 Canary-Köderdateien sind unverändert (INTAKT).',
    },
  ],
};

export const FileShieldPanel: React.FC<FileShieldPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<FileShieldStatus | null>(isLive ? null : PREVIEW_FILE_SHIELD);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Settings
  const [enabled, setEnabled] = useState(true);
  const [autoEmergencySnapshot, setAutoEmergencySnapshot] = useState(true);
  const [autoFreezeSmb, setAutoFreezeSmb] = useState(false);
  const [recycleMaxAgeDays, setRecycleMaxAgeDays] = useState('30');

  // Add protected dir form
  const [newLabel, setNewLabel] = useState('');
  const [newPath, setNewPath] = useState('/srv/tank/Dokumente');

  const syncForm = (d: FileShieldStatus) => {
    setEnabled(d.config.enabled);
    setAutoEmergencySnapshot(d.config.autoEmergencySnapshot);
    setAutoFreezeSmb(d.config.autoFreezeSmb);
    setRecycleMaxAgeDays(String(d.config.recycleMaxAgeDays));
    if (d.availableRoots[0]?.path) {
      setNewPath((prev) => (prev === '/srv/tank/Dokumente' ? `${d.availableRoots[0].path}/Dokumente` : prev));
    }
  };

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveFileShieldStatus(adminToken);
      setStatus(data);
      syncForm(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich für den Datei-Wächter.');
      } else {
        setError(err instanceof Error ? err.message : 'Datei-Wächter konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
    else syncForm(PREVIEW_FILE_SHIELD);
  }, [isLive, loadStatus]);

  const handleSavePolicy = async () => {
    if (!isLive) {
      onNotify('Vorschau: Schutzschild- & Papierkorb-Regeln gespeichert.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveFileShieldConfig(adminToken, {
        enabled,
        autoEmergencySnapshot,
        autoFreezeSmb,
        recycleMaxAgeDays: Number(recycleMaxAgeDays) || 30,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Regeln konnten nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddDir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPath.trim()) return;
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              protectedDirs: [
                ...prev.protectedDirs,
                {
                  id: `fshield-prev-${Date.now()}`,
                  label: newLabel.trim() || newPath.trim(),
                  path: newPath.trim(),
                  expectedSha256: 'preview',
                  deployedAt: new Date().toISOString(),
                  canaryStatus: 'INTAKT',
                  recycleFiles: 0,
                  recycleSizeMb: 0,
                },
              ],
            }
          : prev
      );
      setNewLabel('');
      onNotify(`Vorschau: Köder-Datei in "${newPath.trim()}" scharfgeschaltet.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveFileShieldConfig(adminToken, {
        addPath: newPath.trim(),
        label: newLabel.trim() || undefined,
        enabled,
        autoEmergencySnapshot,
        autoFreezeSmb,
        recycleMaxAgeDays: Number(recycleMaxAgeDays) || 30,
      });
      setStatus(res.status);
      setNewLabel('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Ordner konnte nicht geschützt werden.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDir = async (id: string) => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, protectedDirs: prev.protectedDirs.filter((d) => d.id !== id) } : prev));
      onNotify('Vorschau: Ordner entfernt.');
      return;
    }
    setBusy(true);
    try {
      const res = await saveLiveFileShieldConfig(adminToken, { deleteId: id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleScanNow = async () => {
    if (!isLive) {
      onNotify('Vorschau: Alle Canary-Köderdateien sind unverändert (INTAKT).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await scanLiveFileShield(adminToken);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Prüfung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeRecycle = async () => {
    if (!isLive) {
      onNotify(`Vorschau: Papierkorb (> ${recycleMaxAgeDays} Tage) bereinigt.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await purgeLiveFileShieldRecycle(adminToken);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Papierkorb-Bereinigung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const dirs = status?.protectedDirs || [];
  const hasAlarm = (status?.counts.alarmCanaries || 0) > 0;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Ransomware-Dateischutz & Papierkorb-Studio"
        subtitle="SHA-256-Canary-Köderdateien, automatischer Notfall-Snapshot, SMB-Sofortsperre & #recycle-Aufbewahrung."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Geschützte Freigaben',
            value: String(status?.counts.totalDirs ?? dirs.length),
            sublabel: status?.timerActive ? '10-Min-Wächter aktiv' : 'Timer standby',
            tone: (status?.counts.totalDirs ?? 0) > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Canary-Integrität',
            value: hasAlarm
              ? `ALARM (${status?.counts.alarmCanaries})`
              : `${status?.counts.intactCanaries ?? 0}/${status?.counts.totalDirs ?? 0} Intakt`,
            sublabel: 'SHA-256 Prüfsummen',
            tone: hasAlarm ? 'crit' : 'ok',
          },
          {
            label: 'Papierkorb-Belegung',
            value: `${(status?.counts.totalRecycleMb ?? 0).toFixed(1)} MB`,
            sublabel: `${status?.counts.totalRecycleFiles ?? 0} Dateien in #recycle`,
          },
          {
            label: 'Auto-Löschfrist',
            value: `${recycleMaxAgeDays} Tage`,
            sublabel: autoFreezeSmb ? 'SMB-Lockdown aktiv' : 'Nur Notfall-Snapshot',
            tone: autoEmergencySnapshot ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'shield-max-lockdown',
            title: 'Maximaler Ransomware-Lockdown',
            description: 'Aktiviert 10-Minuten-Wächter, Notfall-Snapshot und sofortige SMB-Freigabesperre bei Alarm.',
            actionLabel: 'Lockdown setzen',
            onApply: () => {
              setEnabled(true);
              setAutoEmergencySnapshot(true);
              setAutoFreezeSmb(true);
              setRecycleMaxAgeDays('30');
              onNotify('Schutzschild-Profil „Maximaler Ransomware-Lockdown“ vorbelegt (jetzt speichern).');
            },
          },
          {
            id: 'shield-canary-scan',
            title: 'Sofort-Canary-Integritätsscan',
            description: 'Prüft alle hinterlegten .arctis-canary-guard.txt Köderdateien sofort per SHA-256.',
            actionLabel: 'Canaries prüfen',
            onApply: () => void handleScanNow(),
          },
          {
            id: 'shield-recycle-clean',
            title: 'Papierkorb-Bereinigung auslösen',
            description: `Entfernt abgelaufene #recycle-Dateien älter als ${recycleMaxAgeDays} Tage über alle Freigaben.`,
            actionLabel: 'Papierkorb leeren',
            onApply: () => void handlePurgeRecycle(),
          },
        ]}
        expertChecks={[
          {
            id: 'fshield-timer',
            title: 'Datei-Wächter systemd-Timer prüfen',
            description: 'Verifiziert den 10-Minuten-Prüfintervall und letzten Ausführungsstatus.',
            command: "systemctl list-timers '*file-shield*' --all",
          },
          {
            id: 'fshield-sha256',
            title: 'Canary-Köderdateien direkt per SHA-256 hashen',
            description: 'Erzeugt Live-Prüfsummen aller .arctis-canary-guard.txt Dateien unter /srv.',
            command: "find /srv -maxdepth 3 -name '.arctis-canary-guard.txt' -exec sha256sum {} +",
          },
          {
            id: 'fshield-recycle-du',
            title: 'Papierkorb-Speicherverbrauch (#recycle) analysieren',
            description: 'Zeigt die aktuelle Belegung aller Samba-Papierkörbe auf Dateisystemebene.',
            command: 'du -sh /srv/*/#recycle 2>/dev/null || echo "Keine Papierkörbe gefunden"',
          },
        ]}
        reportFilename="arctis-file-shield-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Datei-Wächter & Ransomware-Schutzschild Audit',
            `Geschützte Ordner: ${status?.counts.totalDirs ?? dirs.length} · Intakt: ${status?.counts.intactCanaries ?? 0} · Alarm: ${status?.counts.alarmCanaries ?? 0}`,
            `Richtlinie: Wächter=${enabled} · Notfall-Snapshot=${autoEmergencySnapshot} · SMB-Sperre=${autoFreezeSmb} · Papierkorb=${recycleMaxAgeDays} Tage`,
            `Papierkorb gesamt: ${status?.counts.totalRecycleFiles ?? 0} Dateien (${(status?.counts.totalRecycleMb ?? 0).toFixed(1)} MB)`,
            ...dirs.map(
              (d) =>
                `- ${d.label} (${d.path}) | Canary=${d.canaryStatus} | SHA=${d.expectedSha256.slice(0, 16)}… | #recycle=${d.recycleFiles} (${d.recycleSizeMb.toFixed(1)} MB)`
            ),
          ].join('\n')
        }
        onNotify={onNotify}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {hasAlarm ? (
                <ShieldAlert className="w-4 h-4 text-rose-500" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Ransomware-Schutzschild &amp; Intelligenter Papierkorb („Datei-Wächter“)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Platziert unsichtbare Köder-Dateien (<span className="font-mono">.arctis-canary-guard.txt</span>) mit SHA-256-Prüfsumme in wichtigen Freigaben, löst bei Manipulation sofort Notfall-Snapshot &amp; SMB-Sperre aus und leert veraltete <span className="font-mono">#recycle</span>-Papierkörbe automatisch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleScanNow()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy || loading ? 'animate-spin' : ''}`} />
              Köder jetzt prüfen
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePurgeRecycle()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Papierkorb aufräumen
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Geschützte Freigaben</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {status?.counts.totalDirs ?? 0}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Canary-Status</div>
            <div
              className={`text-xs font-semibold mt-1.5 ${
                hasAlarm ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {hasAlarm
                ? `ALARM (${status?.counts.alarmCanaries} verändert!)`
                : `${status?.counts.intactCanaries ?? 0} / ${status?.counts.totalDirs ?? 0} Intakt`}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Papierkorb-Belegung</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {status?.counts.totalRecycleFiles ?? 0} Dateien · {(status?.counts.totalRecycleMb ?? 0).toFixed(1)} MB
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Auto-Löschfrist</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              Nach {status?.config.recycleMaxAgeDays ?? 30} Tagen
            </div>
          </div>
        </div>

        {/* Policy Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              10-Minuten-Wächter aktiv
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={autoEmergencySnapshot}
                onChange={(e) => setAutoEmergencySnapshot(e.target.checked)}
              />
              Bei Alarm Notfall-Snapshot anlegen
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={autoFreezeSmb} onChange={(e) => setAutoFreezeSmb(e.target.checked)} />
              Bei Alarm SMB sofort sperren
            </label>
            <label className="inline-flex items-center gap-2">
              <span>Papierkorb leeren nach</span>
              <input
                type="number"
                min={1}
                max={365}
                value={recycleMaxAgeDays}
                onChange={(e) => setRecycleMaxAgeDays(e.target.value)}
                className="w-16 px-2 py-1 font-mono rounded-md border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              />
              <span>Tagen</span>
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSavePolicy()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <Save className="w-3.5 h-3.5" />
            Regeln speichern
          </button>
        </div>
      </section>

      {/* Protected Folders + Add Form */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <FolderLock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Überwachte Ordner &amp; Papierkorb-Status
          </h3>
        </div>

        <form onSubmit={handleAddDir} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Bezeichnung (z. B. Buchhaltung)"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="/srv/tank/Dokumente"
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            required
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Ordner mit Köder schützen
          </button>
        </form>

        {dirs.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
            Noch kein Ordner geschützt. Wählen Sie oben einen wichtigen Freigabe-Ordner aus.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {dirs.map((d) => (
              <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{d.label}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        d.canaryStatus === 'INTAKT'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      · Canary {d.canaryStatus}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {d.path} · Papierkorb: {d.recycleFiles} Dateien ({d.recycleSizeMb.toFixed(1)} MB)
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteDir(d.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                  title="Schutz entfernen"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {(status?.events || []).length > 0 && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Wächter-Ereignisse
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {(status?.events || []).slice(0, 8).map((ev) => (
              <div key={ev.id} className="py-2 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0">
                  {ev.kind === 'ALARM' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                  <span className="text-slate-800 dark:text-slate-100">{ev.message}</span>
                </div>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {new Date(ev.createdAt).toLocaleString('de-DE')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
