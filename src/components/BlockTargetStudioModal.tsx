import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileCheck2,
  HardDrive,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveBlockTargetStatus,
  runLiveBlockTargetAction,
  runLiveEvidenceVaultAction,
} from '../utils/liveHostClient';
import {
  buildBlockTargetProvisioning,
  DEFAULT_BLOCK_TARGETS,
  type BlockStorageTargetItem,
  type BlockTargetProtocol,
} from '../utils/blockTargetStudioEngine';

interface BlockTargetStudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const BlockTargetStudioModal: React.FC<BlockTargetStudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [targets, setTargets] = useState<BlockStorageTargetItem[]>(DEFAULT_BLOCK_TARGETS);
  const [protocol, setProtocol] = useState<BlockTargetProtocol>('iscsi');
  const [qualifier, setQualifier] = useState('iqn.2026-01.lan.arctis:esxi-datastore01');
  const [backingZvol, setBackingZvol] = useState(`/dev/zvol/${nasState.pools[0]?.name || 'tank'}/block/esxi-ds01`);
  const [initiatorAcl, setInitiatorAcl] = useState('iqn.2026-01.lan.esxi:host01');
  const [sizeGb, setSizeGb] = useState(500);
  const [chapEnabled, setChapEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [liveFlags, setLiveFlags] = useState<{ targetcliDetected: boolean; nvmetDetected: boolean } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const provisioning = useMemo(
    () => buildBlockTargetProvisioning(targets, nasState.hostname),
    [targets, nasState.hostname]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveBlockTargetStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setLiveFlags({ targetcliDetected: res.targetcliDetected, nvmetDetected: res.nvmetDetected });
        if (Array.isArray(res.targets) && res.targets.length > 0) {
          setTargets(
            res.targets.map((t) => ({
              ...t,
              clientType: t.protocol === 'iscsi' ? 'Proxmox VE' : 'Linux/Windows Workstation',
            }))
          );
        }
      })
      .catch(() => {
        if (!cancelled) setLiveFlags(null);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleAddTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!qualifier.trim() || !backingZvol.startsWith('/dev/zvol/')) {
      setErrorMsg('Bitte einen gültigen IQN/NQN-Bezeichner und einen Backing-ZVOL-Pfad unter /dev/zvol/ angeben.');
      return;
    }
    const newItem: BlockStorageTargetItem = {
      id: `blk-${Date.now().toString(36)}`,
      protocol,
      qualifier: qualifier.trim().toLowerCase(),
      backingZvol: backingZvol.trim(),
      initiatorAcl: initiatorAcl.trim().toLowerCase() || 'iqn.2026-01.lan.proxmox:node01',
      sizeGb,
      chapEnabled,
      port: protocol === 'iscsi' ? 3260 : 4420,
      clientType: protocol === 'iscsi' ? 'Proxmox VE' : 'Linux/Windows Workstation',
    };
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveBlockTargetAction(adminToken, {
          action: 'save_target',
          protocol,
          qualifier: newItem.qualifier,
          backingZvol: newItem.backingZvol,
          initiatorAcl: newItem.initiatorAcl,
          sizeGb,
          chapEnabled,
        });
        setTargets((prev) => [newItem, ...prev.filter((t) => t.qualifier !== newItem.qualifier)]);
        const msg = String(res.message || `Block-Target ${newItem.qualifier} gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Block-Target konnte nicht gespeichert werden.');
      } finally {
        setBusy(false);
      }
    } else {
      setTargets((prev) => [newItem, ...prev.filter((t) => t.qualifier !== newItem.qualifier)]);
      setFeedback(`Target „${newItem.qualifier}“ (${sizeGb} GB) hinzugefügt.`);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(provisioning.script);
      setFeedback('targetcli / nvmetcli Bereitstellungsskript kopiert.');
    } catch {
      setFeedback('Skript bereit zur manuellen Übernahme.');
    }
  };

  const handleArchiveVault = async () => {
    const filename = `block-targets-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'block-target',
      title: `iSCSI & NVMe-oF Block-Storage Audit (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${targets.length} Targets · SHA-256 verifiziert`,
      contentText: provisioning.reportText,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'block-target',
          title: `iSCSI & NVMe-oF Block-Storage Audit (${nasState.hostname})`,
          hostname: nasState.hostname,
          filename,
          summary: `${targets.length} Targets`,
          contentText: provisioning.reportText,
          sha256: provisioning.sha256,
        });
      } catch {
        // Local archive already succeeded
      }
    }
    const msg = `Block-Storage-Audit (${provisioning.sha256.slice(0, 12)}…) archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="iSCSI- & NVMe-oF-Block-Storage-Target-Studio"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-50">
              iSCSI- &amp; NVMe-oF-Block-Storage-Target-Studio
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>ZVOL-LUNs, CHAP-Authentifizierung &amp; Initiator-ACLs für Proxmox, ESXi &amp; Workstations</span>
              {liveFlags && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono">
                    targetcli: {liveFlags.targetcliDetected ? 'Aktiv' : 'Simuliert'}
                  </span>
                </>
              )}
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
          <form onSubmit={handleAddTarget} className="grid grid-cols-1 gap-3 border-b border-slate-800 pb-5 md:grid-cols-12">
            <div className="flex flex-col gap-1 md:col-span-3">
              <label className="text-xs text-slate-400">Protokoll</label>
              <select
                value={protocol}
                onChange={(e) => {
                  const next = e.target.value as BlockTargetProtocol;
                  setProtocol(next);
                  setQualifier(
                    next === 'iscsi'
                      ? 'iqn.2026-01.lan.arctis:vm-lun01'
                      : 'nqn.2026-01.lan.arctis:nvme-ns01'
                  );
                }}
                className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="iscsi">iSCSI (LIO / Port 3260)</option>
                <option value="nvme-of-tcp">NVMe-oF TCP (Port 4420)</option>
                <option value="nvme-of-rdma">NVMe-oF RDMA (Port 4420)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1 md:col-span-5">
              <label className="text-xs text-slate-400">IQN / NQN Target-Name</label>
              <input
                type="text"
                value={qualifier}
                onChange={(e) => setQualifier(e.target.value)}
                className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1 md:col-span-4">
              <label className="text-xs text-slate-400">Backing ZVOL (/dev/zvol/…)</label>
              <input
                type="text"
                value={backingZvol}
                onChange={(e) => setBackingZvol(e.target.value)}
                className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1 md:col-span-5">
              <label className="text-xs text-slate-400">Initiator ACL (Proxmox/ESXi IQN/NQN)</label>
              <input
                type="text"
                value={initiatorAcl}
                onChange={(e) => setInitiatorAcl(e.target.value)}
                className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1 md:col-span-2">
              <label className="text-xs text-slate-400">Größe (GB)</label>
              <input
                type="number"
                min={10}
                max={200000}
                value={sizeGb}
                onChange={(e) => setSizeGb(Math.max(10, Number(e.target.value) || 500))}
                className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono tabular-nums text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex items-end justify-between gap-2 md:col-span-5">
              <label className="inline-flex cursor-pointer items-center gap-2 py-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={chapEnabled}
                  onChange={(e) => setChapEnabled(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-sky-500"
                />
                CHAP-Authentifizierung erzwingen
              </label>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Target anlegen
              </button>
            </div>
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
                  <th className="px-3 py-2.5 font-medium">Protokoll</th>
                  <th className="px-3 py-2.5 font-medium">Target IQN / NQN</th>
                  <th className="px-3 py-2.5 font-medium">Backing ZVOL</th>
                  <th className="px-3 py-2.5 text-right font-medium">Kapazität</th>
                  <th className="px-3 py-2.5 text-right font-medium">Sicherheit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {targets.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2.5 font-mono uppercase text-sky-300">
                      {t.protocol} :{t.port}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-100">
                      <div>{t.qualifier}</div>
                      <div className="text-slate-500">ACL: {t.initiatorAcl}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-300">{t.backingZvol}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                      {t.sizeGb} GB
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-300">
                      {t.chapEnabled ? 'CHAP aktiv' : 'Nur ACL'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <HardDrive className="h-3.5 w-3.5 text-sky-400" />
                Provisionierungsskript (targetcli &amp; nvmetcli)
              </span>
              <button
                type="button"
                onClick={handleCopyScript}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Copy className="h-3.5 w-3.5" />
                Skript kopieren
              </button>
            </div>
            <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-black/60 p-4 font-mono text-xs leading-relaxed text-slate-200">
              {provisioning.script}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
