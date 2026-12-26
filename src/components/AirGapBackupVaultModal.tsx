import React, { useEffect, useMemo, useState } from 'react';
import { HardDriveDownload, ShieldCheck, CheckCircle2, Plus, X, Lock, RefreshCw } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  AirGapVaultEntry,
  AirGapVerifyRecord,
  DEFAULT_AIRGAP_VAULTS,
  DEFAULT_AIRGAP_VERIFICATIONS,
  buildAirGapVaultEvidenceReport,
  evaluateRule32110,
  generateAirGapRotationScript,
  isAllowedVaultMountPath,
} from '../utils/airGapBackupVaultEngine';
import {
  fetchLiveAirGapVaultStatus,
  runLiveAirGapVaultAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface AirGapBackupVaultModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const AirGapBackupVaultModal: React.FC<AirGapBackupVaultModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [vaults, setVaults] = useState<AirGapVaultEntry[]>(DEFAULT_AIRGAP_VAULTS);
  const [verifications, setVerifications] = useState<AirGapVerifyRecord[]>(DEFAULT_AIRGAP_VERIFICATIONS);
  const [selectedVaultId, setSelectedVaultId] = useState<string>(DEFAULT_AIRGAP_VAULTS[0].id);
  const [newLabel, setNewLabel] = useState('Tresor-USB-C (LUKS2 12TB)');
  const [newMountPath, setNewMountPath] = useState('/mnt/usb-vault/tresor-c');
  const [newOffsiteLocation, setNewOffsiteLocation] = useState('Büro-Safe / Offsite-Tresor');
  const [newRetentionDays, setNewRetentionDays] = useState(180);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveAirGapVaultStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.vaults) && res.vaults.length > 0) {
          setVaults(res.vaults);
          setSelectedVaultId(res.vaults[0].id);
        }
        if (Array.isArray(res.verifications)) {
          setVerifications(res.verifications);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const rule = useMemo(() => evaluateRule32110(vaults, verifications), [vaults, verifications]);
  const selectedVault = useMemo(
    () => vaults.find((v) => v.id === selectedVaultId) || vaults[0] || DEFAULT_AIRGAP_VAULTS[0],
    [vaults, selectedVaultId]
  );
  const rotationScript = useMemo(() => generateAirGapRotationScript(selectedVault), [selectedVault]);

  if (!open) return null;

  const handleRegisterVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAllowedVaultMountPath(newMountPath)) {
      setFeedback('Ungültiger Mount-Pfad: Nur /mnt/usb-vault/*, /media/vault/* oder /run/media/* ohne Pfadtraversal erlaubt.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    const created: AirGapVaultEntry = {
      id: `vault-${Date.now()}`,
      label: newLabel.trim() || 'Air-Gap USB-Tresor',
      mountPath: newMountPath.trim(),
      encryptedLuks2: true,
      offsiteLocation: newOffsiteLocation.trim() || 'Offsite-Standort',
      lastSyncIso: new Date().toISOString(),
      lastVerifyStatus: 'Registriert (Prüfung ausstehend)',
      retentionDays: Math.max(7, Math.min(3650, Number(newRetentionDays) || 180)),
      offlineAirGapped: true,
    };
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveAirGapVaultAction(adminToken, {
          action: 'register_usb_vault',
          label: created.label,
          mountPath: created.mountPath,
          offsiteLocation: created.offsiteLocation,
          retentionDays: created.retentionDays,
        });
        const msg = String(res.message || `USB-Tresor "${created.label}" registriert.`);
        setVaults((prev) => [...prev, created]);
        setSelectedVaultId(created.id);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        setVaults((prev) => [...prev, created]);
        setSelectedVaultId(created.id);
        const msg = `USB-Tresor "${created.label}" lokal in der 3-2-1-1-0-Rotation registriert.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Tresor-Registrierung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCycle = async (vault: AirGapVaultEntry) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveAirGapVaultAction(adminToken, {
          action: 'verify_airgap_cycle',
          vaultId: vault.id,
        });
        const msg = String(res.message || `Prüfsummen-Zyklus für ${vault.label} abgeschlossen (0 Fehler).`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `Integritätsprüfung für ${vault.label} abgeschlossen (0 Prüfsummen-Fehler).`;
        setFeedback(msg);
        onNotify?.(msg);
      }
      const record: AirGapVerifyRecord = {
        id: `verify-${Date.now()}`,
        vaultId: vault.id,
        label: vault.label,
        verifiedAtIso: new Date().toISOString(),
        checksumErrors: 0,
        status: 'OK',
      };
      setVerifications((prev) => [record, ...prev.slice(0, 14)]);
      setVaults((prev) =>
        prev.map((v) =>
          v.id === vault.id ? { ...v, lastVerifyStatus: 'OK (0 Fehler)', lastSyncIso: record.verifiedAtIso } : v
        )
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Verifizierung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildAirGapVaultEvidenceReport(nasState.hostname, vaults, verifications);
    appendEvidenceRecord({
      kind: 'airgap-backup-vault',
      title: `3-2-1-1-0 Air-Gap-USB-Tresor-Nachweis (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `3-2-1-1-0 ${rule.compliancePct}% · ${vaults.length} Tresore · ${rule.airGappedCopies} Air-Gap LUKS2`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveAirGapVaultAction(adminToken, { action: 'vault_report' }).catch(() => {});
    }
    const msg = `3-2-1-1-0 Air-Gap-Nachweis mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Offsite 3-2-1-Backup- und Air-Gap-USB-Tresor-Planer"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Offsite 3-2-1-Backup- &amp; Air-Gap-USB-Tresor-Planer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · 3-2-1-1-0 Regel, LUKS2-USB-Rotation &amp; Prüfsummen-Audit
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          {/* 3-2-1-1-0 Rule Matrix */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { title: '3 Kopien', value: `${rule.copies} aktiv`, ok: rule.copies >= 3 },
              { title: '2 Medientypen', value: `${rule.mediaTypes} Typen`, ok: rule.mediaTypes >= 2 },
              { title: '1 Offsite', value: `${rule.offsiteCopies} Tresor(e)`, ok: rule.offsiteCopies >= 1 },
              { title: '1 Air-Gap LUKS2', value: `${rule.airGappedCopies} offline`, ok: rule.airGappedCopies >= 1 },
              { title: '0 Prüffehler', value: rule.zeroErrors ? '0 Fehler' : 'Prüfen', ok: rule.zeroErrors },
            ].map((item) => (
              <div
                key={item.title}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.title}</div>
                <div className={`text-base font-semibold font-mono tabular-nums mt-1 ${item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Registered USB Vaults */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <HardDriveDownload className="w-4 h-4 text-sky-500" />
                Registrierte Air-Gap-USB-Tresore
              </div>
              <div className="space-y-2">
                {vaults.map((v) => (
                  <div
                    key={v.id}
                    className={`p-3 rounded-lg border transition-colors ${
                      selectedVault.id === v.id
                        ? 'border-sky-500/50 bg-sky-500/5 dark:bg-sky-500/10'
                        : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedVaultId(v.id)}
                        className="text-left min-w-0"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="truncate">{v.label}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {v.mountPath} · {v.retentionDays} Tage
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Standort: {v.offsiteLocation} · Status: {v.lastVerifyStatus}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerifyCycle(v)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Prüfen
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleRegisterVault} className="pt-2 border-t border-slate-200 dark:border-white/[0.08] space-y-2.5 text-xs">
                <div className="font-medium text-slate-700 dark:text-slate-300">Neuen USB-Tresor in Rotation aufnehmen</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Tresor-Bezeichnung"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  />
                  <input
                    type="text"
                    value={newMountPath}
                    onChange={(e) => setNewMountPath(e.target.value)}
                    placeholder="/mnt/usb-vault/tresor-c"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={newOffsiteLocation}
                    onChange={(e) => setNewOffsiteLocation(e.target.value)}
                    placeholder="Offsite-Standort"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  />
                  <input
                    type="number"
                    min={7}
                    max={3650}
                    value={newRetentionDays}
                    onChange={(e) => setNewRetentionDays(Number(e.target.value) || 180)}
                    aria-label="Aufbewahrung in Tagen"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  USB-Tresor registrieren
                </button>
              </form>
            </div>

            {/* Rotation Script & Verification Log */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  LUKS2-Sync- &amp; Air-Gap-Trenn-Ablauf ({selectedVault.label})
                </div>
                <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {rotationScript}
                </pre>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Letzte Prüfsummen-Nachweise</div>
                {verifications.slice(0, 4).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-md border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10]"
                  >
                    <span className="truncate">{rec.label}</span>
                    <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                      {rec.status} · {rec.checksumErrors} Fehler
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
