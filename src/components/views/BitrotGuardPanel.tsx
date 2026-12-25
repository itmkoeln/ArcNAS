import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileText,
  FolderOpen,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  BitrotGuardStatus,
  BitrotIntegrityReport,
  BitrotVaultEntry,
  fetchLiveBitrotGuardStatus,
  LiveConnectionMode,
  runLiveBitrotAction,
  saveLiveBitrotVault,
} from '../../utils/liveHostClient';

interface BitrotGuardPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const BITROT_EXPERT_CHECKLIST = [
  'Für unersetzliche Foto- und Dokumenten-Archive mindestens 10–15 % PAR2-Redundanz aktivieren, damit defekte Sektoren bit-genau geheilt werden können.',
  'Den automatischen Prüfplan mindestens auf „Monatlich“ belassen, damit schleichende Medienfehler frühzeitig erkannt werden.',
  'Nach jedem Audit einen signierten SHA-256 Integritätsbericht (.txt) herunterladen und zusammen mit dem Offline-Backup aufbewahren.',
  'Auf ZFS- und Btrfs-Pools Bit-Rot-Manifeste zusätzlich zum Pool-Scrub nutzen, um logische Dateiveränderungen über Dateisystemgrenzen hinweg nachzuweisen.',
  'Bei einem Bit-Rot-Alarm zuerst die SMART-Werte der zugrundeliegenden Festplatte prüfen und erst danach per PAR2 reparieren.',
];

const BITROT_EXPERT_CLI = [
  {
    id: 'sha256-verify',
    label: 'SHA-256 Prüfsummen-Manifest auf Dateiebene prüfen',
    cmd: 'sha256sum -c /srv/daten/Fotos_Langzeit/.arctis-bitrot.sha256',
  },
  {
    id: 'b3sum-fast',
    label: 'Schnellen BLAKE3-Integritäts-Fingerabdruck erstellen',
    cmd: 'b3sum /srv/daten/Dokumente_Archiv/* > /tmp/audit-hashes.b3',
  },
  {
    id: 'par2-verify',
    label: 'PAR2-Reparaturblöcke direkt verifizieren & testen',
    cmd: 'par2 verify /srv/daten/Dokumente_Archiv/.arctis-par2/*.par2',
  },
  {
    id: 'zpool-scrub-audit',
    label: 'Pool-Prüfsummenfehler auf ZFS-/Btrfs-Ebene gegenprüfen',
    cmd: 'sudo zpool status -v 2>/dev/null || sudo btrfs device stats /srv/daten',
  },
];

function buildPreviewStatus(): BitrotGuardStatus {
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    schedule: 'monthly',
    vaults: [
      {
        id: 'brot-prev-1',
        label: 'Familienfotos Archiv (2005–2026)',
        path: '/srv/daten/Fotos_Langzeit',
        enablePar2: true,
        redundancyPct: 10,
        health: 'ok',
        fileCount: 1842,
        totalSizeMb: 14820.5,
        corruptFiles: [],
        missingFiles: [],
        newFilesCount: 0,
        par2Ready: true,
        lastSealedAt: nowIso,
        lastVerifiedAt: nowIso,
      },
      {
        id: 'brot-prev-2',
        label: 'Steuer- & Vertrags-Archiv',
        path: '/srv/daten/Dokumente_Archiv',
        enablePar2: true,
        redundancyPct: 15,
        health: 'corrupt',
        fileCount: 318,
        totalSizeMb: 412.2,
        corruptFiles: ['2022/Hauskauf_Vertrag_Scan.pdf'],
        missingFiles: [],
        newFilesCount: 2,
        par2Ready: true,
        lastSealedAt: nowIso,
        lastVerifiedAt: nowIso,
      },
    ],
    events: [
      {
        id: 'brev-prev-1',
        kind: 'OK',
        createdAt: nowIso,
        message: 'Archiv „Familienfotos Archiv (2005–2026)“: Alle 1.842 Dateien 100 % bit-genau intakt.',
      },
      {
        id: 'brev-prev-2',
        kind: 'ALARM',
        createdAt: nowIso,
        message: 'BIT-ROT-ALARM in „Steuer- & Vertrags-Archiv“: 1 beschädigte Datei erkannt — PAR2-Selbstheilung verfügbar.',
      },
    ],
    counts: {
      totalVaults: 2,
      healthyVaults: 1,
      corruptVaults: 1,
      sealedFiles: 2160,
    },
    tools: {
      sha256: true,
      par2: true,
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

export const BitrotGuardPanel: React.FC<BitrotGuardPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [status, setStatus] = useState<BitrotGuardStatus | null>(() =>
    isLive ? null : buildPreviewStatus()
  );
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastReport, setLastReport] = useState<BitrotIntegrityReport | null>(null);

  // Add vault form
  const [showForm, setShowForm] = useState(false);
  const [label, setLabel] = useState('');
  const [vaultPath, setVaultPath] = useState('/srv/daten/Archiv');
  const [enablePar2, setEnablePar2] = useState(true);
  const [redundancyPct, setRedundancyPct] = useState(10);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLiveBitrotGuardStatus(adminToken);
      setStatus(data);
      const root = data.availableRoots[0]?.path;
      if (root) {
        setVaultPath((cur) => (cur.startsWith('/srv/daten/') ? `${root}/Archiv` : cur));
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

  const triggerTextDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyCli = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedId(id);
    onNotify('CLI-Befehl in die Zwischenablage kopiert.');
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleExportSignedReport = async () => {
    setBusy('integrity_report');
    setErrorMsg(null);
    try {
      if (!isLive) {
        const nowIso = new Date().toISOString();
        const reportId = `BITROT-${nowIso.slice(0, 10).replace(/-/g, '')}-PREVIEW`;
        const cur = status || buildPreviewStatus();
        const reportText = [
          '========================================================================',
          'ArctisOS NAS v3.3.0 (Glacia Bombicilo) — Bit-Rot Integritäts- & Audit-Bericht',
          '========================================================================',
          `Berichts-ID  : ${reportId}`,
          `Erzeugt am   : ${nowIso}`,
          `Archive      : ${cur.counts.totalVaults} gesamt · ${cur.counts.healthyVaults} intakt · ${cur.counts.corruptVaults} fehlerhaft`,
          `Versiegelt   : ${cur.counts.sealedFiles} Dateien`,
          '========================================================================',
        ].join('\n');
        const previewReport: BitrotIntegrityReport = {
          reportId,
          generatedAt: nowIso,
          version: '3.3.0',
          codename: 'Glacia Bombicilo',
          hostname: 'arctis-nas-01',
          schedule: cur.schedule,
          timerActive: cur.timerActive,
          counts: cur.counts,
          vaultsSummary: cur.vaults.map((v) => ({
            id: v.id,
            label: v.label,
            path: v.path,
            health: v.health,
            fileCount: v.fileCount,
            corruptCount: v.corruptFiles.length,
            missingCount: v.missingFiles.length,
            par2Ready: v.par2Ready,
            redundancyPct: v.redundancyPct,
            lastVerifiedAt: v.lastVerifiedAt,
          })),
          reportText,
          sha256: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
        };
        setLastReport(previewReport);
        triggerTextDownload(`${reportId}.txt`, `${reportText}\nSHA-256: ${previewReport.sha256}\n`);
        onNotify(`Signierter Bit-Rot-Integritätsbericht ${reportId} heruntergeladen (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveBitrotAction(adminToken, { action: 'integrity_report' });
      setStatus(res.status);
      if (res.integrityReport) {
        setLastReport(res.integrityReport);
        triggerTextDownload(
          `${res.integrityReport.reportId}.txt`,
          `${res.integrityReport.reportText}SHA-256: ${res.integrityReport.sha256}\n`
        );
      }
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audit-Bericht konnte nicht erzeugt werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleScheduleChange = async (schedule: 'off' | 'weekly' | 'monthly') => {
    setBusy('schedule');
    setErrorMsg(null);
    try {
      if (!isLive) {
        setStatus((prev) =>
          prev ? { ...prev, schedule, timerActive: schedule !== 'off' } : prev
        );
        onNotify(`Bit-Rot-Prüfplan auf „${schedule}“ umgestellt (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await saveLiveBitrotVault(adminToken, { scheduleOnly: true, schedule });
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

  const handleAddVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !vaultPath.trim()) {
      setErrorMsg('Bitte Archiv-Namen und Ordnerpfad angeben.');
      return;
    }
    setBusy('add');
    setErrorMsg(null);
    try {
      if (!isLive) {
        const created: BitrotVaultEntry = {
          id: `brot-demo-${Date.now()}`,
          label: label.trim(),
          path: vaultPath.trim(),
          enablePar2,
          redundancyPct,
          health: 'unsealed',
          fileCount: 0,
          totalSizeMb: 0,
          corruptFiles: [],
          missingFiles: [],
          newFilesCount: 0,
          par2Ready: false,
          lastSealedAt: null,
          lastVerifiedAt: null,
        };
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                vaults: [...prev.vaults, created],
                counts: { ...prev.counts, totalVaults: prev.counts.totalVaults + 1 },
              }
            : prev
        );
        setLabel('');
        setShowForm(false);
        onNotify(`Archiv „${created.label}“ hinzugefügt (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await saveLiveBitrotVault(adminToken, {
        label: label.trim(),
        path: vaultPath.trim(),
        enablePar2,
        redundancyPct,
      });
      setStatus(res.status);
      setLabel('');
      setShowForm(false);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Archiv konnte nicht angelegt werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteVault = async (id: string) => {
    setBusy(`del-${id}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        setStatus((prev) => {
          if (!prev) return prev;
          const next = prev.vaults.filter((v) => v.id !== id);
          return {
            ...prev,
            vaults: next,
            counts: {
              totalVaults: next.length,
              healthyVaults: next.filter((v) => v.health === 'ok').length,
              corruptVaults: next.filter((v) => v.health === 'corrupt').length,
              sealedFiles: next.reduce((s, v) => s + v.fileCount, 0),
            },
          };
        });
        onNotify('Archiv aus der Überwachung entfernt (Vorschau).');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await saveLiveBitrotVault(adminToken, { deleteId: id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleAction = async (action: 'seal' | 'verify' | 'repair', vaultId?: string) => {
    setBusy(`${action}-${vaultId || 'all'}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        const nowIso = new Date().toISOString();
        setStatus((prev) => {
          if (!prev) return prev;
          const nextVaults = prev.vaults.map((v) => {
            if (vaultId && v.id !== vaultId) return v;
            if (action === 'seal') {
              return {
                ...v,
                health: 'ok' as const,
                fileCount: v.fileCount || 124,
                corruptFiles: [],
                missingFiles: [],
                newFilesCount: 0,
                par2Ready: v.enablePar2,
                lastSealedAt: nowIso,
                lastVerifiedAt: nowIso,
              };
            }
            if (action === 'repair') {
              return {
                ...v,
                health: 'ok' as const,
                corruptFiles: [],
                missingFiles: [],
                lastVerifiedAt: nowIso,
              };
            }
            return { ...v, lastVerifiedAt: nowIso };
          });
          return {
            ...prev,
            vaults: nextVaults,
            counts: {
              totalVaults: nextVaults.length,
              healthyVaults: nextVaults.filter((v) => v.health === 'ok').length,
              corruptVaults: nextVaults.filter((v) => v.health === 'corrupt').length,
              sealedFiles: nextVaults.reduce((s, v) => s + v.fileCount, 0),
            },
          };
        });
        onNotify(
          action === 'seal'
            ? 'SHA-256-Prüfsummen & PAR2-Reparaturblöcke erstellt (Vorschau).'
            : action === 'repair'
            ? 'PAR2-Selbstheilung erfolgreich — Datei bit-genau wiederhergestellt (Vorschau).'
            : 'Bit-Rot-Prüfung abgeschlossen (Vorschau).'
        );
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveBitrotAction(adminToken, { vaultId, action });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Prüfung fehlgeschlagen.';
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
        Lade Bit-Rot-Wächter &amp; Archiv-Prüfsummen…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Kopfzeile + Dual-View Umschalter */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Bit-Rot-Wächter, PAR2-Selbstheilung &amp; Audit-Export
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Schützt Foto- und Dokumenten-Archive auf beliebigen Laufwerken durch kryptografische SHA-256-Prüfsummen, PAR2-Reparaturblöcke und signierte Integritätsberichte.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'guided'
                    ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'expert'
                    ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Experten-Checkliste
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleExportSignedReport()}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              SHA-256 Audit-Bericht (.txt)
            </button>
            <button
              type="button"
              onClick={() => void handleAction('verify')}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Alle Archive prüfen
            </button>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Archiv schützen
            </button>
          </div>
        </div>

        {/* 4-Card Flat Integritäts-KPI-Streifen */}
        {status && (
          <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.08] bg-slate-50/40 dark:bg-[#050505]">
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Überwachte Archive</div>
              <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {status.counts.totalVaults}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {status.counts.healthyVaults} intakt · {status.counts.corruptVaults} Alarm
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Versiegelte Dateien</div>
              <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {status.counts.sealedFiles}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                SHA-256 Prüfsummen
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Integritätsstatus</div>
              <div
                className={`mt-0.5 text-sm font-mono font-semibold ${
                  status.counts.corruptVaults > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {status.counts.corruptVaults > 0 ? 'HEILUNG ERFORDERLICH' : '100 % INTAKT'}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Prüfplan: {status.schedule}
              </div>
            </div>
            <div className="p-3 flex flex-col justify-between">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>PAR2 &amp; Zeitplan</span>
                <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              </div>
              <select
                value={status.schedule}
                onChange={(e) =>
                  void handleScheduleChange(e.target.value as 'off' | 'weekly' | 'monthly')
                }
                disabled={busy !== null}
                className="mt-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              >
                <option value="off">Nur manuell</option>
                <option value="weekly">Wöchentlich (Sonntags)</option>
                <option value="monthly">Monatlich (1. des Monats)</option>
              </select>
            </div>
          </div>
        )}

        {lastReport && (
          <div className="mt-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="text-slate-700 dark:text-slate-300">
              Audit-Nachweis: <strong className="text-slate-900 dark:text-white">{lastReport.reportId}</strong> · v{lastReport.version} ({lastReport.codename})
            </span>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
              SHA-256: {lastReport.sha256.slice(0, 24)}…
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {viewMode === 'expert' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Bit-Rot-Schutz, PAR2 &amp; Audit-Nachweise
            </div>
            <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              {BITROT_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Referenz (`sha256sum`, `b3sum`, `par2`, `zpool status`)
            </div>
            <div className="space-y-2.5">
              {BITROT_EXPERT_CLI.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{entry.label}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyCli(entry.id, entry.cmd)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-white/15 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10"
                    >
                      {copiedId === entry.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === entry.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-slate-900 dark:text-slate-100 break-all">
                    {entry.cmd}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Neues Archiv hinzufügen */}
          {showForm && (
            <form
              onSubmit={handleAddVault}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Langzeit-Archiv zum Bit-Rot-Wächter hinzufügen
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bezeichnung
                  </label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="z.B. Familienfotos Langzeit"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Ordnerpfad auf dem NAS
                  </label>
                  <div className="flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={vaultPath}
                      onChange={(e) => setVaultPath(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enablePar2}
                    onChange={(e) => setEnablePar2(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/20 accent-[#0067C0]"
                  />
                  PAR2-Reparaturblöcke für automatische Selbstheilung erzeugen
                </label>
                {enablePar2 && (
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span>Redundanz:</span>
                    <select
                      value={redundancyPct}
                      onChange={(e) => setRedundancyPct(Number(e.target.value))}
                      className="px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                    >
                      <option value={5}>5 % (Platzsparend)</option>
                      <option value={10}>10 % (Empfohlen)</option>
                      <option value={15}>15 % (Hoch)</option>
                      <option value={25}>25 % (Maximal)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50"
                >
                  Archiv speichern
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

          {/* Liste überwachter Archive */}
          <div className="space-y-3">
            {status && status.vaults.length > 0 ? (
              status.vaults.map((vault) => (
                <div
                  key={vault.id}
                  className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {vault.health === 'corrupt' ? (
                          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        ) : vault.health === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {vault.label}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span
                          className={`text-xs font-medium ${
                            vault.health === 'corrupt'
                              ? 'text-rose-600 dark:text-rose-400'
                              : vault.health === 'ok'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {vault.health === 'corrupt'
                            ? 'Bit-Rot / Änderung erkannt'
                            : vault.health === 'ok'
                            ? '100 % bit-genau intakt'
                            : 'Noch nicht versiegelt'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                        {vault.path}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>{vault.fileCount} Dateien</span>
                        <span>·</span>
                        <span>{vault.totalSizeMb} MB</span>
                        <span>·</span>
                        <span>
                          PAR2: {vault.par2Ready ? `${vault.redundancyPct}% aktiv` : vault.enablePar2 ? 'wird beim Versiegeln erstellt' : 'aus'}
                        </span>
                        <span>·</span>
                        <span>Geprüft: {formatTime(vault.lastVerifiedAt)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {vault.health === 'corrupt' && vault.par2Ready && (
                        <button
                          type="button"
                          onClick={() => void handleAction('repair', vault.id)}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Per PAR2 reparieren
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleAction('verify', vault.id)}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Prüfen
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAction('seal', vault.id)}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Versiegeln
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteVault(vault.id)}
                        disabled={busy !== null}
                        title="Aus Überwachung entfernen"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Betroffene Dateien bei Bit-Rot-Alarm */}
                  {(vault.corruptFiles.length > 0 || vault.missingFiles.length > 0) && (
                    <div className="pt-2.5 border-t border-rose-200/70 dark:border-rose-500/20 text-xs space-y-1">
                      {vault.corruptFiles.length > 0 && (
                        <div className="text-rose-700 dark:text-rose-300">
                          <strong>Beschädigte / veränderte Prüfsummen:</strong>{' '}
                          <span className="font-mono text-[11px]">{vault.corruptFiles.join(', ')}</span>
                        </div>
                      )}
                      {vault.missingFiles.length > 0 && (
                        <div className="text-amber-700 dark:text-amber-300">
                          <strong>Fehlende Dateien:</strong>{' '}
                          <span className="font-mono text-[11px]">{vault.missingFiles.join(', ')}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="bg-white dark:bg-[#0A0A0A] border border-dashed border-slate-200 dark:border-white/[0.12] rounded-xl p-6 text-center space-y-1.5">
                <ShieldCheck className="w-6 h-6 mx-auto text-slate-400" />
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Noch kein Langzeit-Archiv im Bit-Rot-Wächter
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Wähle oben einen wichtigen Foto- oder Dokumenten-Ordner aus, um SHA-256-Prüfsummen &amp; PAR2-Selbstheilung einzurichten.
                </p>
              </div>
            )}
          </div>

          {/* Protokoll */}
          {status && status.events.length > 0 && (
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Prüf- &amp; Heilungs-Protokoll
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {status.events.slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-400"
                  >
                    <span className="text-slate-800 dark:text-slate-200">{ev.message}</span>
                    <span className="font-mono tabular-nums text-[11px]">{formatTime(ev.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
