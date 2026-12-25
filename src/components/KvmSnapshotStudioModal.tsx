import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  FileCheck2,
  GitFork,
  KeyRound,
  RefreshCw,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveKvmSnapshotsStatus,
  runLiveEvidenceVaultAction,
  runLiveKvmSnapshotsAction,
} from '../utils/liveHostClient';
import {
  buildKvmCloneCommand,
  buildKvmSnapshotsEvidenceReport,
  DEFAULT_CLOUDINIT_TEMPLATE,
  DEFAULT_KVM_SNAPSHOTS,
  generateCloudInitUserDataYaml,
  type CloudInitTemplateDraft,
  type KvmVmSnapshotItem,
} from '../utils/kvmSnapshotStudioEngine';

interface KvmSnapshotStudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const KvmSnapshotStudioModal: React.FC<KvmSnapshotStudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'snapshots' | 'clone' | 'cloudinit'>('snapshots');
  const [snapshots, setSnapshots] = useState<KvmVmSnapshotItem[]>(DEFAULT_KVM_SNAPSHOTS);
  const [vmName, setVmName] = useState('arch-app-node-01');
  const [snapName, setSnapName] = useState('pre-maintenance-v317');
  const [quiesceFs, setQuiesceFs] = useState(true);
  const [includeMemory, setIncludeMemory] = useState(false);

  const [sourceVm, setSourceVm] = useState('arch-app-node-01');
  const [targetVm, setTargetVm] = useState('arch-app-node-02');
  const [cloneMode, setCloneMode] = useState<'zfs-thin-clone' | 'full-copy'>('zfs-thin-clone');
  const [clones, setClones] = useState<
    Array<{ id: string; sourceVm: string; targetVm: string; mode: string; executedAtIso: string }>
  >([]);

  const [ciDraft, setCiDraft] = useState<CloudInitTemplateDraft>(DEFAULT_CLOUDINIT_TEMPLATE);
  const [liveDomains, setLiveDomains] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cloneCommand = useMemo(
    () => buildKvmCloneCommand(sourceVm, targetVm, cloneMode),
    [sourceVm, targetVm, cloneMode]
  );
  const cloudInitYaml = useMemo(() => generateCloudInitUserDataYaml(ciDraft), [ciDraft]);
  const evidence = useMemo(
    () => buildKvmSnapshotsEvidenceReport(nasState.hostname, snapshots, ciDraft),
    [nasState.hostname, snapshots, ciDraft]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveKvmSnapshotsStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setLiveDomains(Array.isArray(res.liveDomains) ? res.liveDomains : []);
        if (Array.isArray(res.snapshots) && res.snapshots.length > 0) {
          setSnapshots(
            res.snapshots.map((s) => ({
              id: s.id,
              vmName: s.vmName,
              snapName: s.snapName,
              quiesceFs: s.quiesceFs,
              includeMemory: s.includeMemory,
              sizeGb: 1.8,
              createdAt: new Date(s.createdAtIso).toLocaleString('de-DE'),
            }))
          );
        }
        setClones(Array.isArray(res.clones) ? res.clones : []);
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

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(vmName.trim()) || !/^[a-zA-Z0-9._-]{1,64}$/.test(snapName.trim())) {
      setErrorMsg('Gültiger VM-Name und Snapshot-Name (a-z, 0-9, ., _, -) erforderlich.');
      return;
    }
    const item: KvmVmSnapshotItem = {
      id: `vsnap-${Date.now().toString(36)}`,
      vmName: vmName.trim(),
      snapName: snapName.trim(),
      quiesceFs,
      includeMemory,
      sizeGb: includeMemory ? 3.8 : 1.2,
      createdAt: new Date().toLocaleString('de-DE'),
    };
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveKvmSnapshotsAction(adminToken, {
          action: 'create_vm_snapshot',
          vmName: item.vmName,
          snapName: item.snapName,
          quiesceFs: item.quiesceFs,
          includeMemory: item.includeMemory,
        });
        setSnapshots((prev) => [item, ...prev]);
        const msg = String(res.message || `KVM-Snapshot „${item.snapName}“ erstellt.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Snapshot konnte nicht erstellt werden.');
      } finally {
        setBusy(false);
      }
    } else {
      setSnapshots((prev) => [item, ...prev]);
      const msg = `KVM-Snapshot „${item.vmName}@${item.snapName}“ (${item.quiesceFs ? 'FS-Quiesce' : 'Crash-Consistent'}) erstellt.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleCloneVm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (
      !/^[a-zA-Z0-9._-]{1,64}$/.test(sourceVm.trim()) ||
      !/^[a-zA-Z0-9._-]{1,64}$/.test(targetVm.trim()) ||
      sourceVm.trim() === targetVm.trim()
    ) {
      setErrorMsg('Unterschiedliche, gültige Quell- und Ziel-VM-Namen erforderlich.');
      return;
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveKvmSnapshotsAction(adminToken, {
          action: 'clone_vm',
          sourceVm: sourceVm.trim(),
          targetVm: targetVm.trim(),
          mode: cloneMode,
          regenerateMac: true,
        });
        const refreshed = await fetchLiveKvmSnapshotsStatus(adminToken);
        setClones(refreshed.clones || []);
        const msg = String(res.message || `VM-Klon „${targetVm}“ angelegt.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'VM-Kloning fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const rec = {
        id: `vclone-${Date.now().toString(36)}`,
        sourceVm: sourceVm.trim(),
        targetVm: targetVm.trim(),
        mode: cloneMode,
        executedAtIso: new Date().toISOString(),
      };
      setClones((prev) => [rec, ...prev].slice(0, 12));
      const msg = `VM-Klon „${rec.targetVm}“ aus „${rec.sourceVm}“ (${rec.mode} · neue MAC) vorbereitet.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleSaveCloudInit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!/^(ssh-ed25519|ecdsa-sha2-nistp256|sk-ssh-ed25519@openssh\.com)\s+[A-Za-z0-9+/=]{24,}/.test(ciDraft.sshPublicKey.trim())) {
      setErrorMsg('Gültiger Ed25519-, ECDSA- oder FIDO2-SSH-Public-Key erforderlich (kein Passwort-Login).');
      return;
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveKvmSnapshotsAction(adminToken, {
          action: 'save_cloudinit_template',
          templateName: ciDraft.templateName,
          adminUser: ciDraft.adminUser,
          sshPublicKey: ciDraft.sshPublicKey,
          qemuGuestAgent: ciDraft.qemuGuestAgent,
        });
        const msg = String(res.message || `Cloud-Init-Vorlage „${ciDraft.templateName}“ gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Cloud-Init-Vorlage konnte nicht gespeichert werden.');
      } finally {
        setBusy(false);
      }
    } else {
      const msg = `Cloud-Init-Vorlage „${ciDraft.templateName}“ (Benutzer ${ciDraft.adminUser}, SSH-Key-Pflicht aktiv) gespeichert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `kvm-snapshots-cloudinit-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'kvm-snapshots',
      title: `KVM-Snapshot & Cloud-Init Nachweis (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${snapshots.length} Snapshots · Vorlage ${ciDraft.templateName}`,
      contentText: evidence.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'kvm-snapshots',
          title: `KVM-Snapshot & Cloud-Init Nachweis (${nasState.hostname})`,
          hostname: nasState.hostname,
          filename,
          summary: `${snapshots.length} Snapshots`,
          contentText: evidence.text,
          sha256: evidence.sha256,
        });
      } catch {
        // Local archive saved
      }
    }
    const msg = `KVM-Snapshot- & Cloud-Init-Nachweis (${evidence.sha256.slice(0, 12)}…) archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(`${label} kopiert.`);
    } catch {
      setFeedback(`${label} bereit zur Übernahme.`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="KVM-VM-Snapshot-Manager, Cloud-Init-Generator und VM-Kloning"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0A0A0A] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">
              KVM-VM-Snapshot-Manager, Cloud-Init &amp; VM-Kloning
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>FS-Quiesce-Snapshots, ZFS Thin-Clone &amp; gehärtetes Cloud-Init (nur SSH-Key-Auth)</span>
              {liveDomains.length > 0 && <span> · {liveDomains.length} Live-VMs</span>}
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

        <div className="flex items-center gap-1 border-b border-white/[0.08] bg-[#050505] px-6 py-2.5 text-xs">
          {[
            { id: 'snapshots' as const, label: 'VM-Snapshots', icon: Camera },
            { id: 'clone' as const, label: 'ZFS Thin-Clone / VM-Kloning', icon: GitFork },
            { id: 'cloudinit' as const, label: 'Cloud-Init Generator', icon: KeyRound },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#1A1A1A] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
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

          {activeTab === 'snapshots' && (
            <>
              <form onSubmit={handleCreateSnapshot} className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <input
                  type="text"
                  value={vmName}
                  onChange={(e) => setVmName(e.target.value)}
                  placeholder="VM-Name"
                  className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-4"
                />
                <input
                  type="text"
                  value={snapName}
                  onChange={(e) => setSnapName(e.target.value)}
                  placeholder="Snapshot-Name"
                  className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-4"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0078D4] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0067C0] disabled:opacity-50 md:col-span-4"
                >
                  {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                  Snapshot erstellen
                </button>
                <div className="flex flex-wrap items-center gap-5 text-xs text-slate-300 md:col-span-12">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={quiesceFs}
                      onChange={(e) => setQuiesceFs(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-700 bg-black"
                    />
                    QEMU Guest-Agent FS-Quiesce (Dateisystem-konsistent)
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={includeMemory}
                      onChange={(e) => setIncludeMemory(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-700 bg-black"
                    />
                    RAM-Zustand mitsichern (Live-Memory-Snapshot)
                  </label>
                </div>
              </form>

              <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] bg-[#111111] text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">VM / Snapshot</th>
                      <th className="px-3 py-2.5 font-medium">Konsistenz</th>
                      <th className="px-3 py-2.5 font-medium">Größe</th>
                      <th className="px-3 py-2.5 text-right font-medium">Zeitpunkt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {snapshots.map((s) => (
                      <tr key={s.id} className="hover:bg-white/[0.03]">
                        <td className="px-3 py-2.5 font-mono text-white">
                          {s.vmName}@{s.snapName}
                        </td>
                        <td className="px-3 py-2.5 text-emerald-400">
                          {s.quiesceFs ? 'FS-Quiesce' : 'Crash-Consistent'}
                          {s.includeMemory ? ' · +RAM' : ' · Disk-Only'}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">
                          {s.sizeGb.toFixed(1)} GB
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">
                          {s.createdAt}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeTab === 'clone' && (
            <div className="space-y-4">
              <form onSubmit={handleCloneVm} className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <input
                  type="text"
                  value={sourceVm}
                  onChange={(e) => setSourceVm(e.target.value)}
                  placeholder="Quell-VM"
                  className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-3"
                />
                <input
                  type="text"
                  value={targetVm}
                  onChange={(e) => setTargetVm(e.target.value)}
                  placeholder="Ziel-VM"
                  className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-3"
                />
                <select
                  value={cloneMode}
                  onChange={(e) => setCloneMode(e.target.value as 'zfs-thin-clone' | 'full-copy')}
                  className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 text-xs text-white md:col-span-3"
                >
                  <option value="zfs-thin-clone">ZFS Thin-Clone (Copy-on-Write)</option>
                  <option value="full-copy">Vollständige Kopie (virt-clone)</option>
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0078D4] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0067C0] disabled:opacity-50 md:col-span-3"
                >
                  <GitFork className="h-3.5 w-3.5" />
                  VM klonen
                </button>
              </form>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">Klon-Befehlskette (neue MAC &amp; ZVOL-Isolation)</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(cloneCommand, 'KVM-Klon-Befehl')}
                    className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Kopieren
                  </button>
                </div>
                <pre className="overflow-auto rounded-lg border border-white/[0.08] bg-black p-3 font-mono text-xs text-slate-200">
                  {cloneCommand}
                </pre>
              </div>

              {clones.length > 0 && (
                <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#050505] text-xs">
                  {clones.slice(0, 5).map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2.5">
                      <span className="font-mono text-slate-200">
                        {c.sourceVm} → {c.targetVm}
                      </span>
                      <span className="font-mono text-sky-400">{c.mode}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'cloudinit' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <form onSubmit={handleSaveCloudInit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Vorlagenname</label>
                    <input
                      type="text"
                      value={ciDraft.templateName}
                      onChange={(e) => setCiDraft({ ...ciDraft, templateName: e.target.value })}
                      className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Admin-Benutzer</label>
                    <input
                      type="text"
                      value={ciDraft.adminUser}
                      onChange={(e) => setCiDraft({ ...ciDraft, adminUser: e.target.value })}
                      className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Ed25519 / FIDO2 SSH-Public-Key (Pflicht)</label>
                  <textarea
                    rows={3}
                    value={ciDraft.sshPublicKey}
                    onChange={(e) => setCiDraft({ ...ciDraft, sshPublicKey: e.target.value })}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={ciDraft.disablePasswordAuth}
                      onChange={(e) => setCiDraft({ ...ciDraft, disablePasswordAuth: e.target.checked })}
                      className="h-3.5 w-3.5 rounded border-slate-700 bg-black"
                    />
                    Passwort-SSH deaktivieren
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={ciDraft.qemuGuestAgent}
                      onChange={(e) => setCiDraft({ ...ciDraft, qemuGuestAgent: e.target.checked })}
                      className="h-3.5 w-3.5 rounded border-slate-700 bg-black"
                    />
                    qemu-guest-agent aktivieren
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0078D4] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0067C0] disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Cloud-Init-Vorlage speichern
                </button>
              </form>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">Generierte user-data.yaml</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(cloudInitYaml, 'Cloud-Init YAML')}
                    className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Kopieren
                  </button>
                </div>
                <pre className="max-h-60 overflow-auto rounded-lg border border-white/[0.08] bg-black p-3 font-mono text-xs text-slate-200">
                  {cloudInitYaml}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
