import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileCheck2,
  HardDrive,
  Lock,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Usb,
  Wand2,
} from 'lucide-react';
import {
  fetchLiveUsbColdVaultStatus,
  runLiveUsbColdVaultAction,
  type UsbColdVaultReceiptSummary,
  type UsbColdVaultStatusResponse,
} from '../../utils/liveHostClient';

interface UsbColdVaultPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_USB_VAULT: UsbColdVaultStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  usbDevices: [
    {
      name: 'sdd1',
      path: '/dev/sdd1',
      parentPath: '/dev/sdd',
      label: 'ARCTIS_TRESOR_8TB',
      uuid: '8B4E-92F1-4A10-C8D2',
      size: '7.3T',
      fstype: 'ext4',
      mountpoint: '/mnt/arctis-cold-vault/8B4E-92F1-4A10-C8D2',
      model: 'WD Elements 2621',
    },
  ],
  jobs: [
    {
      id: 'usbvault-1',
      label: 'Familienfotos & Dokumente (Monats-Tresor)',
      sourcePath: '/mnt/tank/fotos',
      targetUuid: '8B4E-92F1-4A10-C8D2',
      verifyChecksum: true,
      autoUnmount: true,
      luksEncrypted: true,
      autoTriggerOnPlug: true,
      retentionLabel: '3-2-1 Air-Gap Tresor',
      createdAt: new Date(Date.now() - 86400000 * 14).toISOString(),
      lastRunAt: new Date(Date.now() - 86400000 * 3).toISOString(),
      lastStatus: 'Erfolgreich · Sicher ausgeworfen',
    },
  ],
  history: [
    {
      id: 'usbrun-1',
      jobLabel: 'Familienfotos & Dokumente (Monats-Tresor)',
      sourcePath: '/mnt/tank/fotos',
      deviceLabel: 'ARCTIS_TRESOR_8TB',
      verifiedSample: 'SHA-256 OK (2026_Urlaub_Index.db)',
      unmounted: true,
      completedAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    },
  ],
};

function buildReceiptText(receipt: UsbColdVaultReceiptSummary): string {
  const lines = [
    '============================================================',
    '  ARCTIS-OS NAS — AIR-GAP USB COLD-BACKUP SHA-256 BELEG',
    '============================================================',
    `Beleg-ID        : ${receipt.receiptId}`,
    `Erstellt am     : ${new Date(receipt.generatedAt).toLocaleString('de-DE')}`,
    `NAS-Host        : ${receipt.hostname}`,
    `USB-Laufwerke   : ${receipt.deviceCount}`,
    `Tresor-Jobs     : ${receipt.jobCount}`,
    `Verifiziert OK  : ${receipt.verifiedRunsCount}`,
    `SHA-256 Digest  : ${receipt.latestReceiptHash}`,
    '------------------------------------------------------------',
    'Letzte verifizierte Läufe:',
    ...(receipt.runs.length === 0
      ? ['  (noch keine Läufe protokolliert)']
      : receipt.runs.map(
          (r) =>
            `  - ${new Date(r.completedAt).toLocaleString('de-DE')} | ${r.jobLabel} -> ${r.deviceLabel} | ${r.verifiedSample} | Auswurf: ${r.unmounted ? 'JA' : 'NEIN'}`
        )),
    '============================================================',
  ];
  return lines.join('\n');
}

export const UsbColdVaultPanel: React.FC<UsbColdVaultPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<UsbColdVaultStatusResponse>(isLive, PREVIEW_USB_VAULT);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<UsbColdVaultReceiptSummary | null>(null);

  const [label, setLabel] = useState('');
  const [sourcePath, setSourcePath] = useState('/mnt/tank/fotos');
  const [targetUuid, setTargetUuid] = useState(isLive ? '' : PREVIEW_USB_VAULT.usbDevices[0]?.uuid || '');
  const [verifyChecksum, setVerifyChecksum] = useState(true);
  const [autoUnmount, setAutoUnmount] = useState(true);
  const [luksEncrypted, setLuksEncrypted] = useState(true);
  const [autoTriggerOnPlug, setAutoTriggerOnPlug] = useState(false);
  const [retentionLabel, setRetentionLabel] = useState('3-2-1 Air-Gap Tresor');

  const [expertChecks, setExpertChecks] = useState<Record<string, boolean>>({
    luksHeader: true,
    sha256Proof: true,
    offsiteRotation: false,
    safeSpindown: true,
  });

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData(PREVIEW_USB_VAULT);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveUsbColdVaultStatus(adminToken);
      setData(res);
      if (res.usbDevices[0]?.uuid) {
        setTargetUuid((prev) => prev || res.usbDevices[0].uuid);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'USB-Backup-Tresor konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !sourcePath.trim() || !targetUuid.trim()) {
      onNotify('Bitte Job-Name, Quellpfad und Ziel-USB-UUID ausfüllen.');
      return;
    }
    if (!isLive) {
      const newJob = {
        id: `usbvault-${Date.now()}`,
        label: label.trim(),
        sourcePath: sourcePath.trim(),
        targetUuid: targetUuid.trim(),
        verifyChecksum,
        autoUnmount,
        luksEncrypted,
        autoTriggerOnPlug,
        retentionLabel: retentionLabel.trim() || '3-2-1 Air-Gap Tresor',
        createdAt: new Date().toISOString(),
        lastRunAt: null,
        lastStatus: 'Bereit',
      };
      setData((prev) => (prev ? { ...prev, jobs: [newJob, ...prev.jobs] } : prev));
      setLabel('');
      onNotify(`Vorschau: Air-Gap USB-Backup-Job „${newJob.label}“ gespeichert.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId('save_job');
    try {
      const res = await runLiveUsbColdVaultAction(adminToken, {
        action: 'save_job',
        label: label.trim(),
        sourcePath: sourcePath.trim(),
        targetUuid: targetUuid.trim(),
        verifyChecksum,
        autoUnmount,
        luksEncrypted,
        autoTriggerOnPlug,
        retentionLabel: retentionLabel.trim() || '3-2-1 Air-Gap Tresor',
      });
      setData(res.status);
      setLabel('');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Job konnte nicht gespeichert werden.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunColdBackup = async (jobId: string) => {
    if (!isLive) {
      const now = new Date().toISOString();
      setData((prev) => {
        if (!prev) return prev;
        const job = prev.jobs.find((j) => j.id === jobId);
        if (!job) return prev;
        return {
          ...prev,
          jobs: prev.jobs.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  lastRunAt: now,
                  lastStatus: j.autoUnmount ? 'Erfolgreich · Sicher ausgeworfen' : 'Erfolgreich',
                }
              : j
          ),
          history: [
            {
              id: `usbrun-${Date.now()}`,
              jobLabel: job.label,
              sourcePath: job.sourcePath,
              deviceLabel: prev.usbDevices[0]?.label || 'USB-Tresor',
              verifiedSample: job.verifyChecksum ? 'SHA-256 OK (Stichprobe verifiziert)' : 'Übersprungen',
              unmounted: job.autoUnmount,
              completedAt: now,
            },
            ...prev.history,
          ],
        };
      });
      onNotify('Vorschau: Inkrementelles rsync-Backup + SHA-256-Stichprobe + sicheres Auswerfen abgeschlossen.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(`run-${jobId}`);
    try {
      const res = await runLiveUsbColdVaultAction(adminToken, { action: 'run_cold_backup', jobId });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'USB-Backup fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteJob = async (id: string) => {
    if (!isLive) {
      setData((prev) => (prev ? { ...prev, jobs: prev.jobs.filter((j) => j.id !== id) } : prev));
      onNotify('Vorschau: USB-Backup-Job entfernt.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(`del-${id}`);
    try {
      const res = await runLiveUsbColdVaultAction(adminToken, { action: 'delete_job', id });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Job konnte nicht entfernt werden.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSafeEject = async (devicePath: string) => {
    if (!isLive) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              usbDevices: prev.usbDevices.map((d) =>
                d.path === devicePath ? { ...d, mountpoint: null } : d
              ),
            }
          : prev
      );
      onNotify(`Vorschau: USB-Datenträger ${devicePath} sauber ausgehängt & stromlos geschaltet.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(`eject-${devicePath}`);
    try {
      const res = await runLiveUsbColdVaultAction(adminToken, { action: 'safe_eject', devicePath });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sicheres Auswerfen fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateReceipt = async () => {
    if (!data) return;
    if (!isLive) {
      const previewReceipt: UsbColdVaultReceiptSummary = {
        receiptId: 'ARCTIS-USB-9F3A7C1D42',
        generatedAt: new Date().toISOString(),
        hostname: 'arctis-nas-01',
        deviceCount: data.usbDevices.length,
        jobCount: data.jobs.length,
        verifiedRunsCount: data.history.filter((h) => h.verifiedSample.includes('OK')).length,
        latestReceiptHash: '9f3a7c1d42b8e6059a4c2d178f90be21c7e4410d6a3e19f2b8170a5c44e92d01',
        runs: data.history.slice(0, 10),
      };
      setReceipt(previewReceipt);
      onNotify(`SHA-256 Cold-Backup-Beleg ${previewReceipt.receiptId} erstellt (Vorschau).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId('receipt');
    try {
      const res = await runLiveUsbColdVaultAction(adminToken, { action: 'receipt_summary' });
      setData(res.status);
      if (res.receiptSummary) setReceipt(res.receiptSummary);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SHA-256-Beleg konnte nicht erstellt werden.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadReceipt = () => {
    if (!receipt) return;
    const text = buildReceiptText(receipt);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${receipt.receiptId.toLowerCase()}-beleg.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`SHA-256-Beleg ${receipt.receiptId} heruntergeladen.`);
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

  const primaryDev = data.usbDevices[0];
  const primaryJob = data.jobs[0];
  const expertCommands = [
    {
      title: '1. Externe USB-Datenträger & UUIDs prüfen',
      cmd: 'lsblk -f -o NAME,LABEL,UUID,FSTYPE,SIZE,MOUNTPOINT,TRAN',
    },
    {
      title: '2. Optional: LUKS-Tresor-Partition entsperren & einhängen',
      cmd: `sudo cryptsetup luksOpen /dev/disk/by-uuid/${primaryJob?.targetUuid || '<USB-UUID>'} arctis_cold_vault && sudo mount /dev/mapper/arctis_cold_vault /mnt/arctis-cold-vault`,
    },
    {
      title: '3. Inkrementeller Air-Gap-Sync mit Prüfsummen-Verifikation',
      cmd: `sudo rsync -aHAX --delete --checksum --info=progress2 ${primaryJob?.sourcePath || '/mnt/tank/fotos'}/ /mnt/arctis-cold-vault/arctis-cold-backup/`,
    },
    {
      title: '4. SHA-256 Prüf-Manifest erstellen & vergleichen',
      cmd: `find /mnt/arctis-cold-vault/arctis-cold-backup -maxdepth 2 -type f -exec sha256sum {} + > /tmp/arctis-usb-sha256-beleg.txt`,
    },
    {
      title: '5. Cache leeren, aushängen & USB-Platte stromlos schalten (Air-Gap)',
      cmd: `sudo sync && sudo umount ${primaryDev?.mountpoint || '/mnt/arctis-cold-vault'} && sudo udisksctl power-off -b ${primaryDev?.parentPath || '/dev/sdd'}`,
    },
  ];

  const verifiedCount = data.history.filter((h) => h.verifiedSample.includes('OK')).length;

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      {/* Header + Dual-View Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Air-Gap USB Cold-Backup-Tresor (Auto-Sync, SHA-256-Beleg &amp; Auswurf)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ransomware-resistente Offline-Sicherung auf externe USB-Festplatten per UUID-Bindung, LUKS-Schutz, SHA-256-Nachweis und automatischem Unmount/Spindown.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Ansicht 1: Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Ansicht 2: Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181818]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            USB scannen
          </button>
        </div>
      </div>

      {/* Compact Metric Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
        <span>
          {data.usbDevices.length} USB-Laufwerk(e) · {data.jobs.length} Tresor-Job(s) · {verifiedCount} SHA-256 verifiziert
        </span>
        <button
          type="button"
          disabled={busyId !== null}
          onClick={() => void handleCreateReceipt()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 font-sans text-xs font-medium rounded-lg border border-emerald-500/35 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50"
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          {busyId === 'receipt' ? 'Erstelle Beleg…' : 'SHA-256-Backup-Beleg erstellen'}
        </button>
      </div>

      {receipt && (
        <div className="border border-emerald-500/35 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-lg p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4" />
              SHA-256 Cold-Backup-Beleg {receipt.receiptId}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(buildReceiptText(receipt));
                  onNotify(`SHA-256-Beleg ${receipt.receiptId} in Zwischenablage kopiert.`);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-400/50 bg-white dark:bg-[#0A0A0A] text-emerald-700 dark:text-emerald-300"
              >
                <ClipboardCopy className="w-3 h-3" />
                Kopieren
              </button>
              <button
                type="button"
                onClick={handleDownloadReceipt}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-medium"
              >
                <Download className="w-3 h-3" />
                Beleg (.txt)
              </button>
            </div>
          </div>
          <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
            SHA-256 Digest: {receipt.latestReceiptHash}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Host: {receipt.hostname} · Verifizierte Läufe: {receipt.verifiedRunsCount} · Erstellt:{' '}
            {new Date(receipt.generatedAt).toLocaleString('de-DE')}
          </div>
        </div>
      )}

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* 3-Schritt Air-Gap Ablauf */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-3.5 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0067C0] dark:text-[#4CC2FF]">
                Schritt 1 · Anstecken &amp; Prüfen
              </div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                USB-Platte per eindeutiger UUID erkennen
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Verhindert Verwechslungen mit anderen Laufwerken — auch nach Neustarts.
              </p>
            </div>
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-3.5 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Schritt 2 · Auto-Sync &amp; SHA-256
              </div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Inkrementeller rsync + Prüfsummen-Beleg
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Überträgt nur geänderte Dateien und verifiziert die Kopie per SHA-256.
              </p>
            </div>
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-3.5 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Schritt 3 · Sicher auswerfen
              </div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Cache leeren, Unmount &amp; Spindown
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Trennt das Laufwerk elektrisch — danach physisch abziehen und offline lagern.
              </p>
            </div>
          </div>

          {/* Erkannte USB-Laufwerke */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Usb className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Angeschlossene externe USB-Datenträger (lsblk)
            </h4>
            {data.usbDevices.length === 0 ? (
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 text-xs text-slate-500 dark:text-slate-400">
                Aktuell ist keine externe USB-Festplatte angeschlossen. Verbinde eine USB-Platte und klicke auf „USB scannen“.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.usbDevices.map((dev) => (
                  <div
                    key={`${dev.path}-${dev.uuid}`}
                    className="border border-slate-200 dark:border-white/[0.09] rounded-lg p-3.5 flex items-start justify-between gap-3 bg-slate-50/50 dark:bg-[#0D0D0D]"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <HardDrive className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {dev.label}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {dev.size} · {dev.fstype}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {dev.path} · UUID: {dev.uuid || 'keine UUID'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {dev.mountpoint ? `Eingehängt: ${dev.mountpoint}` : 'Nicht eingehängt (Offline / sicher abziehbar)'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void handleSafeEject(dev.path)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 shrink-0"
                    >
                      <Power className="w-3.5 h-3.5" />
                      Sicher auswerfen
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Neuen Tresor-Job anlegen */}
          <form
            onSubmit={(e) => void handleSaveJob(e)}
            className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3 bg-slate-50/40 dark:bg-[#0C0C0C]"
          >
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Neuen Air-Gap USB-Backup-Job erstellen
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Job-Name (z. B. Tresor-Backup Dokumente)"
                className="md:col-span-3 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={sourcePath}
                onChange={(e) => setSourcePath(e.target.value)}
                placeholder="Quellpfad (z. B. /mnt/tank/fotos)"
                className="md:col-span-3 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={targetUuid}
                onChange={(e) => setTargetUuid(e.target.value)}
                placeholder="USB-Partitions-UUID"
                className="md:col-span-3 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={retentionLabel}
                onChange={(e) => setRetentionLabel(e.target.value)}
                placeholder="Tresor-Label (z. B. Offsite Bank)"
                className="md:col-span-3 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifyChecksum}
                    onChange={(e) => setVerifyChecksum(e.target.checked)}
                  />
                  SHA-256-Beleg nach Kopie
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoUnmount}
                    onChange={(e) => setAutoUnmount(e.target.checked)}
                  />
                  Auto-Auswurf (Air-Gap)
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={luksEncrypted}
                    onChange={(e) => setLuksEncrypted(e.target.checked)}
                  />
                  <Lock className="w-3 h-3 text-slate-400" />
                  LUKS-verschlüsselt
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoTriggerOnPlug}
                    onChange={(e) => setAutoTriggerOnPlug(e.target.checked)}
                  />
                  Auto-Sync beim Anstecken
                </label>
              </div>
              <button
                type="submit"
                disabled={busyId !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Job speichern
              </button>
            </div>
          </form>

          {/* Gespeicherte Jobs + Historie */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Konfigurierte Cold-Backup-Jobs ({data.jobs.length})
              </h4>
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.jobs.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 dark:text-slate-400">Noch keine USB-Tresor-Jobs angelegt.</div>
                ) : (
                  data.jobs.map((job) => (
                    <div key={job.id} className="p-3.5 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {job.label}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {job.sourcePath} → UUID {job.targetUuid}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {job.lastStatus}
                          {job.verifyChecksum ? ' · SHA-256' : ''}
                          {job.autoUnmount ? ' · Auto-Auswurf' : ''}
                          {job.luksEncrypted ? ' · LUKS' : ''}
                          {job.autoTriggerOnPlug ? ' · Auto-Plug' : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleRunColdBackup(job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" />
                          {busyId === `run-${job.id}` ? 'Läuft…' : 'Starten'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleDeleteJob(job.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                          title="Job löschen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Letzte verifizierte Cold-Backup-Läufe ({data.history.length})
              </h4>
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.history.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 dark:text-slate-400">Noch kein Cold-Backup ausgeführt.</div>
                ) : (
                  data.history.slice(0, 6).map((h) => (
                    <div key={h.id} className="p-3 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5 truncate">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          {h.jobLabel}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                          {new Date(h.completedAt).toLocaleString('de-DE')}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {h.deviceLabel} · {h.verifiedSample}
                        {h.unmounted ? ' · Sicher ausgehängt' : ''}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ANSICHT 2: EXPERTEN-CHECKLISTE & DIREKTE BEFEHLE */
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Air-Gap Cold-Backup Experten-Checkliste (3-2-1-1-0)
              </div>
              <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {[
                  { key: 'luksHeader', text: 'LUKS2-Header separat gesichert (cryptsetup luksHeaderBackup)' },
                  { key: 'sha256Proof', text: 'SHA-256-Stichprobe & Backup-Beleg nach jedem Lauf archiviert' },
                  { key: 'offsiteRotation', text: 'Zwei alternierende USB-Platten (A/B) räumlich getrennt gelagert' },
                  { key: 'safeSpindown', text: 'Nach sync + umount immer udisksctl power-off vor dem Abziehen' },
                ].map((item) => (
                  <label key={item.key} className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(expertChecks[item.key])}
                      onChange={(e) =>
                        setExpertChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="mt-0.5"
                    />
                    <span>{item.text}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2 text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Live-Host Schnittstellen &amp; Status
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <div>Status-API: GET /api/usb-cold-vault/status</div>
                <div>Aktions-API: POST /api/usb-cold-vault/action (Root-Kontext)</div>
                <div>Beleg-API: POST /api/usb-cold-vault/action (action: receipt_summary)</div>
                <div>State-Datei: /var/lib/arctisos/usb-cold-vault.json (0600)</div>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Direkte Arch Linux CLI-Befehle (rsync, cryptsetup, sha256sum, udisksctl)
            </div>
            {expertCommands.map((c) => (
              <div
                key={c.title}
                className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 bg-slate-50/50 dark:bg-[#0D0D0D] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{c.title}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(c.cmd);
                      onNotify(`Befehl kopiert: ${c.title}`);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-700 dark:text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                  {c.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
