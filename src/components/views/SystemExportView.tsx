import React, { useRef, useState } from 'react';
import {
  Download,
  Copy,
  Check,
  RotateCcw,
  Terminal,
  ShieldCheck,
  Lock,
  Upload,
  KeyRound,
  FileArchive,
  Eye,
  EyeOff,
  Sparkles,
  X,
  AlertTriangle,
  Activity,
  CheckCircle2,
  XCircle,
  FileText,
  RefreshCw,
  ShieldAlert,
  History,
} from 'lucide-react';
import { EmergencyRecoveryPanel } from './EmergencyRecoveryPanel';
import { MaintenancePilotPanel } from './MaintenancePilotPanel';
import { ConfigTimeMachinePanel } from './ConfigTimeMachinePanel';
import { NasState, PqcSecurityConfig } from '../../types/nas';
import {
  generateAllVpnClientsBundle,
  generateArchBootstrapScript,
  generateDirectoryConf,
  generateExtraProtocolsConf,
  generateForeignMountImportScript,
  generateGrafanaPrometheusStackConf,
  generateLmSensorsConf,
  generateNetworkBondVlanConf,
  generateNfsExportsConf,
  generateNvmeAlertingConf,
  generateOpsNutSnmpAcmeConf,
  generatePqcHardeningConf,
  generatePxeDnsmasqConf,
  generatePxeGrubCfg,
  generateSanoidConf,
  generateSftpsConf,
  generateSmbConf,
  generateStorageAdvancedConf,
  generateVeraCryptBitwardenScript,
  generateWireGuardConf,
} from '../../utils/archConfigGenerators';
import {
  createPqcEncryptedBackup,
  decryptPqcBackup,
  PqcBackupEnvelope,
} from '../../utils/pqcCrypto';
import {
  fetchLatestIntegrationAudit,
  fetchLiveHostBackup,
  LiveConnectionMode,
  LiveIntegrationAuditReport,
  runLiveIntegrationAudit,
} from '../../utils/liveHostClient';
import { ARCTIS_CURRENT_VERSION } from '../../data/releaseHistory';
import {
  BackupVersionCheckResult,
  checkBackupRestoreCompatibility,
} from '../../utils/backupVersionGuard';

interface SystemExportViewProps {
  state: NasState;
  onUpdatePqcSecurity: (cfg: PqcSecurityConfig) => void;
  onRestoreState: (restored: NasState | Record<string, unknown>) => Promise<void> | void;
  onResetDefaults: (confirmPhrase: string) => Promise<void> | void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  hostApiVersion?: string;
  initialSubTab?: string | null;
}

type ExportFileKey =
  | 'bootstrap'
  | 'pqc_hardening'
  | 'lm_sensors'
  | 'nvme_alerts'
  | 'grafana_stack'
  | 'foreign_ro_import'
  | 'veracrypt_bw'
  | 'storage_adv'
  | 'smb'
  | 'nfs'
  | 'extra_protocols'
  | 'network_bond_vlan'
  | 'ops_nut_snmp_acme'
  | 'pxe_dnsmasq'
  | 'pxe_grub'
  | 'wireguard'
  | 'vpn_clients'
  | 'sanoid'
  | 'sftps'
  | 'directory';

const FILE_TABS: Array<{ key: ExportFileKey; label: string; filename: string }> = [
  { key: 'bootstrap', label: 'Arch Installer Skript', filename: 'arctisos-bootstrap.sh' },
  { key: 'pqc_hardening', label: 'PQC Hardening (SSH/TLS/WG)', filename: 'arctisos-pqc-hardening.conf' },
  { key: 'lm_sensors', label: 'Hardware-Sensoren (lm_sensors)', filename: 'arctisos-hwmon.conf' },
  { key: 'nvme_alerts', label: 'NVMe Alarme (Alertmanager, SMTP, Webhook)', filename: 'nvme-alertmanager-rules.yml' },
  { key: 'grafana_stack', label: 'Grafana, Prometheus & Loki Stack', filename: 'grafana-observability-stack.yml' },
  { key: 'foreign_ro_import', label: 'Read-Only Mount & Import (FAT32/NTFS/ReFS/ext)', filename: 'arctis-foreign-import.sh' },
  { key: 'veracrypt_bw', label: 'VeraCrypt + Bitwarden CLI', filename: 'arctis-veracrypt-bw.sh' },
  { key: 'storage_adv', label: 'mdadm / MergerFS / SnapRAID', filename: 'storage-advanced.conf' },
  { key: 'smb', label: 'smb.conf (Multichannel + TM)', filename: 'smb.conf' },
  { key: 'nfs', label: '/etc/exports (NFS)', filename: 'exports' },
  { key: 'extra_protocols', label: 'S3, WebDAV/S, AFP & DLNA', filename: 'arctisos-protocols.conf' },
  { key: 'network_bond_vlan', label: 'LACP Bonding & 802.1Q VLANs', filename: '10-arctis-bond-vlan.network' },
  { key: 'ops_nut_snmp_acme', label: 'USV NUT, SNMPv3 & ACME', filename: 'arctisos-ops.conf' },
  { key: 'pxe_dnsmasq', label: 'PXE dnsmasq SecureBoot', filename: 'arctisos-pxe-secureboot.conf' },
  { key: 'pxe_grub', label: 'PXE UEFI grub.cfg', filename: 'grub.cfg' },
  { key: 'wireguard', label: 'WireGuard Server wg0.conf', filename: 'wg0.conf' },
  { key: 'vpn_clients', label: 'VPN Clients (WG/Tailscale/OVPN)', filename: 'arctisos-vpn-clients.conf' },
  { key: 'sanoid', label: 'Snapshots sanoid.conf', filename: 'sanoid.conf' },
  { key: 'sftps', label: 'SFTPS sshd + vsftpd', filename: '99-arctisos-sftp.conf' },
  { key: 'directory', label: 'AD / LDAP / RADIUS / 2FA', filename: 'sssd-krb5-radius.conf' },
];

export const SystemExportView: React.FC<SystemExportViewProps> = ({
  state,
  onUpdatePqcSecurity,
  onRestoreState,
  onResetDefaults,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  hostApiVersion,
  initialSubTab = null,
}) => {
  const effectiveCurrentVersion = (hostApiVersion || ARCTIS_CURRENT_VERSION).replace(/^v/i, '');
  const [viewTab, setViewTab] = useState<'export' | 'timemachine' | 'emergency-recovery' | 'maintenance-pilot'>(() =>
    initialSubTab === 'timemachine' ||
    initialSubTab === 'emergency-recovery' ||
    initialSubTab === 'maintenance-pilot'
      ? initialSubTab
      : 'export'
  );
  React.useEffect(() => {
    if (
      initialSubTab === 'export' ||
      initialSubTab === 'timemachine' ||
      initialSubTab === 'emergency-recovery' ||
      initialSubTab === 'maintenance-pilot'
    ) {
      setViewTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [selected, setSelected] = useState<ExportFileKey>('bootstrap');
  const [copied, setCopied] = useState(false);
  const [busyHostBackup, setBusyHostBackup] = useState(false);

  // PQC Backup & Restore state
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [busyCrypto, setBusyCrypto] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<{
    name: string;
    rawText: string;
    isPqcEncrypted: boolean;
    versionCheck: BackupVersionCheckResult;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Quick-Action Encrypted JSON Archive Modal state
  const [quickArchiveOpen, setQuickArchiveOpen] = useState(false);
  const [quickPassphrase, setQuickPassphrase] = useState('');
  const [showQuickPass, setShowQuickPass] = useState(false);
  const [quickPassCopied, setQuickPassCopied] = useState(false);
  const [quickArchiveError, setQuickArchiveError] = useState<string | null>(null);

  // Hardened Factory Reset confirmation dialog state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmInput, setResetConfirmInput] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const expectedResetPhrase = `RESET ${state.hostname}`;

  const pqc = state.pqcSecurity;

  const generateStrongPassphrase = (): string => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
    const bytes = new Uint8Array(20);
    crypto.getRandomValues(bytes);
    const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
    return `${chars.slice(0, 5).join('')}-${chars.slice(5, 10).join('')}-${chars
      .slice(10, 15)
      .join('')}-${chars.slice(15, 20).join('')}`;
  };

  const openQuickArchiveModal = () => {
    setQuickArchiveError(null);
    setQuickPassCopied(false);
    if (backupPassphrase.trim().length >= 8) {
      setQuickPassphrase(backupPassphrase.trim());
    } else if (!quickPassphrase) {
      setQuickPassphrase('');
    }
    setQuickArchiveOpen(true);
  };

  const getContent = (key: ExportFileKey): string => {
    switch (key) {
      case 'bootstrap':
        return generateArchBootstrapScript(state);
      case 'pqc_hardening':
        return generatePqcHardeningConf(state);
      case 'lm_sensors':
        return generateLmSensorsConf(state);
      case 'nvme_alerts':
        return generateNvmeAlertingConf(state);
      case 'grafana_stack':
        return generateGrafanaPrometheusStackConf(state);
      case 'foreign_ro_import':
        return generateForeignMountImportScript(state);
      case 'veracrypt_bw':
        return generateVeraCryptBitwardenScript(state);
      case 'storage_adv':
        return generateStorageAdvancedConf(state);
      case 'smb':
        return generateSmbConf(state);
      case 'nfs':
        return generateNfsExportsConf(state);
      case 'extra_protocols':
        return generateExtraProtocolsConf(state);
      case 'network_bond_vlan':
        return generateNetworkBondVlanConf(state);
      case 'ops_nut_snmp_acme':
        return generateOpsNutSnmpAcmeConf(state);
      case 'pxe_dnsmasq':
        return generatePxeDnsmasqConf(state);
      case 'pxe_grub':
        return generatePxeGrubCfg(state);
      case 'wireguard':
        return generateWireGuardConf(state);
      case 'vpn_clients':
        return generateAllVpnClientsBundle(state);
      case 'sanoid':
        return generateSanoidConf(state);
      case 'sftps':
        return generateSftpsConf(state);
      case 'directory':
        return generateDirectoryConf(state);
    }
  };

  const activeMeta = FILE_TABS.find((t) => t.key === selected) ?? FILE_TABS[0];
  const content = getContent(selected);

  const downloadText = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Datei "${filename}" heruntergeladen.`);
  };

  const handleExportPlainJson = () => {
    const stampedPayload = {
      format: 'ARCTISOS-PLAIN-CONFIG-V1',
      arctisVersion: effectiveCurrentVersion,
      minTargetVersion: effectiveCurrentVersion,
      exportedAt: new Date().toISOString(),
      ...state,
    };
    downloadText(`arctisos-config-${state.hostname}-v${effectiveCurrentVersion}.json`, JSON.stringify(stampedPayload, null, 2));
  };

  const [auditRunning, setAuditRunning] = useState(false);
  const [auditReport, setAuditReport] = useState<LiveIntegrationAuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditRawOpen, setAuditRawOpen] = useState(false);
  const [auditCopied, setAuditCopied] = useState(false);

  const handleRunLiveIntegrationAudit = async () => {
    if (connectionMode !== 'live-host') {
      setAuditError('Nur auf einem verbundenen ArctisOS Live-Host verfügbar — es werden keine Mockup-Testergebnisse erzeugt.');
      onNotify('Live-Integrations-Audit erfordert einen verbundenen ArctisOS Arch-Host (kein Mockup).');
      return;
    }
    setAuditRunning(true);
    setAuditError(null);
    try {
      const report = await runLiveIntegrationAudit(adminToken);
      setAuditReport(report);
      onNotify(
        `Live-Audit abgeschlossen: ${report.totals.pass} PASS · ${report.totals.warn} WARN · ${report.totals.fail} FAIL — Logfile gespeichert unter ${report.logFilePath}`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setAuditError('Admin-Anmeldung erforderlich, um den Live-Integrations-Audit auszuführen.');
      } else {
        const msg = err instanceof Error ? err.message : 'Live-Integrations-Audit fehlgeschlagen.';
        setAuditError(msg);
        onNotify(msg);
      }
    } finally {
      setAuditRunning(false);
    }
  };

  const handleLoadLatestAuditLog = async () => {
    if (connectionMode !== 'live-host') return;
    setAuditError(null);
    try {
      const res = await fetchLatestIntegrationAudit(adminToken);
      if (!res.exists || !res.logText) {
        onNotify('Noch kein Audit-Logfile auf dem Host vorhanden — bitte zuerst den Test starten.');
        return;
      }
      downloadText(`arctis-integration-audit-latest.log`, res.logText);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Logfile konnte nicht geladen werden.');
      }
    }
  };

  const handleDownloadHostEtcBackup = async () => {
    if (connectionMode !== 'live-host') {
      onNotify('Vorschau-Modus: Auf dem Arch-Host lädt dies das komplette Live-Host Backup (nas-config.json + /etc/* + Systemd-Backup-Timer).');
      return;
    }
    setBusyHostBackup(true);
    try {
      const bundle = await fetchLiveHostBackup(adminToken);
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      downloadText(
        `arctis-host-backup-${bundle.hostname}-${ts}.json`,
        JSON.stringify(bundle, null, 2)
      );
      const secCount = bundle.nasConfig ? Object.keys(bundle.nasConfig).length : 0;
      onNotify(
        `Live-Host Komplett-Backup (${Object.keys(bundle.files).length} /etc/* & Timer-Dateien, ${secCount} Konfig-Bereiche) heruntergeladen.`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Host-Backup fehlgeschlagen.');
      }
    } finally {
      setBusyHostBackup(false);
    }
  };

  const exportEncryptedArchive = async (passphrase: string): Promise<boolean> => {
    const trimmed = passphrase.trim();
    if (trimmed.length < 8) {
      onNotify('Bitte eine Passphrase mit mindestens 8 Zeichen angeben.');
      return false;
    }
    setBusyCrypto(true);
    try {
      const envelope = await createPqcEncryptedBackup(state, trimmed, effectiveCurrentVersion);
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      downloadText(
        `arctisos-${state.hostname}-${ts}.arctis-pqc.json`,
        JSON.stringify(envelope, null, 2)
      );
      onUpdatePqcSecurity({
        ...pqc,
        lastBackupAt: `${new Date().toLocaleDateString('de-DE')} ${new Date().toLocaleTimeString('de-DE', {
          hour: '2-digit',
          minute: '2-digit',
        })}`,
      });
      onNotify(
        'Verschlüsseltes NAS-Konfigurationsarchiv (AES-256-GCM + PBKDF2-SHA-512) heruntergeladen.'
      );
      return true;
    } catch {
      onNotify('Verschlüsselung fehlgeschlagen (WebCrypto nicht verfügbar).');
      return false;
    } finally {
      setBusyCrypto(false);
    }
  };

  const handleExportPqcBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await exportEncryptedArchive(backupPassphrase);
    if (ok) setBackupPassphrase('');
  };

  const handleQuickArchiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickArchiveError(null);
    if (quickPassphrase.trim().length < 8) {
      setQuickArchiveError('Bitte eine Passphrase mit mindestens 8 Zeichen eingeben oder generieren.');
      return;
    }
    const ok = await exportEncryptedArchive(quickPassphrase);
    if (ok) {
      setQuickPassphrase('');
      setShowQuickPass(false);
      setQuickArchiveOpen(false);
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setRestoreError(null);
    const text = await file.text();
    try {
      const parsed = JSON.parse(text);
      const isPqc = parsed?.format === 'ARCTISOS-PQC-BACKUP-V1';
      const versionCheck = checkBackupRestoreCompatibility(parsed, effectiveCurrentVersion);
      setPendingRestoreFile({
        name: file.name,
        rawText: text,
        isPqcEncrypted: isPqc,
        versionCheck,
      });
      if (!versionCheck.allowed) {
        setRestoreError(versionCheck.reason);
      }
    } catch {
      setRestoreError('Ungültige JSON-Backup-Datei.');
    }
  };

  const handleExecuteRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRestoreFile) return;
    setRestoreError(null);
    if (!pendingRestoreFile.versionCheck.allowed) {
      setRestoreError(pendingRestoreFile.versionCheck.reason);
      return;
    }
    setBusyCrypto(true);
    try {
      const parsed = JSON.parse(pendingRestoreFile.rawText);
      const outerCheck = checkBackupRestoreCompatibility(parsed, effectiveCurrentVersion);
      if (!outerCheck.allowed) {
        setRestoreError(outerCheck.reason);
        setBusyCrypto(false);
        return;
      }
      if (pendingRestoreFile.isPqcEncrypted) {
        if (!restorePassphrase.trim()) {
          setRestoreError('Bitte Passphrase zur Entschlüsselung eingeben.');
          setBusyCrypto(false);
          return;
        }
        const { state: decryptedState, integrityVerified } = await decryptPqcBackup(
          parsed as PqcBackupEnvelope,
          restorePassphrase.trim()
        );
        if (!integrityVerified) {
          setRestoreError('SHA-512 Integritätsprüfung fehlgeschlagen! Datei möglicherweise manipuliert.');
          setBusyCrypto(false);
          return;
        }
        const innerCheck = checkBackupRestoreCompatibility(decryptedState, effectiveCurrentVersion);
        if (!innerCheck.allowed) {
          setPendingRestoreFile((prev) => (prev ? { ...prev, versionCheck: innerCheck } : null));
          setRestoreError(innerCheck.reason);
          setBusyCrypto(false);
          return;
        }
        await onRestoreState(decryptedState);
        setPendingRestoreFile(null);
        setRestorePassphrase('');
      } else {
        const isHostBackupBundle =
          parsed?.format === 'ARCTISOS-HOST-BACKUP-V2' ||
          (parsed?.files && typeof parsed.files === 'object' && parsed?.hostname);
        const isFullNasState = Boolean(parsed?.hostname && Array.isArray(parsed?.pools));
        if (!isFullNasState && !isHostBackupBundle) {
          setRestoreError('JSON-Datei enthält keine gültige ArctisOS Systemkonfiguration oder Live-Host-Backup.');
          setBusyCrypto(false);
          return;
        }
        await onRestoreState(parsed as NasState | Record<string, unknown>);
        setPendingRestoreFile(null);
      }
    } catch (err) {
      setRestoreError(
        err instanceof Error && err.message && err.message !== 'AUTH_REQUIRED'
          ? err.message
          : 'Entschlüsselung oder Wiederherstellung fehlgeschlagen — Passphrase prüfen oder Admin-Login erforderlich.'
      );
    } finally {
      setBusyCrypto(false);
    }
  };

  const handleConfirmFactoryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    const trimmed = resetConfirmInput.trim();
    if (trimmed !== expectedResetPhrase) {
      setResetError(`Bitte exakt "${expectedResetPhrase}" eingeben.`);
      return;
    }
    setResetBusy(true);
    try {
      await onResetDefaults(trimmed);
      setResetConfirmInput('');
      setResetModalOpen(false);
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'Zurücksetzen auf Werkseinstellungen fehlgeschlagen.'
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Tab Switcher: System-Export / Notfall-Pass & NAS-Umzug */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => setViewTab('export')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            viewTab === 'export'
              ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          System-Export, Backup &amp; Selbsttest
        </button>
        <button
          type="button"
          onClick={() => setViewTab('timemachine')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            viewTab === 'timemachine'
              ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Konfigurations-Zeitreise &amp; Diff
        </button>
        <button
          type="button"
          onClick={() => setViewTab('emergency-recovery')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            viewTab === 'emergency-recovery'
              ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          Notfall-Pass &amp; NAS-Umzug
        </button>
        <button
          type="button"
          onClick={() => setViewTab('maintenance-pilot')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            viewTab === 'maintenance-pilot'
              ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Auto-Update &amp; Wartung
        </button>
      </div>

      {viewTab === 'timemachine' && (
        <ConfigTimeMachinePanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRestoreState={onRestoreState}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {viewTab === 'emergency-recovery' && (
        <EmergencyRecoveryPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {viewTab === 'maintenance-pilot' && (
        <MaintenancePilotPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {viewTab === 'export' && (
        <>
      {/* LIVE BACKEND INTEGRATION AUDIT & LOGFILE GENERATOR (ZERO MOCKUP) */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Backend Integration Self-Test (Alle Dienste, Protokolle, ACLs, Backup &amp; Restore)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Führt echte, nicht-destruktive Backend-Prüfungen direkt auf dem Arch-Host aus (Ports, Systemd, testparm, exportfs, RustFS/S3, WebDAV, Time Machine, AFP, DLNA, PXE, setfacl/getfacl, Rsync+SHA256, Host-Backup V2, Netzwerk, Docker/K3s/KVM) und schreibt ein vollständiges Diagnose-Logfile nach <span className="font-mono">/var/log/arctis-integration-audit-*.log</span>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void handleLoadLatestAuditLog()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                Letztes Logfile
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRunLiveIntegrationAudit()}
              disabled={auditRunning || connectionMode !== 'live-host'}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${auditRunning ? 'animate-spin' : ''}`} />
              {auditRunning ? 'Prüfe alle Host-Integrationen...' : 'Alle Integrationen testen (Live-Host)'}
            </button>
          </div>
        </div>

        {connectionMode !== 'live-host' && (
          <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300">
            Kein Live-Arch-Host verbunden — der Integration-Test erzeugt bewusst keine Mockup-Ergebnisse. Auf dem installierten NAS-Host in der WebUI oder per CLI (<span className="font-mono">arctis-self-test</span>) ausführen.
          </div>
        )}

        {auditError && (
          <div className="px-3.5 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            {auditError}
          </div>
        )}

        {auditReport && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  PASS: {auditReport.totals.pass}
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                  WARN: {auditReport.totals.warn}
                </span>
                <span className="text-red-600 dark:text-red-400 font-semibold">
                  FAIL: {auditReport.totals.fail}
                </span>
                <span className="text-slate-500">
                  SKIP: {auditReport.totals.skip}
                </span>
                <span className="text-slate-400">
                  · {auditReport.durationMs} ms · Datei: {auditReport.logFilePath}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAuditRawOpen((v) => !v)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  {auditRawOpen ? 'Tabelle anzeigen' : 'Rohes Logfile anzeigen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(auditReport.logText);
                    setAuditCopied(true);
                    onNotify('Vollständiges Audit-Logfile in die Zwischenablage kopiert.');
                    window.setTimeout(() => setAuditCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  {auditCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {auditCopied ? 'Kopiert' : 'Log kopieren'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ts = auditReport.startedAt.replace(/[:.]/g, '-').slice(0, 19);
                    downloadText(`arctis-integration-audit-${auditReport.hostname}-${ts}.log`, auditReport.logText);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Logfile (.log) herunterladen
                </button>
              </div>
            </div>

            {auditRawOpen ? (
              <pre className="max-h-[420px] overflow-auto p-4 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed rounded-lg border border-white/[0.1]">
                {auditReport.logText}
              </pre>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg overflow-hidden">
                {auditReport.checks.map((chk) => (
                  <div key={chk.id} className="px-4 py-3 text-xs space-y-1 bg-white dark:bg-[#080A0D]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {chk.status === 'PASS' && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                        {chk.status === 'WARN' && <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />}
                        {chk.status === 'FAIL' && <XCircle className="w-4 h-4 text-red-500 shrink-0" />}
                        {chk.status === 'SKIP' && <Activity className="w-4 h-4 text-slate-400 shrink-0" />}
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">[{chk.category}]</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{chk.name}</span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold shrink-0 ${
                          chk.status === 'PASS'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : chk.status === 'WARN'
                            ? 'text-amber-600 dark:text-amber-400'
                            : chk.status === 'FAIL'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {chk.status} · {chk.durationMs} ms
                      </span>
                    </div>
                    <div className="pl-6 text-slate-700 dark:text-slate-300 font-mono text-[11px] break-all">
                      {chk.summary}
                    </div>
                    {chk.detail && (
                      <pre className="ml-6 mt-1 p-2 rounded bg-slate-50 dark:bg-[#050505] text-[10px] font-mono text-slate-500 dark:text-slate-400 whitespace-pre-wrap break-all border border-slate-200/70 dark:border-white/[0.06]">
                        {chk.detail}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* QUICK-ACTION HEADER BAR */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileArchive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <h1 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              System-Konfiguration &amp; Verschlüsseltes Gesamtarchiv
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Host <span className="font-mono text-slate-700 dark:text-slate-300">{state.hostname}</span> ·{' '}
            {state.pools.length} Pools · {state.smbShares.length + state.nfsExports.length} Freigaben ·{' '}
            {state.dockerContainers.length} Container · {state.kvmVms.length} VMs ·{' '}
            {state.iscsiTargets.length} iSCSI-Targets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {connectionMode === 'live-host' && (
            <button
              type="button"
              onClick={() => {
                setResetConfirmInput('');
                setResetError(null);
                setResetModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border border-red-200 dark:border-red-900/60 rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Werkseinstellungen
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDownloadHostEtcBackup()}
            disabled={busyHostBackup}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {busyHostBackup ? 'Lese Host-Backup...' : 'Arch-Host Komplett-Backup (V2)'}
          </button>
          <button
            type="button"
            onClick={openQuickArchiveModal}
            disabled={busyCrypto}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            Verschlüsseltes JSON-Archiv herunterladen
          </button>
        </div>
      </div>

      {/* PQC-READY BACKUP & RESTORE + POST-QUANTUM HARDENING */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Card 1: PQC Encrypted Backup & Restore */}
        <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  PQC-Ready Backup &amp; Restore (Quantenresistente Systemsicherung)
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Echte Client-seitige <span className="font-mono">AES-256-GCM</span> Verschlüsselung (Grover-resistent) +{' '}
                <span className="font-mono">PBKDF2-HMAC-SHA-512</span> (600k Iterationen) + SHA-512 Integritäts-Envelope.
              </p>
            </div>
            <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
              Letztes Backup: {pqc.lastBackupAt}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Export Encrypted */}
            <form
              onSubmit={handleExportPqcBackup}
              className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-3 text-xs"
            >
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <Lock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Verschlüsseltes PQC-Backup erstellen
              </div>
              <input
                type="password"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="Master-Passphrase (mind. 8 Zeichen)"
                className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busyCrypto}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  .arctis-pqc.json sichern
                </button>
                <button
                  type="button"
                  onClick={handleExportPlainJson}
                  className="px-3 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-300"
                >
                  Klartext JSON
                </button>
              </div>
            </form>

            {/* Restore Encrypted or Plain */}
            <form
              onSubmit={handleExecuteRestore}
              className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <Upload className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Konfiguration wiederherstellen
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[#0067C0] dark:text-[#4CC2FF] font-semibold hover:underline"
                >
                  Datei wählen
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.arctis-pqc.json"
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
                className="hidden"
              />
              {pendingRestoreFile ? (
                <div className="space-y-2.5">
                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {pendingRestoreFile.name}{' '}
                    {pendingRestoreFile.isPqcEncrypted ? '(Verschlüsselt)' : '(Klartext JSON)'}
                  </div>
                  {/* Synology-Style Backup Version Compatibility Card */}
                  <div
                    className={`p-3 rounded-lg border flex items-start gap-2.5 text-[11px] ${
                      pendingRestoreFile.versionCheck.allowed
                        ? 'bg-emerald-50 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-500/40 text-red-900 dark:text-red-200'
                    }`}
                  >
                    {pendingRestoreFile.versionCheck.allowed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Lock className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {pendingRestoreFile.versionCheck.allowed
                          ? `Versionsprüfung bestanden (${pendingRestoreFile.versionCheck.backupVersion ? `Backup v${pendingRestoreFile.versionCheck.backupVersion}` : 'Älteres Backup'} → System v${effectiveCurrentVersion})`
                          : `Wiederherstellung gesperrt (Downgrade-Schutz aktiv)`}
                      </div>
                      <p className="leading-relaxed opacity-90">
                        {pendingRestoreFile.versionCheck.allowed
                          ? pendingRestoreFile.versionCheck.reason
                          : `Dieses Backup wurde mit einer neueren ArctisOS-Version (${pendingRestoreFile.versionCheck.backupVersion ? `v${pendingRestoreFile.versionCheck.backupVersion}` : 'neueres Format'}) erstellt. Bitte aktualisieren Sie dieses NAS zuerst auf mindestens v${pendingRestoreFile.versionCheck.backupVersion || effectiveCurrentVersion}, bevor Sie das Backup einspielen.`}
                      </p>
                    </div>
                  </div>
                  {pendingRestoreFile.isPqcEncrypted && pendingRestoreFile.versionCheck.allowed && (
                    <input
                      type="password"
                      value={restorePassphrase}
                      onChange={(e) => setRestorePassphrase(e.target.value)}
                      placeholder="Backup-Passphrase zum Entschlüsseln"
                      className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={busyCrypto || !pendingRestoreFile.versionCheck.allowed}
                    className={`w-full px-3 py-2 font-semibold text-white rounded-lg disabled:opacity-50 ${
                      pendingRestoreFile.versionCheck.allowed
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-slate-400 dark:bg-slate-700 cursor-not-allowed'
                    }`}
                  >
                    {pendingRestoreFile.versionCheck.allowed
                      ? 'Prüfen & Wiederherstellung starten'
                      : 'Gesperrt: System-Update erforderlich'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-4 border border-dashed border-slate-300 dark:border-white/[0.18] rounded-lg text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  .arctis-pqc.json oder .json Backup laden
                </button>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Versionsschutz: Aktuelles System <span className="font-mono font-semibold">v{effectiveCurrentVersion}</span> · Nur Backups von v{effectiveCurrentVersion} oder älter zulässig.
              </p>
              {restoreError && (
                <p className="text-[11px] text-red-500 font-medium">{restoreError}</p>
              )}
            </form>
          </div>
        </section>

        {/* Card 2: Arch Linux PQC Hardening Profile */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Post-Quantum Kryptografie (NIST FIPS 203/204)
              </h3>
              <p className="text-[11px] text-slate-500">Systemweite PQC-Härtung für Arch Linux</p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">KEM-Algorithmus</label>
              <select
                value={pqc.kemAlgorithm}
                onChange={(e) =>
                  onUpdatePqcSecurity({
                    ...pqc,
                    kemAlgorithm: e.target.value as PqcSecurityConfig['kemAlgorithm'],
                  })
                }
                className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                <option value="ML-KEM-768 + X25519 (FIPS 203)">ML-KEM-768 + X25519 (FIPS 203)</option>
                <option value="ML-KEM-1024 + X25519 (FIPS 203)">ML-KEM-1024 + X25519 (FIPS 203)</option>
              </select>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={pqc.sshPqcKex}
                onChange={(e) => onUpdatePqcSecurity({ ...pqc, sshPqcKex: e.target.checked })}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>OpenSSH 10 PQC KEX (mlkem768x25519-sha256)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={pqc.tlsPqcHybrid}
                onChange={(e) => onUpdatePqcSecurity({ ...pqc, tlsPqcHybrid: e.target.checked })}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>OpenSSL 3.5 / Nginx TLS 1.3 (X25519MLKEM768)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={pqc.wireguardRosenpass}
                onChange={(e) =>
                  onUpdatePqcSecurity({ ...pqc, wireguardRosenpass: e.target.checked })
                }
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>WireGuard Rosenpass (Post-Quantum PSK)</span>
            </label>
          </div>
        </section>
      </div>

      {/* ARCH CONFIG GENERATOR BROWSER (Mockup / Preview only — hidden on live Arch host) */}
      {connectionMode !== 'live-host' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Arch Linux System- &amp; Konfigurations-Export
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Alle Einstellungen werden live in ausführbare Arch-Linux-Konfigurationen übersetzt.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setResetConfirmInput('');
                  setResetError(null);
                  setResetModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-red-200 dark:border-red-900/60 rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Werkseinstellungen
              </button>
              <button
                type="button"
                onClick={() => downloadText(activeMeta.filename, content)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {activeMeta.filename} laden
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            <nav className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-2 space-y-1 h-fit max-h-[600px] overflow-y-auto">
              {FILE_TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelected(item.key)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors ${
                    selected === item.key
                      ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <div>{item.label}</div>
                  <div className="font-mono text-[11px] text-slate-400 mt-0.5">{item.filename}</div>
                </button>
              ))}
            </nav>

            <section className="lg:col-span-3 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100 dark:border-white/[0.09]">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {activeMeta.filename}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(content);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Kopiert' : 'In Zwischenablage'}
                </button>
              </div>
              <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1] max-h-[560px]">
                {content}
              </pre>
            </section>
          </div>
        </>
      )}

      {/* QUICK-ACTION ENCRYPTED JSON ARCHIVE MODAL */}
      {quickArchiveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => {
            if (!busyCrypto) setQuickArchiveOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <FileArchive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Verschlüsseltes NAS-Konfigurationsarchiv (JSON)
                </h3>
              </div>
              <button
                type="button"
                disabled={busyCrypto}
                onClick={() => setQuickArchiveOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                aria-label="Dialog schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQuickArchiveSubmit} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Enthaltener Gesamtzustand ({state.hostname})
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed tabular-nums">
                  Exportiert die komplette NAS-Konfiguration inkl. {state.pools.length} Speicher-Pools,{' '}
                  {state.smbShares.length + state.nfsExports.length} Freigaben, Netzwerk/VPN, {state.dockerContainers.length} Container,{' '}
                  {state.kvmVms.length} KVM-VMs, iSCSI/WORM, SmartCtl-Alarmregeln, PQC-Profil &amp; ISO-Setup.
                </p>
                <div className="pt-1 font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">
                  AES-256-GCM · PBKDF2-HMAC-SHA-512 (600.000 Iterationen) · SHA-512 Integritätsprüfung
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="quick-archive-passphrase"
                    className="font-medium text-slate-700 dark:text-slate-200"
                  >
                    Archiv-Passphrase (mind. 8 Zeichen)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const generated = generateStrongPassphrase();
                      setQuickPassphrase(generated);
                      setShowQuickPass(true);
                      setQuickArchiveError(null);
                      setQuickPassCopied(false);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                  >
                    <Sparkles className="w-3 h-3" />
                    Sichere Passphrase generieren
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="quick-archive-passphrase"
                      type={showQuickPass ? 'text' : 'password'}
                      autoFocus
                      value={quickPassphrase}
                      onChange={(e) => {
                        setQuickPassphrase(e.target.value);
                        setQuickArchiveError(null);
                      }}
                      placeholder="Passphrase eingeben oder generieren..."
                      className="w-full pl-3 pr-9 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowQuickPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label={showQuickPass ? 'Passphrase verbergen' : 'Passphrase anzeigen'}
                    >
                      {showQuickPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  {quickPassphrase.length >= 8 && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(quickPassphrase);
                        setQuickPassCopied(true);
                        window.setTimeout(() => setQuickPassCopied(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                    >
                      {quickPassCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {quickPassCopied ? 'Kopiert' : 'Kopieren'}
                    </button>
                  )}
                </div>

                {quickArchiveError && (
                  <p className="text-[11px] text-red-500 font-medium">{quickArchiveError}</p>
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Hinweis: Bewahren Sie die Passphrase sicher auf (z. B. in Bitwarden/Vaultwarden). Das
                  Archiv kann jederzeit über „Konfiguration wiederherstellen“ entschlüsselt werden.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  disabled={busyCrypto}
                  onClick={() => setQuickArchiveOpen(false)}
                  className="px-3.5 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={busyCrypto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {busyCrypto ? 'Verschlüssle Archiv...' : 'Archiv verschlüsselt laden'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HARDENED FACTORY RESET CONFIRMATION MODAL */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          onClick={() => {
            if (!resetBusy) setResetModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0A0A0A] border border-red-300 dark:border-red-900/70 rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-red-100 dark:border-red-900/40 bg-red-50/60 dark:bg-red-950/25">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <h3 className="text-sm font-semibold text-red-900 dark:text-red-200">
                  Auf Werkseinstellungen zurücksetzen ({state.hostname})
                </h3>
              </div>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Dialog schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmFactoryReset} className="p-5 space-y-4 text-xs">
              <div className="space-y-2.5 p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div>
                  <div className="font-semibold text-red-700 dark:text-red-400">
                    Wird zurückgesetzt:
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    ArctisOS WebGUI-Konfiguration, 2FA/TOTP, geplante Backup-Timer, SMB/NFS/Sanoid-Standardprofile sowie optionale Runtimes (Docker &amp; K3s werden deaktiviert).
                  </p>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Bleibt vollständig erhalten:
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Alle ZFS/Btrfs/mdadm Speicherpools &amp; gespeicherten Daten, Linux-Systemkonten, SSH-Schlüssel und Netzwerkkonfiguration.
                    {connectionMode === 'live-host' && (
                      <>
                        {' '}
                        Vor dem Reset legt der Host automatisch eine Sicherungskopie unter{' '}
                        <span className="font-mono">/var/lib/arctisos/pre-reset-backup-*</span> an.
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="factory-reset-confirm-phrase"
                  className="block font-medium text-slate-700 dark:text-slate-200"
                >
                  Zur Bestätigung exakt{' '}
                  <span className="font-mono font-semibold text-red-700 dark:text-red-400 select-all">
                    {expectedResetPhrase}
                  </span>{' '}
                  eingeben:
                </label>
                <input
                  id="factory-reset-confirm-phrase"
                  type="text"
                  autoFocus
                  autoComplete="off"
                  value={resetConfirmInput}
                  onChange={(e) => {
                    setResetConfirmInput(e.target.value);
                    setResetError(null);
                  }}
                  placeholder={expectedResetPhrase}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
                />
                {resetError && <p className="text-[11px] text-red-500 font-medium">{resetError}</p>}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => setResetModalOpen(false)}
                  className="px-3.5 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={resetBusy || resetConfirmInput.trim() !== expectedResetPhrase}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-45"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {resetBusy ? 'Setze zurück...' : 'Werkseinstellungen anwenden'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
