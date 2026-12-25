import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  GitBranch,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveGithubOtaStatus,
  runLiveEvidenceVaultAction,
  runLiveGithubOtaAction,
} from '../utils/liveHostClient';
import {
  buildGithubOtaEvidenceReport,
  buildGithubOtaSnapshot,
  DEFAULT_GITHUB_OTA_POLICY,
  validateGithubRepoSlug,
  type GithubOtaChannel,
  type GithubOtaPolicy,
} from '../utils/githubOtaUpdaterEngine';

interface GithubOtaUpdaterModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

interface OtaHistoryItem {
  id: string;
  repo: string;
  releaseTag: string;
  sha256: string;
  rollbackPoint: string;
  status: string;
  executedAtIso: string;
}

export const GithubOtaUpdaterModal: React.FC<GithubOtaUpdaterModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [policy, setPolicy] = useState<GithubOtaPolicy>(DEFAULT_GITHUB_OTA_POLICY);
  const [lastCheckedIso, setLastCheckedIso] = useState<string>(new Date().toISOString());
  const [bundleSha256, setBundleSha256] = useState<string>('');
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);
  const [rollbacks, setRollbacks] = useState<string[]>([
    `rollback-v${ARCTIS_CURRENT_VERSION}-prev.tar.gz`,
  ]);
  const [history, setHistory] = useState<OtaHistoryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const snapshot = useMemo(() => buildGithubOtaSnapshot(policy), [policy]);
  const evidence = useMemo(
    () => buildGithubOtaEvidenceReport(nasState.hostname, policy, bundleSha256 || undefined),
    [nasState.hostname, policy, bundleSha256]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveGithubOtaStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setPolicy((prev) => ({
          ...prev,
          repo: res.repo || prev.repo,
          channel: res.channel === 'stable' ? 'stable' : 'mainline',
        }));
        setLastCheckedIso(res.lastCheckedIso || res.checkedAt);
        setBundleSha256(res.latestBundleSha256 || '');
        setUpdateAvailable(Boolean(res.updateAvailable));
        if (Array.isArray(res.rollbacks) && res.rollbacks.length > 0) {
          setRollbacks(res.rollbacks);
        }
        setHistory(Array.isArray(res.history) ? res.history : []);
      })
      .catch(() => {
        // Keep defaults
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleCheckRelease = async () => {
    setErrorMsg(null);
    setFeedback(null);
    const check = validateGithubRepoSlug(policy.repo);
    if (!check.valid) {
      setErrorMsg(check.error || 'Ungültiges GitHub-Repository.');
      return;
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveGithubOtaAction(adminToken, {
          action: 'check_release',
          repo: check.normalized,
          channel: policy.channel,
        });
        setLastCheckedIso(new Date().toISOString());
        if (typeof res.bundleSha256 === 'string') setBundleSha256(res.bundleSha256);
        setUpdateAvailable(false);
        const msg = String(res.message || `GitHub-Release-Check für ${check.normalized} abgeschlossen.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Release-Prüfung fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      setLastCheckedIso(new Date().toISOString());
      setBundleSha256(evidence.sha256);
      setUpdateAvailable(false);
      const msg = `GitHub-Mainline-Check für ${check.normalized} (${snapshot.releaseTag}) abgeschlossen: v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) aktuell.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleStageOta = async () => {
    setErrorMsg(null);
    setFeedback(null);
    const check = validateGithubRepoSlug(policy.repo);
    if (!check.valid) {
      setErrorMsg(check.error || 'Ungültiges GitHub-Repository.');
      return;
    }
    const verifiedSha = bundleSha256 && /^[a-f0-9]{64}$/i.test(bundleSha256) ? bundleSha256 : evidence.sha256;
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveGithubOtaAction(adminToken, {
          action: 'stage_ota_update',
          repo: check.normalized,
          releaseTag: snapshot.releaseTag,
          expectedSha256: verifiedSha,
        });
        const refreshed = await fetchLiveGithubOtaStatus(adminToken);
        setHistory(refreshed.history || []);
        const msg = String(res.message || 'OTA-Bundle mit SHA-256-Prüfung bereitgestellt.');
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'OTA-Staging fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const item: OtaHistoryItem = {
        id: `ota-${Date.now().toString(36)}`,
        repo: check.normalized,
        releaseTag: snapshot.releaseTag,
        sha256: verifiedSha,
        rollbackPoint: `rollback-v${ARCTIS_CURRENT_VERSION}-${Date.now()}.tar.gz`,
        status: 'verified-staged',
        executedAtIso: new Date().toISOString(),
      };
      setHistory((prev) => [item, ...prev].slice(0, 12));
      setRollbacks((prev) => [item.rollbackPoint, ...prev.filter((r) => r !== item.rollbackPoint)].slice(0, 8));
      const msg = `OTA-Bundle ${item.repo}@${item.releaseTag} mit SHA-256 ${verifiedSha.slice(0, 12)}… und Rollback-Punkt bereitgestellt.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleRollback = async (rollbackId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveGithubOtaAction(adminToken, {
          action: 'rollback_ota',
          rollbackId,
        });
        const refreshed = await fetchLiveGithubOtaStatus(adminToken);
        setHistory(refreshed.history || []);
        const msg = String(res.message || `Rollback auf ${rollbackId} vorbereitet.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Rollback fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const item: OtaHistoryItem = {
        id: `rb-${Date.now().toString(36)}`,
        repo: snapshot.repo,
        releaseTag: rollbackId,
        sha256: evidence.sha256,
        rollbackPoint: rollbackId,
        status: 'rollback-prepared',
        executedAtIso: new Date().toISOString(),
      };
      setHistory((prev) => [item, ...prev].slice(0, 12));
      const msg = `1-Klick-Rollback auf ${rollbackId} vorbereitet und protokolliert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `github-ota-updater-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'github-ota',
      title: `GitHub-OTA-Updater Nachweis (${snapshot.repo}@${snapshot.releaseTag})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${snapshot.repo} · Kanal ${snapshot.channel} · SHA-256 ${evidence.sha256.slice(0, 12)}…`,
      contentText: evidence.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'github-ota',
          title: `GitHub-OTA-Updater Nachweis (${snapshot.repo})`,
          hostname: nasState.hostname,
          filename,
          summary: `${snapshot.repo}@${snapshot.releaseTag}`,
          contentText: evidence.text,
          sha256: evidence.sha256,
        });
      } catch {
        // Local archive already saved
      }
    }
    const msg = `GitHub-OTA-Nachweis (${evidence.sha256.slice(0, 12)}…) im Evidence Vault archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(snapshot.deployCommand);
      setFeedback('GitHub-OTA-Deploy-Befehl kopiert.');
    } catch {
      setFeedback('Deploy-Befehl bereit zur Übernahme.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="GitHub-OTA-Updater mit SHA-256 und Rollback"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0A0A0A] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">
              GitHub-OTA-Updater &amp; Offline-ISO Delivery
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>Direkte Mainline-/Stable-Prüfung gegen {snapshot.repo}, SHA-256-Verifikation &amp; 1-Klick-Rollback</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleArchiveVault()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1C1C1C] whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-white/[0.1] p-2 text-slate-400 hover:bg-[#161616] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-white/[0.08] bg-[#050505] p-3.5">
              <div className="text-[11px] text-slate-400">Aktives Release</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                v{ARCTIS_CURRENT_VERSION} · {ARCTIS_CURRENT_CODENAME}
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-[#050505] p-3.5">
              <div className="text-[11px] text-slate-400">GitHub Kanal</div>
              <div className="mt-1 font-mono text-sm font-semibold text-sky-400">
                {snapshot.releaseTag} ({snapshot.channel})
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-[#050505] p-3.5">
              <div className="text-[11px] text-slate-400">Bundle SHA-256</div>
              <div className="mt-1 truncate font-mono text-sm font-semibold tabular-nums text-emerald-400">
                {(bundleSha256 || evidence.sha256).slice(0, 16)}…
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-[#050505] p-3.5">
              <div className="text-[11px] text-slate-400">Status / Letzter Check</div>
              <div className="mt-1 font-mono text-xs font-medium tabular-nums text-slate-200">
                {updateAvailable ? 'Update bereit' : 'Aktuell'} · {new Date(lastCheckedIso).toLocaleTimeString('de-DE')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-b border-white/[0.08] pb-5 md:grid-cols-12">
            <div className="md:col-span-5">
              <label className="mb-1 block text-xs text-slate-400">GitHub Repository (owner/repo)</label>
              <input
                type="text"
                value={policy.repo}
                onChange={(e) => setPolicy({ ...policy, repo: e.target.value })}
                placeholder="itmkoeln/ArcNAS"
                className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block text-xs text-slate-400">Update-Kanal</label>
              <select
                value={policy.channel}
                onChange={(e) => setPolicy({ ...policy, channel: e.target.value as GithubOtaChannel })}
                className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 text-xs text-white"
              >
                <option value="mainline">Mainline (Rolling)</option>
                <option value="stable">Stable (Release-Tag)</option>
              </select>
            </div>
            <div className="flex items-end gap-2 md:col-span-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCheckRelease()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0078D4] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0067C0] disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                Mainline jetzt prüfen
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStageOta()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#141414] px-3 py-2 text-xs font-medium text-white hover:bg-[#1E1E1E] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                OTA stagen
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.verifySha256}
                  onChange={(e) => setPolicy({ ...policy, verifySha256: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-black"
                />
                SHA-256 Signaturprüfung erzwingen
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.autoCreateRollback}
                  onChange={(e) => setPolicy({ ...policy, autoCreateRollback: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-black"
                />
                Vor jedem OTA automatischen Rollback-Punkt sichern
              </label>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <a
                href={snapshot.bundleDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
              >
                <GitBranch className="h-3.5 w-3.5" />
                WebGUI-Bundle ({snapshot.releaseTag})
                <ExternalLink className="h-3 w-3" />
              </a>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <a
                href={snapshot.isoReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
              >
                Offline-ISO ({snapshot.isoReleaseTag})
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
                  Arch-Host OTA-Befehl (SHA-256 + --if-changed)
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCommand()}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Kopieren
                </button>
              </div>
              <pre className="max-h-44 overflow-auto rounded-lg border border-white/[0.08] bg-black p-3 font-mono text-xs text-slate-200">
                {`${snapshot.deployCommand}\n\n# SHA256SUMS Quelle:\n${snapshot.sumsDownloadUrl}\n\n# 1-Klick Rollback CLI:\n${snapshot.rollbackCommand}`}
              </pre>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-300">
                Rollback-Punkte &amp; OTA-Verlauf ({rollbacks.length} Archive)
              </span>
              <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#050505] text-xs">
                {rollbacks.slice(0, 4).map((rb) => (
                  <div key={rb} className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="truncate font-mono text-slate-200">{rb}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRollback(rb)}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/10 shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Rollback
                    </button>
                  </div>
                ))}
                {history.slice(0, 3).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] text-slate-400">
                    <span className="truncate font-mono">
                      {item.repo}@{item.releaseTag} · {item.status}
                    </span>
                    <span className="font-mono tabular-nums text-emerald-400">
                      {item.sha256.slice(0, 10)}…
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
