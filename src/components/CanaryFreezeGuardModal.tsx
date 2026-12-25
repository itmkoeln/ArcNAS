import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileCheck2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveCanaryFreezeStatus,
  runLiveCanaryFreezeAction,
  runLiveEvidenceVaultAction,
} from '../utils/liveHostClient';
import {
  buildCanaryFreezeBundle,
  DEFAULT_CANARY_FILES,
  DEFAULT_CANARY_POLICY,
  type CanaryFileRule,
  type CanaryGuardPolicy,
} from '../utils/canaryFreezeGuardEngine';

interface CanaryFreezeGuardModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const CanaryFreezeGuardModal: React.FC<CanaryFreezeGuardModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [canaries, setCanaries] = useState<CanaryFileRule[]>(DEFAULT_CANARY_FILES);
  const [policy, setPolicy] = useState<CanaryGuardPolicy>(DEFAULT_CANARY_POLICY);
  const [newSharePath, setNewSharePath] = useState('/tank/buchhaltung');
  const [newFilename, setNewFilename] = useState('.00_arctis_canary_audit.docx');
  const [incidents, setIncidents] = useState<
    Array<{ id: string; dataset: string; snapshotCreated: string; reactionMs: number; triggeredAtIso: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bundle = useMemo(
    () => buildCanaryFreezeBundle(canaries, policy, nasState.hostname),
    [canaries, policy, nasState.hostname]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveCanaryFreezeStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setPolicy((prev) => ({
          ...prev,
          armed: res.armed,
          autoSnapshotFreeze: res.autoSnapshotFreeze,
          autoSmbIsolate: res.autoSmbIsolate,
          renameThresholdPerMin: res.renameThresholdPerMin,
        }));
        setIncidents(res.incidents || []);
        if (Array.isArray(res.canaries) && res.canaries.length > 0) {
          setCanaries(
            res.canaries.map((c) => ({
              id: c.id,
              sharePath: c.sharePath,
              dataset: c.sharePath.replace(/^\//, ''),
              filename: c.filename,
              sha256Fingerprint: c.sha256Fingerprint,
              status: c.status === 'triggered' ? 'triggered' : 'intact',
            }))
          );
        }
      })
      .catch(() => {
        // Keep local defaults
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleDeployCanary = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!newSharePath.startsWith('/') || newSharePath.includes('..')) {
      setErrorMsg('Absoluter Freigabepfad ohne .. erforderlich.');
      return;
    }
    const created: CanaryFileRule = {
      id: `cnr-${Date.now().toString(36)}`,
      sharePath: newSharePath.trim(),
      dataset: newSharePath.trim().replace(/^\//, ''),
      filename: newFilename.trim() || '.00_arctis_canary_audit.docx',
      sha256Fingerprint: bundle.sha256.slice(0, 16),
      status: 'intact',
    };
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveCanaryFreezeAction(adminToken, {
          action: 'deploy_canary',
          sharePath: created.sharePath,
          filename: created.filename,
        });
        setCanaries((prev) => [created, ...prev.filter((c) => c.sharePath !== created.sharePath)]);
        const msg = String(res.message || `Canary auf ${created.sharePath} platziert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Canary konnte nicht angelegt werden.');
      } finally {
        setBusy(false);
      }
    } else {
      setCanaries((prev) => [created, ...prev.filter((c) => c.sharePath !== created.sharePath)]);
      setFeedback(`Canary-Köder „${created.filename}“ auf ${created.sharePath} platziert.`);
    }
  };

  const handleTriggerFreezeDrill = async () => {
    setErrorMsg(null);
    setFeedback(null);
    const targetDs = canaries[0]?.dataset || 'tank/finanzen';
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveCanaryFreezeAction(adminToken, {
          action: 'trigger_freeze_drill',
          dataset: targetDs,
        });
        const msg = String(res.message || 'Snapshot-Freeze-Drill ausgelöst.');
        setFeedback(msg);
        onNotify?.(msg);
        const refreshed = await fetchLiveCanaryFreezeStatus(adminToken);
        setIncidents(refreshed.incidents || []);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Freeze-Drill fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const incident = {
        id: `frz-${Date.now().toString(36)}`,
        dataset: targetDs,
        snapshotCreated: `${targetDs}@freeze-${Date.now().toString(36)}`,
        reactionMs: 320,
        triggeredAtIso: new Date().toISOString(),
      };
      setIncidents((prev) => [incident, ...prev]);
      const msg = `Snapshot-Freeze-Drill: ${incident.snapshotCreated} (readonly=on · 320 ms).`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `ransomware-canary-guard-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'canary-freeze',
      title: `Ransomware-Canary & Snapshot-Freeze Audit (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${canaries.length} Canaries · Limit ${policy.renameThresholdPerMin}/min · ${incidents.length} Drills`,
      contentText: bundle.reportText,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'canary-freeze',
          title: `Ransomware-Canary & Snapshot-Freeze Audit (${nasState.hostname})`,
          hostname: nasState.hostname,
          filename,
          summary: `${canaries.length} Canaries aktiv`,
          contentText: bundle.reportText,
          sha256: bundle.sha256,
        });
      } catch {
        // Local archive already succeeded
      }
    }
    const msg = `Forensik- & Freeze-Nachweis (${bundle.sha256.slice(0, 12)}…) archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${bundle.freezeCommands}\n\n${bundle.systemdUnitSnippet}`);
      setFeedback('Notfall-Freeze-Skript & systemd-Unit kopiert.');
    } catch {
      setFeedback('Notfall-Skript bereit zur Übernahme.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Ransomware-Canary & automatischer Snapshot-Freeze-Wächter"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-50">
              Ransomware-Canary &amp; automatischer Snapshot-Freeze-Wächter
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>Köderdateien, Entropie- &amp; Massen-Rename-Schwelle, ZFS readonly-Freeze &amp; SMB-Sperre</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveVault}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-slate-800 p-2 text-slate-400 hover:bg-slate-900 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.armed}
                  onChange={(e) => setPolicy({ ...policy, armed: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-sky-500"
                />
                Wächter scharfgeschaltet
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.autoSnapshotFreeze}
                  onChange={(e) => setPolicy({ ...policy, autoSnapshotFreeze: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-sky-500"
                />
                Sofort-ZFS-Snapshot &amp; readonly=on
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.autoSmbIsolate}
                  onChange={(e) => setPolicy({ ...policy, autoSmbIsolate: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-sky-500"
                />
                SMB-Sitzungen isolieren
              </label>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleTriggerFreezeDrill}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
              Snapshot-Freeze-Drill auslösen
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Massen-Umbenennungs-Schwelle</span>
                <span className="font-mono tabular-nums text-slate-200">{policy.renameThresholdPerMin} Dateien / Min</span>
              </div>
              <input
                type="range"
                min={10}
                max={200}
                step={5}
                value={policy.renameThresholdPerMin}
                onChange={(e) => setPolicy({ ...policy, renameThresholdPerMin: Number(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Shannon-Entropie-Warnschwelle (Verschlüsselung)</span>
                <span className="font-mono tabular-nums text-slate-200">{policy.entropyThreshold.toFixed(2)} Bits/Byte</span>
              </div>
              <input
                type="range"
                min={6.8}
                max={7.95}
                step={0.05}
                value={policy.entropyThreshold}
                onChange={(e) => setPolicy({ ...policy, entropyThreshold: Number(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </div>
          </div>

          <form onSubmit={handleDeployCanary} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              value={newSharePath}
              onChange={(e) => setNewSharePath(e.target.value)}
              placeholder="/tank/freigabe"
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 sm:col-span-5"
            />
            <input
              type="text"
              value={newFilename}
              onChange={(e) => setNewFilename(e.target.value)}
              placeholder=".00_arctis_canary.docx"
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 sm:col-span-4"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 sm:col-span-3 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Canary platzieren
            </button>
          </form>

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

          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Freigabe / Dataset</th>
                  <th className="px-3 py-2.5 font-medium">Canary-Datei</th>
                  <th className="px-3 py-2.5 font-medium">Fingerabdruck</th>
                  <th className="px-3 py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {canaries.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2.5 font-mono text-slate-200">{c.sharePath}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-300">{c.filename}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-500">{c.sha256Fingerprint}…</td>
                    <td className="px-3 py-2.5 text-right font-medium text-emerald-300">
                      {c.status === 'intact' ? 'Intakt · Überwacht' : 'Ausgelöst'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                  Sofort-Freeze-Skript (ZFS + SMB)
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Kopieren
                </button>
              </div>
              <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-black/60 p-3 font-mono text-xs text-slate-200">
                {bundle.freezeCommands}
              </pre>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-300">Protokollierte Freeze-Drills</span>
              {incidents.length === 0 ? (
                <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-4 text-xs text-slate-400">
                  Noch kein Freeze-Drill ausgelöst. Nutze „Snapshot-Freeze-Drill auslösen“, um die Reaktionskette zu prüfen.
                </div>
              ) : (
                <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 text-xs">
                  {incidents.slice(0, 4).map((inc) => (
                    <div key={inc.id} className="flex items-center justify-between px-3 py-2.5">
                      <span className="font-mono text-slate-200">{inc.snapshotCreated}</span>
                      <span className="font-mono tabular-nums text-emerald-300">{inc.reactionMs} ms</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
