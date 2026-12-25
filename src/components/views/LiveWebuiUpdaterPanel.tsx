import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Check,
  CheckCircle2,
  Copy,
  GitBranch,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  fetchLiveWebuiUpdaterStatus,
  runLiveGithubOtaAction,
  runLiveWebuiUpdaterAction,
  type WebuiIntegrityReport,
  type WebuiUpdaterStatusResponse,
} from '../../utils/liveHostClient';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../../data/releaseHistory';

interface LiveWebuiUpdaterPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_WEBUI_UPDATER: WebuiUpdaterStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  activeVersion: ARCTIS_CURRENT_VERSION,
  activeCodename: ARCTIS_CURRENT_CODENAME,
  distDir: '/opt/archvault-webui/dist',
  distPresent: true,
  indexSha256: '8f1c9a2e4d03b71f',
  lastModified: new Date().toISOString(),
  rollbacks: [
    {
      id: 'rollback-v3.1.0-1797928923.tar.gz',
      sizeMb: 20.14,
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: 'rollback-v3.0.0-1797927786.tar.gz',
      sizeMb: 19.86,
      createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
    },
  ],
};

const UPDATER_EXPERT_CHECKLIST = [
  'Vor jedem Live-WebGUI-Update einen Bundle-Integritäts-Self-Check ausführen und die aktive index.html SHA-256 notieren',
  'Nur signierte oder lokal mit npm run build gebaute arctisos-dist.tar.gz Archive (≤ 30 MB) einspielen',
  'Vor dem Entpacken wird das bisherige /opt/archvault-webui/dist automatisch als rollback-v*.tar.gz archiviert',
  'Bei fehlerhafter Darstellung sofort per 1-Klick-Rollback auf das letzte Archiv zurückspringen und Browser-Cache hart neu laden',
  'Nach WebGUI-Updates bei Bedarf den Service-Worker über Strg+Shift+R oder die PWA-Verwaltung aktualisieren',
];

const UPDATER_CLI_COMMANDS = [
  { label: 'Aktuellen GitHub Mainline-Build inkl. SHA-256 Prüfung ausrollen', cmd: 'sudo /usr/local/bin/arctis-deploy-webui.sh --github-mainline <owner/repo> --if-changed' },
  { label: 'SHA-256 Prüfsumme der aktiven index.html prüfen', cmd: 'sha256sum /opt/archvault-webui/dist/index.html' },
  { label: 'Inhalt eines WebGUI-Bundles sicher prüfen', cmd: 'tar -tzf arctisos-dist.tar.gz | head -n 30' },
  { label: 'ArctisOS Daemon nach manuellem Rollback neu laden', cmd: 'sudo systemctl restart archvault-webui.service && sudo systemctl status archvault-webui.service' },
  { label: 'Lokalen WebGUI-Endpunkt per HTTP-Header testen', cmd: 'curl -I http://127.0.0.1:3000/' },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });
}

export const LiveWebuiUpdaterPanel: React.FC<LiveWebuiUpdaterPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<WebuiUpdaterStatusResponse>(isLive, PREVIEW_WEBUI_UPDATER);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [integrityReport, setIntegrityReport] = useState<WebuiIntegrityReport | null>(null);
  const [githubMainlineInfo, setGithubMainlineInfo] = useState<{
    repo: string;
    releaseTag: string;
    bundleSha256: string;
    checkedAt: string;
  } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData(PREVIEW_WEBUI_UPDATER);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveWebuiUpdaterStatus(adminToken);
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'WebGUI-Updater-Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleIntegrityCheck = async () => {
    if (!data) return;
    setBusyKey('integrity');
    try {
      if (!isLive) {
        const rep: WebuiIntegrityReport = {
          checkId: `webui-chk-preview-${Date.now().toString(36)}`,
          checkedAt: new Date().toISOString(),
          hostname: 'arctis-nas01',
          activeVersion: data.activeVersion,
          activeCodename: data.activeCodename,
          distPresent: data.distPresent,
          indexSha256: data.indexSha256 || '8f1c9a2e4d03b71f',
          rollbackCount: data.rollbacks.length,
          sha256Digest: 'd2d2d2a7c8b4e90123456789abcdef0123456789abcdef0123456789abcdef01',
        };
        setIntegrityReport(rep);
        onNotify(`WebGUI-Integritätsprüfung (${rep.checkId}) bestanden — v${rep.activeVersion} (${rep.activeCodename}).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveWebuiUpdaterAction(adminToken, { action: 'integrity_check' });
      if (res.status) setData(res.status);
      if (res.integrityReport) setIntegrityReport(res.integrityReport);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'WebGUI-Integritätsprüfung fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleGithubMainlineCheck = async () => {
    setBusyKey('github-mainline');
    try {
      if (!isLive) {
        setGithubMainlineInfo({
          repo: 'itmkoeln/ArcNAS',
          releaseTag: 'mainline',
          bundleSha256: 'v317polusariso0000000000',
          checkedAt: new Date().toLocaleTimeString('de-DE'),
        });
        onNotify(`GitHub-Mainline-Check (itmkoeln/ArcNAS) aktuell: v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveGithubOtaAction(adminToken, {
        action: 'check_release',
        repo: 'itmkoeln/ArcNAS',
        channel: 'mainline',
      });
      setGithubMainlineInfo({
        repo: String(res.repo || 'itmkoeln/ArcNAS'),
        releaseTag: String(res.releaseTag || 'mainline'),
        bundleSha256: String(res.bundleSha256 || '').slice(0, 20),
        checkedAt: new Date().toLocaleTimeString('de-DE'),
      });
      onNotify(String(res.message || 'GitHub-Mainline-Check abgeschlossen.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'GitHub-Mainline-Check fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyUpdate = async () => {
    if (!selectedFile) {
      onNotify('Bitte zuerst eine arctisos-dist.tar.gz Datei auswählen.');
      return;
    }
    if (selectedFile.size > 30 * 1024 * 1024) {
      onNotify('Bundle überschreitet das 30-MB-Limit.');
      return;
    }
    if (!isLive) {
      const rb = {
        id: `rollback-v${data?.activeVersion || '0.0.0'}-${Date.now()}.tar.gz`,
        sizeMb: Math.round((selectedFile.size / (1024 * 1024)) * 100) / 100,
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({ ...prev, rollbacks: [rb, ...prev.rollbacks] }));
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify(`Vorschau: ${selectedFile.name} geprüft & eingespielt — Rollback-Snapshot automatisch gesichert.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey('upload');
    try {
      const archiveBase64 = await fileToBase64(selectedFile);
      const res = await runLiveWebuiUpdaterAction(adminToken, {
        action: 'apply_bundle',
        archiveBase64,
      });
      setData(res.status);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Live-WebGUI-Update fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRollback = async (id: string) => {
    if (!isLive) {
      onNotify(`Vorschau: Rollback auf ${id} erfolgreich durchgeführt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`rb-${id}`);
    try {
      const res = await runLiveWebuiUpdaterAction(adminToken, { action: 'rollback', id });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rollback fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyCli = (cmd: string) => {
    try {
      void navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore
    }
    setCopiedCmd(cmd);
    onNotify('CLI-Befehl kopiert.');
    window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1800);
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1-Klick Live-WebGUI-Updater &amp; Self-Healing Studio
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Spielt ein neues `arctisos-dist.tar.gz` ohne Neuinstallation direkt auf deinem Arch-Host ein — inklusive GZIP-/Pfad-Sicherheitsprüfung, SHA-256-Integritätscheck und 1-Klick-Rollback.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-600 dark:text-slate-300"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktive Version</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                v{data.activeVersion} ({data.activeCodename})
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Dist-Status</div>
              <div className="mt-1 text-sm font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {data.distPresent ? 'Aktiv & verifiziert' : 'Fehlt'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">index.html SHA-256</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
                {data.indexSha256 || '–'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Rollback-Sicherungen</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {data.rollbacks.length} Archive bereit
              </div>
            </div>
          </div>

          {/* 1-Klick Self-Healing Integrity Check */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#050505]">
            <div className="text-xs text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-white">Self-Healing Bundle-Prüfung:</span>{' '}
              Verifiziert WebGUI-Verzeichnis, `index.html`-Prüfsumme und Rollback-Bestand ohne Dienstunterbrechung.
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleIntegrityCheck()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50 shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {busyKey === 'integrity' ? 'Prüfe…' : 'Bundle-Integrität & SHA-256 prüfen'}
            </button>
          </div>

          {integrityReport && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 text-[11px] font-mono text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                Prüfung {integrityReport.checkId} OK · v{integrityReport.activeVersion} ({integrityReport.activeCodename}) · {integrityReport.rollbackCount} Rollbacks
              </span>
              <span>SHA-256: {integrityReport.sha256Digest.slice(0, 24)}…</span>
            </div>
          )}

          {/* Direkter GitHub-Mainline-Update-Check (itmkoeln/ArcNAS) */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#050505]">
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">GitHub Mainline Update-Check (itmkoeln/ArcNAS):</span>{' '}
                Prüft direkt das Mainline-Bundle &amp; den Offline-ISO-Kanal (`mainline-iso`) inklusive SHA-256.
              </div>
              {githubMainlineInfo && (
                <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  {githubMainlineInfo.repo}@{githubMainlineInfo.releaseTag} · SHA-256 {githubMainlineInfo.bundleSha256}… · Geprüft {githubMainlineInfo.checkedAt}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleGithubMainlineCheck()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#1E1E1E] disabled:opacity-50"
              >
                <GitBranch className="w-3.5 h-3.5" />
                {busyKey === 'github-mainline' ? 'Prüfe GitHub…' : 'GitHub Mainline prüfen'}
              </button>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('arctis:open-github-ota'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
              >
                OTA-Studio öffnen
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Upload & Einspielen */}
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Neues WebGUI-Bundle (arctisos-dist.tar.gz) einspielen
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Zielverzeichnis: <span className="font-mono">{data.distDir}</span> · Maximal 30 MB · Archiv wird vor dem Entpacken auf gültige `index.html` und Pfadsicherheit geprüft.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".tar.gz,.tgz,.bin,application/gzip"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 dark:file:border-white/[0.14] file:text-xs file:font-medium file:bg-slate-50 dark:file:bg-[#141414] file:text-slate-800 dark:file:text-slate-100"
              />
              {selectedFile && (
                <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Bereit: {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                </div>
              )}
              <div>
                <button
                  type="button"
                  disabled={!selectedFile || busyKey !== null}
                  onClick={() => void handleApplyUpdate()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {busyKey === 'upload' ? 'Prüfe & installiere…' : 'Bundle prüfen & live einspielen'}
                </button>
              </div>
            </div>

            {/* Gespeicherte Rollback-Snapshots */}
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                Automatische Rollback-Sicherungen ({data.rollbacks.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-44 overflow-y-auto">
                {data.rollbacks.length === 0 ? (
                  <div className="py-3 text-xs text-slate-500 dark:text-slate-400">
                    Vor dem ersten Live-Update wird hier automatisch ein Rollback-Snapshot angelegt.
                  </div>
                ) : (
                  data.rollbacks.map((rb) => (
                    <div key={rb.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          {rb.id}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          {rb.sizeMb.toFixed(2)} MB · {new Date(rb.createdAt).toLocaleString('de-DE')}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleRollback(rb.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-amber-300 dark:border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {busyKey === `rb-${rb.id}` ? 'Stelle her…' : 'Rollback'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Live-WebGUI-Update &amp; Rollback
            </div>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {UPDATER_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Befehle (SHA-256 · tar · systemd)
            </div>
            <div className="space-y-2">
              {UPDATER_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.cmd}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {entry.label}
                    </div>
                    <code className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                      {entry.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCli(entry.cmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                  >
                    {copiedCmd === entry.cmd ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
