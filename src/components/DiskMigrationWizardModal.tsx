import React, { useEffect, useMemo, useState } from 'react';
import { HardDrive, ArrowRightLeft, ShieldCheck, Play, X, AlertTriangle } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_DISK_REPLACE_PLAN,
  DEFAULT_NAS_MIGRATION_JOBS,
  DiskReplacePlan,
  MigrationProtocol,
  MigrationSourceVendor,
  NasMigrationJob,
  buildDiskMigrationEvidenceReport,
  estimateResilverHours,
  generateDiskReplaceAndMigrationScript,
  isAllowedMigrationTarget,
  isProtectedBootDevice,
  isValidBlockDevicePath,
} from '../utils/diskMigrationWizardEngine';
import {
  fetchLiveDiskMigrationStatus,
  runLiveDiskMigrationAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface DiskMigrationWizardModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const DiskMigrationWizardModal: React.FC<DiskMigrationWizardModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [plan, setPlan] = useState<DiskReplacePlan>(DEFAULT_DISK_REPLACE_PLAN);
  const [migrations, setMigrations] = useState<NasMigrationJob[]>(DEFAULT_NAS_MIGRATION_JOBS);
  const [sourceVendor, setSourceVendor] = useState<MigrationSourceVendor>('synology');
  const [sourceHost, setSourceHost] = useState('192.168.178.40');
  const [targetPath, setTargetPath] = useState('/tank/import-synology');
  const [protocol, setProtocol] = useState<MigrationProtocol>('rsync-ssh');
  const [estimatedGb, setEstimatedGb] = useState(4200);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveDiskMigrationStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (res.activePlan) setPlan(res.activePlan);
        if (Array.isArray(res.migrations)) setMigrations(res.migrations);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const scriptText = useMemo(
    () => generateDiskReplaceAndMigrationScript(plan, migrations[0] || null),
    [plan, migrations]
  );
  const bootDiskWarning =
    isProtectedBootDevice(plan.oldDevice) || isProtectedBootDevice(plan.newDevice);

  if (!open) return null;

  const handlePlanReplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidBlockDevicePath(plan.oldDevice) || !isValidBlockDevicePath(plan.newDevice)) {
      setFeedback('Ungültiger Block-Gerätepfad: Bitte gültigen /dev/sdX-, /dev/nvme*- oder /dev/disk/by-id/*-Pfad angeben.');
      return;
    }
    if (bootDiskWarning) {
      setFeedback('System-Boot-Laufwerke (/dev/nvme0n1p1, /dev/sda1, /dev/vda) sind gegen direkten Pool-Austausch geschützt.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    const updatedPlan: DiskReplacePlan = {
      ...plan,
      estimatedResilverHours: estimateResilverHours(Math.max(1, estimatedGb / 1000)),
      status: 'Geplant & vorgeprüft',
    };
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveDiskMigrationAction(adminToken, {
          action: 'plan_disk_replace',
          poolName: updatedPlan.poolName,
          oldDevice: updatedPlan.oldDevice,
          newDevice: updatedPlan.newDevice,
          badblocksPrecheck: updatedPlan.badblocksPrecheck,
        });
        const msg = String(res.message || `Festplattentausch für Pool ${updatedPlan.poolName} geplant.`);
        setPlan(updatedPlan);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        setPlan(updatedPlan);
        const msg = `Festplattentausch (${updatedPlan.oldDevice} → ${updatedPlan.newDevice}) lokal geplant.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Austauschplan fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartMigration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAllowedMigrationTarget(targetPath)) {
      setFeedback('Ungültiger Zielpfad: Nur /tank/*, /mnt/*, /srv/* oder /data/* ohne Pfadtraversal zulässig.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    const job: NasMigrationJob = {
      id: `mig-${Date.now()}`,
      sourceVendor,
      sourceHost: sourceHost.trim() || '192.168.178.40',
      targetPath: targetPath.trim(),
      protocol,
      estimatedGb: Math.max(1, Number(estimatedGb) || 500),
      status: 'Warteschlange (Prüfsummen-Sync)',
    };
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveDiskMigrationAction(adminToken, {
          action: 'start_nas_migration',
          sourceVendor: job.sourceVendor,
          sourceHost: job.sourceHost,
          targetPath: job.targetPath,
          protocol: job.protocol,
          estimatedGb: job.estimatedGb,
        });
        const msg = String(res.message || `Migration von ${job.sourceVendor.toUpperCase()} nach ${job.targetPath} gestartet.`);
        setMigrations((prev) => [job, ...prev]);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        setMigrations((prev) => [job, ...prev]);
        const msg = `NAS-Migration (${job.sourceVendor.toUpperCase()} → ${job.targetPath}) lokal geplant.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'NAS-Migration konnte nicht gestartet werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildDiskMigrationEvidenceReport(nasState.hostname, plan, migrations);
    appendEvidenceRecord({
      kind: 'disk-migration-wizard',
      title: `Festplattentausch- & Migrations-Plan (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `Pool ${plan.poolName} · Resilver ~${plan.estimatedResilverHours} h · ${migrations.length} Migrationsjob(s)`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveDiskMigrationAction(adminToken, { action: 'migration_report' }).catch(() => {});
    }
    const msg = `Festplattentausch- & Migrationsbericht mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Geführter Festplattentausch- und NAS-Migrations-Assistent"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Geführter Festplattentausch- &amp; NAS-Migrations-Assistent
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · ZFS-Replace-Assistent &amp; Synology/QNAP/TrueNAS-Import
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
          {bootDiskWarning && (
            <div className="px-4 py-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Schutz aktiv: Boot-Systemlaufwerke können nicht als Daten-Austauschziel gewählt werden.</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Disk Replace Planner */}
            <form onSubmit={handlePlanReplace} className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <HardDrive className="w-4 h-4 text-sky-500" />
                  Laufwerk sicher tauschen (zpool replace)
                </div>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                  ~{plan.estimatedResilverHours} h Resilver
                </span>
              </div>

              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">Ziel-Pool</span>
                <input
                  type="text"
                  value={plan.poolName}
                  onChange={(e) => setPlan((p) => ({ ...p, poolName: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">Ausfallendes / altes Laufwerk</span>
                <input
                  type="text"
                  value={plan.oldDevice}
                  onChange={(e) => setPlan((p) => ({ ...p, oldDevice: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">Neues Ersatzlaufwerk</span>
                <input
                  type="text"
                  value={plan.newDevice}
                  onChange={(e) => setPlan((p) => ({ ...p, newDevice: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                />
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={plan.badblocksPrecheck}
                  onChange={(e) => setPlan((p) => ({ ...p, badblocksPrecheck: e.target.checked }))}
                />
                <span>SMART-Kurztest &amp; Sektor-Vorprüfung vor Resilver ausführen</span>
              </label>

              <button
                type="submit"
                disabled={busy || bootDiskWarning}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                Austauschplan prüfen &amp; speichern
              </button>
            </form>

            {/* NAS Migration Importer */}
            <form onSubmit={handleStartMigration} className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3 text-xs">
              <div className="flex items-center gap-2 text-sm font-medium">
                <ArrowRightLeft className="w-4 h-4 text-sky-500" />
                Fremd-NAS-Migration (Synology, QNAP, TrueNAS)
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Quell-System</span>
                  <select
                    value={sourceVendor}
                    onChange={(e) => setSourceVendor(e.target.value as MigrationSourceVendor)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="synology">Synology DSM</option>
                    <option value="qnap">QNAP QTS / QuTS</option>
                    <option value="truenas">TrueNAS CORE / SCALE</option>
                    <option value="linux">Linux / OpenMediaVault</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Übertragungsprotokoll</span>
                  <select
                    value={protocol}
                    onChange={(e) => setProtocol(e.target.value as MigrationProtocol)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="rsync-ssh">Rsync über SSH (ACLs &amp; Prüfsummen)</option>
                    <option value="zfs-send">ZFS Send / Receive Stream</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Quell-Host / IP</span>
                  <input
                    type="text"
                    value={sourceHost}
                    onChange={(e) => setSourceHost(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Datenmenge (GB)</span>
                  <input
                    type="number"
                    min={1}
                    max={500000}
                    value={estimatedGb}
                    onChange={(e) => setEstimatedGb(Number(e.target.value) || 500)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">ArctisOS Zielpfad</span>
                <input
                  type="text"
                  value={targetPath}
                  onChange={(e) => setTargetPath(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-white/[0.16] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
              >
                Migrationsjob anlegen
              </button>
            </form>
          </div>

          {/* Generated Runbook & Active Jobs */}
          <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
            <div className="text-sm font-medium">Generierter Ablaufplan (Austausch &amp; Migration)</div>
            <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
              {scriptText}
            </pre>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {migrations.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10] text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      {m.sourceVendor.toUpperCase()} ({m.sourceHost}) → {m.targetPath}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {m.protocol} · {m.estimatedGb} GB
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-sky-600 dark:text-sky-400 shrink-0">
                    {m.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
