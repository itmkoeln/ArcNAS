import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  HardDrive,
  Lock,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  FolderInput,
  RefreshCw,
  Plus,
  X,
  Unplug,
  FolderOpen,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  ForeignFilesystemType,
  ForeignImportJob,
  ForeignMountDevice,
  NasState,
} from '../../types/nas';
import {
  executeHostAction,
  fetchLiveForeignImportStatus,
  LiveConnectionMode,
  startLiveForeignImport,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ForeignMountImportPanelProps {
  state: NasState;
  onUpdateForeignMounts: (devices: ForeignMountDevice[]) => void;
  onCompleteImportJob: (job: ForeignImportJob, deviceId: string, unmountAfter: boolean) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRefreshLiveHost?: () => void;
  initialViewMode?: DualViewMode;
}

const FS_METADATA: Record<
  ForeignFilesystemType,
  { driver: string; mountType: string; options: string; note: string }
> = {
  FAT32: {
    driver: 'vfat (Kernel DOS/FAT32)',
    mountType: 'vfat',
    options: 'ro,noexec,nosuid,nodev,utf8,umask=0022',
    note: 'Kein Journaling, 4 GB Dateigrößenlimit, keine POSIX-Rechte.',
  },
  NTFS: {
    driver: 'ntfs3 (Linux Kernel 6.12)',
    mountType: 'ntfs3',
    options: 'ro,noatime,noexec,nosuid,nodev,iocharset=utf8',
    note: 'Windows-Dateisystem ohne ZFS-Checksums oder native Linux-ACLs.',
  },
  ReFS: {
    driver: 'refs-fuse (ReFS v3.x Read-Only)',
    mountType: 'fuse.refs',
    options: 'ro,allow_other,default_permissions',
    note: 'Microsoft ReFS unter Linux ausschließlich schreibgeschützt (Read-Only) für sicheren Datenimport.',
  },
  ext2: {
    driver: 'ext4 (ext2 Kompatibilitätsmodus)',
    mountType: 'ext2',
    options: 'ro,noatime,noexec,nodev',
    note: 'Kein Journaling, kein Copy-on-Write, kein Bit-Rot-Schutz.',
  },
  ext3: {
    driver: 'ext4 (ext3 Kompatibilitätsmodus)',
    mountType: 'ext3',
    options: 'ro,noload,noatime,noexec,nodev',
    note: 'Journal wird mit noload geschützt — ideal für unveränderten Datenabzug.',
  },
  ext4: {
    driver: 'ext4 (Kernel ext2/ext3/ext4)',
    mountType: 'ext4',
    options: 'ro,noload,noatime,noexec,nodev',
    note: 'Einzellaufwerk ohne ZFS-Snapshots, Kompression oder RAID-Prüfsummen.',
  },
  UFS: {
    driver: 'ufs (Kernel FreeBSD / FreeNAS 0.6x Read-Only)',
    mountType: 'ufs',
    options: 'ro,noexec,nosuid,nodev,ufstype=ufs2',
    note: 'Klassisches BSD-UFS (UFS2 & UFS1/44BSD) aus Alt-FreeNAS 0.6x / 0.7x oder FreeBSD-Servern — strikt Read-Only.',
  },
  VMFS: {
    driver: 'vmfs6-fuse / vmfs-fuse (VMware ESXi 3/5/6 Read-Only)',
    mountType: 'fuse.vmfs',
    options: 'ro (vmfs6-fuse / vmfs-fuse)',
    note: 'VMware ESXi VMFS 3/5/6 Datastores für sicheren Read-Only-Import von VMDK- & VM-Archiven.',
  },
};

export const ForeignMountImportPanel: React.FC<ForeignMountImportPanelProps> = ({
  state,
  onUpdateForeignMounts,
  onCompleteImportJob,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRefreshLiveHost,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [fsFilter, setFsFilter] = useState<'ALLE' | ForeignFilesystemType>('ALLE');
  const [scanning, setScanning] = useState(false);

  // Add simulated foreign drive modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newPath, setNewPath] = useState('/dev/sdo1');
  const [newLabel, setNewLabel] = useState('Archiv-USB-2026');
  const [newModel, setNewModel] = useState('Samsung T7 Shield 2TB');
  const [newBus, setNewBus] = useState<ForeignMountDevice['busType']>('USB 3.2 Gen 2');
  const [newFs, setNewFs] = useState<ForeignFilesystemType>('NTFS');
  const [ufsTypeMode, setUfsTypeMode] = useState<'auto' | 'ufs2' | '44bsd'>('auto');
  const [busyMountId, setBusyMountId] = useState<string | null>(null);
  const [newCapGb, setNewCapGb] = useState(2000);
  const [newUsedGb, setNewUsedGb] = useState(640);

  // 4-Step Import Wizard state
  const [wizardDeviceId, setWizardDeviceId] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [targetPoolId, setTargetPoolId] = useState<string>(state.pools[0]?.id ?? '');
  const [targetSubdir, setTargetSubdir] = useState<string>('');
  const [verifyChecksums, setVerifyChecksums] = useState(true);
  const [preserveTimestamps, setPreserveTimestamps] = useState(true);
  const [createPreSnapshot, setCreatePreSnapshot] = useState(true);
  const [unmountAfterImport, setUnmountAfterImport] = useState(true);
  const [importProgress, setImportProgress] = useState(0);
  const [importRunning, setImportRunning] = useState(false);
  const [importFinished, setImportFinished] = useState(false);
  const [importSpeedText, setImportSpeedText] = useState('');
  const [importBytesText, setImportBytesText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importLogs, setImportLogs] = useState<string[]>([]);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  const devices = state.foreignMounts;
  const mountedUnimported = devices.filter((d) => d.mounted && d.importStatus !== 'Importiert');
  const filteredDevices =
    fsFilter === 'ALLE' ? devices : devices.filter((d) => d.filesystem === fsFilter);

  const wizardDevice = useMemo(
    () => devices.find((d) => d.id === wizardDeviceId) ?? null,
    [devices, wizardDeviceId]
  );

  const selectedPool = useMemo(
    () => state.pools.find((p) => p.id === targetPoolId) ?? state.pools[0],
    [state.pools, targetPoolId]
  );

  const selectedImportGb = useMemo(() => {
    if (!wizardDevice) return 0;
    const chosen = wizardDevice.sampleFolders.filter((f) => selectedFolders.includes(f.name));
    return chosen.reduce((acc, f) => acc + f.sizeGb, 0);
  }, [wizardDevice, selectedFolders]);

  const selectedImportFiles = useMemo(() => {
    if (!wizardDevice) return 0;
    const chosen = wizardDevice.sampleFolders.filter((f) => selectedFolders.includes(f.name));
    return chosen.reduce((acc, f) => acc + f.files, 0);
  }, [wizardDevice, selectedFolders]);

  const poolFreeGb = selectedPool ? Math.max(0, selectedPool.totalGb - selectedPool.usedGb) : 0;
  const hasEnoughSpace = selectedImportGb > 0 && selectedImportGb <= poolFreeGb;

  const openWizardForDevice = (dev: ForeignMountDevice) => {
    // Ensure device is mounted Read-Only when launching wizard
    if (!dev.mounted) {
      onUpdateForeignMounts(
        devices.map((d) => (d.id === dev.id ? { ...d, mounted: true } : d))
      );
    }
    const slug = dev.label.toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    setWizardDeviceId(dev.id);
    setWizardStep(1);
    setSelectedFolders(dev.sampleFolders.map((f) => f.name));
    setTargetPoolId(state.pools[0]?.id ?? '');
    setTargetSubdir(`import/${slug}`);
    setVerifyChecksums(true);
    setPreserveTimestamps(true);
    setCreatePreSnapshot(true);
    setUnmountAfterImport(true);
    setImportProgress(0);
    setImportRunning(false);
    setImportFinished(false);
  };

  const handleToggleMount = async (dev: ForeignMountDevice) => {
    const nextMounted = !dev.mounted;
    if (isLiveHost) {
      setBusyMountId(dev.id);
      try {
        const res = await executeHostAction(adminToken, 'foreign_mount_action', {
          devicePath: dev.devicePath,
          subAction: nextMounted ? 'mount_ro' : 'umount',
          fsType: dev.filesystem,
          ufsType: dev.filesystem === 'UFS' ? ufsTypeMode : undefined,
        });
        onNotify(res.message || `${dev.devicePath} aktualisiert.`);
        onRefreshLiveHost?.();
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Admin-Anmeldung erforderlich für Read-Only Mount/Umount.');
        } else {
          onNotify(err instanceof Error ? err.message : 'Mount-Aktion fehlgeschlagen.');
        }
      } finally {
        setBusyMountId(null);
      }
      return;
    }

    onUpdateForeignMounts(
      devices.map((d) => (d.id === dev.id ? { ...d, mounted: nextMounted } : d))
    );
    if (nextMounted) {
      onNotify(
        `${dev.devicePath} (${dev.filesystem}) schreibgeschützt (RO) unter ${dev.mountpoint} eingebunden. Datenimport empfohlen.`
      );
    } else {
      onNotify(`${dev.devicePath} (${dev.mountpoint}) sicher ausgehängt (umount).`);
    }
  };

  const handleScanDevices = () => {
    setScanning(true);
    if (isLiveHost) {
      onRefreshLiveHost?.();
      window.setTimeout(() => {
        setScanning(false);
        onNotify('Live-Host Blockgeräte & Fremd-Dateisysteme (inkl. UFS & VMFS) neu eingelesen.');
      }, 650);
      return;
    }
    window.setTimeout(() => {
      setScanning(false);
      onNotify(
        `lsblk/blkid abgeschlossen: ${devices.length} Fremd-Dateisysteme (FAT32, NTFS, ReFS, UFS, VMFS, ext2–4) erkannt.`
      );
    }, 750);
  };

  const handleAddForeignDevice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPath.trim() || !newLabel.trim()) return;
    const meta = FS_METADATA[newFs];
    const slug = newLabel.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    const created: ForeignMountDevice = {
      id: `fm-${Date.now()}`,
      devicePath: newPath.trim(),
      label: newLabel.trim(),
      model: newModel.trim() || 'Externes USB-Laufwerk',
      busType: newBus,
      filesystem: newFs,
      fsDriver: meta.driver,
      mountOptions: meta.options,
      mountpoint: `/mnt/import-ro/${slug}`,
      capacityGb: Math.max(16, newCapGb),
      usedGb: Math.min(Math.max(1, newUsedGb), Math.max(16, newCapGb)),
      fileCountEstimate: Math.round(newUsedGb * 48),
      mounted: true,
      detectedAt: `Heute ${new Date().toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
      })}`,
      importStatus: 'Nicht importiert',
      sampleFolders: [
        { name: 'Daten_Export', sizeGb: Math.round(newUsedGb * 0.65), files: Math.round(newUsedGb * 30) },
        { name: 'Archiv_Backup', sizeGb: Math.max(1, newUsedGb - Math.round(newUsedGb * 0.65)), files: Math.round(newUsedGb * 18) },
      ],
    };
    onUpdateForeignMounts([created, ...devices]);
    setShowAddModal(false);
    onNotify(
      `${created.devicePath} (${created.filesystem}) erkannt und schreibgeschützt (RO) unter ${created.mountpoint} eingebunden.`
    );
  };

  const handleStartImport = async () => {
    if (!wizardDevice || !selectedPool) return;
    if (!isLiveHost && !hasEnoughSpace) return;
    setWizardStep(4);
    setImportRunning(true);
    setImportFinished(false);
    setImportError(null);
    setImportSpeedText('');
    setImportBytesText('');
    setImportLogs([]);
    setImportProgress(isLiveHost ? 0 : 8);

    const startedAt = `Heute ${new Date().toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const cleanSubdir = targetSubdir.replace(/^\/+|\/+$/g, '') || 'import';
    const fullTargetPath = `${selectedPool.mountpoint}/${cleanSubdir}`;

    onUpdateForeignMounts(
      devices.map((d) => (d.id === wizardDevice.id ? { ...d, importStatus: 'Import läuft' } : d))
    );

    if (isLiveHost) {
      try {
        await startLiveForeignImport(adminToken, {
          sourcePath: wizardDevice.mountpoint,
          targetPath: fullTargetPath,
          devicePath: wizardDevice.devicePath,
          verifyChecksums,
          unmountAfter: unmountAfterImport,
        });
      } catch (err) {
        setImportRunning(false);
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          setImportError('Admin-Anmeldung erforderlich, um den Live-Rsync-Import zu starten.');
          onNotify('Admin-Anmeldung erforderlich, um den Datenimport zu starten.');
          return;
        }
        const msg = err instanceof Error ? err.message : 'Live-Import konnte nicht gestartet werden.';
        setImportError(msg);
        onNotify(`Datenimport fehlgeschlagen: ${msg}`);
        return;
      }

      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }

      const pollOnce = async () => {
        const status = await fetchLiveForeignImportStatus();
        if (!status) return;
        setImportProgress(status.progressPct);
        setImportSpeedText(status.speedText);
        setImportBytesText(status.copiedBytesText);
        setImportLogs(status.logs ?? []);

        if (status.phase === 'completed') {
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setImportRunning(false);
          setImportFinished(true);
          const completedAt = `Heute ${new Date().toLocaleTimeString('de-DE', {
            hour: '2-digit',
            minute: '2-digit',
          })}`;
          const job: ForeignImportJob = {
            id: status.id || `fimp-${Date.now()}`,
            sourceDeviceId: wizardDevice.id,
            sourceLabel: wizardDevice.label,
            sourceFs: wizardDevice.filesystem,
            targetPoolName: selectedPool.name,
            targetPath: fullTargetPath,
            verifyChecksums,
            preserveTimestamps,
            createPreSnapshot,
            unmountAfterImport,
            copiedGb: wizardDevice.usedGb,
            totalGb: wizardDevice.usedGb,
            startedAt,
            completedAt,
            status: 'Abgeschlossen',
          };
          onCompleteImportJob(job, wizardDevice.id, unmountAfterImport);
          onRefreshLiveHost?.();
        } else if (status.phase === 'failed') {
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setImportRunning(false);
          setImportError(status.error || 'rsync wurde mit Fehler beendet.');
          onNotify(`Datenimport abgebrochen: ${status.error || 'rsync Fehler'}`);
        }
      };

      void pollOnce();
      pollTimerRef.current = window.setInterval(() => {
        void pollOnce();
      }, 1000);
      return;
    }

    let step = 8;
    const timer = window.setInterval(() => {
      step = Math.min(100, step + 18 + Math.round(Math.random() * 10));
      setImportProgress(step);
      if (step >= 100) {
        window.clearInterval(timer);
        setImportRunning(false);
        setImportFinished(true);
        const completedAt = `Heute ${new Date().toLocaleTimeString('de-DE', {
          hour: '2-digit',
          minute: '2-digit',
        })}`;
        const job: ForeignImportJob = {
          id: `fimp-${Date.now()}`,
          sourceDeviceId: wizardDevice.id,
          sourceLabel: wizardDevice.label,
          sourceFs: wizardDevice.filesystem,
          targetPoolName: selectedPool.name,
          targetPath: fullTargetPath,
          verifyChecksums,
          preserveTimestamps,
          createPreSnapshot,
          unmountAfterImport,
          copiedGb: selectedImportGb,
          totalGb: selectedImportGb,
          startedAt,
          completedAt,
          status: 'Abgeschlossen',
        };
        onCompleteImportJob(job, wizardDevice.id, unmountAfterImport);
      }
    }, 450);
  };

  const wizardCommandPreview = useMemo(() => {
    if (!wizardDevice || !selectedPool) return '';
    const meta = FS_METADATA[wizardDevice.filesystem];
    const cleanSubdir = targetSubdir.replace(/^\/+|\/+$/g, '') || 'import';
    const fullTarget = `${selectedPool.mountpoint}/${cleanSubdir}`;
    const snapCmd =
      createPreSnapshot && selectedPool.fsType === 'ZFS'
        ? `zfs snapshot ${selectedPool.name}@pre-import-${Date.now().toString().slice(-4)}\n`
        : createPreSnapshot && selectedPool.fsType === 'Btrfs'
        ? `btrfs subvolume snapshot -r ${selectedPool.mountpoint} ${selectedPool.mountpoint}/.snapshots/pre-import\n`
        : '';
    const rsyncFlags = [
      '-aH',
      preserveTimestamps ? '--times --xattrs' : '',
      verifyChecksums ? '--checksum' : '',
      '--info=progress2',
    ]
      .filter(Boolean)
      .join(' ');
    const mountCmd =
      wizardDevice.filesystem === 'ReFS'
        ? `refs-fuse -o ${wizardDevice.mountOptions} ${wizardDevice.devicePath} ${wizardDevice.mountpoint}`
        : wizardDevice.filesystem === 'UFS'
        ? `modprobe ufs && mount -t ufs -o ro,noexec,nosuid,nodev,ufstype=${ufsTypeMode === 'auto' ? 'ufs2' : ufsTypeMode} ${wizardDevice.devicePath} ${wizardDevice.mountpoint}`
        : wizardDevice.filesystem === 'VMFS'
        ? `vmfs6-fuse ${wizardDevice.devicePath} ${wizardDevice.mountpoint} || vmfs-fuse ${wizardDevice.devicePath} ${wizardDevice.mountpoint}`
        : `mount -t ${meta.mountType} -o ${wizardDevice.mountOptions} ${wizardDevice.devicePath} ${wizardDevice.mountpoint}`;

    return `# 1) Schreibgeschütztes (Read-Only) Einhängen sicherstellen
mkdir -p ${wizardDevice.mountpoint} ${fullTarget}
mountpoint -q ${wizardDevice.mountpoint} || ${mountCmd}

# 2) Ziel vorbereiten & Daten verlustfrei importieren
${snapCmd}rsync ${rsyncFlags} ${wizardDevice.mountpoint}/ ${fullTarget}/
${unmountAfterImport ? `\n# 3) Fremd-Laufwerk nach Verifizierung sicher aushängen\nsync && umount ${wizardDevice.mountpoint}` : ''}`;
  }, [
    wizardDevice,
    selectedPool,
    targetSubdir,
    createPreSnapshot,
    preserveTimestamps,
    verifyChecksums,
    unmountAfterImport,
  ]);

  const mountedForeignCount = state.foreignMounts.filter((d) => d.mounted).length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Fremd-Pool- & Read-Only-Import-Studio"
        subtitle="Sicheres schreibgeschütztes Einbinden und Prüfsummen-Import von NTFS, ReFS, ext4, UFS, VMFS & Fremd-Pools."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-foreign-import-audit.txt"
        buildReportText={() =>
          [
            `ArctisOS Fremd-Datenträger-Importbericht`,
            `Erkannte Fremd-Datenträger: ${state.foreignMounts.length}`,
            `Read-Only gemountet: ${mountedForeignCount} · Unimportiert: ${mountedUnimported.length}`,
            `Dateisystem-Filter: ${fsFilter}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Fremd-Laufwerke',
            value: `${state.foreignMounts.length}`,
            sublabel: `${mountedForeignCount} schreibgeschützt aktiv`,
          },
          {
            label: 'Import ausstehend',
            value: `${mountedUnimported.length}`,
            sublabel: mountedUnimported.length > 0 ? 'Migration in ZFS empfohlen' : 'Alles migriert',
            tone: mountedUnimported.length > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Schutzmodus',
            value: 'Read-Only',
            sublabel: 'ro,noexec,nosuid,nodev',
            tone: 'ok',
          },
          {
            label: 'Aktiver Filter',
            value: fsFilter,
            sublabel: 'NTFS · ReFS · ext · UFS · VMFS',
          },
        ]}
        templates={[
          {
            id: 'foreign-filter-ntfs',
            title: 'Windows-Datenträger (NTFS) filtern',
            description: 'Zeigt gezielt NTFS-Partitionen für den Read-Only-Datenabzug an.',
            actionLabel: 'NTFS filtern',
            onApply: () => {
              setFsFilter('NTFS');
              onNotify('Fremd-Datenträger auf NTFS gefiltert.');
            },
          },
          {
            id: 'foreign-filter-all',
            title: 'Alle Dateisysteme anzeigen',
            description: 'Hebt Filter auf und listet FAT32, NTFS, ReFS, ext2–4, UFS und VMFS auf.',
            actionLabel: 'Alle zeigen',
            onApply: () => {
              setFsFilter('ALLE');
              onNotify('Alle Fremd-Dateisysteme werden angezeigt.');
            },
          },
          {
            id: 'foreign-add-drive',
            title: 'Neues Import-Medium erfassen',
            description: 'Öffnet den Dialog zum Registrieren/Prüfen eines externen Datenträgers.',
            actionLabel: 'Medium hinzufügen',
            onApply: () => setShowAddModal(true),
          },
        ]}
        expertChecks={[
          {
            id: 'foreign-lsblk',
            title: 'Blockgeräte & Dateisystem-Signaturen auflisten',
            description: 'Identifiziert UUIDs, Partitionstypen und Label vor dem Mount.',
            command: 'lsblk -f -o NAME,FSTYPE,LABEL,SIZE,MOUNTPOINT,UUID',
          },
          {
            id: 'foreign-zpool-import',
            title: 'Importierbare Fremd-ZFS-Pools scannen',
            description: 'Sucht nach ZFS-Pools von anderen NAS-Systemen ohne sofortigen Import.',
            command: 'sudo zpool import -d /dev/disk/by-id',
          },
          {
            id: 'foreign-rsync-verify',
            title: 'Prüfsummen-sicherer Import via rsync',
            description: 'Überträgt Daten mit Prüfsummenvergleich und ACL-Erhalt in den Ziel-Pool.',
            command: 'sudo rsync -aHAX --info=progress2 --checksum /mnt/foreign/ /tank/import/',
          },
        ]}
      />

      {/* DSM-Style Import Recommendation Banner when Read-Only Foreign Disks are mounted */}
      {mountedUnimported.length > 0 && (
        <section className="p-5 rounded-xl bg-amber-50/85 dark:bg-[#120F07] border border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 max-w-3xl">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Empfehlung: Daten von {mountedUnimported.length} Read-Only Fremd-Laufwerk
                {mountedUnimported.length > 1 ? 'en' : ''} in einen nativen NAS-Pool importieren
              </h3>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Aktiv schreibgeschützt eingebunden:{' '}
                <span className="font-mono font-medium">
                  {mountedUnimported.map((d) => `${d.label} (${d.filesystem})`).join(', ')}
                </span>
                . Dateisysteme wie FAT32, NTFS, ReFS und ext2–4 werden aus Datensicherheitsgründen
                ausschließlich <span className="font-semibold">Read-Only</span> gemountet. Für
                Checksums, Snapshots, SMB/NFS-Freigaben und RAID-Schutz empfehlen wir den
                geführten Import nach ZFS, Btrfs oder XFS.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openWizardForDevice(mountedUnimported[0])}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FolderInput className="w-3.5 h-3.5" />
            Datenimport-Assistent starten
          </button>
        </section>
      )}

      {/* Header + Filter Bar + Actions */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Fremd-Dateisysteme (Read-Only Mount &amp; Datenimport)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Unterstützt schreibgeschütztes Einbinden von FAT32, NTFS, Microsoft ReFS, FreeBSD/FreeNAS 0.6x UFS (UFS2/44BSD), VMware ESXi VMFS (3/5/6) sowie ext2, ext3 und ext4 mit verifizierter Datenmigration in native Pools.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleScanDevices}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Scanne Busse...' : 'Geräte scannen (lsblk)'}
            </button>
            {!isLiveHost && (
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Laufwerk einbinden
              </button>
            )}
          </div>
        </div>

        {/* Filesystem Filter Bar */}
        <div className="px-6 py-3 bg-slate-50/70 dark:bg-[#050505] border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 dark:bg-[#141414] rounded-lg">
            {(['ALLE', 'UFS', 'VMFS', 'NTFS', 'ReFS', 'FAT32', 'ext4', 'ext3', 'ext2'] as const).map((fs) => (
              <button
                key={fs}
                type="button"
                onClick={() => setFsFilter(fs)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  fsFilter === fs
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {fs === 'UFS' ? 'UFS (FreeNAS 0.6x)' : fs === 'VMFS' ? 'VMFS (ESXi)' : fs}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-500">
            <label className="inline-flex items-center gap-1.5">
              <span>UFS-Typ:</span>
              <select
                value={ufsTypeMode}
                onChange={(e) => setUfsTypeMode(e.target.value as 'auto' | 'ufs2' | '44bsd')}
                className="px-2 py-1 text-[11px] bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded text-slate-800 dark:text-slate-200"
              >
                <option value="auto">Auto (ufs2 → 44bsd)</option>
                <option value="ufs2">ufs2 (FreeNAS 0.6x/0.7x)</option>
                <option value="44bsd">44bsd (Legacy UFS1)</option>
              </select>
            </label>
            <div className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              Modus: <span className="font-semibold text-slate-800 dark:text-slate-200">Read-Only (-o ro)</span>
            </div>
          </div>
        </div>

        {/* Devices Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
              <tr>
                <th className="py-3 px-6 font-medium">Laufwerk / Partition</th>
                <th className="py-3 px-4 font-medium">Dateisystem &amp; Treiber</th>
                <th className="py-3 px-4 font-medium">Mountpoint (Read-Only)</th>
                <th className="py-3 px-4 font-medium text-right">Belegung</th>
                <th className="py-3 px-4 font-medium">Import-Status</th>
                <th className="py-3 px-6 font-medium text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {filteredDevices.map((dev) => {
                const pct = Math.round((dev.usedGb / dev.capacityGb) * 100);
                return (
                  <tr
                    key={dev.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3.5 px-6">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{dev.label}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {dev.devicePath} · {dev.model} · {dev.busType}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {dev.filesystem}
                      </div>
                      <div className="text-[11px] text-slate-500">{dev.fsDriver}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {dev.mounted ? (
                        <div>
                          <div className="text-emerald-700 dark:text-emerald-400 font-medium">
                            {dev.mountpoint}
                          </div>
                          <div className="text-[10px] text-slate-500">ro · schreibgeschützt</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Nicht eingehängt</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <div className="text-slate-900 dark:text-slate-100 font-medium">
                        {dev.usedGb >= 1000
                          ? `${(dev.usedGb / 1000).toFixed(2)} TB`
                          : `${dev.usedGb} GB`}{' '}
                        <span className="text-slate-400">
                          / {dev.capacityGb >= 1000 ? `${(dev.capacityGb / 1000).toFixed(1)} TB` : `${dev.capacityGb} GB`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pct}% · ~{dev.fileCountEstimate.toLocaleString('de-DE')} Dateien
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div
                        className={`font-medium ${
                          dev.importStatus === 'Importiert'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : dev.importStatus === 'Import läuft'
                            ? 'text-[#0077e6] dark:text-[#4CC2FF]'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {dev.importStatus}
                      </div>
                      {dev.lastImportedTarget && (
                        <div className="text-[11px] font-mono text-slate-500 truncate max-w-[200px]">
                          {dev.lastImportedTarget}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyMountId === dev.id}
                          onClick={() => void handleToggleMount(dev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {dev.mounted ? (
                            <>
                              <Unplug className="w-3.5 h-3.5" />
                              Aushängen
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              Read-Only Mount
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openWizardForDevice(dev)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] rounded-lg whitespace-nowrap shrink-0"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                          Import-Assistent
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredDevices.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Keine externen Laufwerke für Dateisystem „{fsFilter}“ gefunden.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Supported Filesystems Reference & Recent Import History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Unterstützte Read-Only Dateisystem-Treiber (Arch Linux)
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] text-xs">
            {(['UFS', 'VMFS', 'FAT32', 'NTFS', 'ReFS', 'ext2', 'ext3', 'ext4'] as const).map((fs) => (
              <div key={fs} className="py-2.5 flex items-start justify-between gap-4">
                <div>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {fs}
                  </span>
                  <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {FS_METADATA[fs].driver}
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5">{FS_METADATA[fs].note}</p>
                </div>
                <span className="font-mono text-[11px] text-[#0077e6] dark:text-[#4CC2FF] shrink-0">
                  -o ro
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Abgeschlossene Datenimporte ({state.foreignImportJobs.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verifizierte Migrationen von Read-Only Medien auf native Speicher-Pools
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] text-xs flex-1">
            {state.foreignImportJobs.map((job) => (
              <div key={job.id} className="px-6 py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">
                      {job.sourceLabel} ({job.sourceFs}) → {job.targetPoolName}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                    Ziel: {job.targetPath} · {job.verifyChecksums ? 'Checksum-verifiziert' : 'Standard'}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {job.copiedGb} GB
                  </div>
                  <div className="text-[11px] text-slate-500">{job.completedAt}</div>
                </div>
              </div>
            ))}
            {state.foreignImportJobs.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-500">
                Noch keine Datenimporte durchgeführt.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ================================================================= */}
      {/* 4-STEP DSM DATA IMPORT ASSISTANT MODAL (ASSISTENTEN-UI)           */}
      {/* ================================================================= */}
      {wizardDevice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-wizard-title"
        >
          <div className="w-full max-w-2xl bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.14] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Title Bar */}
            <div className="px-6 py-4 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.09] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[#0077e6] text-white inline-flex items-center justify-center shrink-0">
                  <FolderInput className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3
                    id="import-wizard-title"
                    className="text-sm font-semibold text-slate-900 dark:text-white truncate"
                  >
                    Datenimport-Assistent — {wizardDevice.label} ({wizardDevice.filesystem})
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    Quelle schreibgeschützt (RO): {wizardDevice.devicePath} → {wizardDevice.mountpoint}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={importRunning}
                onClick={() => setWizardDeviceId(null)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
                aria-label="Assistent schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step Indicator */}
            <div className="px-6 py-3 border-b border-slate-100 dark:border-white/[0.08] grid grid-cols-4 gap-2 text-[11px]">
              {(
                [
                  { n: 1, title: '1. Quelle & Ordner' },
                  { n: 2, title: '2. Ziel-Pool' },
                  { n: 3, title: '3. Optionen' },
                  { n: 4, title: '4. Import' },
                ] as const
              ).map((s) => (
                <div
                  key={s.n}
                  className={`pb-1.5 border-b-2 font-medium truncate ${
                    wizardStep === s.n
                      ? 'border-[#0077e6] text-[#0077e6] dark:text-[#4CC2FF]'
                      : wizardStep > s.n
                      ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-white/[0.08] text-slate-400'
                  }`}
                >
                  {s.title}
                </div>
              ))}
            </div>

            {/* Step Content Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs flex-1">
              {/* STEP 1: Source & Folder Selection */}
              {wizardStep === 1 && (
                <>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
                      Warum empfiehlt ArctisOS den Import von {wizardDevice.filesystem}?
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {FS_METADATA[wizardDevice.filesystem].note} Durch das schreibgeschützte
                      Einbinden (<span className="font-mono">-o ro</span>) bleiben Ihre Originaldaten
                      zu 100% unverändert, während der Import sie auf einen geschützten ZFS-, Btrfs-
                      oder XFS-Pool überträgt.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Zu importierende Ordner wählen
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        Ausgewählt: {selectedImportGb} GB ({selectedImportFiles.toLocaleString('de-DE')} Dateien)
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                      {wizardDevice.sampleFolders.map((folder) => {
                        const checked = selectedFolders.includes(folder.name);
                        return (
                          <label
                            key={folder.name}
                            className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedFolders((prev) => [...prev, folder.name]);
                                  } else {
                                    setSelectedFolders((prev) =>
                                      prev.filter((n) => n !== folder.name)
                                    );
                                  }
                                }}
                                className="rounded accent-[#0077e6]"
                              />
                              <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
                              <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                                /{folder.name}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">
                              {folder.sizeGb} GB · {folder.files.toLocaleString('de-DE')} Dateien
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* STEP 2: Destination Pool & Free Space Check */}
              {wizardStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className="block font-semibold text-slate-900 dark:text-white mb-2">
                      Ziel-Speicherpool wählen (ZFS / Btrfs / XFS)
                    </label>
                    <div className="space-y-2">
                      {state.pools.map((pool) => {
                        const free = Math.max(0, pool.totalGb - pool.usedGb);
                        const fits = selectedImportGb <= free;
                        const active = selectedPool?.id === pool.id;
                        return (
                          <button
                            key={pool.id}
                            type="button"
                            onClick={() => setTargetPoolId(pool.id)}
                            className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                              active
                                ? 'border-[#0077e6] bg-[#0077e6]/5 dark:bg-[#4CC2FF]/10'
                                : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {pool.name}{' '}
                                <span className="font-mono font-normal text-slate-500">
                                  ({pool.fsType} · {pool.topology})
                                </span>
                              </div>
                              <div
                                className={`font-mono tabular-nums font-semibold ${
                                  fits
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {(free / 1000).toFixed(2)} TB frei
                              </div>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-1">
                              Mountpoint: {pool.mountpoint} · Kompression: {pool.compression.toUpperCase()}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-500 mb-1">
                      Ziel-Unterverzeichnis auf „{selectedPool?.name}“
                    </label>
                    <div className="flex items-center font-mono">
                      <span className="px-3 py-2 bg-slate-100 dark:bg-[#141414] border border-r-0 border-slate-200 dark:border-white/[0.14] rounded-l-lg text-slate-500">
                        {selectedPool?.mountpoint}/
                      </span>
                      <input
                        type="text"
                        value={targetSubdir}
                        onChange={(e) => setTargetSubdir(e.target.value)}
                        className="flex-1 px-3 py-2 bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-r-lg text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {!hasEnoughSpace && (
                    <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
                      Nicht genügend freier Speicherplatz auf Pool „{selectedPool?.name}“ (benötigt:{' '}
                      {selectedImportGb} GB, verfügbar: {poolFreeGb} GB). Bitte größeren Ziel-Pool wählen.
                    </div>
                  )}
                </div>
              )}

              {/* STEP 3: Verification Options & Arch Linux Command Preview */}
              {wizardStep === 3 && (
                <div className="space-y-4">
                  <div className="space-y-2.5">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={verifyChecksums}
                        onChange={(e) => setVerifyChecksums(e.target.checked)}
                        className="mt-0.5 rounded accent-[#0077e6]"
                      />
                      <span>
                        <span className="font-semibold text-slate-900 dark:text-white block">
                          Bit-für-Bit Prüfsummen-Verifizierung (rsync --checksum)
                        </span>
                        <span className="text-slate-500">
                          Prüft jede übertragene Datei kryptografisch gegen das schreibgeschützte Quell-Laufwerk.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preserveTimestamps}
                        onChange={(e) => setPreserveTimestamps(e.target.checked)}
                        className="mt-0.5 rounded accent-[#0077e6]"
                      />
                      <span>
                        <span className="font-semibold text-slate-900 dark:text-white block">
                          Zeitstempel, Hardlinks &amp; erweiterte Attribute erhalten (-aH --xattrs)
                        </span>
                        <span className="text-slate-500">
                          Erhält Änderungsdaten sowie POSIX-Berechtigungen (bei ext2/ext3/ext4).
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createPreSnapshot}
                        onChange={(e) => setCreatePreSnapshot(e.target.checked)}
                        className="mt-0.5 rounded accent-[#0077e6]"
                      />
                      <span>
                        <span className="font-semibold text-slate-900 dark:text-white block">
                          Sicherheits-Snapshot vor Import auf Ziel-Pool anlegen
                        </span>
                        <span className="text-slate-500">
                          Ermöglicht sofortiges Rollback, falls der Zielordner bereits Daten enthält.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={unmountAfterImport}
                        onChange={(e) => setUnmountAfterImport(e.target.checked)}
                        className="mt-0.5 rounded accent-[#0077e6]"
                      />
                      <span>
                        <span className="font-semibold text-slate-900 dark:text-white block">
                          Fremd-Laufwerk nach erfolgreichem Import sicher aushängen (umount)
                        </span>
                        <span className="text-slate-500">
                          Laufwerk kann danach direkt abgesteckt oder aus dem Hot-Swap-Schacht entnommen werden.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 font-medium mb-1.5">
                      <Terminal className="w-3.5 h-3.5" />
                      Generierte Arch Linux Import-Pipeline
                    </div>
                    <pre className="p-3.5 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1]">
                      {wizardCommandPreview}
                    </pre>
                  </div>
                </div>
              )}

              {/* STEP 4: Live Progress & Completion */}
              {wizardStep === 4 && (
                <div className="py-4 space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {importError
                          ? 'Datenimport mit Fehler beendet'
                          : importFinished
                            ? 'Datenimport erfolgreich abgeschlossen & verifiziert'
                            : 'Daten werden schreibgeschützt gelesen und übertragen...'}
                      </div>
                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                        {wizardDevice.mountpoint} → {selectedPool?.mountpoint}/
                        {targetSubdir.replace(/^\/+|\/+$/g, '')}
                      </div>
                    </div>
                    <span className="text-xl font-mono font-semibold tabular-nums text-[#0077e6] dark:text-[#4CC2FF]">
                      {importProgress}%
                    </span>
                  </div>

                  {importError && (
                    <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 font-mono text-[11px]">
                      {importError}
                    </div>
                  )}

                  <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        importError
                          ? 'bg-red-500'
                          : importFinished
                            ? 'bg-emerald-500'
                            : 'bg-[#0077e6] dark:bg-[#4CC2FF]'
                      }`}
                      style={{ width: `${importProgress}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3 font-mono text-center">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                      <div className="text-[11px] text-slate-500">Übertragen</div>
                      <div className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-white">
                        {isLiveHost
                          ? importBytesText || `${importProgress}%`
                          : `${Math.round((selectedImportGb * importProgress) / 100)} / ${selectedImportGb} GB`}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                      <div className="text-[11px] text-slate-500">
                        {isLiveHost && importSpeedText ? 'Durchsatz' : 'Integrität'}
                      </div>
                      <div className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        {isLiveHost && importSpeedText
                          ? importSpeedText
                          : verifyChecksums
                            ? 'SHA/Checksum OK'
                            : 'Standard'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                      <div className="text-[11px] text-slate-500">Quell-Status</div>
                      <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                        {importFinished && unmountAfterImport ? 'Ausgehängt' : 'Read-Only'}
                      </div>
                    </div>
                  </div>

                  {isLiveHost && importLogs.length > 0 && (
                    <pre className="p-3 rounded-lg bg-[#050505] border border-white/[0.1] text-[11px] font-mono text-slate-300 max-h-36 overflow-y-auto whitespace-pre-wrap">
                      {importLogs.join('\n')}
                    </pre>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer Controls */}
            <div className="px-6 py-3.5 bg-slate-50 dark:bg-[#111111] border-t border-slate-200 dark:border-white/[0.09] flex items-center justify-between gap-3 text-xs">
              <div>
                {wizardStep > 1 && wizardStep < 4 && (
                  <button
                    type="button"
                    onClick={() => setWizardStep((s) => (s - 1) as 1 | 2 | 3)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Zurück
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {wizardStep < 4 && (
                  <button
                    type="button"
                    onClick={() => setWizardDeviceId(null)}
                    className="px-3.5 py-2 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Abbrechen
                  </button>
                )}

                {wizardStep === 1 && (
                  <button
                    type="button"
                    disabled={selectedFolders.length === 0}
                    onClick={() => setWizardStep(2)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0077e6] rounded-lg disabled:opacity-50"
                  >
                    Weiter: Ziel-Pool
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                {wizardStep === 2 && (
                  <button
                    type="button"
                    disabled={!hasEnoughSpace}
                    onClick={() => setWizardStep(3)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0077e6] rounded-lg disabled:opacity-50"
                  >
                    Weiter: Optionen
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                {wizardStep === 3 && (
                  <button
                    type="button"
                    onClick={handleStartImport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] rounded-lg"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                    Import jetzt starten ({selectedImportGb} GB)
                  </button>
                )}

                {wizardStep === 4 && (
                  <button
                    type="button"
                    disabled={importRunning}
                    onClick={() => setWizardDeviceId(null)}
                    className="px-4 py-2 font-semibold text-white bg-[#0077e6] rounded-lg disabled:opacity-50"
                  >
                    Fertigstellen
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ADD FOREIGN DRIVE / PARTITION MODAL (FAT32/NTFS/ReFS/ext2-4)      */}
      {/* ================================================================= */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.14] rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Fremd-Partition schreibgeschützt (RO) einbinden
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddForeignDevice} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Gerätepfad</label>
                  <input
                    type="text"
                    required
                    value={newPath}
                    onChange={(e) => setNewPath(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Dateisystem (RO)</label>
                  <select
                    value={newFs}
                    onChange={(e) => setNewFs(e.target.value as ForeignFilesystemType)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="UFS">UFS (FreeNAS 0.6x / FreeBSD RO)</option>
                    <option value="VMFS">VMFS (VMware ESXi 3/5/6 RO)</option>
                    <option value="NTFS">NTFS (ntfs3)</option>
                    <option value="ReFS">ReFS (refs-fuse RO)</option>
                    <option value="FAT32">FAT32 (vfat)</option>
                    <option value="ext4">ext4 (ro,noload)</option>
                    <option value="ext3">ext3 (ro,noload)</option>
                    <option value="ext2">ext2 (ro)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Volume-Label</label>
                <input
                  type="text"
                  required
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Modell</label>
                  <input
                    type="text"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Anschluss</label>
                  <select
                    value={newBus}
                    onChange={(e) =>
                      setNewBus(e.target.value as ForeignMountDevice['busType'])
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="USB 3.2 Gen 2">USB 3.2 Gen 2</option>
                    <option value="SATA Hot-Swap">SATA Hot-Swap</option>
                    <option value="eSATA / SAS">eSATA / SAS</option>
                    <option value="USB-C NVMe Adapter">USB-C NVMe Adapter</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Kapazität (GB)</label>
                  <input
                    type="number"
                    min={16}
                    value={newCapGb}
                    onChange={(e) => setNewCapGb(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Belegt (GB)</label>
                  <input
                    type="number"
                    min={1}
                    value={newUsedGb}
                    onChange={(e) => setNewUsedGb(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-slate-500"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0077e6] rounded-lg"
                >
                  Schreibgeschützt einbinden (RO)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
