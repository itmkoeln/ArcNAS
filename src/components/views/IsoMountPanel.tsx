import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Disc,
  FileCode2,
  FolderOpen,
  FolderPlus,
  HardDrive,
  RefreshCw,
  Search,
  Settings2,
  Share2,
  ShieldAlert,
  Unplug,
} from 'lucide-react';
import {
  BinSectorMode,
  DiscoveredIsoImage,
  IsoMountMode,
  IsoMountRecord,
  IsoMountShareOption,
  IsoMountStatus,
  NasState,
  OpticalImageFormat,
  OpticalImageInspection,
  SmbShare,
} from '../../types/nas';
import {
  fetchLiveIsoMountsStatus,
  inspectLiveIsoImage,
  LiveConnectionMode,
  mountLiveIsoImage,
  unmountLiveIsoImage,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, DsmWizardStep, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface IsoMountPanelProps {
  state: NasState;
  onAddSmbShare: (share: SmbShare) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const OPTICAL_EXT_RE = /\.(iso|udf|cue|bin)$/i;
const CUE_BIN_EXT_RE = /\.(cue|bin)$/i;

const WIZARD_STEPS: DsmWizardStep[] = [
  {
    id: 'source',
    title: 'Abbild auswählen',
    subtitle: 'ISO, UDF, CUE oder BIN wählen & Tracks prüfen',
  },
  {
    id: 'target',
    title: 'Modus & Zielpfad',
    subtitle: 'Share-Unterordner oder virtuelles Laufwerk',
  },
  {
    id: 'options',
    title: 'Mount-Optionen',
    subtitle: 'Dateisystem, Zeichensatz & CUE/BIN-Sektorlayout',
  },
  {
    id: 'summary',
    title: 'Zusammenfassung',
    subtitle: 'Einstellungen prüfen und schreibgeschützt einhängen',
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

function getOpticalFormat(filePath: string): OpticalImageFormat {
  const m = filePath.trim().match(/\.(iso|udf|cue|bin)$/i);
  return (m ? m[1].toLowerCase() : 'iso') as OpticalImageFormat;
}

function deriveSlugFromIso(filePath: string): string {
  const base = filePath.split('/').pop() || 'iso_mount';
  return (
    base
      .replace(/\.(iso|udf|cue|bin)$/i, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/^\.+/, '')
      .slice(0, 48) || 'iso_mount'
  );
}

const PREVIEW_ISO_MOUNTS: IsoMountRecord[] = [
  {
    id: 'iso-prev-drive',
    isoPath: '/srv/tank/isos/archlinux-2026.12-x86_64.iso',
    sourceFormat: 'iso',
    fileName: 'archlinux-2026.12-x86_64.iso',
    mountMode: 'drive',
    mountpoint: '/mnt/iso-drives/archlinux-2026.12',
    shareName: null,
    sharePath: null,
    subfolderName: 'archlinux-2026.12',
    loopDevice: '/dev/loop0',
    detectedFs: 'iso9660',
    sizeBytes: 1.15 * 1024 ** 3,
    mounted: true,
    mountedAt: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
    options: {
      fsType: 'auto',
      charset: 'utf8',
      rockRidge: true,
      joliet: true,
      unhide: false,
      allowAllUsers: true,
      persistOnBoot: true,
    },
  },
  {
    id: 'iso-prev-share',
    isoPath: '/srv/tank/isos/Win11_24H2_German_x64.iso',
    sourceFormat: 'iso',
    fileName: 'Win11_24H2_German_x64.iso',
    mountMode: 'share-folder',
    mountpoint: '/srv/tank/software/Win11_24H2_ISO',
    shareName: 'software',
    sharePath: '/srv/tank/software',
    subfolderName: 'Win11_24H2_ISO',
    loopDevice: '/dev/loop1',
    detectedFs: 'udf',
    sizeBytes: 5.42 * 1024 ** 3,
    mounted: true,
    mountedAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
    options: {
      fsType: 'udf',
      charset: 'utf8',
      rockRidge: true,
      joliet: true,
      unhide: false,
      allowAllUsers: true,
      persistOnBoot: false,
    },
  },
  {
    id: 'iso-prev-cuebin',
    isoPath: '/srv/tank/archive/retro-workstation-disc1.cue',
    companionPath: '/srv/tank/archive/retro-workstation-disc1.bin',
    sourceFormat: 'cue',
    cueTrackNumber: 1,
    sectorMode: 'MODE1/2352',
    fileName: 'retro-workstation-disc1.cue',
    mountMode: 'share-folder',
    mountpoint: '/srv/tank/software/retro-workstation-disc1',
    shareName: 'software',
    sharePath: '/srv/tank/software',
    subfolderName: 'retro-workstation-disc1',
    loopDevice: '/dev/loop2',
    detectedFs: 'iso9660',
    sizeBytes: 648 * 1024 ** 2,
    mounted: true,
    mountedAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    options: {
      fsType: 'iso9660',
      charset: 'utf8',
      rockRidge: true,
      joliet: true,
      unhide: false,
      allowAllUsers: true,
      persistOnBoot: false,
      cueTrack: 1,
      binSectorMode: 'auto',
    },
  },
];

const PREVIEW_DISCOVERED_ISOS: DiscoveredIsoImage[] = [
  {
    path: '/srv/tank/isos/archlinux-2026.12-x86_64.iso',
    name: 'archlinux-2026.12-x86_64.iso',
    format: 'iso',
    sizeBytes: 1.15 * 1024 ** 3,
    mtimeIso: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    mounted: true,
  },
  {
    path: '/srv/tank/isos/Win11_24H2_German_x64.iso',
    name: 'Win11_24H2_German_x64.iso',
    format: 'iso',
    sizeBytes: 5.42 * 1024 ** 3,
    mtimeIso: new Date(Date.now() - 10 * 3600 * 1000).toISOString(),
    mounted: true,
  },
  {
    path: '/srv/tank/archive/retro-workstation-disc1.cue',
    name: 'retro-workstation-disc1.cue',
    format: 'cue',
    sizeBytes: 214,
    mtimeIso: new Date(Date.now() - 14 * 3600 * 1000).toISOString(),
    mounted: true,
  },
  {
    path: '/srv/tank/archive/cad-suite-1999.cue',
    name: 'cad-suite-1999.cue',
    format: 'cue',
    sizeBytes: 312,
    mtimeIso: new Date(Date.now() - 19 * 3600 * 1000).toISOString(),
    mounted: false,
  },
  {
    path: '/srv/tank/archive/cad-suite-1999.bin',
    name: 'cad-suite-1999.bin',
    format: 'bin',
    companionCuePath: '/srv/tank/archive/cad-suite-1999.cue',
    sizeBytes: 682 * 1024 ** 2,
    mtimeIso: new Date(Date.now() - 19 * 3600 * 1000).toISOString(),
    mounted: false,
  },
  {
    path: '/srv/tank/isos/proxmox-ve_8.3-1.iso',
    name: 'proxmox-ve_8.3-1.iso',
    format: 'iso',
    sizeBytes: 1.48 * 1024 ** 3,
    mtimeIso: new Date(Date.now() - 28 * 3600 * 1000).toISOString(),
    mounted: false,
  },
];

function buildPreviewInspection(filePath: string, forcedMode: BinSectorMode): OpticalImageInspection {
  const fmt = getOpticalFormat(filePath);
  const fileName = filePath.split('/').pop() || 'image.cue';
  if (fmt === 'iso' || fmt === 'udf') {
    return {
      ok: true,
      format: fmt,
      sourcePath: filePath,
      fileName,
      sizeBytes: 1.48 * 1024 ** 3,
      needsConversion: false,
      companionPath: null,
      detectedSectorMode: null,
      defaultTrackNumber: null,
      tracks: [],
    };
  }
  const modeLabel =
    forcedMode === 'mode2_2352'
      ? 'MODE2/2352'
      : forcedMode === 'mode2_2336'
      ? 'MODE2/2336'
      : forcedMode === 'mode1_2048'
      ? 'MODE1/2048'
      : 'MODE1/2352';
  const sectorSize =
    forcedMode === 'mode2_2336' ? 2336 : forcedMode === 'mode1_2048' ? 2048 : 2352;
  const dataOffset =
    forcedMode === 'mode2_2352'
      ? 24
      : forcedMode === 'mode2_2336'
      ? 8
      : forcedMode === 'mode1_2048'
      ? 0
      : 16;
  const companion =
    fmt === 'cue'
      ? filePath.replace(/\.cue$/i, '.bin')
      : filePath.replace(/\.bin$/i, '.cue');
  return {
    ok: true,
    format: fmt,
    sourcePath: filePath,
    fileName,
    sizeBytes: 682 * 1024 ** 2,
    needsConversion: sectorSize !== 2048,
    companionPath: companion,
    detectedSectorMode: modeLabel,
    defaultTrackNumber: 1,
    tracks: [
      {
        trackNumber: 1,
        mode: modeLabel,
        modeKey: forcedMode === 'auto' ? 'mode1_2352' : forcedMode,
        isDataTrack: true,
        sectorSize,
        dataOffset,
        startSector: 0,
        endSector: 280000,
        sectorCount: 280000,
        sizeBytes: 280000 * 2048,
        binPath: fmt === 'cue' ? companion : filePath,
      },
      ...(fmt === 'cue'
        ? [
            {
              trackNumber: 2,
              mode: 'AUDIO',
              modeKey: 'audio',
              isDataTrack: false,
              sectorSize: 2352,
              dataOffset: 0,
              startSector: 280000,
              endSector: 304000,
              sectorCount: 24000,
              sizeBytes: 24000 * 2352,
              binPath: companion,
            },
          ]
        : []),
    ],
  };
}

export const IsoMountPanel: React.FC<IsoMountPanelProps> = ({
  state,
  onAddSmbShare,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState(0);

  const fallbackShares = useMemo<IsoMountShareOption[]>(() => {
    const seen = new Set<string>();
    const list: IsoMountShareOption[] = [];
    for (const s of state.smbShares) {
      if (!s.path || seen.has(s.path)) continue;
      seen.add(s.path);
      list.push({ name: s.name, path: s.path, kind: 'smb' });
    }
    for (const p of state.pools) {
      if (!p.mountpoint || p.mountpoint === '/' || seen.has(p.mountpoint)) continue;
      seen.add(p.mountpoint);
      list.push({ name: p.name, path: p.mountpoint, kind: 'pool' });
    }
    return list;
  }, [state.smbShares, state.pools]);

  const [status, setStatus] = useState<IsoMountStatus>(() => ({
    ok: true,
    driveMountRoot: '/mnt/iso-drives',
    cueBinCacheDir: '/var/cache/arctisos/cuebin-iso',
    tools: {
      mount: true,
      losetup: true,
      blkid: true,
      cueBinNative: true,
      bchunk: false,
    },
    shares: fallbackShares,
    mounts: isLiveHost ? [] : PREVIEW_ISO_MOUNTS,
    discoveredIsos: isLiveHost ? [] : PREVIEW_DISCOVERED_ISOS,
  }));

  const availableShares = status.shares.length > 0 ? status.shares : fallbackShares;

  // Mount wizard form state
  const [isoPath, setIsoPath] = useState(
    isLiveHost ? '' : '/srv/tank/archive/cad-suite-1999.cue'
  );
  const [mountMode, setMountMode] = useState<IsoMountMode>('share-folder');
  const [driveName, setDriveName] = useState('cad-suite-1999');
  const [selectedSharePath, setSelectedSharePath] = useState(
    () => fallbackShares[0]?.path || '/srv/tank/media'
  );
  const [subfolderName, setSubfolderName] = useState('cad-suite-1999');

  // ISO / CUE / BIN Mount Options
  const [fsType, setFsType] = useState<'auto' | 'iso9660' | 'udf'>('auto');
  const [charset, setCharset] = useState<'utf8' | 'iso8859-1' | 'default'>('utf8');
  const [rockRidge, setRockRidge] = useState(true);
  const [joliet, setJoliet] = useState(true);
  const [unhide, setUnhide] = useState(false);
  const [allowAllUsers, setAllowAllUsers] = useState(true);
  const [uidInput, setUidInput] = useState('');
  const [gidInput, setGidInput] = useState('');
  const [persistOnBoot, setPersistOnBoot] = useState(false);
  const [removeFolderOnUnmount, setRemoveFolderOnUnmount] = useState(true);
  const [binSectorMode, setBinSectorMode] = useState<BinSectorMode>('auto');
  const [cueTrack, setCueTrack] = useState<number>(1);
  const [inspection, setInspection] = useState<OpticalImageInspection | null>(() =>
    isLiveHost ? null : buildPreviewInspection('/srv/tank/archive/cad-suite-1999.cue', 'auto')
  );

  const isCueOrBin = CUE_BIN_EXT_RE.test(isoPath.trim());

  const refreshStatus = useCallback(async () => {
    if (!isLiveHost) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchLiveIsoMountsStatus(adminToken);
      setStatus(next);
      if (next.shares.length > 0) {
        setSelectedSharePath((prev) =>
          next.shares.some((s) => s.path === prev) ? prev : next.shares[0].path
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Admin-Anmeldung erforderlich, um aktive ISO/CUE/BIN-Mounts vom Host zu laden.');
      } else {
        setError(err instanceof Error ? err.message : 'Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLiveHost, onRequireAuth]);

  useEffect(() => {
    if (isLiveHost) {
      void refreshStatus();
    }
  }, [isLiveHost, refreshStatus]);

  const runInspect = useCallback(
    async (targetPath: string, modeOverride: BinSectorMode = binSectorMode) => {
      const clean = targetPath.trim();
      if (!OPTICAL_EXT_RE.test(clean)) {
        setInspection(null);
        return;
      }
      if (!isLiveHost) {
        const prevInsp = buildPreviewInspection(clean, modeOverride);
        setInspection(prevInsp);
        if (prevInsp.defaultTrackNumber) setCueTrack(prevInsp.defaultTrackNumber);
        return;
      }
      setInspectBusy(true);
      setError(null);
      try {
        const result = await inspectLiveIsoImage(adminToken, {
          isoPath: clean,
          binSectorMode: modeOverride,
        });
        setInspection(result);
        if (result.defaultTrackNumber) setCueTrack(result.defaultTrackNumber);
      } catch (err) {
        setInspection(null);
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          setError(err instanceof Error ? err.message : 'Track-Analyse fehlgeschlagen.');
        }
      } finally {
        setInspectBusy(false);
      }
    },
    [adminToken, binSectorMode, isLiveHost, onRequireAuth]
  );

  const handleSelectDiscoveredIso = (iso: DiscoveredIsoImage) => {
    setIsoPath(iso.path);
    const slug = deriveSlugFromIso(iso.path);
    setDriveName(slug);
    setSubfolderName(slug);
    if (CUE_BIN_EXT_RE.test(iso.path)) {
      void runInspect(iso.path, binSectorMode);
    } else {
      setInspection(null);
    }
  };

  const selectedShareObj = availableShares.find((s) => s.path === selectedSharePath) || null;
  const previewTargetPath =
    mountMode === 'drive'
      ? `${status.driveMountRoot}/${driveName.trim() || deriveSlugFromIso(isoPath)}`
      : `${selectedSharePath.replace(/\/+$/, '')}/${subfolderName.trim() || deriveSlugFromIso(isoPath)}`;

  const dataTracks = useMemo(
    () => (inspection?.tracks || []).filter((t) => t.isDataTrack),
    [inspection]
  );

  const canProceedCurrentStep = useMemo(() => {
    if (wizardStep === 0) {
      return OPTICAL_EXT_RE.test(isoPath.trim());
    }
    if (wizardStep === 1) {
      if (mountMode === 'share-folder') {
        return Boolean(selectedSharePath && (subfolderName.trim() || deriveSlugFromIso(isoPath)));
      }
      return Boolean(driveName.trim() || deriveSlugFromIso(isoPath));
    }
    return OPTICAL_EXT_RE.test(isoPath.trim());
  }, [wizardStep, isoPath, mountMode, selectedSharePath, subfolderName, driveName]);

  const handleExecuteMount = async () => {
    const cleanIso = isoPath.trim();
    if (!cleanIso || !OPTICAL_EXT_RE.test(cleanIso)) {
      onNotify('Bitte eine gültige .iso-, .udf-, .cue- oder .bin-Datei auswählen.');
      return;
    }
    if (mountMode === 'share-folder' && !selectedSharePath) {
      onNotify('Bitte einen Ziel-Share auswählen.');
      return;
    }

    const parsedUid = uidInput.trim() !== '' ? Number(uidInput.trim()) : null;
    const parsedGid = gidInput.trim() !== '' ? Number(gidInput.trim()) : null;
    const fmt = getOpticalFormat(cleanIso);

    if (!isLiveHost) {
      if (status.mounts.some((m) => m.mountpoint === previewTargetPath)) {
        onNotify(`Unter ${previewTargetPath} ist bereits ein Abbild eingehängt.`);
        return;
      }
      const nextLoopIdx = status.mounts.length;
      const created: IsoMountRecord = {
        id: `iso-${Date.now()}`,
        isoPath: cleanIso,
        sourceFormat: fmt,
        companionPath: inspection?.companionPath || null,
        cueTrackNumber: isCueOrBin ? cueTrack : null,
        sectorMode: isCueOrBin
          ? inspection?.detectedSectorMode || (binSectorMode === 'auto' ? 'MODE1/2352' : binSectorMode.toUpperCase())
          : null,
        fileName: cleanIso.split('/').pop() || 'image.iso',
        mountMode,
        mountpoint: previewTargetPath,
        shareName: mountMode === 'share-folder' ? selectedShareObj?.name || 'share' : null,
        sharePath: mountMode === 'share-folder' ? selectedSharePath : null,
        subfolderName:
          mountMode === 'share-folder'
            ? subfolderName.trim() || deriveSlugFromIso(cleanIso)
            : driveName.trim() || deriveSlugFromIso(cleanIso),
        loopDevice: `/dev/loop${nextLoopIdx}`,
        detectedFs: fsType === 'auto' ? 'iso9660' : fsType,
        sizeBytes: inspection?.sizeBytes || 1.5 * 1024 ** 3,
        mounted: true,
        mountedAt: new Date().toISOString(),
        options: {
          fsType,
          charset,
          rockRidge,
          joliet,
          unhide,
          allowAllUsers,
          uid: parsedUid,
          gid: parsedGid,
          persistOnBoot,
          cueTrack: isCueOrBin ? cueTrack : null,
          binSectorMode: isCueOrBin ? binSectorMode : undefined,
        },
      };
      setStatus((prev) => ({
        ...prev,
        mounts: [created, ...prev.mounts],
        discoveredIsos: prev.discoveredIsos.map((d) =>
          d.path === cleanIso ? { ...d, mounted: true } : d
        ),
      }));
      setWizardStep(0);
      onNotify(
        mountMode === 'share-folder'
          ? `Abbild „${created.fileName}“ (${fmt.toUpperCase()}) als Ordner unter Share „${created.shareName}“ (${created.mountpoint}) eingehängt.`
          : `Abbild „${created.fileName}“ (${fmt.toUpperCase()}) als virtuelles Laufwerk unter ${created.mountpoint} eingehängt.`
      );
      return;
    }

    setBusyKey('mount');
    setError(null);
    try {
      const res = await mountLiveIsoImage(adminToken, {
        isoPath: cleanIso,
        mountMode,
        driveName: mountMode === 'drive' ? driveName.trim() || undefined : undefined,
        shareName: mountMode === 'share-folder' ? selectedShareObj?.name : undefined,
        sharePath: mountMode === 'share-folder' ? selectedSharePath : undefined,
        subfolderName: mountMode === 'share-folder' ? subfolderName.trim() || undefined : undefined,
        fsType,
        charset,
        rockRidge,
        joliet,
        unhide,
        allowAllUsers,
        uid: parsedUid,
        gid: parsedGid,
        persistOnBoot,
        cueTrack: isCueOrBin ? cueTrack : undefined,
        binSectorMode: isCueOrBin ? binSectorMode : undefined,
      });
      onNotify(res.message);
      setWizardStep(0);
      await refreshStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'Einhängen fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnmount = async (mount: IsoMountRecord) => {
    if (!isLiveHost) {
      setStatus((prev) => ({
        ...prev,
        mounts: prev.mounts.filter((m) => m.id !== mount.id),
        discoveredIsos: prev.discoveredIsos.map((d) =>
          d.path === mount.isoPath ? { ...d, mounted: false } : d
        ),
      }));
      onNotify(`Abbild-Mount unter ${mount.mountpoint} ausgehängt.`);
      return;
    }
    setBusyKey(mount.id);
    setError(null);
    try {
      const res = await unmountLiveIsoImage(adminToken, {
        mountpoint: mount.mountpoint,
        removeFolder: removeFolderOnUnmount,
      });
      onNotify(res.message);
      await refreshStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'Aushängen fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleShareDriveAsSmb = (mount: IsoMountRecord) => {
    const shareName = `iso-${(mount.subfolderName || 'drive').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 24)}`;
    onAddSmbShare({
      id: `smb-iso-${Date.now()}`,
      name: shareName,
      path: mount.mountpoint,
      comment: `Optisches Laufwerk (${mount.fileName}) · Schreibgeschützt`,
      enabled: true,
      readonly: true,
      browseable: true,
      guestOk: false,
      encryption: 'desired',
      recycleBin: false,
      shadowCopies: false,
      timeMachine: false,
      multichannelOverride: false,
      validUsers: ['@nas-users', 'admin'],
      activeClients: 0,
    });
    onNotify(`Schreibgeschützte SMB-Freigabe „${shareName}“ für ${mount.mountpoint} angelegt.`);
  };

  const driveMountsCount = status.mounts.filter((m) => m.mountMode === 'drive').length;
  const shareMountsCount = status.mounts.filter((m) => m.mountMode === 'share-folder').length;
  const cueBinCount = status.discoveredIsos.filter((d) => CUE_BIN_EXT_RE.test(d.path)).length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Optisches ISO/UDF/CUE-Mount-Studio"
        subtitle="Read-Only Loop- & CDEmu-Einbindung von ISO-, UDF-, CUE- und BIN-Abbildern inkl. SMB-Freigabe."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-iso-mounts-status.txt"
        buildReportText={() =>
          [
            `ArctisOS ISO/UDF/CUE Mount-Bericht`,
            `Aktive Mounts: ${status.mounts.length} (${driveMountsCount} Laufwerk · ${shareMountsCount} Share-Ordner)`,
            `Gefundene Abbilder: ${status.discoveredIsos.length} (davon CUE/BIN: ${cueBinCount})`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktive Mounts',
            value: `${status.mounts.length}`,
            sublabel: `${driveMountsCount} Laufwerk · ${shareMountsCount} Share`,
            tone: status.mounts.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'Erkannte Abbilder',
            value: `${status.discoveredIsos.length}`,
            sublabel: `${cueBinCount} CUE/BIN · ISO/UDF`,
          },
          {
            label: 'Ziel-Freigaben',
            value: `${fallbackShares.length}`,
            sublabel: 'Verfügbare SMB-Mount-Ziele',
          },
          {
            label: 'Assistenten-Schritt',
            value: `${wizardStep + 1} / ${WIZARD_STEPS.length}`,
            sublabel: WIZARD_STEPS[wizardStep]?.title || 'Bereit',
          },
        ]}
        templates={[
          {
            id: 'iso-wizard-start',
            title: 'Mount-Assistent auf Schritt 1 setzen',
            description: 'Springt zur Abbild-Auswahl (ISO, UDF, CUE/BIN) und Track-Prüfung.',
            actionLabel: 'Abbild wählen',
            onApply: () => {
              setWizardStep(0);
              onNotify('ISO-Mount-Assistent auf Schritt 1 (Abbild auswählen) gesetzt.');
            },
          },
          {
            id: 'iso-check-mounts',
            title: 'Mount-Übersicht prüfen',
            description: 'Zeigt die Zusammenfassung aller aktuell eingebundenen optischen Abbilder.',
            actionLabel: 'Status melden',
            onApply: () =>
              onNotify(
                `${status.mounts.length} aktive Abbild-Mounts (${driveMountsCount} Laufwerk, ${shareMountsCount} Share-Ordner).`
              ),
          },
          {
            id: 'iso-wizard-step2',
            title: 'Direkt zu Ziel- & Share-Optionen',
            description: 'Wechselt im Mount-Assistenten auf die Zielordner- und Freigabe-Konfiguration.',
            actionLabel: 'Schritt 2 öffnen',
            onApply: () => setWizardStep(Math.min(1, WIZARD_STEPS.length - 1)),
          },
        ]}
        expertChecks={[
          {
            id: 'iso-loop-mount',
            title: 'ISO/UDF schreibgeschützt per Loop-Device mounten',
            description: 'Bindet ein Abbild sicher mit ro,loop,noexec,nosuid,nodev ein.',
            command: 'sudo mount -o ro,loop,noexec,nosuid,nodev /srv/tank/isos/image.iso /mnt/iso-mount',
          },
          {
            id: 'iso-losetup-list',
            title: 'Aktive Loop-Devices & Backing-Files prüfen',
            description: 'Listet alle gemounteten Loop-Geräte und deren Abbildpfade auf.',
            command: 'losetup -a',
          },
          {
            id: 'iso-cdemu-status',
            title: 'CDEmu virtuelle Laufwerke (CUE/BIN) abfragen',
            description: 'Prüft geladene Multi-Track-Images im CDEmu-Daemon.',
            command: 'cdemu status',
          },
        ]}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Aktive Abbild-Mounts</span>
            <Disc className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {status.mounts.length}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500">
            {driveMountsCount} Laufwerk(e) · {shareMountsCount} Share-Ordner
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Gefundene Abbilder</span>
            <FolderOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {status.discoveredIsos.length}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500">
            ISO · UDF · CUE/BIN ({cueBinCount})
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Verfügbare Ziel-Shares</span>
            <FolderPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {availableShares.length}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Direkt als Unterordner im Share einhängbar
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Loop &amp; CUE/BIN-Engine</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
            Nativ (2352 / 2336 / 2048 B)
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500">
            mount: {status.tools.mount ? 'OK' : 'fehlt'} · losetup:{' '}
            {status.tools.losetup ? 'OK' : 'fehlt'}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* DSM / QNAP Style Step-by-Step ISO / UDF / CUE / BIN Mount Wizard */}
      <DsmQnapWizard
        variant="inline"
        title="Optisches Abbild einhängen — Assistent (ISO · UDF · CUE · BIN)"
        subtitle="Führt schrittweise durch Abbild-Auswahl, CUE/BIN-Track-Prüfung, Ziel-Modus (Share-Ordner oder Laufwerk) und Mount-Optionen."
        icon={<Disc className="w-5 h-5" />}
        steps={WIZARD_STEPS}
        currentStep={wizardStep}
        onStepChange={setWizardStep}
        canProceed={canProceedCurrentStep}
        busy={busyKey === 'mount'}
        submitLabel={
          mountMode === 'share-folder'
            ? 'Als Share-Ordner einhängen'
            : 'Als virtuelles Laufwerk einhängen'
        }
        busyLabel={isCueOrBin ? 'Extrahiere CUE/BIN & hänge ein…' : 'Hänge Abbild ein…'}
        onSubmit={() => void handleExecuteMount()}
        footerHint={
          <span>
            Zielpfad: <strong className="font-mono text-slate-700 dark:text-slate-200">{previewTargetPath}</strong>
          </span>
        }
      >
        {/* STEP 1: Source Image Selection + CUE/BIN Track Inspector */}
        {wizardStep === 0 && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[260px]">
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Pfad zur .iso-, .udf-, .cue- oder .bin-Datei
                </label>
                <input
                  type="text"
                  value={isoPath}
                  onChange={(e) => {
                    const val = e.target.value;
                    setIsoPath(val);
                    if (OPTICAL_EXT_RE.test(val)) {
                      const slug = deriveSlugFromIso(val);
                      setDriveName(slug);
                      setSubfolderName(slug);
                    }
                  }}
                  placeholder="/srv/tank/archive/disc1.cue oder /srv/tank/isos/windows11.iso"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              {isCueOrBin && (
                <button
                  type="button"
                  disabled={inspectBusy}
                  onClick={() => void runInspect(isoPath, binSectorMode)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 font-medium border border-[#0067C0]/40 dark:border-[#4CC2FF]/40 text-[#0067C0] dark:text-[#4CC2FF] rounded-lg hover:bg-[#0067C0]/10 disabled:opacity-50"
                >
                  <Search className={`w-3.5 h-3.5 ${inspectBusy ? 'animate-spin' : ''}`} />
                  CUE/BIN prüfen
                </button>
              )}
              <button
                type="button"
                onClick={() => void refreshStatus()}
                disabled={loading || !isLiveHost}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Pools scannen
              </button>
            </div>

            {/* CUE/BIN Track Inspection Summary */}
            {isCueOrBin && inspection && (
              <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-[#0B1622] border border-sky-200 dark:border-[#4CC2FF]/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <FileCode2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    CUE/BIN-Analyse: {inspection.format.toUpperCase()} ·{' '}
                    {inspection.detectedSectorMode || 'Automatisch'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {inspection.needsConversion
                      ? 'Sektor-Extraktion (2352/2336 → 2048 B ISO-Cache)'
                      : 'Direkter Loop-Mount (2048 B Sektoren)'}
                  </span>
                </div>
                {inspection.companionPath && (
                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all">
                    Partnerdatei erkannt: <strong className="text-slate-800 dark:text-slate-200">{inspection.companionPath}</strong>
                  </div>
                )}
                {inspection.tracks.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {inspection.tracks.map((tr) => {
                      const selected = tr.isDataTrack && cueTrack === tr.trackNumber;
                      return (
                        <button
                          key={tr.trackNumber}
                          type="button"
                          disabled={!tr.isDataTrack}
                          onClick={() => setCueTrack(tr.trackNumber)}
                          className={`text-left px-3 py-2 rounded-lg border font-mono text-[11px] flex items-center justify-between gap-2 ${
                            !tr.isDataTrack
                              ? 'border-slate-200/70 dark:border-white/[0.06] text-slate-400 cursor-not-allowed opacity-65'
                              : selected
                              ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span>
                            Track {String(tr.trackNumber).padStart(2, '0')} · {tr.mode}
                          </span>
                          <span>
                            {tr.isDataTrack ? formatBytes(tr.sizeBytes) : 'Audio (kein FS)'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Discovered Images Grid */}
            {status.discoveredIsos.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  Erkannte Abbilder auf NAS-Pools &amp; libvirt (Klick übernimmt Pfad)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                  {status.discoveredIsos.map((iso) => {
                    const fmt = (iso.format || getOpticalFormat(iso.path)).toUpperCase();
                    return (
                      <button
                        key={iso.path}
                        type="button"
                        onClick={() => handleSelectDiscoveredIso(iso)}
                        className={`text-left px-3 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                          isoPath === iso.path
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12'
                            : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                fmt === 'CUE' || fmt === 'BIN'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#0067C0]/12 text-[#0067C0] dark:text-[#4CC2FF]'
                              }`}
                            >
                              {fmt}
                            </span>
                            <span className="truncate">{iso.name}</span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 truncate mt-0.5">
                            {iso.path}
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono text-[11px]">
                          <div className="text-slate-700 dark:text-slate-200">
                            {formatBytes(iso.sizeBytes)}
                          </div>
                          <div
                            className={
                              iso.mounted
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-slate-400'
                            }
                          >
                            {iso.mounted ? 'EINGEHÄNGT' : 'Bereit'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: Target Mode & Destination Folder */}
        {wizardStep === 1 && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMountMode('share-folder')}
                className={`p-4 text-left rounded-xl border transition-colors flex items-start gap-3 ${
                  mountMode === 'share-folder'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12'
                    : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                }`}
              >
                <FolderPlus className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white text-sm">
                    Als Ordner unterhalb eines Shares einhängen
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Legt einen leeren Unterordner in einer vorhandenen SMB-/Pool-Freigabe an und hängt das Abbild direkt darin ein — sofort für alle Netzwerk-Clients durchsuchbar.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMountMode('drive')}
                className={`p-4 text-left rounded-xl border transition-colors flex items-start gap-3 ${
                  mountMode === 'drive'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12'
                    : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                }`}
              >
                <HardDrive className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white text-sm">
                    Als virtuelles Laufwerk einhängen
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Stellt das Abbild über <span className="font-mono">/dev/loopX</span> als eigenes virtuelles optisches Laufwerk unter <span className="font-mono">{status.driveMountRoot}/&lt;Name&gt;</span> bereit.
                  </p>
                </div>
              </button>
            </div>

            {mountMode === 'share-folder' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                    Ziel-Share auswählen
                  </label>
                  <select
                    value={selectedSharePath}
                    onChange={(e) => setSelectedSharePath(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  >
                    {availableShares.map((s) => (
                      <option key={s.path} value={s.path}>
                        {s.name} ({s.path})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                    Unterordner-Name im Share
                  </label>
                  <input
                    type="text"
                    value={subfolderName}
                    onChange={(e) => setSubfolderName(e.target.value)}
                    placeholder="z. B. Win11_Setup_ISO"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Virtueller Laufwerksname (unter <span className="font-mono">{status.driveMountRoot}/</span>)
                </label>
                <input
                  type="text"
                  value={driveName}
                  onChange={(e) => setDriveName(e.target.value)}
                  placeholder="z. B. archlinux_2026"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0D1015] border border-slate-200 dark:border-white/[0.08] font-mono text-[11px] text-slate-600 dark:text-slate-300">
              Resultierender Mountpoint:{' '}
              <strong className="text-slate-900 dark:text-white">{previewTargetPath}</strong>
            </div>
          </div>
        )}

        {/* STEP 3: Mount & CUE/BIN Sector Options */}
        {wizardStep === 2 && (
          <div className="space-y-4 text-xs">
            {isCueOrBin && (
              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/30 space-y-3">
                <div className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <FileCode2 className="w-4 h-4" />
                  CUE / BIN Sektor- &amp; Track-Optionen
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1">
                      BIN Sektor-Geometrie
                    </label>
                    <select
                      value={binSectorMode}
                      onChange={(e) => {
                        const nextMode = e.target.value as BinSectorMode;
                        setBinSectorMode(nextMode);
                        void runInspect(isoPath, nextMode);
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value="auto">Automatisch erkennen (Empfohlen)</option>
                      <option value="mode1_2352">MODE1/2352 (Standard Daten-CD, +16 B)</option>
                      <option value="mode2_2352">MODE2/2352 (CD-ROM XA / Form 1, +24 B)</option>
                      <option value="mode2_2336">MODE2/2336 (Roh-XA ohne Sync, +8 B)</option>
                      <option value="mode1_2048">MODE1/2048 (Direkter Loop-Mount, 0 B)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1">
                      Daten-Track (bei Multi-Track-CUE)
                    </label>
                    {dataTracks.length > 0 ? (
                      <select
                        value={cueTrack}
                        onChange={(e) => setCueTrack(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                      >
                        {dataTracks.map((tr) => (
                          <option key={tr.trackNumber} value={tr.trackNumber}>
                            Track {String(tr.trackNumber).padStart(2, '0')} · {tr.mode} ({formatBytes(tr.sizeBytes)})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={cueTrack}
                        onChange={(e) => setCueTrack(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                        className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                      />
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Dateisystem-Typ</label>
                <select
                  value={fsType}
                  onChange={(e) => setFsType(e.target.value as 'auto' | 'iso9660' | 'udf')}
                  className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="auto">Automatisch (ISO-9660 / UDF)</option>
                  <option value="iso9660">ISO-9660 (CD / DVD Standard)</option>
                  <option value="udf">UDF (Blu-ray / &gt;4 GB Windows-ISOs)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Zeichensatz (Encoding)</label>
                <select
                  value={charset}
                  onChange={(e) => setCharset(e.target.value as 'utf8' | 'iso8859-1' | 'default')}
                  className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="utf8">UTF-8 (Empfohlen)</option>
                  <option value="iso8859-1">ISO-8859-1 (West-Europa)</option>
                  <option value="default">Kernel-Standard</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">UID Eigentümer (optional)</label>
                <input
                  type="number"
                  min={0}
                  max={65534}
                  value={uidInput}
                  onChange={(e) => setUidInput(e.target.value)}
                  placeholder="Standard (0 / Share)"
                  className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">GID Gruppe (optional)</label>
                <input
                  type="number"
                  min={0}
                  max={65534}
                  value={gidInput}
                  onChange={(e) => setGidInput(e.target.value)}
                  placeholder="Standard (0 / Share)"
                  className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rockRidge}
                  onChange={(e) => setRockRidge(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                <span>RockRidge (POSIX-Attribute)</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={joliet}
                  onChange={(e) => setJoliet(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                <span>Joliet (Lange Windows-Namen)</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={unhide}
                  onChange={(e) => setUnhide(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                <span>Versteckte Dateien (unhide)</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAllUsers}
                  onChange={(e) => setAllowAllUsers(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                <span>Für alle Share-Nutzer lesbar</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] cursor-pointer sm:col-span-2">
                <input
                  type="checkbox"
                  checked={persistOnBoot}
                  onChange={(e) => setPersistOnBoot(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                <span>Nach Neustart automatisch wieder einhängen (/etc/fstab nofail)</span>
              </label>
            </div>
          </div>
        )}

        {/* STEP 4: Summary */}
        {wizardStep === 3 && (
          <div className="space-y-4 text-xs">
            <WizardSummaryGrid
              title="Zusammenfassung — Optisches Abbild einhängen"
              items={[
                { label: 'Quell-Abbild', value: isoPath.trim(), mono: true },
                {
                  label: 'Format',
                  value: `${getOpticalFormat(isoPath).toUpperCase()}${
                    isCueOrBin
                      ? ` · Track ${String(cueTrack).padStart(2, '0')} · ${
                          binSectorMode === 'auto'
                            ? inspection?.detectedSectorMode || 'Automatisch'
                            : binSectorMode.toUpperCase()
                        }`
                      : ''
                  }`,
                  mono: true,
                },
                {
                  label: 'Einhänge-Modus',
                  value:
                    mountMode === 'share-folder'
                      ? `Ordner unterhalb Share „${selectedShareObj?.name || 'Share'}“`
                      : 'Eigenständiges virtuelles Laufwerk (/dev/loop)',
                },
                { label: 'Zielpfad', value: previewTargetPath, mono: true },
                {
                  label: 'Dateisystem & Encoding',
                  value: `${fsType.toUpperCase()} · ${charset} · ${rockRidge ? 'RockRidge' : 'norock'} · ${
                    joliet ? 'Joliet' : 'nojoliet'
                  }${unhide ? ' · unhide' : ''}`,
                  mono: true,
                },
                {
                  label: 'Zugriffsrechte & Persistenz',
                  value: `${allowAllUsers ? 'Für alle Share-Nutzer lesbar (RO)' : 'Standard-RO'}${
                    uidInput || gidInput ? ` · UID=${uidInput || '-'} GID=${gidInput || '-'}` : ''
                  } · Boot-Persistenz: ${persistOnBoot ? 'Aktiv' : 'Nur aktuelle Sitzung'}`,
                },
              ]}
            />
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0D1015] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <span>
                Sicherheitsprüfung: Bereits belegte oder nicht-leere Zielordner werden niemals überschrieben. Bei CUE/BIN-Rohdaten (2352/2336 B) wird der gewählte Daten-Track sauber als 2048-Byte-ISO bereitgestellt.
              </span>
            </div>
          </div>
        )}
      </DsmQnapWizard>

      {/* Active Mounts Table */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Aktive ISO / UDF / CUE / BIN Einhängungen ({status.mounts.length})
          </h3>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={removeFolderOnUnmount}
              onChange={(e) => setRemoveFolderOnUnmount(e.target.checked)}
              className="accent-[#0067C0]"
            />
            <span>Leeren Zielordner &amp; temporären CUE/BIN-Cache beim Aushängen entfernen</span>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
              <tr>
                <th className="py-3 px-6 font-medium">Abbild &amp; Format</th>
                <th className="py-3 px-4 font-medium">Modus &amp; Zielpfad</th>
                <th className="py-3 px-4 font-medium">Loop &amp; Optionen</th>
                <th className="py-3 px-6 font-medium text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {status.mounts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-6 text-center text-slate-500">
                    Derzeit sind keine ISO-, UDF-, CUE- oder BIN-Abbilder eingehängt.
                  </td>
                </tr>
              ) : (
                status.mounts.map((mount) => {
                  const fmt = (mount.sourceFormat || getOpticalFormat(mount.isoPath)).toUpperCase();
                  return (
                    <tr key={mount.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-3.5 px-6 align-top">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white break-all flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                              fmt === 'CUE' || fmt === 'BIN'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-[#0067C0]/12 text-[#0067C0] dark:text-[#4CC2FF]'
                            }`}
                          >
                            {fmt}
                          </span>
                          <span>{mount.fileName}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 break-all mt-0.5">
                          {mount.isoPath}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                          {formatBytes(mount.sizeBytes)} · {mount.detectedFs.toUpperCase()} · RO
                          {mount.sectorMode ? ` · ${mount.sectorMode}` : ''}
                          {mount.cueTrackNumber ? ` · Track ${String(mount.cueTrackNumber).padStart(2, '0')}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div
                          className={`font-semibold ${
                            mount.mountMode === 'share-folder'
                              ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {mount.mountMode === 'share-folder'
                            ? `Share-Ordner (${mount.shareName || 'Share'})`
                            : 'Virtuelles Laufwerk'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all mt-0.5">
                          {mount.mountpoint}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        <div>{mount.loopDevice || 'loop'}</div>
                        <div className="text-slate-500 mt-0.5">
                          {mount.options.charset}
                          {mount.options.rockRidge ? ' · RockRidge' : ' · norock'}
                          {mount.options.joliet ? ' · Joliet' : ' · nojoliet'}
                          {mount.options.unhide ? ' · unhide' : ''}
                          {mount.options.persistOnBoot ? ' · Boot-Persist' : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-6 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {mount.mountMode === 'drive' && (
                            <button
                              type="button"
                              onClick={() => handleShareDriveAsSmb(mount)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                              title="Laufwerk zusätzlich als schreibgeschützte SMB-Freigabe teilen"
                            >
                              <Share2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                              Als Share
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyKey === mount.id}
                            onClick={() => void handleUnmount(mount)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/35 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium disabled:opacity-50"
                          >
                            <Unplug className="w-3.5 h-3.5" />
                            {busyKey === mount.id ? 'Hänge aus…' : 'Aushängen'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
