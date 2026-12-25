import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Cpu,
  HardDrive,
  Plus,
  RefreshCw,
  Search,
  Server,
} from 'lucide-react';
import { NasState, V2vDiskFormat, V2vMigrationJob, V2vMigrationStatus } from '../../types/nas';
import {
  fetchLiveV2vStatus,
  inspectLiveV2vDisk,
  LiveConnectionMode,
  startLiveV2vJob,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface VmMigrationV2vPanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const VmMigrationV2vPanel: React.FC<VmMigrationV2vPanelProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<V2vMigrationStatus | null>(null);
  const [previewJobs, setPreviewJobs] = useState<V2vMigrationJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [step, setStep] = useState(0);

  const defaultPoolDir =
    state.pools.find((p) => p.mountpoint && p.mountpoint !== '/')?.mountpoint || '/var/lib/libvirt/images';

  // Wizard state
  const [sourcePath, setSourcePath] = useState(`${defaultPoolDir}/win2022-server.vhdx`);
  const [inspected, setInspected] = useState<{ format: string; virtualSizeGb: number; actualSizeGb: number } | null>(null);
  const [targetFormat, setTargetFormat] = useState<V2vDiskFormat>('qcow2');
  const [targetDir, setTargetDir] = useState('/var/lib/libvirt/images');
  const [targetFilename, setTargetFilename] = useState('win2022-migrated.qcow2');
  const [compression, setCompression] = useState(false);
  const [preallocation, setPreallocation] = useState<'off' | 'metadata' | 'falloc'>('metadata');
  const [importToKvm, setImportToKvm] = useState(true);
  const [vmName, setVmName] = useState('win2022-migrated');
  const [vcpus, setVcpus] = useState(4);
  const [ramMb, setRamMb] = useState(8192);
  const [firmware, setFirmware] = useState<'uefi' | 'bios'>('uefi');

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await fetchLiveV2vStatus(adminToken);
      setStatus(res);
      if (res.discoveredDisks[0] && !sourcePath) {
        setSourcePath(res.discoveredDisks[0].path);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  }, [adminToken, connectionMode, onRequireAuth, sourcePath]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const jobs = connectionMode === 'live-host' ? status?.jobs || [] : previewJobs;
  const discoveredDisks = status?.discoveredDisks || [];

  const handleInspect = async () => {
    if (connectionMode !== 'live-host') {
      setInspected({
        format: sourcePath.split('.').pop()?.toLowerCase() || 'vhdx',
        virtualSizeGb: 80,
        actualSizeGb: 24.5,
      });
      onNotify('Disk-Header geprüft (Vorschau).');
      return;
    }
    setBusy(true);
    try {
      const res = await inspectLiveV2vDisk(adminToken, sourcePath);
      setInspected({ format: res.format, virtualSizeGb: res.virtualSizeGb, actualSizeGb: res.actualSizeGb });
      onNotify(`Format erkannt: ${res.format.toUpperCase()} (${res.virtualSizeGb} GB virtuell).`);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'Disk-Inspektion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartJob = async () => {
    if (connectionMode !== 'live-host') {
      const targetPath = `${targetDir.replace(/\/+$/, '')}/${targetFilename}`;
      const job: V2vMigrationJob = {
        id: `v2v-${Date.now().toString(36)}`,
        sourcePath,
        sourceFormat: sourcePath.split('.').pop()?.toLowerCase() || 'vhdx',
        targetPath,
        targetFormat,
        compression,
        preallocation,
        importToKvm,
        vmName: importToKvm ? vmName : undefined,
        vcpus,
        ramMb,
        firmware,
        status: 'completed',
        sizeGb: inspected?.actualSizeGb || 24.5,
        commandPreview: `qemu-img convert -O ${targetFormat}${compression ? ' -c' : ''} ${sourcePath} ${targetPath}`,
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        message: 'Konvertierung & KVM-Profil im Vorschau-Modus abgeschlossen.',
      };
      setPreviewJobs((prev) => [job, ...prev]);
      setShowWizard(false);
      onNotify(`V2V-Konvertierung nach ${targetFormat.toUpperCase()} gestartet.`);
      return;
    }

    setBusy(true);
    try {
      const res = await startLiveV2vJob(adminToken, {
        sourcePath,
        targetDir,
        targetFilename,
        targetFormat,
        compression,
        preallocation,
        importToKvm,
        vmName: importToKvm ? vmName : undefined,
        vcpus,
        ramMb,
        firmware,
      });
      onNotify(res.message);
      setShowWizard(false);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'V2V-Konvertierung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const wizardSteps = [
    {
      id: 'source',
      title: 'Quell-Disk auswählen',
      description: 'VHDX, VMDK, QCOW2 oder RAW',
      canProceed: /\.(vhdx|vmdk|qcow2|raw|img)$/i.test(sourcePath.trim()),
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Pfad zur Quell-Disk (.vhdx / .vmdk / .qcow2 / .raw / .img)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={sourcePath}
                onChange={(e) => setSourcePath(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleInspect}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <Search className="w-3.5 h-3.5" /> Prüfen
              </button>
            </div>
          </div>
          {discoveredDisks.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-500">Automatisch gefundene VM-Images auf dem NAS:</div>
              <div className="flex flex-wrap gap-1.5">
                {discoveredDisks.slice(0, 8).map((d) => (
                  <button
                    key={d.path}
                    type="button"
                    onClick={() => {
                      setSourcePath(d.path);
                      const base = d.name.replace(/\.[^.]+$/, '');
                      setTargetFilename(`${base}.${targetFormat}`);
                      setVmName(base.replace(/[^A-Za-z0-9._-]/g, '-'));
                    }}
                    className="px-2 py-1 text-[11px] font-mono rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-[#0067C0]/15"
                  >
                    {d.name} ({d.sizeGb} GB)
                  </button>
                ))}
              </div>
            </div>
          )}
          {inspected && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              Header verifiziert: <strong>{inspected.format.toUpperCase()}</strong> · Virtuell {inspected.virtualSizeGb} GB · Belegt {inspected.actualSizeGb} GB
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'target',
      title: 'Zielformat & Speicherort',
      description: 'qemu-img Konvertierungs-Optionen',
      canProceed: Boolean(targetDir.trim().startsWith('/') && targetFilename.trim()),
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-2">
            {(['qcow2', 'raw', 'vmdk', 'vhdx'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => {
                  setTargetFormat(fmt);
                  setTargetFilename((prev) => prev.replace(/\.[^.]+$/, '') + '.' + fmt);
                }}
                className={`py-2 rounded-lg border text-xs font-semibold uppercase ${
                  targetFormat === fmt
                    ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:border-[#4CC2FF] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Zielverzeichnis</label>
              <input
                type="text"
                value={targetDir}
                onChange={(e) => setTargetDir(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Zieldateiname</label>
              <input
                type="text"
                value={targetFilename}
                onChange={(e) => setTargetFilename(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          {targetFormat === 'qcow2' && (
            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Preallocation</label>
                <select
                  value={preallocation}
                  onChange={(e) => setPreallocation(e.target.value as 'off' | 'metadata' | 'falloc')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
                >
                  <option value="off">off (Thin-Provisioned)</option>
                  <option value="metadata">metadata (Empfohlen)</option>
                  <option value="falloc">falloc (Schneller Schreibdurchsatz)</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 mt-4 cursor-pointer">
                <input type="checkbox" checked={compression} onChange={(e) => setCompression(e.target.checked)} />
                QCOW2 zlib-Kompression (-c)
              </label>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'kvm',
      title: 'KVM / libvirt Import',
      description: 'Optional direkt als VM anlegen',
      canProceed: !importToKvm || /^[A-Za-z0-9._-]{1,64}$/.test(vmName.trim()),
      content: (
        <div className="space-y-4">
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer">
            <input type="checkbox" checked={importToKvm} onChange={(e) => setImportToKvm(e.target.checked)} className="mt-0.5" />
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Konvertierte Disk direkt für KVM / libvirt registrieren
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Erstellt ein VirtIO-SCSI &amp; VirtIO-Net VM-Profil für nahtlose VMware/Hyper-V-Migrationen.
              </div>
            </div>
          </label>
          {importToKvm && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">VM-Name</label>
                <input type="text" value={vmName} onChange={(e) => setVmName(e.target.value)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">vCPUs</label>
                <input type="number" min={1} max={64} value={vcpus} onChange={(e) => setVcpus(Number(e.target.value) || 4)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">RAM (MB)</label>
                <input type="number" min={512} step={512} value={ramMb} onChange={(e) => setRamMb(Number(e.target.value) || 4096)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Firmware</label>
                <select value={firmware} onChange={(e) => setFirmware(e.target.value as 'uefi' | 'bios')} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100">
                  <option value="uefi">UEFI / OVMF (Empfohlen für Gen2 VHDX / ESXi)</option>
                  <option value="bios">Legacy SeaBIOS</option>
                </select>
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Zusammenfassung',
      description: 'V2V-Job starten',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Quelle', value: sourcePath, mono: true },
            { label: 'Ziel-Image', value: `${targetDir.replace(/\/+$/, '')}/${targetFilename}`, mono: true },
            { label: 'Zielformat', value: targetFormat.toUpperCase() },
            { label: 'Optionen', value: targetFormat === 'qcow2' ? `Prealloc=${preallocation}${compression ? ', Komprimiert' : ''}` : 'Standard' },
            { label: 'KVM-Import', value: importToKvm ? `${vmName} (${vcpus} vCPU · ${ramMb} MB · ${firmware.toUpperCase()})` : 'Nur Disk konvertieren' },
          ]}
        />
      ),
    },
  ];

  const completedJobsCount = jobs.filter((j) => j.status === 'completed').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="V2V-VM-Migration & Disk-Konverter Studio"
        subtitle="Verlustfreie Konvertierung von VMware (VMDK) und Hyper-V (VHDX) zu KVM/QCOW2 mit UEFI-Vorbereitung und VirtIO-Import."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-v2v-migration-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — V2V-Migrations- & Disk-Konverter-Bericht',
            `Erkannte VM-Images: ${discoveredDisks.length} · Abgeschlossene Migrationen: ${completedJobsCount}/${jobs.length}`,
            `Zielverzeichnis: ${targetDir} · Standardformat: ${targetFormat.toUpperCase()} (Prealloc=${preallocation})`,
            `KVM-VMs registriert: ${state.kvmVms.length}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Erkannte Images',
            value: `${discoveredDisks.length}`,
            sublabel: 'VHDX · VMDK · QCOW2 · RAW',
          },
          {
            label: 'V2V-Migrationen',
            value: `${completedJobsCount}/${jobs.length}`,
            sublabel: 'Abgeschlossen / Gesamt',
            tone: completedJobsCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'Zielformat',
            value: targetFormat.toUpperCase(),
            sublabel: `Prealloc: ${preallocation} · ${firmware.toUpperCase()}`,
          },
          {
            label: 'Ziel-Hypervisor',
            value: `${state.kvmVms.length} VMs`,
            sublabel: 'KVM / libvirtd bereit',
            tone: 'ok',
          },
        ]}
        templates={[
          {
            id: 'v2v-tpl-hyperv',
            title: 'Hyper-V (.vhdx) → KVM QCOW2 (UEFI)',
            description: 'Startet den Assistenten mit UEFI-Firmware, 4 vCPUs, 8 GB RAM und Metadata-Preallocation.',
            actionLabel: 'Hyper-V Import starten',
            onApply: () => {
              setTargetFormat('qcow2');
              setPreallocation('metadata');
              setFirmware('uefi');
              setImportToKvm(true);
              setStep(0);
              setShowWizard(true);
              onNotify('V2V-Vorlage „Hyper-V → KVM QCOW2 (UEFI)“ geöffnet.');
            },
          },
          {
            id: 'v2v-tpl-vmware',
            title: 'VMware ESXi (.vmdk) → KVM QCOW2',
            description: 'Konfiguriert den Konverter für VMware-Images inklusive direkter libvirt-Registrierung.',
            actionLabel: 'VMware Import starten',
            onApply: () => {
              setSourcePath(`${defaultPoolDir}/esxi-vm.vmdk`);
              setTargetFormat('qcow2');
              setTargetFilename('esxi-migrated.qcow2');
              setVmName('esxi-migrated');
              setFirmware('uefi');
              setStep(0);
              setShowWizard(true);
              onNotify('V2V-Vorlage „VMware ESXi → KVM QCOW2“ geöffnet.');
            },
          },
          {
            id: 'v2v-tpl-raw',
            title: 'Hochleistungs-RAW für ZVOL / NVMe',
            description: 'Erzeugt unkomprimierte RAW-Images für maximalen IOPS-Durchsatz auf NVMe-Pools.',
            actionLabel: 'RAW-Export öffnen',
            onApply: () => {
              setTargetFormat('raw');
              setCompression(false);
              setPreallocation('falloc');
              setTargetFilename(`${vmName || 'vm-disk'}.raw`);
              setStep(0);
              setShowWizard(true);
              onNotify('V2V-Vorlage „Hochleistungs-RAW (NVMe/ZVOL)“ geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'v2v-chk-info',
            title: 'Quell-Image Header & Backing-Chain prüfen',
            description: 'Liest virtuelles Format, Größe und eventuell fehlende Snapshots aus.',
            command: `qemu-img info "${sourcePath}"`,
          },
          {
            id: 'v2v-chk-check',
            title: 'Konsistenzprüfung vor der Konvertierung',
            description: 'Prüft das Image auf korrupte Cluster oder Lecks.',
            command: `qemu-img check "${sourcePath}"`,
          },
          {
            id: 'v2v-chk-convert',
            title: 'Manuelle Konvertierung mit Fortschrittsanzeige',
            description: 'Konvertiert nach QCOW2 mit Metadata-Preallocation.',
            command: `qemu-img convert -p -O ${targetFormat} -o preallocation=${preallocation} "${sourcePath}" "${targetDir}/${targetFilename}"`,
          },
          {
            id: 'v2v-chk-virsh',
            title: 'Registrierte KVM-VMs & OVMF-UEFI prüfen',
            description: 'Listet libvirt-Domains und kontrolliert die UEFI-Firmware-Dateien.',
            command: 'sudo virsh list --all && ls -la /usr/share/edk2/x64/OVMF*.fd',
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            VM-Migrations- &amp; Disk-Konverter-Assistent (V2V)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Konvertiert virtuelle Festplatten zwischen Hyper-V (VHDX), VMware (VMDK), KVM (QCOW2) und RAW via `qemu-img` inklusive direktem KVM/libvirt-Import.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Scan
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            V2V-Migrations-Assistent
          </button>
        </div>
      </div>

      {/* Tool Status */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'qemu-img Konverter', ready: status ? status.tools.qemuImg : true },
          { label: 'libvirt / virsh', ready: status ? status.tools.virsh : true },
          { label: 'Erkannte Disk-Images', ready: true, text: `${discoveredDisks.length} gefunden` },
        ].map((item) => (
          <div key={item.label} className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
            <div className="text-[11px] text-slate-500">{item.label}</div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {item.text || (item.ready ? 'Bereit' : 'Optional')}
            </div>
          </div>
        ))}
      </div>

      {/* Jobs */}
      {jobs.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-white/50 dark:bg-[#0A0A0A] text-center">
          <Server className="w-7 h-7 mx-auto text-slate-400 mb-2" />
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Noch keine V2V-Konvertierungsaufträge gestartet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Migriere bestehende ESXi-VMDKs oder Hyper-V-VHDX-Images in wenigen Schritten nach QCOW2 / KVM.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <div
              key={job.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span className="text-xs font-semibold uppercase text-slate-900 dark:text-slate-100">
                    {job.sourceFormat} → {job.targetFormat}
                  </span>
                  {job.importToKvm && job.vmName && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      <Cpu className="w-3 h-3" /> KVM: {job.vmName}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" /> {job.status.toUpperCase()}
                </span>
              </div>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-400 break-all">
                {job.sourcePath} → {job.targetPath}
              </div>
              <div className="px-2.5 py-1.5 rounded bg-slate-100 dark:bg-white/5 text-[11px] font-mono text-slate-600 dark:text-slate-400 overflow-x-auto">
                $ {job.commandPreview}
              </div>
            </div>
          ))}
        </div>
      )}

      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="VM-Migrations- & Disk-Konverter-Assistent (V2V)"
          subtitle="VHDX / VMDK / QCOW2 / RAW Konvertierung & KVM-Import"
          icon={<ArrowRightLeft className="w-4 h-4" />}
          steps={wizardSteps}
          currentStep={step}
          onStepChange={setStep}
          onCancel={() => setShowWizard(false)}
          onFinish={handleStartJob}
          finishLabel="Konvertierung starten"
          isSubmitting={busy}
        />
      )}
    </div>
  );
};
