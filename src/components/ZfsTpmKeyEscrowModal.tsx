import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, Lock, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveZfsTpmKeyEscrowStatus,
  runLiveZfsTpmKeyEscrowAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildZfsTpmEscrowEvidenceReport,
  DEFAULT_ZFS_TPM_DATASETS,
  evaluateZfsEscrowReadiness,
  generateZfsTpmClevisScript,
  isSafeZfsDatasetPath,
  type ZfsEncryptedDatasetSlot,
  type ZfsUnlockMode,
} from '../utils/zfsTpmKeyEscrowEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface ZfsTpmKeyEscrowModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ZfsTpmKeyEscrowModal: React.FC<ZfsTpmKeyEscrowModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>('guided');
  const [datasets, setDatasets] = useState<ZfsEncryptedDatasetSlot[]>(DEFAULT_ZFS_TPM_DATASETS);
  const [newDataset, setNewDataset] = useState('tank/archive-encrypted');
  const [unlockMode, setUnlockMode] = useState<ZfsUnlockMode>('tpm2+passphrase');
  const [pcrText, setPcrText] = useState('0,2,7');
  const [recoveryPhrase, setRecoveryPhrase] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveZfsTpmKeyEscrowStatus(adminToken)
      .then((res) => {
        if (active && res.ok && Array.isArray(res.datasets)) {
          setDatasets(res.datasets);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const summary = useMemo(() => evaluateZfsEscrowReadiness(datasets), [datasets]);
  const scriptText = useMemo(() => generateZfsTpmClevisScript(datasets), [datasets]);

  if (!open) return null;

  const handleSaveSlot = async () => {
    const pcrs = pcrText
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 15);
    if (!isSafeZfsDatasetPath(newDataset) || pcrs.length === 0) {
      onNotify?.('Bitte gültigen ZFS-Dataset-Namen und TPM2-PCRs (0–15) angeben.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveZfsTpmKeyEscrowAction(adminToken, {
          action: 'save_keyslot',
          dataset: newDataset,
          unlockMode,
          pcrBank: pcrs,
        });
        if (Array.isArray(res.datasets)) {
          setDatasets(res.datasets as ZfsEncryptedDatasetSlot[]);
        }
        onNotify?.(String(res.message || 'Keyslot gespeichert.'), 'success');
      } else {
        const entry: ZfsEncryptedDatasetSlot = {
          dataset: newDataset.trim(),
          cipher: 'aes-256-gcm',
          unlockMode,
          pcrBank: pcrs,
          keyLoaded: true,
          escrowVerified: true,
          lastRotatedIso: new Date().toISOString(),
        };
        setDatasets((prev) => [entry, ...prev.filter((d) => d.dataset !== entry.dataset)]);
        onNotify?.(`TPM2-/Key-Escrow-Slot für „${entry.dataset}“ im Demo-Modus gesichert.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRotateEscrow = async (dataset: string) => {
    const phrase = recoveryPhrase.trim() || 'Arctis-Tundra-Key-Escrow-2026!';
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveZfsTpmKeyEscrowAction(adminToken, {
          action: 'rotate_escrow_key',
          dataset,
          recoveryPhrase: phrase,
        });
        if (Array.isArray(res.datasets)) {
          setDatasets(res.datasets as ZfsEncryptedDatasetSlot[]);
        }
        onNotify?.(String(res.message || 'Escrow-Schlüssel rotiert.'), 'success');
      } else {
        setDatasets((prev) =>
          prev.map((d) =>
            d.dataset === dataset ? { ...d, escrowVerified: true, lastRotatedIso: new Date().toISOString() } : d
          )
        );
        onNotify?.(`Key-Escrow für „${dataset}“ verifiziert & rotiert.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Rotation fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordEvidence = () => {
    const report = buildZfsTpmEscrowEvidenceReport(nasState.hostname, datasets);
    appendEvidenceRecord({
      kind: 'zfs-tpm-keyescrow',
      title: `ZFS-TPM2 & Key-Escrow (${summary.scorePct}%)`,
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${summary.verifiedCount}/${summary.total} Datasets mit verifiziertem Key-Escrow`,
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
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-950 dark:text-white truncate">
                ZFS-Verschlüsselung, TPM2-Autounlock &amp; Key-Escrow-Studio
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                AES-256-GCM · TPM2-PCR-Bindung · Tang/Clevis &amp; Wiederherstellungs-Escrow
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Escrow-Bereitschaft</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {summary.scorePct}%
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Verifizierte Keyslots</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {summary.verifiedCount} / {summary.total}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Auto-Unlock aktiv</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {summary.autoUnlockCount} Datasets
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {datasets.map((ds) => (
              <div
                key={ds.dataset}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white">
                    <Lock className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                    <span className="font-mono truncate">{ds.dataset}</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
                    {ds.cipher} · {ds.unlockMode} · PCR [{ds.pcrBank.join(', ')}] · Escrow:{' '}
                    {ds.escrowVerified ? 'Verifiziert' : 'Rotation empfohlen'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRotateEscrow(ds.dataset)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Key-Escrow rotieren
                </button>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] space-y-3">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Neuen TPM2-/Clevis-Keyslot anlegen
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newDataset}
                onChange={(e) => setNewDataset(e.target.value)}
                placeholder="tank/vault-data"
                className="px-3 py-2 rounded-lg text-xs font-mono border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <select
                value={unlockMode}
                onChange={(e) => setUnlockMode(e.target.value as ZfsUnlockMode)}
                className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              >
                <option value="tpm2+passphrase">TPM2 + Passphrase</option>
                <option value="tang-clevis">Tang / Clevis (Netzwerk)</option>
                <option value="yubikey-fido2">YubiKey FIDO2</option>
                <option value="passphrase-only">Nur Passphrase</option>
              </select>
              <input
                type="text"
                value={pcrText}
                onChange={(e) => setPcrText(e.target.value)}
                placeholder="PCRs: 0,2,7"
                className="px-3 py-2 rounded-lg text-xs font-mono border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={recoveryPhrase}
                onChange={(e) => setRecoveryPhrase(e.target.value)}
                placeholder="Optionale Escrow-Passphrase (mind. 16 Zeichen)"
                className="flex-1 min-w-[220px] px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveSlot()}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-950 dark:bg-white text-white dark:text-black hover:opacity-90"
              >
                Keyslot sichern
              </button>
            </div>
          </div>

          {viewMode === 'expert' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Generiertes systemd-creds / Clevis-Autounlock-Skript
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto border border-white/[0.1]">
                {scriptText}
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
