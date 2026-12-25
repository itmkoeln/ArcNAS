import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Disc,
  Expand,
  Globe,
  HardDrive,
  Link2,
  Network,
  Plus,
  Power,
  RefreshCw,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlink,
  Unplug,
  Wand2,
  X,
} from 'lucide-react';
import {
  IscsiLun,
  IscsiMaskingRule,
  IscsiPassthroughStatus,
  IscsiTarget,
  NasState,
  QnapIscsiOverview,
  QnapIscsiSettings,
  ScsiPassthroughDevice,
} from '../../types/nas';
import {
  connectLiveRemoteIscsiTarget,
  disconnectLiveRemoteIscsiTarget,
  discoverLiveRemoteIscsiTargets,
  expandLiveIscsiLun,
  exportLiveScsiPassthrough,
  fetchLiveIscsiPassthroughStatus,
  fetchLiveQnapIscsiStatus,
  LiveConnectionMode,
  saveLiveQnapIscsiSettings,
  snapshotLiveIscsiLun,
  toggleLiveIscsiService,
  unexportLiveScsiPassthrough,
} from '../../utils/liveHostClient';

interface IscsiTargetPanelProps {
  state: NasState;
  onUpdateTargets: (targets: IscsiTarget[]) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: 'guided' | 'expert';
}

type QnapIscsiTab = 'overview' | 'storage' | 'passthrough' | 'virtual-disks' | 'advanced';

const PREVIEW_SCSI_PASSTHROUGH_DEVICES: ScsiPassthroughDevice[] = [
  {
    id: 'scsi-2-0-0-0',
    hctl: '2:0:0:0',
    kind: 'optical',
    scsiType: 'cd/dvd',
    vendor: 'ASUS',
    model: 'BW-16D1HT Blu-ray Writer',
    revision: '3.10',
    devicePath: '/dev/sr0',
    sgDev: '/dev/sg4',
    transport: 'SATA / USB / SCSI',
    ltoGeneration: null,
    mediaLoaded: true,
    exported: true,
    iqn: 'iqn.2026-12.local.arctis:optical-sr0',
    backstoreName: 'pscsi_optical_sr0',
    readOnly: true,
    portalIp: '10.10.20.10',
    portalPort: 3260,
  },
  {
    id: 'scsi-6-0-1-0',
    hctl: '6:0:1:0',
    kind: 'tape',
    scsiType: 'tape',
    vendor: 'HPE',
    model: 'Ultrium 8-SCSI (LTO-8 SAS)',
    revision: 'M571',
    devicePath: '/dev/nst0',
    sgDev: '/dev/sg5',
    transport: 'SAS / FC SCSI',
    ltoGeneration: 'LTO-8',
    mediaLoaded: true,
    exported: false,
    iqn: '',
    backstoreName: '',
    readOnly: false,
    portalIp: '10.10.20.10',
    portalPort: 3260,
  },
];

const PREVIEW_UNMAPPED_LUNS: IscsiLun[] = [
  {
    id: 'lun-unmapped-staging',
    lunId: 0,
    name: 'backup-staging-lun',
    backstoreType: 'zvol',
    backingPath: '/dev/zvol/tank/iscsi-staging-01',
    sizeGb: 250,
    blockSize: 4096,
    writeBack: true,
    readOnly: false,
    online: false,
    provisioning: 'thin',
    vaaiOdx: true,
    unmapTrim: true,
    fua: true,
    snapshots: [
      {
        id: 'snap-init-1',
        name: 'qnap-snap-initial',
        createdAt: new Date(Date.now() - 18 * 3600 * 1000).toISOString(),
        sizeGb: 250,
      },
    ],
  },
];

function generateTargetcliScript(targets: IscsiTarget[], settings: QnapIscsiSettings): string {
  const lines: string[] = [
    '#!/usr/bin/env bash',
    '# ==============================================================================',
    '# ArctisOS NAS — QNAP-Style iSCSI SAN Konfiguration (Linux LIO / targetcli-fb)',
    `# Portal-Port: ${settings.portalPort} · iSNS: ${settings.isnsEnabled ? `${settings.isnsServer}:${settings.isnsPort}` : 'Aus'}`,
    '# ==============================================================================',
    'set -euo pipefail',
    '',
  ];

  targets.forEach((t) => {
    lines.push(`# Target: ${t.alias} (${t.enabled ? 'AKTIV' : 'DEAKTIVIERT'})`);
    lines.push(`targetcli /iscsi create ${t.iqn}`);
    lines.push(
      `targetcli /iscsi/${t.iqn}/tpg1/portals delete 0.0.0.0 3260 2>/dev/null || true`
    );
    lines.push(`targetcli /iscsi/${t.iqn}/tpg1/portals create ${t.portalIp} ${t.portalPort}`);
    lines.push(
      `targetcli /iscsi/${t.iqn}/tpg1 set attribute authentication=${t.chapEnabled ? 1 : 0} generate_node_acls=${t.defaultAccess === 'rw' ? 1 : 0} demo_mode_write_protect=${t.defaultAccess === 'rw' ? 0 : 1}`
    );
    if (t.headerDigest || t.dataDigest) {
      lines.push(
        `targetcli /iscsi/${t.iqn}/tpg1 set parameter HeaderDigest=${t.headerDigest ? 'CRC32C,None' : 'None'} DataDigest=${t.dataDigest ? 'CRC32C,None' : 'None'}`
      );
    }

    t.luns.forEach((lun) => {
      const bsKind = lun.backstoreType === 'fileio' ? 'fileio' : 'block';
      lines.push(
        `targetcli /backstores/${bsKind} create name=${lun.name} dev=${lun.backingPath}`
      );
      lines.push(
        `targetcli /backstores/${bsKind}/${lun.name} set attribute block_size=${lun.blockSize} emulate_write_cache=${lun.writeBack ? 1 : 0} emulate_tpu=${lun.unmapTrim !== false ? 1 : 0} emulate_caw=${lun.vaaiOdx !== false ? 1 : 0} emulate_3pc=${lun.vaaiOdx !== false ? 1 : 0} emulate_fua_write=${lun.fua !== false ? 1 : 0}`
      );
      lines.push(
        `targetcli /iscsi/${t.iqn}/tpg1/luns create /backstores/${bsKind}/${lun.name} lun=${lun.lunId}`
      );
    });

    const maskingRules: IscsiMaskingRule[] =
      t.lunMasking && t.lunMasking.length > 0
        ? t.lunMasking
        : t.allowedInitiators.map((iqn) => ({ initiatorIqn: iqn, access: 'rw' as const }));

    maskingRules
      .filter((r) => r.access !== 'deny')
      .forEach((rule) => {
        lines.push(`targetcli /iscsi/${t.iqn}/tpg1/acls create ${rule.initiatorIqn}`);
        if (rule.access === 'ro') {
          lines.push(
            `targetcli /iscsi/${t.iqn}/tpg1/acls/${rule.initiatorIqn} set attribute write_protect=1`
          );
        }
        if (t.chapEnabled) {
          lines.push(
            `targetcli /iscsi/${t.iqn}/tpg1/acls/${rule.initiatorIqn} set auth userid=${t.chapUser} password="\${ISCSI_CHAP_SECRET}"`
          );
          if (t.chapMutual) {
            lines.push(
              `targetcli /iscsi/${t.iqn}/tpg1/acls/${rule.initiatorIqn} set auth mutual_userid=arctis-target mutual_password="\${ISCSI_MUTUAL_SECRET}"`
            );
          }
        }
      });
    lines.push('');
  });

  lines.push('targetcli saveconfig /etc/target/saveconfig.json');
  lines.push('systemctl enable --now target.service');
  return lines.join('\n');
}

function formatCapacity(gb: number): string {
  if (!Number.isFinite(gb) || gb <= 0) return '0 GB';
  return gb >= 1024 ? `${(gb / 1024).toFixed(2)} TB` : `${gb} GB`;
}

export const IscsiTargetPanel: React.FC<IscsiTargetPanelProps> = ({
  state,
  onUpdateTargets,
  onNotify,
  connectionMode,
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const targets = state.iscsiTargets;
  const fallbackHostIp = state.networkInterfaces[0]?.ipv4?.split('/')[0] ?? '10.10.20.10';

  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [sanPreset, setSanPreset] = useState<'proxmox-iscsi' | 'proxmox-nfs' | 'esxi-vmfs'>('proxmox-iscsi');
  const [sanExpertChecks, setSanExpertChecks] = useState<Record<string, boolean>>({
    chapMutual: true,
    zvolBlocksize: true,
    mtu9000: false,
    multipathRr: true,
  });
  const [activeTab, setActiveTab] = useState<QnapIscsiTab>('storage');

  // QNAP Overview & Settings state
  const [qnapLoading, setQnapLoading] = useState(false);
  const [qnapBusy, setQnapBusy] = useState<string | null>(null);
  const [qnapError, setQnapError] = useState<string | null>(null);
  const [qnapStatus, setQnapStatus] = useState<QnapIscsiOverview>(() => ({
    ok: true,
    serviceActive: true,
    serviceEnabled: true,
    hostIp: fallbackHostIp,
    tools: {
      targetcli: !isLiveHost,
      iscsiadm: !isLiveHost,
      zfs: !isLiveHost,
      isns: false,
    },
    settings: {
      isnsEnabled: false,
      isnsServer: '',
      isnsPort: 3205,
      headerDigestDefault: true,
      dataDigestDefault: false,
      multipleSessionsDefault: true,
      portalPort: 3260,
      updatedAt: null,
    },
    sessions: isLiveHost
      ? []
      : [
          {
            targetIqn: targets[0]?.iqn || 'iqn.2026-01.local.arctis:esxi-cluster',
            initiatorIqn: 'iqn.1998-01.com.vmware:esxi-node01-5a4b',
            portalIp: '10.10.20.41',
            state: 'LOGGED_IN',
          },
          {
            targetIqn: targets[0]?.iqn || 'iqn.2026-01.local.arctis:esxi-cluster',
            initiatorIqn: 'iqn.1998-01.com.vmware:esxi-node02-7c9d',
            portalIp: '10.10.20.42',
            state: 'LOGGED_IN',
          },
        ],
    remoteDisks: isLiveHost
      ? []
      : [
          {
            id: 'rdisk-prev-1',
            portal: '10.10.20.90:3260',
            targetIqn: 'iqn.2004-04.com.qnap:ts-873a:iscsi.archive-san.01',
            connected: true,
            devicePath: '/dev/sde',
            connectedAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
          },
        ],
  }));

  // Editable Advanced/iSNS settings draft
  const [settingsDraft, setSettingsDraft] = useState<QnapIscsiSettings>(qnapStatus.settings);

  // QNAP Unmapped LUNs pool (standalone LUNs not currently assigned to a target)
  const [unmappedLuns, setUnmappedLuns] = useState<IscsiLun[]>(() =>
    isLiveHost ? [] : PREVIEW_UNMAPPED_LUNS
  );
  const [mapTargetByLunId, setMapTargetByLunId] = useState<Record<string, string>>({});

  // Tree expansion + Masking drawer per target
  const [expandedTargets, setExpandedTargets] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    targets.forEach((t) => {
      map[t.id] = true;
    });
    return map;
  });
  const [maskingOpenId, setMaskingOpenId] = useState<string | null>(null);
  const [maskingIqnInput, setMaskingIqnInput] = useState<Record<string, string>>({});
  const [maskingAccessInput, setMaskingAccessInput] = useState<
    Record<string, 'rw' | 'ro' | 'deny'>
  >({});

  // QNAP Step-by-Step Target Wizard Modal
  const [showTargetWizard, setShowTargetWizard] = useState(false);
  const [targetWizStep, setTargetWizStep] = useState<1 | 2 | 3>(1);
  const [wizAlias, setWizAlias] = useState('');
  const [wizIqnSuffix, setWizIqnSuffix] = useState('esxi-datastore-02');
  const [wizPortalIp, setWizPortalIp] = useState(fallbackHostIp);
  const [wizPortalPort, setWizPortalPort] = useState(3260);
  const [wizChapEnabled, setWizChapEnabled] = useState(true);
  const [wizChapUser, setWizChapUser] = useState('san-initiator');
  const [wizChapMutual, setWizChapMutual] = useState(false);
  const [wizHeaderDigest, setWizHeaderDigest] = useState(true);
  const [wizDataDigest, setWizDataDigest] = useState(false);
  const [wizMultiSession, setWizMultiSession] = useState(true);
  const [wizDefaultAccess, setWizDefaultAccess] = useState<'rw' | 'ro' | 'deny'>('deny');
  const [wizFirstInitiator, setWizFirstInitiator] = useState(
    'iqn.1991-05.com.microsoft:win-srv-01.corp.local'
  );

  // QNAP Step-by-Step LUN Wizard Modal
  const [showLunWizard, setShowLunWizard] = useState(false);
  const [lunWizStep, setLunWizStep] = useState<1 | 2 | 3>(1);
  const [lunWizName, setLunWizName] = useState('lun-esxi-prod');
  const [lunWizBackstore, setLunWizBackstore] = useState<IscsiLun['backstoreType']>('zvol');
  const [lunWizProvisioning, setLunWizProvisioning] = useState<'thin' | 'thick'>('thin');
  const [lunWizPath, setLunWizPath] = useState('/dev/zvol/tank/iscsi-esxi-prod');
  const [lunWizSizeGb, setLunWizSizeGb] = useState(512);
  const [lunWizBlockSize, setLunWizBlockSize] = useState<512 | 4096>(4096);
  const [lunWizWriteBack, setLunWizWriteBack] = useState(true);
  const [lunWizVaai, setLunWizVaai] = useState(true);
  const [lunWizTrim, setLunWizTrim] = useState(true);
  const [lunWizFua, setLunWizFua] = useState(true);
  const [lunWizTargetId, setLunWizTargetId] = useState<string>('__unmapped__');

  // Online Expand LUN Modal
  const [expandModal, setExpandModal] = useState<{ targetId: string | null; lun: IscsiLun } | null>(
    null
  );
  const [expandSizeGb, setExpandSizeGb] = useState(1024);

  // Instant LUN Snapshot & Clone Modal
  const [snapModal, setSnapModal] = useState<{ targetId: string | null; lun: IscsiLun } | null>(
    null
  );
  const [snapName, setSnapName] = useState('');
  const [snapCreateClone, setSnapCreateClone] = useState(false);
  const [snapCloneName, setSnapCloneName] = useState('');

  // Remote iSCSI Virtual Disks (Initiator) state
  const [remotePortalIp, setRemotePortalIp] = useState('');
  const [remotePortalPort, setRemotePortalPort] = useState(3260);
  const [remoteChapUser, setRemoteChapUser] = useState('');
  const [remoteChapPass, setRemoteChapPass] = useState('');
  const [discoveredRemoteTargets, setDiscoveredRemoteTargets] = useState<
    Array<{ portal: string; targetIqn: string }>
  >([]);

  // Optical & SAS Tape PSCSI state (Tab 3)
  const [pscsiLoading, setPscsiLoading] = useState(false);
  const [pscsiBusyId, setPscsiBusyId] = useState<string | null>(null);
  const [pscsiError, setPscsiError] = useState<string | null>(null);
  const [pscsiAclInput, setPscsiAclInput] = useState('');
  const [pscsiStatus, setPscsiStatus] = useState<IscsiPassthroughStatus>(() => ({
    ok: true,
    hostIp: fallbackHostIp,
    tools: {
      targetcli: !isLiveHost,
      lsscsi: !isLiveHost,
      mt: !isLiveHost,
      sgUtils: !isLiveHost,
      pscsiLoaded: !isLiveHost,
    },
    devices: isLiveHost ? [] : PREVIEW_SCSI_PASSTHROUGH_DEVICES,
    exports: [],
  }));

  const [copied, setCopied] = useState(false);

  const refreshQnapStatus = useCallback(async () => {
    if (!isLiveHost) return;
    setQnapLoading(true);
    setQnapError(null);
    try {
      const next = await fetchLiveQnapIscsiStatus(adminToken);
      setQnapStatus(next);
      setSettingsDraft(next.settings);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setQnapError('Admin-Anmeldung erforderlich, um den Live-iSCSI-Status zu laden.');
      } else {
        setQnapError(err instanceof Error ? err.message : 'iSCSI-Status konnte nicht geladen werden.');
      }
    } finally {
      setQnapLoading(false);
    }
  }, [adminToken, isLiveHost, onRequireAuth]);

  const refreshPscsi = useCallback(async () => {
    if (!isLiveHost) return;
    setPscsiLoading(true);
    setPscsiError(null);
    try {
      const next = await fetchLiveIscsiPassthroughStatus(adminToken);
      setPscsiStatus(next);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setPscsiError('Admin-Anmeldung erforderlich, um optische & SAS-LTO Laufwerke zu scannen.');
      } else {
        setPscsiError(err instanceof Error ? err.message : 'PSCSI-Gerätescan fehlgeschlagen.');
      }
    } finally {
      setPscsiLoading(false);
    }
  }, [adminToken, isLiveHost, onRequireAuth]);

  useEffect(() => {
    if (isLiveHost) {
      void refreshQnapStatus();
      void refreshPscsi();
    }
  }, [isLiveHost, refreshQnapStatus, refreshPscsi]);

  // KPI calculations
  const mappedLunsCount = targets.reduce((acc, t) => acc + t.luns.length, 0);
  const totalLunsCount = mappedLunsCount + unmappedLuns.length;
  const totalSanGb =
    targets.reduce((acc, t) => acc + t.luns.reduce((s, l) => s + l.sizeGb, 0), 0) +
    unmappedLuns.reduce((s, l) => s + l.sizeGb, 0);
  const thinLunsCount =
    targets.reduce(
      (acc, t) => acc + t.luns.filter((l) => (l.provisioning || 'thin') === 'thin').length,
      0
    ) + unmappedLuns.filter((l) => (l.provisioning || 'thin') === 'thin').length;
  const liveSessionCount = isLiveHost
    ? qnapStatus.sessions.length
    : Math.max(
        qnapStatus.sessions.length,
        targets.reduce((acc, t) => acc + (t.enabled ? t.activeSessions : 0), 0)
      );
  const activePscsiCount = pscsiStatus.devices.filter((d) => d.exported).length;
  const connectedRemoteCount = qnapStatus.remoteDisks.filter((d) => d.connected).length;

  const cliScript = useMemo(
    () => generateTargetcliScript(targets, settingsDraft),
    [targets, settingsDraft]
  );

  const handleCopyCli = () => {
    navigator.clipboard?.writeText(cliScript);
    setCopied(true);
    onNotify('targetcli-fb Skript in die Zwischenablage kopiert.');
    window.setTimeout(() => setCopied(false), 1800);
  };

  // Toggle global target.service (QNAP Service Switch)
  const handleToggleIscsiService = async () => {
    const nextEnable = !qnapStatus.serviceActive;
    if (!isLiveHost) {
      setQnapStatus((prev) => ({
        ...prev,
        serviceActive: nextEnable,
        serviceEnabled: nextEnable,
      }));
      onNotify(
        nextEnable
          ? 'iSCSI-Dienst (target.service) aktiviert — Port 3260 bereit.'
          : 'iSCSI-Dienst (target.service) gestoppt.'
      );
      return;
    }
    setQnapBusy('service');
    setQnapError(null);
    try {
      const res = await toggleLiveIscsiService(adminToken, nextEnable);
      onNotify(res.message);
      await refreshQnapStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'iSCSI-Dienst konnte nicht umgeschaltet werden.';
        setQnapError(msg);
        onNotify(msg);
      }
    } finally {
      setQnapBusy(null);
    }
  };

  // Create Target from QNAP Wizard
  const handleFinishTargetWizard = () => {
    const cleanSuffix = wizIqnSuffix
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9.-]/g, '-');
    if (!cleanSuffix) {
      onNotify('Bitte ein gültiges IQN-Suffix angeben.');
      return;
    }
    const firstIqn = wizFirstInitiator.trim();
    const created: IscsiTarget = {
      id: `iscsi-${Date.now()}`,
      iqn: `iqn.2026-12.local.arctis:${cleanSuffix}`,
      alias: wizAlias.trim() || `QNAP SAN Target (${cleanSuffix})`,
      portalIp: wizPortalIp.trim() || qnapStatus.hostIp || '0.0.0.0',
      portalPort: Math.max(1024, Math.min(65535, Number(wizPortalPort) || 3260)),
      chapEnabled: wizChapEnabled,
      chapUser: wizChapUser.trim() || 'san-initiator',
      chapMutual: wizChapMutual,
      enabled: true,
      allowedInitiators: firstIqn ? [firstIqn] : [],
      activeSessions: 0,
      luns: [],
      headerDigest: wizHeaderDigest,
      dataDigest: wizDataDigest,
      allowMultipleSessions: wizMultiSession,
      defaultAccess: wizDefaultAccess,
      lunMasking: firstIqn ? [{ initiatorIqn: firstIqn, access: 'rw' }] : [],
    };
    onUpdateTargets([created, ...targets]);
    setExpandedTargets((prev) => ({ ...prev, [created.id]: true }));
    setShowTargetWizard(false);
    setTargetWizStep(1);
    setWizAlias('');
    onNotify(`iSCSI-Target „${created.alias}“ (${created.iqn}) erstellt.`);
  };

  // Create LUN from QNAP Wizard (mapped to Target OR placed in Unmapped Pool)
  const handleFinishLunWizard = () => {
    const cleanName = lunWizName.trim().replace(/[^a-zA-Z0-9._-]/g, '-');
    if (!cleanName || !lunWizPath.trim()) {
      onNotify('Bitte LUN-Name und Backstore-Pfad angeben.');
      return;
    }
    const newLun: IscsiLun = {
      id: `lun-${Date.now()}`,
      lunId: 0,
      name: cleanName,
      backstoreType: lunWizBackstore,
      backingPath: lunWizPath.trim(),
      sizeGb: Math.max(1, Number(lunWizSizeGb) || 100),
      blockSize: lunWizBlockSize,
      writeBack: lunWizWriteBack,
      readOnly: false,
      online: lunWizTargetId !== '__unmapped__',
      provisioning: lunWizProvisioning,
      vaaiOdx: lunWizVaai,
      unmapTrim: lunWizTrim,
      fua: lunWizFua,
      snapshots: [],
    };

    if (lunWizTargetId === '__unmapped__') {
      setUnmappedLuns((prev) => [newLun, ...prev]);
      onNotify(
        `Nicht zugeordnete LUN „${newLun.name}“ (${formatCapacity(newLun.sizeGb)}, ${lunWizProvisioning.toUpperCase()}) im Pool angelegt.`
      );
    } else {
      const target = targets.find((t) => t.id === lunWizTargetId);
      if (target) {
        const nextLunId =
          target.luns.length > 0 ? Math.max(...target.luns.map((l) => l.lunId)) + 1 : 0;
        const mappedLun = { ...newLun, lunId: nextLunId, online: true };
        onUpdateTargets(
          targets.map((t) =>
            t.id === target.id ? { ...t, luns: [...t.luns, mappedLun] } : t
          )
        );
        setExpandedTargets((prev) => ({ ...prev, [target.id]: true }));
        onNotify(
          `LUN ${nextLunId} „${mappedLun.name}“ (${formatCapacity(mappedLun.sizeGb)}) direkt Target „${target.alias}“ zugeordnet.`
        );
      }
    }
    setShowLunWizard(false);
    setLunWizStep(1);
  };

  // QNAP Signature Action: Unmap LUN from Target -> moves to Unmapped Pool without deleting data
  const handleUnmapLun = (targetId: string, lun: IscsiLun) => {
    onUpdateTargets(
      targets.map((t) =>
        t.id === targetId ? { ...t, luns: t.luns.filter((l) => l.id !== lun.id) } : t
      )
    );
    setUnmappedLuns((prev) => [{ ...lun, online: false }, ...prev]);
    onNotify(
      `Zuordnung für LUN „${lun.name}“ aufgehoben — liegt nun verlustfrei unter „Nicht zugeordnete LUNs“.`
    );
  };

  // QNAP Signature Action: Map Unmapped LUN -> assign to chosen Target
  const handleMapUnmappedLun = (lun: IscsiLun) => {
    const chosenTargetId = mapTargetByLunId[lun.id] || targets[0]?.id;
    const target = targets.find((t) => t.id === chosenTargetId);
    if (!target) {
      onNotify('Bitte zuerst ein iSCSI-Target anlegen, um diese LUN zuzuordnen.');
      return;
    }
    const nextLunId =
      target.luns.length > 0 ? Math.max(...target.luns.map((l) => l.lunId)) + 1 : 0;
    onUpdateTargets(
      targets.map((t) =>
        t.id === target.id
          ? { ...t, luns: [...t.luns, { ...lun, lunId: nextLunId, online: true }] }
          : t
      )
    );
    setUnmappedLuns((prev) => prev.filter((l) => l.id !== lun.id));
    setExpandedTargets((prev) => ({ ...prev, [target.id]: true }));
    onNotify(`LUN „${lun.name}“ erfolgreich als LUN ${nextLunId} zu „${target.alias}“ zugeordnet.`);
  };

  // Delete LUN permanently
  const handleDeleteLun = (targetId: string | null, lunId: string) => {
    if (targetId) {
      onUpdateTargets(
        targets.map((t) =>
          t.id === targetId ? { ...t, luns: t.luns.filter((l) => l.id !== lunId) } : t
        )
      );
    } else {
      setUnmappedLuns((prev) => prev.filter((l) => l.id !== lunId));
    }
    onNotify('SAN LUN entfernt.');
  };

  // Online Expand LUN
  const handleConfirmExpand = async () => {
    if (!expandModal) return;
    const { targetId, lun } = expandModal;
    const nextGb = Math.max(lun.sizeGb + 1, Number(expandSizeGb) || lun.sizeGb + 64);

    if (isLiveHost) {
      setQnapBusy(`expand-${lun.id}`);
      try {
        const res = await expandLiveIscsiLun(adminToken, {
          backingPath: lun.backingPath,
          backstoreType: lun.backstoreType,
          newSizeGb: nextGb,
        });
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          setQnapBusy(null);
          return;
        }
        onNotify(err instanceof Error ? err.message : 'Online-Erweiterung fehlgeschlagen.');
        setQnapBusy(null);
        return;
      } finally {
        setQnapBusy(null);
      }
    } else {
      onNotify(
        `LUN „${lun.name}“ online von ${formatCapacity(lun.sizeGb)} auf ${formatCapacity(nextGb)} erweitert.`
      );
    }

    if (targetId) {
      onUpdateTargets(
        targets.map((t) =>
          t.id === targetId
            ? {
                ...t,
                luns: t.luns.map((l) => (l.id === lun.id ? { ...l, sizeGb: nextGb } : l)),
              }
            : t
        )
      );
    } else {
      setUnmappedLuns((prev) =>
        prev.map((l) => (l.id === lun.id ? { ...l, sizeGb: nextGb } : l))
      );
    }
    setExpandModal(null);
  };

  // Instant LUN Snapshot & Optional Clone
  const handleConfirmSnapshot = async () => {
    if (!snapModal) return;
    const { targetId, lun } = snapModal;
    const cleanSnap =
      snapName.trim().replace(/[^a-zA-Z0-9._-]/g, '-') ||
      `qnap-snap-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16)}`;
    const cleanClone = snapCreateClone
      ? snapCloneName.trim().replace(/[^a-zA-Z0-9._-]/g, '-') || `${lun.name}-clone`
      : '';

    if (isLiveHost) {
      setQnapBusy(`snap-${lun.id}`);
      try {
        const res = await snapshotLiveIscsiLun(adminToken, {
          backingPath: lun.backingPath,
          snapshotName: cleanSnap,
          cloneName: cleanClone || undefined,
        });
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          setQnapBusy(null);
          return;
        }
        onNotify(err instanceof Error ? err.message : 'LUN-Snapshot fehlgeschlagen.');
        setQnapBusy(null);
        return;
      } finally {
        setQnapBusy(null);
      }
    } else {
      onNotify(
        cleanClone
          ? `LUN-Snapshot „@${cleanSnap}“ & sofortiger Klon „${cleanClone}“ erstellt.`
          : `LUN-Snapshot „@${cleanSnap}“ für „${lun.name}“ erstellt.`
      );
    }

    const snapEntry = {
      id: `snap-${Date.now()}`,
      name: cleanSnap,
      createdAt: new Date().toISOString(),
      sizeGb: lun.sizeGb,
    };
    const updateLun = (l: IscsiLun): IscsiLun =>
      l.id === lun.id ? { ...l, snapshots: [snapEntry, ...(l.snapshots || [])] } : l;

    if (targetId) {
      onUpdateTargets(
        targets.map((t) => (t.id === targetId ? { ...t, luns: t.luns.map(updateLun) } : t))
      );
    } else {
      setUnmappedLuns((prev) => prev.map(updateLun));
    }

    if (cleanClone) {
      const parentDir = lun.backingPath.split('/').slice(0, -1).join('/');
      setUnmappedLuns((prev) => [
        {
          ...lun,
          id: `lun-clone-${Date.now()}`,
          lunId: 0,
          name: cleanClone,
          backingPath: `${parentDir}/${cleanClone}`,
          online: false,
          snapshots: [],
        },
        ...prev,
      ]);
    }
    setSnapModal(null);
    setSnapCreateClone(false);
    setSnapCloneName('');
  };

  // Granular QNAP LUN Masking per Target (RW / RO / Deny + Default Policy)
  const getTargetMaskingRules = (t: IscsiTarget): IscsiMaskingRule[] => {
    if (t.lunMasking && t.lunMasking.length > 0) return t.lunMasking;
    return t.allowedInitiators.map((iqn) => ({ initiatorIqn: iqn, access: 'rw' as const }));
  };

  const handleAddMaskingRule = (targetId: string) => {
    const iqnVal = (maskingIqnInput[targetId] || '').trim();
    const access = maskingAccessInput[targetId] || 'rw';
    if (!iqnVal) return;
    onUpdateTargets(
      targets.map((t) => {
        if (t.id !== targetId) return t;
        const current = getTargetMaskingRules(t).filter((r) => r.initiatorIqn !== iqnVal);
        const nextRules = [...current, { initiatorIqn: iqnVal, access }];
        return {
          ...t,
          lunMasking: nextRules,
          allowedInitiators: nextRules.filter((r) => r.access !== 'deny').map((r) => r.initiatorIqn),
        };
      })
    );
    setMaskingIqnInput((prev) => ({ ...prev, [targetId]: '' }));
    onNotify(`LUN-Masking-Regel für „${iqnVal}“ (${access.toUpperCase()}) gespeichert.`);
  };

  const handleUpdateMaskingAccess = (
    targetId: string,
    initiatorIqn: string,
    access: 'rw' | 'ro' | 'deny'
  ) => {
    onUpdateTargets(
      targets.map((t) => {
        if (t.id !== targetId) return t;
        const nextRules = getTargetMaskingRules(t).map((r) =>
          r.initiatorIqn === initiatorIqn ? { ...r, access } : r
        );
        return {
          ...t,
          lunMasking: nextRules,
          allowedInitiators: nextRules.filter((r) => r.access !== 'deny').map((r) => r.initiatorIqn),
        };
      })
    );
  };

  const handleRemoveMaskingRule = (targetId: string, initiatorIqn: string) => {
    onUpdateTargets(
      targets.map((t) => {
        if (t.id !== targetId) return t;
        const nextRules = getTargetMaskingRules(t).filter((r) => r.initiatorIqn !== initiatorIqn);
        return {
          ...t,
          lunMasking: nextRules,
          allowedInitiators: nextRules.filter((r) => r.access !== 'deny').map((r) => r.initiatorIqn),
        };
      })
    );
  };

  const handleSetTargetDefaultAccess = (targetId: string, defaultAccess: 'rw' | 'ro' | 'deny') => {
    onUpdateTargets(targets.map((t) => (t.id === targetId ? { ...t, defaultAccess } : t)));
    onNotify(`Standard-Zugriffsrichtlinie auf ${defaultAccess.toUpperCase()} gesetzt.`);
  };

  // Remote iSCSI Virtual Disks (Initiator) actions
  const handleDiscoverRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    const ip = remotePortalIp.trim();
    if (!ip) return;
    if (!isLiveHost) {
      const demo = [
        { portal: `${ip}:${remotePortalPort}`, targetIqn: `iqn.2026-12.local.san:backup-pool-01` },
        { portal: `${ip}:${remotePortalPort}`, targetIqn: `iqn.2026-12.local.san:vmware-archive` },
      ];
      setDiscoveredRemoteTargets(demo);
      onNotify(`${demo.length} Remote-iSCSI-Targets auf ${ip}:${remotePortalPort} gefunden.`);
      return;
    }
    setQnapBusy('discover');
    setQnapError(null);
    try {
      const res = await discoverLiveRemoteIscsiTargets(adminToken, ip, remotePortalPort);
      setDiscoveredRemoteTargets(res.targets);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'Discovery fehlgeschlagen.';
        setQnapError(msg);
        onNotify(msg);
      }
    } finally {
      setQnapBusy(null);
    }
  };

  const handleConnectRemote = async (portal: string, targetIqn: string) => {
    if (!isLiveHost) {
      setQnapStatus((prev) => ({
        ...prev,
        remoteDisks: [
          {
            id: `rdisk-${Date.now()}`,
            portal,
            targetIqn,
            connected: true,
            devicePath: `/dev/sd${String.fromCharCode(102 + prev.remoteDisks.length)}`,
            connectedAt: new Date().toISOString(),
          },
          ...prev.remoteDisks.filter((d) => d.targetIqn !== targetIqn),
        ],
      }));
      onNotify(`Virtuelles iSCSI-Laufwerk „${targetIqn}“ verbunden.`);
      return;
    }
    setQnapBusy(`connect-${targetIqn}`);
    try {
      const res = await connectLiveRemoteIscsiTarget(adminToken, {
        portal,
        targetIqn,
        chapUser: remoteChapUser.trim() || undefined,
        chapPassword: remoteChapPass || undefined,
      });
      onNotify(res.message);
      await refreshQnapStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.');
      }
    } finally {
      setQnapBusy(null);
    }
  };

  const handleDisconnectRemote = async (portal: string, targetIqn: string) => {
    if (!isLiveHost) {
      setQnapStatus((prev) => ({
        ...prev,
        remoteDisks: prev.remoteDisks.filter((d) => d.targetIqn !== targetIqn),
      }));
      onNotify(`Virtuelles iSCSI-Laufwerk „${targetIqn}“ getrennt.`);
      return;
    }
    setQnapBusy(`disconnect-${targetIqn}`);
    try {
      const res = await disconnectLiveRemoteIscsiTarget(adminToken, { portal, targetIqn });
      onNotify(res.message);
      await refreshQnapStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Trennen fehlgeschlagen.');
      }
    } finally {
      setQnapBusy(null);
    }
  };

  // Save QNAP Advanced & iSNS settings
  const handleSaveAdvancedSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLiveHost) {
      setQnapStatus((prev) => ({ ...prev, settings: { ...settingsDraft } }));
      onNotify('QNAP iSCSI- & iSNS-Einstellungen gespeichert.');
      return;
    }
    setQnapBusy('settings');
    try {
      const res = await saveLiveQnapIscsiSettings(adminToken, settingsDraft);
      setQnapStatus((prev) => ({ ...prev, settings: res.settings }));
      setSettingsDraft(res.settings);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      }
    } finally {
      setQnapBusy(null);
    }
  };

  // PSCSI Optical & SAS-LTO handler (Tab 3)
  const handleTogglePscsiExport = async (dev: ScsiPassthroughDevice) => {
    if (!isLiveHost) {
      const nextExported = !dev.exported;
      const slug = `${dev.kind}-${dev.devicePath.split('/').pop() || '0'}`;
      const iqn = dev.iqn || `iqn.2026-12.local.arctis:${slug}`;
      setPscsiStatus((prev) => ({
        ...prev,
        devices: prev.devices.map((d) =>
          d.id === dev.id
            ? {
                ...d,
                exported: nextExported,
                iqn: nextExported ? iqn : '',
                backstoreName: nextExported ? `pscsi_${slug.replace(/[^a-z0-9_]/g, '_')}` : '',
              }
            : d
        ),
      }));
      onNotify(
        nextExported
          ? `${dev.vendor} ${dev.model} (${dev.devicePath}) als iSCSI PSCSI-Target „${iqn}“ freigegeben.`
          : `iSCSI PSCSI-Target für ${dev.devicePath} getrennt.`
      );
      return;
    }

    setPscsiBusyId(dev.id);
    setPscsiError(null);
    try {
      if (dev.exported && dev.iqn) {
        const res = await unexportLiveScsiPassthrough(adminToken, {
          iqn: dev.iqn,
          backstoreName: dev.backstoreName,
        });
        onNotify(res.message);
      } else {
        const res = await exportLiveScsiPassthrough(adminToken, {
          devicePath: dev.devicePath,
          sgDev: dev.sgDev || undefined,
          hctl: dev.hctl || undefined,
          kind: dev.kind,
          readOnly: dev.kind === 'optical',
          portalIp: pscsiStatus.hostIp || '0.0.0.0',
          portalPort: settingsDraft.portalPort || 3260,
          allowedInitiator: pscsiAclInput.trim() || undefined,
        });
        onNotify(res.message);
      }
      await refreshPscsi();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'PSCSI-Aktion fehlgeschlagen.';
        setPscsiError(msg);
        onNotify(msg);
      }
    } finally {
      setPscsiBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* QNAP-Style Top Service Bar & Sub-Navigation */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border border-[#0067C0]/25 dark:border-[#4CC2FF]/30 flex items-center justify-center">
              <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  iSCSI &amp; SAN Manager (QNAP-Style)
                </h2>
                <span
                  className={`text-[11px] font-mono font-semibold ${
                    qnapStatus.serviceActive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  · {qnapStatus.serviceActive ? 'DIENST AKTIV' : 'GESTOPPT'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                Portal {qnapStatus.hostIp}:{settingsDraft.portalPort} · Linux LIO / targetcli-fb · VAAI / ODX / TRIM / iSNS
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              disabled={qnapBusy === 'service'}
              onClick={() => void handleToggleIscsiService()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                qnapStatus.serviceActive
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
                  : 'border-slate-300 dark:border-white/[0.15] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              iSCSI-Dienst: {qnapStatus.serviceActive ? 'EIN' : 'AUS'}
            </button>
            <button
              type="button"
              onClick={() => {
                void refreshQnapStatus();
                void refreshPscsi();
              }}
              disabled={qnapLoading || !isLiveHost}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${qnapLoading ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
          </div>
        </div>

        {/* QNAP 5-Tab Bar (visible in Guided Mode) */}
        {viewMode === 'guided' && (
        <div className="px-4 py-2 bg-slate-50/70 dark:bg-[#050505] flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Übersicht', icon: Activity },
              {
                id: 'storage',
                label: `iSCSI-Speicher (${targets.length} Targets · ${totalLunsCount} LUNs)`,
                icon: HardDrive,
              },
              {
                id: 'passthrough',
                label: `Optisch & SAS-LTO (${activePscsiCount}/${pscsiStatus.devices.length})`,
                icon: Disc,
              },
              {
                id: 'virtual-disks',
                label: `Virtuelle Laufwerke (${connectedRemoteCount})`,
                icon: Globe,
              },
              { id: 'advanced', label: 'Erweitert & iSNS', icon: Settings },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
        )}
      </div>

      {qnapError && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{qnapError}</span>
        </div>
      )}

      {/* ANSICHT 2: PROXMOX / ESXI SAN EXPERTEN-CHECKLISTE */}
      {viewMode === 'expert' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Proxmox VE &amp; VMware ESXi SAN Experten-Checkliste (LIO / targetcli / pvesm / esxcli)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Produktions-Checkliste für Block- &amp; NFS-Datastores inkl. CHAP-Authentifizierung, Multipath und ZVOL-Blockgrößen.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              Portal: {qnapStatus.hostIp}:{settingsDraft.portalPort}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#0D0D0D]">
            {[
              { key: 'chapMutual', text: 'CHAP-Authentifizierung & Initiator-IQN Masking je Host aktiviert' },
              { key: 'zvolBlocksize', text: 'ZFS ZVOL volblocksize passend zum Gast (16K Proxmox / 64K VMFS6)' },
              { key: 'mtu9000', text: 'Dediziertes SAN-VLAN mit Jumbo Frames (MTU 9000) Ende-zu-Ende geprüft' },
              { key: 'multipathRr', text: 'Multipath Round-Robin & UNMAP/TRIM (VAAI) für Thin-LUNs aktiv' },
            ].map((item) => (
              <label key={item.key} className="flex items-start gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(sanExpertChecks[item.key])}
                  onChange={(e) =>
                    setSanExpertChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="mt-0.5"
                />
                <span>{item.text}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2.5">
            {[
              {
                title: '1. Aktive LIO-Targets, LUNs & ACLs auf ArctisOS prüfen (targetcli)',
                cmd: 'sudo targetcli ls /iscsi && sudo targetcli ls /backstores',
              },
              {
                title: '2. Proxmox VE: iSCSI-Target suchen & als LVM-Thin Datastore einbinden (pvesm)',
                cmd: `iscsiadm -m discovery -t st -p ${qnapStatus.hostIp}:${settingsDraft.portalPort} && pvesm add iscsi arctis-san --portal ${qnapStatus.hostIp} --target ${targets[0]?.iqn || 'iqn.2026-01.local.arctis:proxmox-san'} --content none`,
              },
              {
                title: '3. Proxmox VE: NFSv4.2 VM-Datastore direkt einbinden (pvesm)',
                cmd: `pvesm add nfs arctis-nfs --server ${qnapStatus.hostIp} --export /mnt/tank/proxmox-vms --content images,iso,vztmpl,backup --options vers=4.2,noatime`,
              },
              {
                title: '4. VMware ESXi 8: Software-iSCSI SendTarget & HBA Rescan (esxcli)',
                cmd: `esxcli iscsi adapter discovery sendtarget add -A vmhba64 -a ${qnapStatus.hostIp}:${settingsDraft.portalPort} && esxcli storage core adapter rescan -A vmhba64`,
              },
              {
                title: '5. Multipath-Pfade & aktive Initiator-Sitzungen verifizieren',
                cmd: 'multipath -ll && iscsiadm -m session -P 3',
              },
            ].map((entry) => (
              <div
                key={entry.title}
                className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 bg-slate-50/50 dark:bg-[#0D0D0D] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{entry.title}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(entry.cmd);
                      onNotify(`SAN-Befehl kopiert: ${entry.title}`);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-700 dark:text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                  {entry.cmd}
                </pre>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ANSICHT 1: PROXMOX / ESXI SAN SCHNELL-ASSISTENT BANNER */}
      {viewMode === 'guided' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Proxmox VE &amp; VMware ESXi SAN-Assistent (iSCSI LUN, CHAP &amp; NFSv4.2)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Wähle dein Hypervisor-Profil für geprüfte LUN-/CHAP-Werte und kopierfertige Datastore-Anbindungsbefehle.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'proxmox-iscsi', label: 'Proxmox iSCSI + LVM-Thin' },
                  { id: 'proxmox-nfs', label: 'Proxmox NFSv4.2' },
                  { id: 'esxi-vmfs', label: 'VMware ESXi 8 VMFS6' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSanPreset(p.id)}
                  className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                    sanPreset === p.id
                      ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                      : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-5 space-y-1.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#0D0D0D]">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {sanPreset === 'proxmox-iscsi'
                  ? 'Proxmox VE · iSCSI Block-LUN + CHAP'
                  : sanPreset === 'proxmox-nfs'
                    ? 'Proxmox VE · NFSv4.2 Thin-Datastore'
                    : 'VMware ESXi 8 · VMFS6 + VAAI/TRIM'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                {sanPreset === 'proxmox-iscsi'
                  ? `Blockgröße: 4096 B · Thin ZVOL · CHAP: Aktiv · Portal ${qnapStatus.hostIp}:${settingsDraft.portalPort}`
                  : sanPreset === 'proxmox-nfs'
                    ? `NFSv4.2 · async=off (sync=standard) · Snapshot-fähig · ${qnapStatus.hostIp}:/mnt/tank/proxmox-vms`
                    : `Blockgröße: 4096 B · VAAI UNMAP/ATS · CHAP + IQN-ACL · Multipath RR`}
              </div>
              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWizAlias(
                      sanPreset === 'esxi-vmfs' ? 'esxi-vmfs6-san' : 'proxmox-cluster-san'
                    );
                    setTargetWizStep(1);
                    setShowTargetWizard(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0067C0] text-white font-semibold text-[11px]"
                >
                  <Plus className="w-3 h-3" />
                  Target mit Profil anlegen
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#0D0D0D] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Hypervisor-Anbindung ({sanPreset === 'esxi-vmfs' ? 'ESXi SSH / esxcli' : 'Proxmox Node Shell'})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const cmd =
                      sanPreset === 'proxmox-iscsi'
                        ? `pvesm add iscsi arctis-san --portal ${qnapStatus.hostIp}:${settingsDraft.portalPort} --target ${targets[0]?.iqn || 'iqn.2026-01.local.arctis:proxmox-san'} --content none`
                        : sanPreset === 'proxmox-nfs'
                          ? `pvesm add nfs arctis-nfs --server ${qnapStatus.hostIp} --export /mnt/tank/proxmox-vms --content images,iso,backup --options vers=4.2,noatime`
                          : `esxcli iscsi adapter discovery sendtarget add -A vmhba64 -a ${qnapStatus.hostIp}:${settingsDraft.portalPort} && esxcli storage core adapter rescan -A vmhba64`;
                    void navigator.clipboard?.writeText(cmd);
                    onNotify('Hypervisor SAN-Befehl in Zwischenablage kopiert.');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.14] text-[11px] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                >
                  <Copy className="w-3 h-3" />
                  Kopieren
                </button>
              </div>
              <pre className="font-mono text-[11px] text-slate-700 dark:text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                {sanPreset === 'proxmox-iscsi'
                  ? `pvesm add iscsi arctis-san --portal ${qnapStatus.hostIp}:${settingsDraft.portalPort} --target ${targets[0]?.iqn || 'iqn.2026-01.local.arctis:proxmox-san'} --content none`
                  : sanPreset === 'proxmox-nfs'
                    ? `pvesm add nfs arctis-nfs --server ${qnapStatus.hostIp} --export /mnt/tank/proxmox-vms --content images,iso,backup --options vers=4.2,noatime`
                    : `esxcli iscsi adapter discovery sendtarget add -A vmhba64 -a ${qnapStatus.hostIp}:${settingsDraft.portalPort} && esxcli storage core adapter rescan -A vmhba64`}
              </pre>
            </div>
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 1: ÜBERSICHT (QNAP DASHBOARD & LIVE INITIATOR SESSIONS)       */}
      {/* ================================================================= */}
      {viewMode === 'guided' && activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Targets &amp; Aktive Sitzungen</span>
                <Network className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
              </div>
              <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {targets.filter((t) => t.enabled).length} / {targets.length}
              </div>
              <p className="mt-1 text-xs font-mono text-emerald-600 dark:text-emerald-400">
                {liveSessionCount} verbundene Initiator-Sitzungen
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Zugeordnete / Freie LUNs</span>
                <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {mappedLunsCount}{' '}
                <span className="text-sm font-normal text-slate-500">
                  + {unmappedLuns.length} frei
                </span>
              </div>
              <p className="mt-1 text-xs font-mono text-slate-500">
                {formatCapacity(totalSanGb)} gesamt · {thinLunsCount} Thin /{' '}
                {Math.max(0, totalLunsCount - thinLunsCount)} Thick
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Optisch &amp; SAS-LTO (PSCSI)</span>
                <Disc className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              </div>
              <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {activePscsiCount} / {pscsiStatus.devices.length}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                CD/DVD/Blu-ray &amp; LTO-Bandlaufwerke
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Virtuelle Laufwerke &amp; iSNS</span>
                <Globe className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              </div>
              <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {connectedRemoteCount}
              </div>
              <p className="mt-1 text-xs font-mono text-slate-500">
                iSNS: {settingsDraft.isnsEnabled ? settingsDraft.isnsServer || 'Aktiv' : 'Deaktiviert'}
              </p>
            </div>
          </div>

          {/* Connected Initiator Sessions Table */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Aktive iSCSI-Initiator-Sitzungen ({qnapStatus.sessions.length})
              </h3>
              <span className="text-xs font-mono text-slate-500">
                /sys/kernel/config/target/iscsi
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2.5 px-6 font-medium">Target IQN</th>
                    <th className="py-2.5 px-4 font-medium">Initiator IQN</th>
                    <th className="py-2.5 px-4 font-medium">Client-IP / Portal</th>
                    <th className="py-2.5 px-6 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {qnapStatus.sessions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-7 px-6 text-center text-slate-500">
                        Aktuell keine aktiven iSCSI-Initiator-Verbindungen angemeldet.
                      </td>
                    </tr>
                  ) : (
                    qnapStatus.sessions.map((s, idx) => (
                      <tr key={`${s.targetIqn}-${s.initiatorIqn}-${idx}`}>
                        <td className="py-3 px-6 font-mono text-slate-900 dark:text-white break-all">
                          {s.targetIqn}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300 break-all">
                          {s.initiatorIqn}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                          {s.portalIp}
                        </td>
                        <td className="py-3 px-6 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                          {s.state}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: iSCSI-SPEICHER (QNAP TARGET → LUN TREE + UNMAPPED POOL)    */}
      {/* ================================================================= */}
      {viewMode === 'guided' && activeTab === 'storage' && (
        <div className="space-y-5">
          {/* QNAP Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTargetWizStep(1);
                  setShowTargetWizard(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                iSCSI-Target erstellen (Assistent)
              </button>
              <button
                type="button"
                onClick={() => {
                  setLunWizStep(1);
                  setLunWizTargetId(targets[0]?.id || '__unmapped__');
                  setShowLunWizard(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 dark:hover:bg-[#4CC2FF]/10 rounded-lg whitespace-nowrap"
              >
                <HardDrive className="w-3.5 h-3.5" />
                Neue Block- / File-LUN erstellen
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  targets.forEach((t) => {
                    next[t.id] = true;
                  });
                  setExpandedTargets(next);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
              >
                Alle aufklappen
              </button>
              <button
                type="button"
                onClick={() => setExpandedTargets({})}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
              >
                Zuklappen
              </button>
            </div>
          </div>

          {/* QNAP Expandable Target -> LUN Hierarchy Tree */}
          <div className="space-y-3">
            {targets.map((target) => {
              const isExpanded = expandedTargets[target.id] ?? true;
              const maskingRules = getTargetMaskingRules(target);
              const isMaskingOpen = maskingOpenId === target.id;
              return (
                <div
                  key={target.id}
                  className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden"
                >
                  {/* Target Row */}
                  <div className="px-4 py-3.5 bg-slate-50/80 dark:bg-white/[0.02] border-b border-slate-100 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTargets((prev) => ({
                            ...prev,
                            [target.id]: !isExpanded,
                          }))
                        }
                        className="mt-0.5 p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/[0.08] text-slate-500"
                        aria-label="LUNs ein-/ausklappen"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                          <span>{target.alias}</span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`text-xs font-mono ${
                              target.enabled
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {target.enabled ? 'BEREIT' : 'GESTOPPT'}
                          </span>
                          <span className="text-xs font-mono text-slate-400">
                            · {target.luns.length} LUN(s)
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                          {target.iqn} · {target.portalIp}:{target.portalPort} ·{' '}
                          {target.headerDigest ? 'CRC32C Header' : 'Kein Digest'}
                          {target.allowMultipleSessions !== false ? ' · MPIO' : ''} ·{' '}
                          {target.chapEnabled
                            ? target.chapMutual
                              ? 'Mutual-CHAP'
                              : 'CHAP'
                            : 'Ohne CHAP'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setMaskingOpenId((prev) => (prev === target.id ? null : target.id))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium whitespace-nowrap ${
                          isMaskingOpen
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <Shield className="w-3.5 h-3.5" />
                        LUN-Masking ({maskingRules.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLunWizTargetId(target.id);
                          setLunWizStep(1);
                          setShowLunWizard(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        LUN zuordnen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateTargets(
                            targets.map((t) =>
                              t.id === target.id ? { ...t, enabled: !t.enabled } : t
                            )
                          );
                          onNotify(`Target „${target.alias}“ umgeschaltet.`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                      >
                        <Power className="w-3.5 h-3.5" />
                        {target.enabled ? 'Stoppen' : 'Starten'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (target.luns.length > 0) {
                            setUnmappedLuns((prev) => [
                              ...target.luns.map((l) => ({ ...l, online: false })),
                              ...prev,
                            ]);
                          }
                          onUpdateTargets(targets.filter((t) => t.id !== target.id));
                          onNotify(
                            `Target „${target.alias}“ entfernt${target.luns.length > 0 ? ' (zugeordnete LUNs sicher in Unmapped-Pool verschoben)' : ''}.`
                          );
                        }}
                        title="Target entfernen"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-red-600 dark:text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Granular QNAP LUN-Masking Drawer */}
                  {isMaskingOpen && (
                    <div className="px-5 py-4 bg-slate-50/70 dark:bg-[#0E1117] border-b border-slate-200 dark:border-white/[0.08] space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                            QNAP LUN-Masking &amp; Zugriffsrichtlinie — {target.alias}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Steuert je Initiator-IQN, ob Lese-/Schreibzugriff (RW), Nur-Lesen (RO) oder Zugriff verweigert (Deny) gilt.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500">Standard-Richtlinie:</span>
                          <select
                            value={target.defaultAccess || 'deny'}
                            onChange={(e) =>
                              handleSetTargetDefaultAccess(
                                target.id,
                                e.target.value as 'rw' | 'ro' | 'deny'
                              )
                            }
                            className="px-2.5 py-1 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-900 dark:text-white"
                          >
                            <option value="deny">Verweigern (Empfohlen)</option>
                            <option value="ro">Nur Lesen (RO)</option>
                            <option value="rw">Lesen/Schreiben (RW)</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {maskingRules.length === 0 ? (
                          <div className="text-slate-500 italic">
                            Keine spezifischen Initiator-Regeln hinterlegt — es greift die Standard-Richtlinie.
                          </div>
                        ) : (
                          maskingRules.map((rule) => (
                            <div
                              key={rule.initiatorIqn}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08]"
                            >
                              <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                                {rule.initiatorIqn}
                              </span>
                              <div className="flex items-center gap-2">
                                {(['rw', 'ro', 'deny'] as const).map((perm) => (
                                  <button
                                    key={perm}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateMaskingAccess(target.id, rule.initiatorIqn, perm)
                                    }
                                    className={`px-2 py-0.5 rounded font-mono text-[11px] border ${
                                      rule.access === perm
                                        ? perm === 'rw'
                                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold'
                                          : perm === 'ro'
                                          ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-400 font-semibold'
                                          : 'border-red-500/50 bg-red-500/15 text-red-700 dark:text-red-400 font-semibold'
                                        : 'border-slate-200 dark:border-white/[0.1] text-slate-500'
                                    }`}
                                  >
                                    {perm.toUpperCase()}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveMaskingRule(target.id, rule.initiatorIqn)
                                  }
                                  className="text-red-500 hover:text-red-400 ml-1"
                                  title="Regel entfernen"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={maskingIqnInput[target.id] || ''}
                          onChange={(e) =>
                            setMaskingIqnInput((prev) => ({
                              ...prev,
                              [target.id]: e.target.value,
                            }))
                          }
                          placeholder="iqn.1998-01.com.vmware:esxi-node03..."
                          className="flex-1 min-w-[240px] px-2.5 py-1.5 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-900 dark:text-white"
                        />
                        <select
                          value={maskingAccessInput[target.id] || 'rw'}
                          onChange={(e) =>
                            setMaskingAccessInput((prev) => ({
                              ...prev,
                              [target.id]: e.target.value as 'rw' | 'ro' | 'deny',
                            }))
                          }
                          className="px-2.5 py-1.5 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-900 dark:text-white"
                        >
                          <option value="rw">Lesen/Schreiben (RW)</option>
                          <option value="ro">Nur Lesen (RO)</option>
                          <option value="deny">Verweigern (Deny)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleAddMaskingRule(target.id)}
                          className="px-3 py-1.5 rounded-md bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                        >
                          + Regel hinzufügen
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Nested LUN Tree Rows */}
                  {isExpanded && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.06] bg-white dark:bg-[#0A0A0A]">
                            <th className="py-2 pl-10 pr-4 font-medium">Zugeordnete LUN</th>
                            <th className="py-2 px-3 font-medium">Typ &amp; Provisioning</th>
                            <th className="py-2 px-3 font-medium">Kapazität</th>
                            <th className="py-2 px-3 font-medium">Offload / Features</th>
                            <th className="py-2 px-3 font-medium">Snapshots</th>
                            <th className="py-2 px-4 font-medium text-right">QNAP Aktionen</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                          {target.luns.length === 0 ? (
                            <tr>
                              <td
                                colSpan={6}
                                className="py-4 pl-10 pr-4 text-slate-500 dark:text-slate-400"
                              >
                                Keine LUNs zugeordnet — klicken Sie auf „LUN zuordnen“ oder ordnen Sie unten eine freie LUN zu.
                              </td>
                            </tr>
                          ) : (
                            target.luns.map((lun) => (
                              <tr
                                key={lun.id}
                                className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                              >
                                <td className="py-2.5 pl-10 pr-4">
                                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                    └ LUN {lun.lunId} · {lun.name}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500">
                                    {lun.backingPath}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                                  {lun.backstoreType.toUpperCase()} ·{' '}
                                  <span
                                    className={
                                      (lun.provisioning || 'thin') === 'thin'
                                        ? 'text-sky-600 dark:text-sky-400 font-semibold'
                                        : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                    }
                                  >
                                    {(lun.provisioning || 'thin').toUpperCase()}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900 dark:text-white">
                                  {formatCapacity(lun.sizeGb)}
                                  <div className="text-[11px] text-slate-500">
                                    {lun.blockSize}B · {lun.writeBack ? 'WB-Cache' : 'WT'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                  {lun.vaaiOdx !== false ? 'VAAI/ODX' : 'Standard'}
                                  {lun.unmapTrim !== false ? ' · UNMAP/TRIM' : ''}
                                  {lun.fua !== false ? ' · FUA' : ''}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                                  {(lun.snapshots || []).length} Snap(s)
                                </td>
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setExpandModal({ targetId: target.id, lun });
                                        setExpandSizeGb(lun.sizeGb + 128);
                                      }}
                                      className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                                      title="Kapazität online erweitern"
                                    >
                                      <Expand className="w-3.5 h-3.5" />
                                      Erweitern
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSnapModal({ targetId: target.id, lun });
                                        setSnapName(
                                          `snap-${new Date().toISOString().slice(0, 10)}`
                                        );
                                        setSnapCreateClone(false);
                                        setSnapCloneName(`${lun.name}-clone`);
                                      }}
                                      className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline"
                                      title="Instant-Snapshot oder Klon erstellen"
                                    >
                                      <Camera className="w-3.5 h-3.5" />
                                      Snapshot
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUnmapLun(target.id, lun)}
                                      className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline"
                                      title="Zuordnung aufheben (ohne Datenverlust)"
                                    >
                                      <Unlink className="w-3.5 h-3.5" />
                                      Trennen
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteLun(target.id, lun.id)}
                                      className="text-red-600 dark:text-red-400 hover:underline"
                                    >
                                      Löschen
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* QNAP Signature Section: Unmapped LUNs Pool */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-white/[0.02] border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Nicht zugeordnete iSCSI-LUNs (Unmapped LUN Pool · {unmappedLuns.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Wie in QNAP QTS/QuTS hero können LUNs unabhängig von Targets existieren und per 1-Klick verlustfrei neu zugeordnet werden.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLunWizTargetId('__unmapped__');
                  setLunWizStep(1);
                  setShowLunWizard(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <Plus className="w-3.5 h-3.5" />
                Freie LUN anlegen
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/40 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.06]">
                  <tr>
                    <th className="py-2.5 px-5 text-left font-medium">LUN-Name &amp; Backstore</th>
                    <th className="py-2.5 px-4 text-left font-medium">Kapazität &amp; Provisioning</th>
                    <th className="py-2.5 px-4 text-left font-medium">Ziel-Target wählen</th>
                    <th className="py-2.5 px-5 text-right font-medium">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {unmappedLuns.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-5 px-5 text-center text-slate-500">
                        Alle vorhandenen LUNs sind aktuell einem iSCSI-Target zugeordnet.
                      </td>
                    </tr>
                  ) : (
                    unmappedLuns.map((lun) => (
                      <tr key={lun.id}>
                        <td className="py-3 px-5">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white">
                            {lun.name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {lun.backstoreType.toUpperCase()} · {lun.backingPath}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-200">
                          {formatCapacity(lun.sizeGb)} · {(lun.provisioning || 'thin').toUpperCase()}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={mapTargetByLunId[lun.id] || targets[0]?.id || ''}
                            onChange={(e) =>
                              setMapTargetByLunId((prev) => ({
                                ...prev,
                                [lun.id]: e.target.value,
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                          >
                            {targets.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.alias}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            onClick={() => handleMapUnmappedLun(lun)}
                            className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF] font-semibold hover:underline"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Zuordnen
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLun(null, lun.id)}
                            className="text-red-600 dark:text-red-400 hover:underline"
                          >
                            Löschen
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: OPTISCHE LAUFWERKE & SAS-TAPE (LTO) ALS iSCSI PSCSI        */}
      {/* ================================================================= */}
      {viewMode === 'guided' && activeTab === 'passthrough' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="p-6 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Disc className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
                Optische Laufwerke (CD/DVD/Blu-ray) &amp; SAS-Tape-Laufwerke (LTO) als iSCSI Target
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-3xl">
                Stellt physisch angeschlossene optische Laufwerke (<span className="font-mono">/dev/sr*</span>) sowie SAS-/FC-Bandlaufwerke &amp; Media-Changer (<span className="font-mono">LTO-4 bis LTO-9 · /dev/nst* · /dev/sg*</span>) per Linux LIO <span className="font-mono">backstores/pscsi</span> direkt als iSCSI-Target bereit.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={pscsiAclInput}
                onChange={(e) => setPscsiAclInput(e.target.value)}
                placeholder="Optional: Initiator-IQN ACL (leer = dynamisch)"
                className="w-64 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => void refreshPscsi()}
                disabled={pscsiLoading || !isLiveHost}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${pscsiLoading ? 'animate-spin' : ''}`} />
                SCSI/SAS Bus scannen
              </button>
            </div>
          </div>

          {pscsiError && (
            <div className="mx-6 mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{pscsiError}</span>
            </div>
          )}

          {isLiveHost && !pscsiStatus.tools.targetcli && (
            <div className="mx-6 mt-4 p-3.5 rounded-lg bg-amber-50 dark:bg-[#141008] border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
              Für LIO PSCSI-Passthrough wird <span className="font-mono font-semibold">targetcli-fb</span> benötigt: <span className="font-mono">yay -S targetcli-fb</span> sowie <span className="font-mono">pacman -S lsscsi sg3_utils</span>.
            </div>
          )}

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-3 px-6 font-medium">Typ &amp; Laufwerk</th>
                  <th className="py-3 px-4 font-medium">Gerätepfad &amp; SCSI H:C:T:L</th>
                  <th className="py-3 px-4 font-medium">iSCSI Target IQN (PSCSI)</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">iSCSI Freigabe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {pscsiStatus.devices.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-6 text-center text-slate-500">
                      Keine optischen Laufwerke (/dev/sr*) oder SAS-Tape-Laufwerke (/dev/nst*) am Host erkannt.
                    </td>
                  </tr>
                ) : (
                  pscsiStatus.devices.map((dev) => {
                    const isBusy = pscsiBusyId === dev.id;
                    return (
                      <tr
                        key={dev.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-3.5 px-6">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            {dev.kind === 'optical' ? (
                              <Disc className="w-4 h-4 text-sky-500 shrink-0" />
                            ) : (
                              <Database className="w-4 h-4 text-emerald-500 shrink-0" />
                            )}
                            <span>
                              {dev.vendor} {dev.model}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {dev.kind === 'optical'
                              ? `Optisches Laufwerk · ${dev.mediaLoaded ? 'Medium eingelegt' : 'Leer'}`
                              : dev.kind === 'tape'
                              ? `SAS-Tape-Laufwerk${dev.ltoGeneration ? ` (${dev.ltoGeneration})` : ' (LTO)'}`
                              : 'SCSI Media Changer'}
                            {' · Rev '}
                            {dev.revision}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-200">
                          <div>{dev.devicePath}</div>
                          <div className="text-[11px] text-slate-500">
                            {dev.sgDev ? `${dev.sgDev} · ` : ''}H:C:T:L {dev.hctl}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300 break-all">
                          {dev.exported && dev.iqn ? (
                            <div>
                              <div className="text-slate-900 dark:text-white">{dev.iqn}</div>
                              <div className="text-[11px] text-slate-500">
                                Portal {dev.portalIp}:{dev.portalPort}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Nicht freigegeben</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono">
                          <span
                            className={
                              dev.exported
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-slate-500'
                            }
                          >
                            {dev.exported ? 'EXPORTIERT' : 'LOKAL'}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTogglePscsiExport(dev)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                              dev.exported
                                ? 'border border-red-500/35 text-red-600 dark:text-red-400 hover:bg-red-500/10'
                                : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white'
                            }`}
                          >
                            {dev.exported ? (
                              <>
                                <Unplug className="w-3.5 h-3.5" />
                                {isBusy ? 'Trenne…' : 'Target trennen'}
                              </>
                            ) : (
                              <>
                                <Server className="w-3.5 h-3.5" />
                                {isBusy ? 'Exportiere…' : 'Als iSCSI freigeben'}
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 4: VIRTUELLE LAUFWERKE (QNAP iSCSI INITIATOR / REMOTE TARGET) */}
      {/* ================================================================= */}
      {viewMode === 'guided' && activeTab === 'virtual-disks' && (
        <div className="space-y-5">
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
                Virtuelle Laufwerke — Remote-iSCSI-Targets verbinden (open-iscsi Initiator)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Bindet externe iSCSI-SAN-Ziele (z. B. weiteres NAS, QNAP/Synology, SAN-Array) über <span className="font-mono">iscsiadm</span> als lokale virtuelle Block-Laufwerke in ArctisOS ein.
              </p>
            </div>

            {isLiveHost && !qnapStatus.tools.iscsiadm && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-[#141008] border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
                Für Virtuelle Remote-Laufwerke wird <span className="font-mono font-semibold">open-iscsi</span> benötigt: <span className="font-mono">pacman -S open-iscsi &amp;&amp; systemctl enable --now iscsid</span>.
              </div>
            )}

            <form
              onSubmit={handleDiscoverRemote}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs"
            >
              <div className="md:col-span-4">
                <label className="block text-slate-500 mb-1">Remote-Server IP / Hostname</label>
                <input
                  type="text"
                  required
                  value={remotePortalIp}
                  onChange={(e) => setRemotePortalIp(e.target.value)}
                  placeholder="z. B. 10.10.20.90"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-slate-500 mb-1">Port</label>
                <input
                  type="number"
                  value={remotePortalPort}
                  onChange={(e) => setRemotePortalPort(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-slate-500 mb-1">CHAP-Benutzer (opt.)</label>
                <input
                  type="text"
                  value={remoteChapUser}
                  onChange={(e) => setRemoteChapUser(e.target.value)}
                  placeholder="optional"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-slate-500 mb-1">CHAP-Passwort (opt.)</label>
                <input
                  type="password"
                  value={remoteChapPass}
                  onChange={(e) => setRemoteChapPass(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={qnapBusy === 'discover'}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  {qnapBusy === 'discover' ? 'Suche…' : 'Targets suchen'}
                </button>
              </div>
            </form>

            {discoveredRemoteTargets.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Gefundene Remote-iSCSI-Targets ({discoveredRemoteTargets.length})
                </div>
                {discoveredRemoteTargets.map((item) => (
                  <div
                    key={`${item.portal}-${item.targetIqn}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.09] text-xs"
                  >
                    <div className="font-mono">
                      <div className="font-semibold text-slate-900 dark:text-white break-all">
                        {item.targetIqn}
                      </div>
                      <div className="text-[11px] text-slate-500">Portal {item.portal}</div>
                    </div>
                    <button
                      type="button"
                      disabled={qnapBusy === `connect-${item.targetIqn}`}
                      onClick={() => void handleConnectRemote(item.portal, item.targetIqn)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Verbinden (Login)
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Active Connected Remote Virtual Disks */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Verbundene Virtuelle iSCSI-Laufwerke ({qnapStatus.remoteDisks.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Remote Target IQN</th>
                    <th className="py-3 px-4 font-medium">Portal</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-6 font-medium text-right">Aktion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {qnapStatus.remoteDisks.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-7 px-6 text-center text-slate-500">
                        Keine Remote-iSCSI-Laufwerke verbunden. Nutzen Sie oben „Targets suchen“.
                      </td>
                    </tr>
                  ) : (
                    qnapStatus.remoteDisks.map((disk) => (
                      <tr key={disk.id}>
                        <td className="py-3 px-6 font-mono text-slate-900 dark:text-white break-all">
                          {disk.targetIqn}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                          {disk.portal}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          <span
                            className={
                              disk.connected
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-slate-500'
                            }
                          >
                            {disk.connected ? 'VERBUNDEN' : 'GETRENNT'}
                          </span>
                        </td>
                        <td className="py-3 px-6 text-right">
                          <button
                            type="button"
                            disabled={qnapBusy === `disconnect-${disk.targetIqn}`}
                            onClick={() => void handleDisconnectRemote(disk.portal, disk.targetIqn)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/35 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium"
                          >
                            <Unplug className="w-3.5 h-3.5" />
                            Trennen (Logout)
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: ERWEITERTE EINSTELLUNGEN, iSNS & targetcli SCRIPT          */}
      {/* ================================================================= */}
      {viewMode === 'guided' && activeTab === 'advanced' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSaveAdvancedSettings}
            className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5 text-xs"
          >
            <div className="pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Erweiterte QNAP iSCSI-Einstellungen &amp; iSNS-Dienst
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Zentrale Standardwerte für neue Targets (CRC32C Integritätsprüfung, Multipath/MPIO, Portal-Port) sowie iSNS-Server-Registrierung.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Standard iSCSI-Portal-Port (TCP)
                </label>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={settingsDraft.portalPort}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      portalPort: Number(e.target.value) || 3260,
                    }))
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  iSNS-Server Adresse (optional)
                </label>
                <input
                  type="text"
                  disabled={!settingsDraft.isnsEnabled}
                  value={settingsDraft.isnsServer}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, isnsServer: e.target.value }))
                  }
                  placeholder="z. B. 10.10.20.5"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  iSNS-Port
                </label>
                <input
                  type="number"
                  disabled={!settingsDraft.isnsEnabled}
                  value={settingsDraft.isnsPort}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      isnsPort: Number(e.target.value) || 3205,
                    }))
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsDraft.isnsEnabled}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, isnsEnabled: e.target.checked }))
                  }
                  className="accent-[#0067C0]"
                />
                <span>iSNS-Dienst aktivieren</span>
              </label>
              <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsDraft.headerDigestDefault}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      headerDigestDefault: e.target.checked,
                    }))
                  }
                  className="accent-[#0067C0]"
                />
                <span>Header-Digest (CRC32C)</span>
              </label>
              <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsDraft.dataDigestDefault}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      dataDigestDefault: e.target.checked,
                    }))
                  }
                  className="accent-[#0067C0]"
                />
                <span>Daten-Digest (CRC32C)</span>
              </label>
              <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsDraft.multipleSessionsDefault}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      multipleSessionsDefault: e.target.checked,
                    }))
                  }
                  className="accent-[#0067C0]"
                />
                <span>Mehrere Sitzungen (MPIO)</span>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={qnapBusy === 'settings'}
                className="px-4 py-2 rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-50"
              >
                {qnapBusy === 'settings' ? 'Speichere…' : 'Einstellungen übernehmen'}
              </button>
            </div>
          </form>

          {/* targetcli-fb Script Export (Preview Mode only) */}
          {!isLiveHost && (
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                  /usr/local/bin/arctis-iscsi-apply.sh (targetcli-fb)
                </span>
                <button
                  type="button"
                  onClick={handleCopyCli}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      Kopiert
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Kopieren
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-[11px] font-mono leading-relaxed bg-[#090B0E] text-slate-200 overflow-x-auto max-h-80">
                {cliScript}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* QNAP MODAL 1: STEP-BY-STEP iSCSI TARGET WIZARD                    */}
      {/* ================================================================= */}
      {showTargetWizard && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl max-w-xl w-full p-6 shadow-2xl space-y-5 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  iSCSI-Target-Erstellungsassistent (Schritt {targetWizStep} / 3)
                </h3>
                <p className="text-slate-500 mt-0.5">
                  {targetWizStep === 1
                    ? '1. Target-Name, IQN & Netzwerk-Portal'
                    : targetWizStep === 2
                    ? '2. CHAP-Sicherheit, CRC32C-Digest & MPIO'
                    : '3. Zusammenfassung prüfen & Target erstellen'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTargetWizard(false)}
                className="p-1 text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {targetWizStep === 1 && (
              <div className="space-y-3.5">
                <div>
                  <label className="block text-slate-500 mb-1">Target-Alias / Bezeichnung</label>
                  <input
                    type="text"
                    value={wizAlias}
                    onChange={(e) => setWizAlias(e.target.value)}
                    placeholder="z. B. ESXi Produktiv-Cluster"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    IQN-Suffix (<span className="font-mono">iqn.2026-12.local.arctis:</span>)
                  </label>
                  <input
                    type="text"
                    value={wizIqnSuffix}
                    onChange={(e) => setWizIqnSuffix(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 mb-1">Netzwerk-Portal IP</label>
                    <input
                      type="text"
                      value={wizPortalIp}
                      onChange={(e) => setWizPortalIp(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Portal-Port</label>
                    <input
                      type="number"
                      value={wizPortalPort}
                      onChange={(e) => setWizPortalPort(Number(e.target.value))}
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {targetWizStep === 2 && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wizChapEnabled}
                      onChange={(e) => setWizChapEnabled(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>CHAP-Authentifizierung</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!wizChapEnabled}
                      checked={wizChapMutual}
                      onChange={(e) => setWizChapMutual(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>Mutual-CHAP (gegenseitig)</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wizHeaderDigest}
                      onChange={(e) => setWizHeaderDigest(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>Header-Digest (CRC32C)</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wizDataDigest}
                      onChange={(e) => setWizDataDigest(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>Daten-Digest (CRC32C)</span>
                  </label>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wizMultiSession}
                    onChange={(e) => setWizMultiSession(e.target.checked)}
                    className="accent-[#0067C0]"
                  />
                  <span>Mehrere gleichzeitige Sitzungen (MPIO / Cluster) erlauben</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 mb-1">CHAP-Benutzername</label>
                    <input
                      type="text"
                      disabled={!wizChapEnabled}
                      value={wizChapUser}
                      onChange={(e) => setWizChapUser(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Standard LUN-Masking</label>
                    <select
                      value={wizDefaultAccess}
                      onChange={(e) =>
                        setWizDefaultAccess(e.target.value as 'rw' | 'ro' | 'deny')
                      }
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value="deny">Verweigern (Whitelist)</option>
                      <option value="ro">Nur Lesen (RO)</option>
                      <option value="rw">Lesen/Schreiben (RW)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Erster erlaubter Initiator-IQN</label>
                  <input
                    type="text"
                    value={wizFirstInitiator}
                    onChange={(e) => setWizFirstInitiator(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {targetWizStep === 3 && (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#121212] border border-slate-200 dark:border-white/[0.08] font-mono space-y-1.5">
                <div>
                  <span className="text-slate-500">Alias:</span>{' '}
                  <span className="text-slate-900 dark:text-white font-semibold">
                    {wizAlias.trim() || `QNAP SAN Target (${wizIqnSuffix})`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">IQN:</span> iqn.2026-12.local.arctis:
                  {wizIqnSuffix}
                </div>
                <div>
                  <span className="text-slate-500">Portal:</span> {wizPortalIp}:{wizPortalPort}
                </div>
                <div>
                  <span className="text-slate-500">Sicherheit:</span>{' '}
                  {wizChapEnabled
                    ? wizChapMutual
                      ? `Mutual-CHAP (${wizChapUser})`
                      : `CHAP (${wizChapUser})`
                    : 'Ohne CHAP'}{' '}
                  · Masking-Standard: {wizDefaultAccess.toUpperCase()}
                </div>
                <div>
                  <span className="text-slate-500">Protokoll:</span> Header-Digest{' '}
                  {wizHeaderDigest ? 'CRC32C' : 'Aus'} · Daten-Digest{' '}
                  {wizDataDigest ? 'CRC32C' : 'Aus'} · MPIO {wizMultiSession ? 'Ein' : 'Aus'}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() =>
                  targetWizStep === 1
                    ? setShowTargetWizard(false)
                    : setTargetWizStep((s) => (s === 3 ? 2 : 1))
                }
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300"
              >
                {targetWizStep === 1 ? 'Abbrechen' : 'Zurück'}
              </button>
              {targetWizStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setTargetWizStep((s) => (s === 1 ? 2 : 3))}
                  className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                >
                  Weiter
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinishTargetWizard}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Target erstellen
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* QNAP MODAL 2: STEP-BY-STEP BLOCK / FILE LUN WIZARD                */}
      {/* ================================================================= */}
      {showLunWizard && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl max-w-xl w-full p-6 shadow-2xl space-y-5 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  iSCSI-LUN-Erstellungsassistent (Schritt {lunWizStep} / 3)
                </h3>
                <p className="text-slate-500 mt-0.5">
                  {lunWizStep === 1
                    ? '1. LUN-Typ (Block-ZVOL vs. FileIO) & Thin/Thick Provisioning'
                    : lunWizStep === 2
                    ? '2. Kapazität, Sektorgröße, VAAI/ODX & SSD TRIM/UNMAP'
                    : '3. Target-Zuordnung wählen oder als freie LUN anlegen'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLunWizard(false)}
                className="p-1 text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {lunWizStep === 1 && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 mb-1">LUN-Name</label>
                    <input
                      type="text"
                      value={lunWizName}
                      onChange={(e) => setLunWizName(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Backstore-Typ</label>
                    <select
                      value={lunWizBackstore}
                      onChange={(e) => {
                        const v = e.target.value as IscsiLun['backstoreType'];
                        setLunWizBackstore(v);
                        if (v === 'fileio') setLunWizPath(`/srv/tank/iscsi/${lunWizName}.img`);
                        if (v === 'zvol') setLunWizPath(`/dev/zvol/tank/${lunWizName}`);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value="zvol">Block-basiert (ZFS ZVOL · Snapshots)</option>
                      <option value="fileio">Dateibasiert (FileIO Image)</option>
                      <option value="block">Raw Block-Gerät</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Zuweisungsmethode (QNAP Provisioning)</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setLunWizProvisioning('thin')}
                      className={`p-3 text-left rounded-lg border ${
                        lunWizProvisioning === 'thin'
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15'
                          : 'border-slate-200 dark:border-white/[0.1]'
                      }`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Thin Provisioning
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Belegt Speicher erst bei Schreibvorgängen · Ideal mit UNMAP/TRIM.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLunWizProvisioning('thick')}
                      className={`p-3 text-left rounded-lg border ${
                        lunWizProvisioning === 'thick'
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15'
                          : 'border-slate-200 dark:border-white/[0.1]'
                      }`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Thick Provisioning
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Reserviert gesamte Kapazität sofort · Maximale IOPS-Konstanz.
                      </div>
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Backstore-Pfad</label>
                  <input
                    type="text"
                    value={lunWizPath}
                    onChange={(e) => setLunWizPath(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {lunWizStep === 2 && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 mb-1">Kapazität (GB)</label>
                    <input
                      type="number"
                      min={1}
                      value={lunWizSizeGb}
                      onChange={(e) => setLunWizSizeGb(Number(e.target.value))}
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Sektorgröße</label>
                    <select
                      value={lunWizBlockSize}
                      onChange={(e) => setLunWizBlockSize(Number(e.target.value) as 512 | 4096)}
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value={4096}>4K (4096 Bytes · Empfohlen)</option>
                      <option value={512}>512 Bytes (Legacy ESXi / Windows)</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lunWizWriteBack}
                      onChange={(e) => setLunWizWriteBack(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>Write-Back Cache</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lunWizVaai}
                      onChange={(e) => setLunWizVaai(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>VMware VAAI &amp; Windows ODX</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lunWizTrim}
                      onChange={(e) => setLunWizTrim(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>SSD TRIM / SCSI UNMAP</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lunWizFua}
                      onChange={(e) => setLunWizFua(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>Force Unit Access (FUA)</span>
                  </label>
                </div>
              </div>
            )}

            {lunWizStep === 3 && (
              <div className="space-y-3.5">
                <div>
                  <label className="block text-slate-500 mb-1">Target-Zuordnung</label>
                  <select
                    value={lunWizTargetId}
                    onChange={(e) => setLunWizTargetId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  >
                    <option value="__unmapped__">
                      Nicht zuordnen (im Unmapped-LUN-Pool anlegen)
                    </option>
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        Direkt zuordnen → {t.alias} ({t.iqn})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#121212] border border-slate-200 dark:border-white/[0.08] font-mono space-y-1">
                  <div>
                    <span className="text-slate-500">LUN:</span> {lunWizName} ({formatCapacity(lunWizSizeGb)} ·{' '}
                    {lunWizProvisioning.toUpperCase()})
                  </div>
                  <div>
                    <span className="text-slate-500">Pfad:</span> {lunWizBackstore.toUpperCase()} · {lunWizPath}
                  </div>
                  <div>
                    <span className="text-slate-500">Offload:</span> {lunWizBlockSize}B ·{' '}
                    {lunWizVaai ? 'VAAI/ODX' : 'Standard'} · {lunWizTrim ? 'UNMAP' : 'Kein UNMAP'}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() =>
                  lunWizStep === 1
                    ? setShowLunWizard(false)
                    : setLunWizStep((s) => (s === 3 ? 2 : 1))
                }
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300"
              >
                {lunWizStep === 1 ? 'Abbrechen' : 'Zurück'}
              </button>
              {lunWizStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setLunWizStep((s) => (s === 1 ? 2 : 3))}
                  className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                >
                  Weiter
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinishLunWizard}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  LUN erstellen
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* QNAP MODAL 3: ONLINE LUN EXPAND                                   */}
      {/* ================================================================= */}
      {expandModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                LUN-Kapazität online erweitern
              </h3>
              <button
                type="button"
                onClick={() => setExpandModal(null)}
                className="p-1 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="font-mono text-slate-600 dark:text-slate-300 space-y-1">
              <div>
                LUN: <strong className="text-slate-900 dark:text-white">{expandModal.lun.name}</strong>
              </div>
              <div>Aktuell: {formatCapacity(expandModal.lun.sizeGb)}</div>
              <div className="text-[11px] text-slate-500">{expandModal.lun.backingPath}</div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Neue Zielgröße (GB)</label>
              <input
                type="number"
                min={expandModal.lun.sizeGb + 1}
                value={expandSizeGb}
                onChange={(e) => setExpandSizeGb(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExpandModal(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={qnapBusy === `expand-${expandModal.lun.id}`}
                onClick={() => void handleConfirmExpand()}
                className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-50"
              >
                Online erweitern
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* QNAP MODAL 4: INSTANT LUN SNAPSHOT & CLONE                        */}
      {/* ================================================================= */}
      {snapModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Instant LUN-Snapshot &amp; Klon (ZFS)
              </h3>
              <button
                type="button"
                onClick={() => setSnapModal(null)}
                className="p-1 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="font-mono text-slate-600 dark:text-slate-300">
              LUN: <strong className="text-slate-900 dark:text-white">{snapModal.lun.name}</strong> ({snapModal.lun.backingPath})
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Snapshot-Bezeichnung</label>
              <input
                type="text"
                value={snapName}
                onChange={(e) => setSnapName(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={snapCreateClone}
                onChange={(e) => setSnapCreateClone(e.target.checked)}
                className="accent-[#0067C0]"
              />
              <span>Sofortigen beschreibbaren LUN-Klon im Unmapped-Pool erzeugen</span>
            </label>
            {snapCreateClone && (
              <div>
                <label className="block text-slate-500 mb-1">Name der geklonten LUN</label>
                <input
                  type="text"
                  value={snapCloneName}
                  onChange={(e) => setSnapCloneName(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSnapModal(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={qnapBusy === `snap-${snapModal.lun.id}`}
                onClick={() => void handleConfirmSnapshot()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
              >
                Snapshot ausführen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
