import React, { useEffect, useMemo, useState } from 'react';
import { Boxes, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveKvmCloudInitSandboxStatus,
  runLiveKvmCloudInitSandboxAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildKvmSandboxEvidenceReport,
  DEFAULT_KVM_SANDBOXES,
  generateCloudInitUserDataYaml,
  isValidSandboxSpec,
  type CloudInitTemplateId,
  type KvmSandboxInstance,
} from '../utils/kvmCloudInitSandboxEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface KvmCloudInitSandboxModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const KvmCloudInitSandboxModal: React.FC<KvmCloudInitSandboxModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>('guided');
  const [sandboxes, setSandboxes] = useState<KvmSandboxInstance[]>(DEFAULT_KVM_SANDBOXES);
  const [name, setName] = useState('arch-zfs-testclone');
  const [template, setTemplate] = useState<CloudInitTemplateId>('arch-minimal');
  const [vcpus, setVcpus] = useState(2);
  const [ramMb, setRamMb] = useState(2048);
  const [vlanId, setVlanId] = useState(95);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveKvmCloudInitSandboxStatus(adminToken)
      .then((res) => {
        if (active && res.ok && Array.isArray(res.sandboxes)) {
          setSandboxes(res.sandboxes);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const cloudInitYaml = useMemo(
    () => generateCloudInitUserDataYaml(name || 'sandbox-lab', template, vlanId),
    [name, template, vlanId]
  );

  if (!open) return null;

  const handleCreate = async () => {
    if (!name.trim() || !isValidSandboxSpec(vcpus, ramMb, vlanId)) {
      onNotify?.('Bitte gültige Sandbox-Ressourcen (1–16 vCPU, 512–32768 MB, VLAN 10–4094) angeben.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveKvmCloudInitSandboxAction(adminToken, {
          action: 'create_sandbox',
          name,
          template,
          vcpus,
          ramMb,
          vlanId,
        });
        if (Array.isArray(res.sandboxes)) setSandboxes(res.sandboxes as KvmSandboxInstance[]);
        onNotify?.(String(res.message || 'Sandbox bereitgestellt.'), 'success');
      } else {
        const created: KvmSandboxInstance = {
          id: `sbx-${Date.now().toString(36)}`,
          name: name.trim().toLowerCase(),
          template,
          vcpus,
          ramMb,
          vlanId,
          snapshotBase: 'snap-cloudinit-fresh',
          isolatedNetwork: true,
          state: 'running',
          createdAtIso: new Date().toISOString(),
        };
        setSandboxes((prev) => [created, ...prev.filter((s) => s.name !== created.name)]);
        onNotify?.(`Isolierte KVM-Sandbox „${created.name}“ gestartet.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Bereitstellung fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSandboxOp = async (sandboxId: string, action: 'rollback_sandbox' | 'destroy_sandbox') => {
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveKvmCloudInitSandboxAction(adminToken, { action, sandboxId });
        if (Array.isArray(res.sandboxes)) setSandboxes(res.sandboxes as KvmSandboxInstance[]);
        onNotify?.(String(res.message || 'Aktion abgeschlossen.'), 'success');
      } else {
        setSandboxes((prev) =>
          action === 'destroy_sandbox'
            ? prev.filter((s) => s.id !== sandboxId)
            : prev.map((s) => (s.id === sandboxId ? { ...s, state: 'running', snapshotBase: 'snap-rolled-back' } : s))
        );
        onNotify?.(action === 'destroy_sandbox' ? 'Sandbox entfernt.' : 'Sandbox auf Basis-Snapshot zurückgerollt.', 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordEvidence = () => {
    const report = buildKvmSandboxEvidenceReport(nasState.hostname, sandboxes);
    appendEvidenceRecord({
      kind: 'kvm-cloudinit-sandbox',
      title: `KVM-Cloud-Init & Sandboxes (${sandboxes.length} aktiv)`,
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${sandboxes.length} isolierte VLAN-Labor-Instanzen`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    onNotify?.(`SHA-256 Nachweis im Tresor gespeichert (${report.sha256.slice(0, 12)}…).`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#080808] border border-slate-200 dark:border-white/[0.12] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-white/[0.08] text-white flex items-center justify-center shrink-0">
              <Boxes className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-950 dark:text-white truncate">
                KVM-Cloud-Init-Vorlagen, Test-Klone &amp; Labor-Sandboxes
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                1-Klick Cloud-Init-Test-Klone in isolierten Labor-VLANs mit Produktiv-VM-Schutz
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs">
              {(['guided', 'expert'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    viewMode === m
                      ? 'bg-white dark:bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m === 'guided' ? 'Geführt' : 'Experte'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="space-y-2.5">
            {sandboxes.map((s) => (
              <div
                key={s.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-950 dark:text-white font-mono">
                    {s.name} <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">({s.template})</span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                    {s.vcpus} vCPU · {s.ramMb} MB RAM · Isoliertes VLAN {s.vlanId} · Snapshot: {s.snapshotBase}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSandboxOp(s.id, 'rollback_sandbox')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Rollback
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSandboxOp(s.id, 'destroy_sandbox')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-300/60 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Entfernen
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] space-y-3">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Neue Cloud-Init Labor-Sandbox klonen
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="sandbox-name"
                className="sm:col-span-2 px-3 py-2 rounded-lg text-xs font-mono border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value as CloudInitTemplateId)}
                className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              >
                <option value="arch-minimal">Arch Minimal</option>
                <option value="debian-12">Debian 12</option>
                <option value="ubuntu-2404-lts">Ubuntu 24.04 LTS</option>
                <option value="alpine-edge">Alpine Edge</option>
              </select>
              <input
                type="number"
                min={1}
                max={16}
                value={vcpus}
                onChange={(e) => setVcpus(Number(e.target.value))}
                placeholder="vCPU"
                className="px-3 py-2 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <input
                type="number"
                min={10}
                max={4094}
                value={vlanId}
                onChange={(e) => setVlanId(Number(e.target.value))}
                placeholder="VLAN"
                className="px-3 py-2 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-mono text-slate-600 dark:text-zinc-300 inline-flex items-center gap-2">
                RAM (MB):
                <input
                  type="number"
                  min={512}
                  max={32768}
                  step={512}
                  value={ramMb}
                  onChange={(e) => setRamMb(Number(e.target.value))}
                  className="w-24 px-2.5 py-1.5 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreate()}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-950 dark:bg-white text-white dark:text-black hover:opacity-90"
              >
                Sandbox starten
              </button>
            </div>
          </div>

          {viewMode === 'expert' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Cloud-Init user-data Vorschau
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto border border-white/[0.1]">
                {cloudInitYaml}
              </pre>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleRecordEvidence}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            SHA-256 Nachweis sichern
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-slate-200 dark:hover:bg-white/[0.14]"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
};
