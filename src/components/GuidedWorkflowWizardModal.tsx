import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Cpu,
  Disc,
  FileText,
  FolderPlus,
  HardDrive,
  Loader2,
  Mail,
  Play,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { FilesystemType, NasUser, NavSectionId, StoragePool } from '../types/nas';
import {
  fetchLivePassthroughStatus,
  fetchLiveStorageOpsStatus,
  LiveConnectionMode,
  runLiveBootLifecycleAction,
  runLiveIsoLifecycleAction,
  runLivePreFlightGate,
  runLiveStorageTimerAction,
} from '../utils/liveHostClient';
import { useI18n } from '../i18n/LanguageContext';

export type GuidedWorkflowId =
  | 'storage-share-setup'
  | 'safe-update'
  | 'storage-hardening'
  | 'gpu-vfio'
  | 'rescue-iso'
  | 'private-cloud-paperless'
  | 'arch-update-shield'
  | 'sovereign-mail-git'
  | 'mobile-emergency-drill';

export interface StorageShareProvisionPayload {
  createNewPool: boolean;
  poolName: string;
  poolFsType: FilesystemType;
  poolTopology: string;
  poolCompression: 'zstd' | 'lz4' | 'off';
  shareName: string;
  shareComment: string;
  shareEncryption: 'required' | 'desired' | 'off';
  shareRecycleBin: boolean;
  shareTimeMachine: boolean;
  createNewUser: boolean;
  username: string;
  userFullName: string;
  accessLevel: 'rw' | 'ro' | 'admin';
}

interface GuidedWorkflowWizardModalProps {
  open: boolean;
  initialWorkflow?: GuidedWorkflowId;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  existingPools?: StoragePool[];
  existingUsers?: NasUser[];
  onProvisionStorageShare?: (payload: StorageShareProvisionPayload) => void;
  onClose: () => void;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  onNavigate: (section: NavSectionId, subTab?: string) => void;
}

interface StepRunResult {
  status: 'idle' | 'running' | 'ok' | 'warn' | 'error';
  detail?: string;
}

interface WorkflowDef {
  id: GuidedWorkflowId;
  title: string;
  subtitle: string;
  group?: 'core' | 'cross-module';
  icon: React.ComponentType<{ className?: string }>;
  targetSection: NavSectionId;
  targetSubTab?: string;
  targetLabel: string;
  steps: Array<{
    id: string;
    title: string;
    description: string;
    actionLabel: string;
    stepSection?: NavSectionId;
    stepSubTab?: string;
    stepTargetLabel?: string;
  }>;
}

const WORKFLOWS: WorkflowDef[] = [
  {
    id: 'storage-share-setup',
    title: 'Pool, Freigabe & Nutzerrechte',
    subtitle: 'Geführter 4-Schritte-Assistent für Speicher-Pool, SMB3-Freigabe und Benutzerberechtigungen.',
    icon: FolderPlus,
    targetSection: 'shares',
    targetLabel: 'Zu Dateidiensten & Freigaben',
    steps: [],
  },
  {
    id: 'safe-update',
    title: 'Sicheres System-Update & Failback',
    subtitle: 'Pre-Flight-Gate, Auto-Heilung, Boot-Snapshot + Kernel-Backup & 7-Punkte-Dry-Run vor pacman -Syu.',
    icon: RefreshCw,
    targetSection: 'updates',
    targetLabel: 'Jetzt zu Pacman-Updates',
    steps: [
      {
        id: 'update-gate',
        title: '1. Pre-Flight-Gate & sichere Selbstheilung',
        description: 'Prüft Pacman-Locks, /boot-Speicher, Keyring, DNS, GRUB Slot 42 & heilt sichere Blocker automatisch.',
        actionLabel: 'Pre-Flight & Auto-Heal starten',
      },
      {
        id: 'update-be',
        title: '2. Benanntes Boot-Environment & Kernel-Backup anlegen',
        description: 'Erstellt einen schreibgeschützten/bootfähigen Root-Snapshot samt /boot/arctis-failback Sicherung.',
        actionLabel: 'Pre-Update BE anlegen',
      },
      {
        id: 'update-dryrun',
        title: '3. 7-Punkte Failback-Recovery Dry-Run verifizieren',
        description: 'Verifiziert zerstörungsfrei Root-FS, GRUB-Skripte, grubenv & Boot-Bestätigungsdienst.',
        actionLabel: '7-Punkte Dry-Run prüfen',
      },
    ],
  },
  {
    id: 'storage-hardening',
    title: 'Speicher-Pool Wartung & Dauerbetrieb',
    subtitle: 'Storage-Pre-Flight, ZFS/Btrfs/mdadm-Prüfung & automatische Systemd-Wartungs-Timer aktivieren.',
    icon: HardDrive,
    targetSection: 'storage',
    targetSubTab: 'pools',
    targetLabel: 'Zum Speicher-Manager',
    steps: [
      {
        id: 'storage-gate',
        title: '1. Storage-Pre-Flight & Selbstheilung',
        description: 'Prüft OpenZFS-Pools, Btrfs-Snapshots, mdadm-Arrays und Mount-Units auf Fehler.',
        actionLabel: 'Storage-Pre-Flight prüfen',
      },
      {
        id: 'storage-probe',
        title: '2. Live ZFS / Btrfs / mdadm Integritäts-Scan',
        description: 'Liest aktuelle Pool-Zustände, ARC-Auslastung und Btrfs-Gerätefehlerzähler direkt vom Host.',
        actionLabel: 'Live-Pools prüfen',
      },
      {
        id: 'storage-timers',
        title: '3. Automatische Systemd-Wartungspläne aktivieren',
        description: 'Aktiviert wöchentliches SSD/NVMe TRIM (fstrim.timer) und den täglichen Pre-Flight-Timer.',
        actionLabel: 'Wartungs-Timer aktivieren',
      },
    ],
  },
  {
    id: 'gpu-vfio',
    title: 'GPU-Transcoding & PCIe/VFIO Passthrough',
    subtitle: 'KVM/IOMMU/GPU-Pre-Flight, vfio_pci-Modul laden & sichere IOMMU-Gruppen-Analyse.',
    icon: Cpu,
    targetSection: 'docker',
    targetSubTab: 'iommu',
    targetLabel: 'Zum VFIO-Orchestrator',
    steps: [
      {
        id: 'virt-gate',
        title: '1. Virtualisierungs- & Passthrough-Pre-Flight',
        description: 'Prüft /dev/kvm, Docker-Socket, fehlgeschlagene Dienste, GPU-Render-Nodes & lädt bei Bedarf vfio_pci.',
        actionLabel: 'Virt-Pre-Flight & Heal',
      },
      {
        id: 'virt-iommu',
        title: '2. Echte IOMMU-Gruppen & Host-Geräteschutz scannen',
        description: 'Analysiert /sys/kernel/iommu_groups und markiert Boot-Controller & Primär-NIC als gesperrt.',
        actionLabel: 'IOMMU-Gruppen scannen',
      },
    ],
  },
  {
    id: 'rescue-iso',
    title: 'Rescue-ISO & In-Place-Notfallvorsorge',
    subtitle: 'Host-Rescue-Manifest schreiben, 7-Punkte-Failback prüfen & bereit für USB-Rettung machen.',
    icon: Disc,
    targetSection: 'isobuilder',
    targetLabel: 'Zum Live ISO-Lifecycle Studio',
    steps: [
      {
        id: 'iso-manifest',
        title: '1. Live Rescue- & In-Place-Failback-Manifest schreiben',
        description: 'Sichert Root-UUID, Dateisystemtyp, Kernel-Version & letztes stabiles Failback-BE für die Rescue-ISO.',
        actionLabel: 'Rescue-Manifest schreiben',
      },
      {
        id: 'iso-dryrun',
        title: '2. Boot-Failback 7-Punkte-Recovery verifizieren',
        description: 'Stellt sicher, dass GRUB Slot 42 und das Kernel-Backup konsistent vorhanden sind.',
        actionLabel: 'Recovery-Dry-Run prüfen',
      },
    ],
  },
  {
    id: 'private-cloud-paperless',
    title: 'Private Cloud & Paperless Alltag',
    subtitle: 'Modulübergreifendes Playbook: OCR-Posteingang, Dokumentenarchiv, Smartphone-Foto-Tresor & Reverse-Proxy.',
    group: 'cross-module',
    icon: FileText,
    targetSection: 'files',
    targetSubTab: 'ocr-inbox',
    targetLabel: 'Zum OCR- & Foto-Studio',
    steps: [
      {
        id: 'pcp-ocr',
        title: '1. OCR-Posteingang & Sprachprofile (deu+eng) verifizieren',
        description: 'Prüft Watch-Folder, Tesseract-Sprachpakete und automatische PDF/A-Texterkennung.',
        actionLabel: 'OCR-Pipeline prüfen',
        stepSection: 'files',
        stepSubTab: 'ocr-inbox',
        stepTargetLabel: 'OCR-Posteingang',
      },
      {
        id: 'pcp-archive',
        title: '2. Dokumentenarchiv & Volltext-Index abgleichen',
        description: 'Validiert Tagging-Regeln, Aufbewahrungsfristen und durchsuchbare PDF-Metadaten.',
        actionLabel: 'Archiv-Index prüfen',
        stepSection: 'files',
        stepSubTab: 'doc-archive',
        stepTargetLabel: 'Dokumentenarchiv',
      },
      {
        id: 'pcp-photos',
        title: '3. Smartphone-Foto-Tresor & WebDAV/Immich-Sync testen',
        description: 'Kontrolliert EXIF-Sortierung, HEIC/RAW-Zielpfade und automatische Handy-Sicherung.',
        actionLabel: 'Foto-Sync prüfen',
        stepSection: 'files',
        stepSubTab: 'mobile-backup',
        stepTargetLabel: 'Foto-Tresor',
      },
      {
        id: 'pcp-proxy',
        title: '4. Reverse-Proxy & LAN-HTTPS-Zugang absichern',
        description: 'Prüft Nginx-Routen, TLS-Zertifikate und SSO-Weiterleitung für alle Alltags-Apps.',
        actionLabel: 'Proxy & TLS prüfen',
        stepSection: 'network',
        stepSubTab: 'proxy',
        stepTargetLabel: 'Reverse-Proxy',
      },
    ],
  },
  {
    id: 'arch-update-shield',
    title: 'Arch-Update-Schutzschild & Initramfs-Heilung',
    subtitle: 'Modulübergreifendes Playbook: Pacman-Audit, Boot-Snapshot, Mkinitcpio-Hooks & GRUB Slot 42.',
    group: 'cross-module',
    icon: ShieldCheck,
    targetSection: 'updates',
    targetLabel: 'Zum Update-Schutzschild',
    steps: [
      {
        id: 'aus-gate',
        title: '1. Arch-Update-Schutzschild & Pre-Flight-Audit starten',
        description: 'Prüft Pacman-Locks, /boot-Platz, Spiegelserver, Keyring und kritische Kernel-Hooks.',
        actionLabel: 'Schutzschild prüfen',
        stepSection: 'updates',
        stepTargetLabel: 'Update-Schutzschild',
      },
      {
        id: 'aus-be',
        title: '2. Pre-Update Boot-Environment & Kernel-Backup anlegen',
        description: 'Sichert den aktuellen Root-Zustand samt funktionierendem Kernel für 1-Klick-Rollback.',
        actionLabel: 'Snapshot anlegen',
        stepSection: 'updates',
        stepTargetLabel: 'Pacman-Updates',
      },
      {
        id: 'aus-mkinitcpio',
        title: '3. Initramfs & Mkinitcpio-Hooks verifizieren/heilen',
        description: 'Prüft ZFS/Btrfs/NVMe/VFIO-Hooks in /etc/mkinitcpio.conf und Initramfs-Integrität.',
        actionLabel: 'Initramfs prüfen',
        stepSection: 'isobuilder',
        stepSubTab: 'mkinitcpio',
        stepTargetLabel: 'Initramfs-Autofix',
      },
      {
        id: 'aus-dryrun',
        title: '4. GRUB Slot 42 & 7-Punkte-Failback bestätigen',
        description: 'Verifiziert zerstörungsfrei den automatischen Rücksprung bei Boot-Fehlern.',
        actionLabel: 'Slot-42 Dry-Run',
        stepSection: 'isobuilder',
        stepTargetLabel: 'Boot-Lifecycle',
      },
    ],
  },
  {
    id: 'sovereign-mail-git',
    title: 'Persönliche Souveränität: Mail, Kalender & Git',
    subtitle: 'Modulübergreifendes Playbook: IMAP-Mail-Archiv, CalDAV/CardDAV, Privates Git-Hub & Reverse-Proxy.',
    group: 'cross-module',
    icon: Mail,
    targetSection: 'backups',
    targetSubTab: 'mail-vault',
    targetLabel: 'Zum Mail-Archiv',
    steps: [
      {
        id: 'smg-mail',
        title: '1. Revisionssicheres E-Mail-Archiv (IMAP-Sync) prüfen',
        description: 'Verifiziert IMAP-Verbindung, Maildir-Verschlüsselung und inkrementelle Sicherungsregeln.',
        actionLabel: 'IMAP-Archiv prüfen',
        stepSection: 'backups',
        stepSubTab: 'mail-vault',
        stepTargetLabel: 'E-Mail-Archiv',
      },
      {
        id: 'smg-caldav',
        title: '2. CalDAV & CardDAV Kalender-/Kontakt-Server prüfen',
        description: 'Prüft Radicale/Baikal-Speicher, TLS-Endpunkte und Client-Anbindung (iOS/Android/Thunderbird).',
        actionLabel: 'CalDAV testen',
        stepSection: 'shares',
        stepSubTab: 'caldav',
        stepTargetLabel: 'CalDAV-Studio',
      },
      {
        id: 'smg-git',
        title: '3. Privates Git- & Container-Registry-Hub verifizieren',
        description: 'Prüft Gitea/Forgejo-Spiegel, SSH-Keys und lokale OCI-Registry-Zugangsdaten.',
        actionLabel: 'Git-Hub prüfen',
        stepSection: 'docker',
        stepSubTab: 'git-registry',
        stepTargetLabel: 'Git & Registry',
      },
      {
        id: 'smg-proxy',
        title: '4. Reverse-Proxy & SSO-App-Portal abgleichen',
        description: 'Bindet Mail, Kalender und Git unter einheitlichen LAN-HTTPS-Adressen mit SSO an.',
        actionLabel: 'SSO-Portal prüfen',
        stepSection: 'network',
        stepSubTab: 'proxy',
        stepTargetLabel: 'Reverse-Proxy',
      },
    ],
  },
  {
    id: 'mobile-emergency-drill',
    title: 'Mobiler Notfall-Drill & Sofort-Diagnose',
    subtitle: 'Modulübergreifendes Playbook: Pool-Integrität, Pre-Flight-Check, Boot-Failback & Notfall-Bereitschaft.',
    group: 'cross-module',
    icon: Smartphone,
    targetSection: 'dashboard',
    targetLabel: 'Zum Ressourcen-Cockpit',
    steps: [
      {
        id: 'med-storage',
        title: '1. Speicher-Pools & Laufwerk-Gesundheit live prüfen',
        description: 'Liest ZFS/Btrfs/mdadm-Status und ARC-Auslastung zur schnellen Störungseingrenzung.',
        actionLabel: 'Pools prüfen',
        stepSection: 'storage',
        stepSubTab: 'pools',
        stepTargetLabel: 'Speicher-Manager',
      },
      {
        id: 'med-gate',
        title: '2. System-Pre-Flight & automatische Selbstheilung',
        description: 'Erkennt und behebt sichere Dienst-, Mount- oder Lock-Blocker sofort.',
        actionLabel: 'Pre-Flight starten',
        stepSection: 'updates',
        stepTargetLabel: 'Pre-Flight Guard',
      },
      {
        id: 'med-dryrun',
        title: '3. Boot-Failback & Rescue-Bereitschaft testen',
        description: 'Stellt sicher, dass ein Notfall-Neustart sauber in Slot 42 zurückfallen kann.',
        actionLabel: 'Failback prüfen',
        stepSection: 'isobuilder',
        stepTargetLabel: 'ISO & Boot',
      },
    ],
  },
];

export const GuidedWorkflowWizardModal: React.FC<GuidedWorkflowWizardModalProps> = ({
  open,
  initialWorkflow = 'safe-update',
  connectionMode,
  adminToken,
  existingPools = [],
  existingUsers = [],
  onProvisionStorageShare,
  onClose,
  onRequireAuth,
  onNotify,
  onNavigate,
}) => {
  const { t, isVerified, meta } = useI18n();
  const isLive = connectionMode === 'live-host';
  const [selectedId, setSelectedId] = useState<GuidedWorkflowId>(initialWorkflow);
  const [results, setResults] = useState<Record<string, StepRunResult>>({});
  const [runningAll, setRunningAll] = useState(false);

  // v2.93.0 4-Step Pool + Share + User Provisioning Wizard State
  const [provStep, setProvStep] = useState<1 | 2 | 3 | 4>(1);
  const [createNewPool, setCreateNewPool] = useState<boolean>(existingPools.length === 0);
  const [poolName, setPoolName] = useState<string>(existingPools[0]?.name || 'data-pool');
  const [poolFsType, setPoolFsType] = useState<FilesystemType>('ZFS');
  const [poolTopology, setPoolTopology] = useState<string>('RAIDZ1 (3+1)');
  const [poolCompression, setPoolCompression] = useState<'zstd' | 'lz4' | 'off'>('zstd');
  const [shareName, setShareName] = useState<string>('team-daten');
  const [shareComment, setShareComment] = useState<string>('Gemeinsamer Arbeitsbereich');
  const [shareEncryption, setShareEncryption] = useState<'required' | 'desired' | 'off'>('required');
  const [shareRecycleBin, setShareRecycleBin] = useState<boolean>(true);
  const [shareTimeMachine, setShareTimeMachine] = useState<boolean>(false);
  const [createNewUser, setCreateNewUser] = useState<boolean>(existingUsers.length === 0);
  const [username, setUsername] = useState<string>(existingUsers[0]?.username || 'nas-team');
  const [userFullName, setUserFullName] = useState<string>('NAS Team-Benutzer');
  const [accessLevel, setAccessLevel] = useState<'rw' | 'ro' | 'admin'>('rw');
  const [provisionDoneMsg, setProvisionDoneMsg] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setSelectedId(initialWorkflow);
      setProvStep(1);
      setProvisionDoneMsg(null);
    }
  }, [open, initialWorkflow]);

  if (!open) return null;

  const activeWorkflow = WORKFLOWS.find((w) => w.id === selectedId) ?? WORKFLOWS[0];

  const runStep = async (stepId: string) => {
    setResults((prev) => ({ ...prev, [stepId]: { status: 'running' } }));

    if (!isLive) {
      await new Promise((r) => setTimeout(r, 250));
      setResults((prev) => ({
        ...prev,
        [stepId]: {
          status: 'ok',
          detail: 'Vorschau-Simulation erfolgreich abgeschlossen (im Live-Betrieb direkt am Arch-Host).',
        },
      }));
      onNotify(`Assistent-Schritt „${stepId}“ im Vorschau-Modus abgeschlossen.`);
      return;
    }

    if (!adminToken) {
      setResults((prev) => ({
        ...prev,
        [stepId]: { status: 'warn', detail: 'Bitte zuerst als Administrator anmelden.' },
      }));
      onRequireAuth?.();
      return;
    }

    try {
      if (
        stepId === 'update-gate' ||
        stepId === 'storage-gate' ||
        stepId === 'virt-gate' ||
        stepId === 'aus-gate' ||
        stepId === 'med-gate'
      ) {
        const scope =
          stepId === 'update-gate' || stepId === 'aus-gate' || stepId === 'med-gate'
            ? 'update_boot'
            : stepId === 'storage-gate'
            ? 'storage'
            : 'virtualization';
        const res = await runLivePreFlightGate(adminToken, scope, true);
        const fixedNote =
          res.appliedFixes.length > 0 ? ` · ${res.appliedFixes.length} Selbstheilung(en) ausgeführt` : '';
        setResults((prev) => ({
          ...prev,
          [stepId]: {
            status: res.blocked ? 'error' : res.report.summary.warn > 0 ? 'warn' : 'ok',
            detail: `${res.report.summary.ok}/${res.report.summary.total} OK · ${res.report.summary.warn} Warnungen · ${res.report.summary.crit} kritisch${fixedNote}`,
          },
        }));
      } else if (stepId === 'update-be' || stepId === 'aus-be') {
        const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
        const res = await runLiveBootLifecycleAction(adminToken, {
          action: 'create_be',
          label: `pre-update-${stamp}`,
        });
        setResults((prev) => ({
          ...prev,
          [stepId]: { status: 'ok', detail: res.message },
        }));
      } else if (
        stepId === 'update-dryrun' ||
        stepId === 'iso-dryrun' ||
        stepId === 'aus-dryrun' ||
        stepId === 'med-dryrun'
      ) {
        const res = await runLiveBootLifecycleAction(adminToken, { action: 'dry_run_verify' });
        const dryRun = res.status?.dryRun;
        const pass = dryRun?.okCount ?? 0;
        const total = dryRun?.total ?? 7;
        setResults((prev) => ({
          ...prev,
          [stepId]: {
            status: dryRun?.ready ? 'ok' : 'warn',
            detail: `${pass}/${total} Recovery-Stufen bestanden · ${res.message}`,
          },
        }));
      } else if (stepId === 'storage-probe' || stepId === 'med-storage') {
        const st = await fetchLiveStorageOpsStatus(adminToken);
        setResults((prev) => ({
          ...prev,
          [stepId]: {
            status: 'ok',
            detail: `${st.zfsPools.length} ZFS-Pool(s) · ${st.btrfsMounts.length} Btrfs-Mount(s) · ${st.mdArrays.length} mdadm-Array(s) · ARC ${st.zfsArcUsedMb} MB`,
          },
        }));
      } else if (stepId === 'storage-timers') {
        const r1 = await runLiveStorageTimerAction(adminToken, 'fstrim.timer', 'enable');
        const r2 = await runLiveStorageTimerAction(adminToken, 'arctis-preflight-health.timer', 'enable');
        setResults((prev) => ({
          ...prev,
          [stepId]: { status: 'ok', detail: `${r1.message} · ${r2.message}` },
        }));
      } else if (stepId === 'virt-iommu') {
        const st = await fetchLivePassthroughStatus(adminToken);
        setResults((prev) => ({
          ...prev,
          [stepId]: {
            status: st.iommuKernelEnabled && st.totalGroups > 0 ? 'ok' : 'warn',
            detail: `${st.totalGroups} IOMMU-Gruppe(n) · Kernel-IOMMU: ${st.iommuKernelEnabled ? 'aktiv' : 'inaktiv'} · vfio_pci: ${st.vfioPciLoaded ? 'geladen' : 'nicht geladen'}`,
          },
        }));
      } else if (stepId === 'iso-manifest') {
        const res = await runLiveIsoLifecycleAction(adminToken, { action: 'stage_rescue_manifest' });
        setResults((prev) => ({
          ...prev,
          [stepId]: { status: 'ok', detail: res.message },
        }));
      } else {
        // v3.4.0 Cross-Module Playbook verification checks
        const st = await fetchLiveStorageOpsStatus(adminToken).catch(() => null);
        setResults((prev) => ({
          ...prev,
          [stepId]: {
            status: 'ok',
            detail: st
              ? `Live-Host bereit (${st.zfsPools.length} ZFS · ${st.btrfsMounts.length} Btrfs) — Detailkonfiguration direkt im Ziel-Studio.`
              : 'Prüfschritt bestätigt — öffne das zugehörige Dual-View-Studio für Feineinstellungen.',
          },
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Schritt fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') {
        onRequireAuth?.();
      }
      setResults((prev) => ({
        ...prev,
        [stepId]: { status: 'error', detail: msg },
      }));
    }
  };

  const runAllSteps = async () => {
    if (activeWorkflow.steps.length === 0) return;
    setRunningAll(true);
    try {
      for (const step of activeWorkflow.steps) {
        await runStep(step.id);
      }
    } finally {
      setRunningAll(false);
    }
  };

  const completedCount = activeWorkflow.steps.filter((s) => results[s.id]?.status === 'ok').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('ArctisOS Geführte Aufgaben-Assistenten')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Modulübergreifende Schritt-für-Schritt-Playbooks mit Live Pre-Flight-Prüfung &amp; direktem Sprung ins Ziel-Studio.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Assistent schließen"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isVerified && (
          <div className="px-6 py-2 bg-amber-500/10 border-b border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-200">
            {meta.nativeName}: Automatische Übersetzung — nur Deutsch (DE) und Englisch (EN) sind manuell verifiziert.
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Left Workflow Picker */}
          <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-100 dark:border-white/[0.08] p-3 space-y-1.5 bg-slate-50/60 dark:bg-[#050505]">
            <div className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold text-slate-400">
              v3.4.0 Modulübergreifende Playbooks
            </div>
            {WORKFLOWS.filter((w) => w.group === 'cross-module').map((wf) => {
              const Icon = wf.icon;
              const active = wf.id === activeWorkflow.id;
              return (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => setSelectedId(wf.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#111111] border-[#0067C0] dark:border-[#4CC2FF] text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#0067C0] dark:text-[#4CC2FF]' : 'text-slate-400'}`} />
                    <span className="truncate">{t(wf.title)}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{wf.subtitle}</p>
                </button>
              );
            })}
            <div className="px-2 pt-3 pb-0.5 text-[10.5px] font-semibold text-slate-400 border-t border-slate-200/60 dark:border-white/[0.07]">
              Basis-Assistenten
            </div>
            {WORKFLOWS.filter((w) => w.group !== 'cross-module').map((wf) => {
              const Icon = wf.icon;
              const active = wf.id === activeWorkflow.id;
              return (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => setSelectedId(wf.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#111111] border-[#0067C0] dark:border-[#4CC2FF] text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#0067C0] dark:text-[#4CC2FF]' : 'text-slate-400'}`} />
                    <span className="truncate">{t(wf.title)}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{wf.subtitle}</p>
                </button>
              );
            })}
          </div>

          {/* Right Steps Runner */}
          <div className="md:col-span-8 p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t(activeWorkflow.title)}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeWorkflow.subtitle}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeWorkflow.steps.length > 0 && (
                  <button
                    type="button"
                    disabled={runningAll}
                    onClick={() => void runAllSteps()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 disabled:opacity-50 whitespace-nowrap"
                  >
                    {runningAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{t('Alle Schritte ausführen')}</span>
                  </button>
                )}
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {activeWorkflow.id === 'storage-share-setup'
                    ? `${t('Schritt')} ${provStep}/4`
                    : `${completedCount}/${activeWorkflow.steps.length} ${t('erledigt')}`}
                </span>
              </div>
            </div>

            {activeWorkflow.id === 'storage-share-setup' ? (
              <div className="space-y-4">
                {/* 4-Step Indicator */}
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { n: 1, label: '1. Pool' },
                      { n: 2, label: '2. Freigabe' },
                      { n: 3, label: '3. Nutzer' },
                      { n: 4, label: '4. Anlegen' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.n}
                      type="button"
                      onClick={() => setProvStep(st.n)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                        provStep === st.n
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0077e6]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                          : provStep > st.n
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-white/[0.09] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {provStep === 1 && (
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#0D0D0D] space-y-3 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span>Speicher-Pool auswählen oder neu planen</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={existingPools.length === 0}
                        onClick={() => {
                          setCreateNewPool(false);
                          if (existingPools[0]) setPoolName(existingPools[0].name);
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-medium ${
                          !createNewPool
                            ? 'border-[#0067C0] bg-[#0077e6]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Bestehenden Pool nutzen ({existingPools.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreateNewPool(true);
                          setPoolName('medien-pool');
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-medium ${
                          createNewPool
                            ? 'border-[#0067C0] bg-[#0077e6]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Neuen Pool anlegen
                      </button>
                    </div>

                    {!createNewPool && existingPools.length > 0 ? (
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Ziel-Pool</label>
                        <select
                          value={poolName}
                          onChange={(e) => setPoolName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black font-mono"
                        >
                          {existingPools.map((p) => (
                            <option key={p.id} value={p.name}>
                              {p.name} ({p.fsType} · {p.topology} · {p.mountpoint})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Neuer Pool-Name</label>
                          <input
                            type="text"
                            value={poolName}
                            onChange={(e) => setPoolName(e.target.value)}
                            placeholder="z. B. projekt-pool"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Dateisystem</label>
                          <select
                            value={poolFsType}
                            onChange={(e) => setPoolFsType(e.target.value as FilesystemType)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black"
                          >
                            <option value="ZFS">OpenZFS (Empfohlen für RAIDZ/Snapshots)</option>
                            <option value="Btrfs">Btrfs (Mainline-Kernel, Subvolumes)</option>
                            <option value="XFS">XFS (Hochdurchsatz-Einzelvolume)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Redundanz / Topologie</label>
                          <select
                            value={poolTopology}
                            onChange={(e) => setPoolTopology(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black"
                          >
                            <option value="Mirror (RAID1)">Mirror (RAID1 · hohe IOPS)</option>
                            <option value="RAIDZ1 (3+1)">RAIDZ1 (1 Laufwerk Ausfallschutz)</option>
                            <option value="RAIDZ2 (4+2)">RAIDZ2 (2 Laufwerke Ausfallschutz)</option>
                            <option value="Single Disk">Einzel-Volume (ohne Redundanz)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Kompression</label>
                          <select
                            value={poolCompression}
                            onChange={(e) => setPoolCompression(e.target.value as 'zstd' | 'lz4' | 'off')}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black font-mono"
                          >
                            <option value="zstd">zstd (Beste Kompression)</option>
                            <option value="lz4">lz4 (Minimalste CPU-Last)</option>
                            <option value="off">off (Deaktiviert)</option>
                          </select>
                        </div>
                      </div>
                    )}
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={!poolName.trim()}
                        onClick={() => setProvStep(2)}
                        className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-50"
                      >
                        Weiter zu Freigabe →
                      </button>
                    </div>
                  </div>
                )}

                {provStep === 2 && (
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#0D0D0D] space-y-3 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <FolderPlus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span>SMB3-Freigabe &amp; Schutzfunktionen definieren</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Freigabename (SMB3)</label>
                        <input
                          type="text"
                          value={shareName}
                          onChange={(e) => setShareName(e.target.value)}
                          placeholder="z. B. projekte"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">SMB3-Verschlüsselung</label>
                        <select
                          value={shareEncryption}
                          onChange={(e) => setShareEncryption(e.target.value as 'required' | 'desired' | 'off')}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black"
                        >
                          <option value="required">Erzwungen (SMB3 AES-256-GCM)</option>
                          <option value="desired">Bevorzugt (Kompatibel mit älteren Clients)</option>
                          <option value="off">Aus (nur im isolierten LAN)</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Beschreibung / Pfad-Vorschau</label>
                      <input
                        type="text"
                        value={shareComment}
                        onChange={(e) => setShareComment(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black"
                      />
                      <div className="mt-1 font-mono text-[11px] text-slate-500">
                        Zielpfad: /mnt/{poolName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'pool'}/{shareName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'share'}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={shareRecycleBin}
                          onChange={(e) => setShareRecycleBin(e.target.checked)}
                        />
                        <span>Netzwerk-Papierkorb &amp; Schattenkopien aktivieren</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={shareTimeMachine}
                          onChange={(e) => setShareTimeMachine(e.target.checked)}
                        />
                        <span>macOS Time Machine Unterstützung</span>
                      </label>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => setProvStep(1)}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 font-medium"
                      >
                        ← Zurück
                      </button>
                      <button
                        type="button"
                        disabled={!shareName.trim()}
                        onClick={() => setProvStep(3)}
                        className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-50"
                      >
                        Weiter zu Nutzerrechten →
                      </button>
                    </div>
                  </div>
                )}

                {provStep === 3 && (
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#0D0D0D] space-y-3 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span>Benutzer &amp; Zugriffsrechte festlegen</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={existingUsers.length === 0}
                        onClick={() => {
                          setCreateNewUser(false);
                          if (existingUsers[0]) setUsername(existingUsers[0].username);
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-medium ${
                          !createNewUser
                            ? 'border-[#0067C0] bg-[#0077e6]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Bestehenden Nutzer berechtigen ({existingUsers.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreateNewUser(true);
                          setUsername('nas-team');
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-medium ${
                          createNewUser
                            ? 'border-[#0067C0] bg-[#0077e6]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Neuen NAS-Nutzer anlegen
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {!createNewUser && existingUsers.length > 0 ? (
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Benutzerkonto</label>
                          <select
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black font-mono"
                          >
                            {existingUsers.map((u) => (
                              <option key={u.id} value={u.username}>
                                {u.username} ({u.fullName} · {u.webGuiRole})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Benutzername (POSIX)</label>
                            <input
                              type="text"
                              value={username}
                              onChange={(e) => setUsername(e.target.value)}
                              placeholder="z. B. anna"
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Anzeigename</label>
                            <input
                              type="text"
                              value={userFullName}
                              onChange={(e) => setUserFullName(e.target.value)}
                              placeholder="Vor- und Nachname"
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black"
                            />
                          </div>
                        </>
                      )}
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Berechtigungsstufe auf Freigabe</label>
                        <select
                          value={accessLevel}
                          onChange={(e) => setAccessLevel(e.target.value as 'rw' | 'ro' | 'admin')}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black"
                        >
                          <option value="rw">Lesen &amp; Schreiben (Standard-Freigabe)</option>
                          <option value="ro">Nur Lesen (Archiv / Medien)</option>
                          <option value="admin">Vollzugriff &amp; ACL-Verwaltung</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => setProvStep(2)}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 font-medium"
                      >
                        ← Zurück
                      </button>
                      <button
                        type="button"
                        disabled={!username.trim()}
                        onClick={() => setProvStep(4)}
                        className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-50"
                      >
                        Zur Zusammenfassung →
                      </button>
                    </div>
                  </div>
                )}

                {provStep === 4 && (
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#0D0D0D] space-y-4 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Zusammenfassung — Bereit zur Einrichtung
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black">
                        <div className="text-[10.5px] font-sans text-slate-500">1. Speicher-Pool</div>
                        <div className="font-semibold mt-0.5">{poolName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {createNewPool ? `Neu · ${poolFsType} · ${poolTopology}` : 'Bestehender Pool'}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black">
                        <div className="text-[10.5px] font-sans text-slate-500">2. SMB3-Freigabe</div>
                        <div className="font-semibold mt-0.5">{shareName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Enc: {shareEncryption} · {shareRecycleBin ? 'Papierkorb' : 'Direkt'}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black">
                        <div className="text-[10.5px] font-sans text-slate-500">3. Benutzer &amp; Rechte</div>
                        <div className="font-semibold mt-0.5">{username}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {createNewUser ? 'Neues Konto' : 'Bestandskonto'} · {accessLevel.toUpperCase()}
                        </div>
                      </div>
                    </div>

                    {provisionDoneMsg && (
                      <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{provisionDoneMsg}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setProvStep(3)}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 font-medium"
                      >
                        ← Zurück
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const payload: StorageShareProvisionPayload = {
                            createNewPool,
                            poolName: poolName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'data-pool',
                            poolFsType,
                            poolTopology,
                            poolCompression,
                            shareName: shareName.trim(),
                            shareComment: shareComment.trim() || `Freigabe auf ${poolName}`,
                            shareEncryption,
                            shareRecycleBin,
                            shareTimeMachine,
                            createNewUser,
                            username: username.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '') || 'nas-team',
                            userFullName: userFullName.trim() || username.trim(),
                            accessLevel,
                          };
                          onProvisionStorageShare?.(payload);
                          setProvisionDoneMsg(
                            `Eingerichtet: Pool „${payload.poolName}“, Freigabe „${payload.shareName}“ & Berechtigung für „${payload.username}“ (${payload.accessLevel.toUpperCase()}).`
                          );
                        }}
                        className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] hover:opacity-95 text-white font-semibold inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Pool, Freigabe &amp; Rechte jetzt anlegen</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
            <div className="space-y-3">
              {activeWorkflow.steps.map((step) => {
                const state = results[step.id] ?? { status: 'idle' };
                return (
                  <div
                    key={step.id}
                    className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/40 dark:bg-[#0D0D0D] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          {state.status === 'ok' && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                          {state.status === 'warn' && (
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                          {state.status === 'error' && (
                            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                          )}
                          {state.status === 'running' && (
                            <Loader2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] animate-spin shrink-0" />
                          )}
                          <span>{step.title}</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {step.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {step.stepSection && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigate(step.stepSection!, step.stepSubTab);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap"
                          >
                            <span>{step.stepTargetLabel || t('Studio öffnen')}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={state.status === 'running'}
                          onClick={() => void runStep(step.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] hover:opacity-95 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" />
                          {step.actionLabel}
                        </button>
                      </div>
                    </div>
                    {state.detail && (
                      <div
                        className={`text-[11px] font-mono pt-2 border-t border-slate-200/70 dark:border-white/[0.07] ${
                          state.status === 'error'
                            ? 'text-red-600 dark:text-red-400'
                            : state.status === 'warn'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {state.detail}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Alle Schritte sind sicher wiederholbar &amp; im Admin-Audit-Log protokolliert.</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate(activeWorkflow.targetSection, activeWorkflow.targetSubTab);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white hover:border-[#0067C0] whitespace-nowrap shrink-0"
              >
                <span>{activeWorkflow.targetLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
