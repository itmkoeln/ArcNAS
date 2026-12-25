import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveArrayState, useLiveDataState } from '../LiveHostPendingCard';
import {
  AlertTriangle,
  ArchiveRestore,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileDiff,
  Fingerprint,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import {
  ConfigBundleDiffResponse,
  ConfigBundleRecord,
  createLiveConfigBundle,
  deleteLiveConfigBundle,
  diffLiveConfigBundle,
  disableLiveTotp2fa,
  fetchLiveConfigBundlesStatus,
  fetchLiveRansomwareCanaryStatus,
  fetchLiveUnified2faStatus,
  LiveConnectionMode,
  RansomwareCanaryStatusResponse,
  regenerateLiveTotpRecoveryCodes,
  registerLiveWebAuthnKey,
  rollbackLiveConfigBundle,
  runLiveRansomwareCanaryAction,
  startLiveTotpEnroll,
  TotpEnrollStartResponse,
  Unified2faStatusResponse,
  verifyLiveTotpEnroll,
} from '../../utils/liveHostClient';

import { SshBastionAuditPanel } from './SshBastionAuditPanel';
import { LocalHttpsCaPanel } from './LocalHttpsCaPanel';

interface SecurityDefenseViewProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialSubTab?: string | null;
}

type SecurityDefenseTab = 'ransomware' | '2fa' | 'config-bundles' | 'ssh-bastion' | 'local-ca';

const PREVIEW_RANSOMWARE: RansomwareCanaryStatusResponse = {
  ok: true,
  enabled: true,
  autoLockSmb: true,
  autoZfsSnapshot: true,
  autoWebPush: true,
  smbLockedByGuard: false,
  smbServiceActive: true,
  activeWatchersCount: 2,
  lastVerifiedAt: new Date().toISOString(),
  watchedTargets: [
    {
      id: 'preview-ct-1',
      path: '/mnt/tank/projekte',
      armed: true,
      status: 'healthy',
      files: [
        { filename: '!000_arctis_guard_index.txt', path: '/mnt/tank/projekte/!000_arctis_guard_index.txt', sha256: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3', sizeBytes: 148 },
        { filename: '~arctis_canary_ledger.csv', path: '/mnt/tank/projekte/~arctis_canary_ledger.csv', sha256: '4e07408562bedb8b60ce05c1decfe3ad16b72230', sizeBytes: 152 },
      ],
      createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
      lastCheckedAt: new Date().toISOString(),
    },
    {
      id: 'preview-ct-2',
      path: '/mnt/tank/medien',
      armed: true,
      status: 'healthy',
      files: [
        { filename: '!000_arctis_guard_index.txt', path: '/mnt/tank/medien/!000_arctis_guard_index.txt', sha256: 'ef2d127de37b942baad06145e54b0c619a1f2232', sizeBytes: 148 },
      ],
      createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
      lastCheckedAt: new Date().toISOString(),
    },
  ],
  incidents: [
    {
      id: 'preview-rw-1',
      detectedAt: new Date(Date.now() - 3600000 * 18).toISOString(),
      targetPath: '/mnt/tank/projekte',
      canaryFile: '!000_arctis_guard_index.txt',
      reason: 'Manueller Sicherheits-Drill (Simulierte Köder-Änderung)',
      isSimulation: true,
      status: 'simulated',
      snapshotCreated: 'tank/projekte@ransomware-drill-20261218',
      actionsTaken: [
        'Simulation: SMB-Sperre geprüft (produktive Freigaben blieben aktiv)',
        'ZFS-Notfall-Snapshot erstellt: tank/projekte@ransomware-drill-20261218',
      ],
      resolvedAt: new Date(Date.now() - 3600000 * 18).toISOString(),
    },
  ],
};

const PREVIEW_2FA: Unified2faStatusResponse = {
  ok: true,
  totpEnabled: false,
  requireTotpForWebUi: false,
  issuer: 'ArctisOS-nas01',
  accountName: 'nasadmin',
  enrolledAt: null,
  hasPendingEnrollment: false,
  remainingRecoveryCodes: 0,
  totalRecoveryCodes: 0,
  passkeyCount: 1,
  smartCardCount: 0,
  requireHardware2faForWebUi: false,
  passkeys: [
    {
      id: 'preview-pk-1',
      label: 'YubiKey 5C NFC (Admin)',
      username: 'nasadmin',
      createdAt: new Date(Date.now() - 86400000 * 12).toISOString(),
      lastUsedAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    },
  ],
};

const PREVIEW_BUNDLES: ConfigBundleRecord[] = [
  {
    id: '20261219081500-prod-baseline.arctis-bundle.json',
    label: 'Produktions-Basisstand vor Kernel-Update',
    hostname: 'arctis-nas01',
    apiVersion: '2.79.0',
    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    sizeBytes: 18420,
    sectionsCount: 10,
    sectionsList: ['nasConfig', 'fleet', 'fleetReplication', 'driveBayLayout', 'containerBackups', 'ransomwareCanary', 'energyWol', 'kvmBackups', 'smbConf', 'nfsExports'],
    plainSha256: '8f3c91a4d20e7b11',
  },
];

function formatBytes(n: number): string {
  if (!n || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
}

export const SecurityDefenseView: React.FC<SecurityDefenseViewProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialSubTab = null,
}) => {
  const [tab, setTab] = useState<SecurityDefenseTab>(() =>
    initialSubTab === '2fa' || initialSubTab === 'config-bundles' || initialSubTab === 'ssh-bastion' || initialSubTab === 'local-ca'
      ? initialSubTab
      : 'ransomware'
  );
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const isLive = connectionMode === 'live-host';

  // Tab 1: Ransomware Canary state
  const [rwStatus, setRwStatus] = useLiveDataState<RansomwareCanaryStatusResponse>(isLive, PREVIEW_RANSOMWARE);
  const [newCanaryPath, setNewCanaryPath] = useState(state.smbShares[0]?.path || '/mnt/tank/projekte');

  // Tab 2: Unified 2FA & Passkey state
  const [tfaStatus, setTfaStatus] = useLiveDataState<Unified2faStatusResponse>(isLive, PREVIEW_2FA);
  const [enrollData, setEnrollData] = useState<TotpEnrollStartResponse | null>(null);
  const [enrollCode, setEnrollCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [recoveryCodesOnce, setRecoveryCodesOnce] = useState<string[] | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState('MacBook Touch ID / YubiKey');

  // Tab 3: Encrypted Config Bundles, Diff & Rollback state
  const [bundles, setBundles] = useLiveArrayState<ConfigBundleRecord>(isLive, PREVIEW_BUNDLES);
  const [bundleLabel, setBundleLabel] = useState('Vollbackup vor Wartung');
  const [bundlePassphrase, setBundlePassphrase] = useState('');
  const [selectedBundleId, setSelectedBundleId] = useState<string>(isLive ? '' : PREVIEW_BUNDLES[0].id);
  const [uploadedEnvelope, setUploadedEnvelope] = useState<Record<string, unknown> | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [diffPassphrase, setDiffPassphrase] = useState('');
  const [diffResult, setDiffResult] = useState<ConfigBundleDiffResponse | null>(null);
  const [selectedRollbackSections, setSelectedRollbackSections] = useState<string[]>([]);
  const [confirmRollback, setConfirmRollback] = useState(false);

  useEffect(() => {
    if (
      initialSubTab === 'ransomware' ||
      initialSubTab === '2fa' ||
      initialSubTab === 'config-bundles' ||
      initialSubTab === 'ssh-bastion' ||
      initialSubTab === 'local-ca'
    ) {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);

  const loadAll = useCallback(async () => {
    if (!isLive) return;
    if (!adminToken) return;
    setLoading(true);
    try {
      const [rw, tfa, cb] = await Promise.all([
        fetchLiveRansomwareCanaryStatus(adminToken),
        fetchLiveUnified2faStatus(adminToken),
        fetchLiveConfigBundlesStatus(adminToken),
      ]);
      setRwStatus(rw);
      setTfaStatus(tfa);
      setBundles(cb.bundles || []);
      if (cb.bundles?.length && !selectedBundleId) {
        setSelectedBundleId(cb.bundles[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sicherheitsdaten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive, onNotify, selectedBundleId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const requireLiveRoot = (): boolean => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return false;
    }
    return true;
  };

  // --- Ransomware Handlers ---
  const handleRansomwareAction = async (payload: Record<string, unknown>, previewUpdater?: () => void) => {
    if (!requireLiveRoot()) return;
    if (!isLive) {
      previewUpdater?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveRansomwareCanaryAction(adminToken, payload);
      setRwStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ransomware-Wächter-Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  // --- 2FA & Passkey Handlers ---
  const handleStartTotpEnroll = async () => {
    if (!requireLiveRoot()) return;
    if (!isLive) {
      const demoSecret = 'JBSWY3DPEHPK3PXPJBSWY3DP';
      setEnrollData({
        ok: true,
        secretFormatted: 'JBSW Y3DP EHPK 3PXP JBSW Y3DP',
        secretBase32: demoSecret,
        otpauthUri: `otpauth://totp/ArctisOS-nas01:nasadmin?secret=${demoSecret}&issuer=ArctisOS-nas01&algorithm=SHA1&digits=6&period=30`,
        issuer: 'ArctisOS-nas01',
        accountName: 'nasadmin',
        expiresInSec: 600,
        message: 'Vorschau: TOTP-Geheimnis generiert. Gib einen beliebigen 6-stelligen Code zur Bestätigung ein.',
      });
      return;
    }
    setBusy(true);
    try {
      const res = await startLiveTotpEnroll(adminToken);
      setEnrollData(res);
      setRecoveryCodesOnce(null);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'TOTP-Start fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmTotpEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveRoot()) return;
    if (!/^\d{6}$/.test(enrollCode.trim())) {
      onNotify('Bitte genau 6 Ziffern aus der Authenticator-App eingeben.');
      return;
    }
    if (!isLive) {
      const codes = ['A7K2M-9P4Q1', 'B3X8N-2R6V9', 'C5T1W-8L3Y4', 'D9H4Z-6J2F7', 'E2M7C-5K9P3', 'F4N6Q-1W8B5', 'G8R3V-7T2X6', 'H1Y5L-4D9M2'];
      setTfaStatus((prev) => ({ ...prev, totpEnabled: true, requireTotpForWebUi: true, enrolledAt: new Date().toISOString(), remainingRecoveryCodes: 8, totalRecoveryCodes: 8 }));
      setRecoveryCodesOnce(codes);
      setEnrollData(null);
      setEnrollCode('');
      onNotify('Vorschau: TOTP-2FA aktiviert und 8 Recovery-Codes erzeugt.');
      return;
    }
    setBusy(true);
    try {
      const res = await verifyLiveTotpEnroll(adminToken, enrollCode.trim());
      setTfaStatus(res.status);
      setRecoveryCodesOnce(res.recoveryCodes);
      setEnrollData(null);
      setEnrollCode('');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'TOTP-Code konnte nicht verifiziert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveRoot()) return;
    if (!disableCode.trim()) return;
    if (!isLive) {
      setTfaStatus((prev) => ({ ...prev, totpEnabled: false, requireTotpForWebUi: false, remainingRecoveryCodes: 0, totalRecoveryCodes: 0 }));
      setDisableCode('');
      onNotify('Vorschau: TOTP-2FA deaktiviert.');
      return;
    }
    setBusy(true);
    try {
      const res = await disableLiveTotp2fa(adminToken, disableCode.trim());
      setTfaStatus(res.status);
      setDisableCode('');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Deaktivierung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleRotateRecovery = async () => {
    if (!requireLiveRoot()) return;
    if (!isLive) {
      setRecoveryCodesOnce(['K9P2L-4M7N1', 'Q3W8E-6R5T2', 'Z1X4C-8V9B3', 'M6N2B-5V8C4', 'P7O9I-2U4Y6', 'L3K5J-7H1G8', 'F2D4S-6A9W1', 'E8R6T-3Y5U9']);
      onNotify('Vorschau: 8 neue Recovery-Codes erstellt.');
      return;
    }
    setBusy(true);
    try {
      const res = await regenerateLiveTotpRecoveryCodes(adminToken);
      setTfaStatus(res.status);
      setRecoveryCodesOnce(res.recoveryCodes);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Recovery-Codes konnten nicht erneuert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterPasskey = async () => {
    if (!requireLiveRoot()) return;
    if (!isLive) {
      setTfaStatus((prev) => ({
        ...prev,
        passkeyCount: prev.passkeyCount + 1,
        passkeys: [
          {
            id: `preview-pk-${Date.now()}`,
            label: passkeyLabel.trim() || 'Neuer Passkey',
            username: prev.accountName,
            createdAt: new Date().toISOString(),
            lastUsedAt: null,
          },
          ...prev.passkeys,
        ],
      }));
      onNotify('Vorschau: Neuer Passkey im Tresor hinterlegt.');
      return;
    }
    setBusy(true);
    try {
      const res = await registerLiveWebAuthnKey(adminToken, {
        username: tfaStatus?.accountName || 'admin',
        label: passkeyLabel.trim() || 'ArctisOS Passkey',
      });
      onNotify(res.message || 'Passkey erfolgreich registriert.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Passkey-Registrierung abgebrochen oder fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  // --- Config Bundle Handlers ---
  const triggerJsonDownload = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCreateBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveRoot()) return;
    if (bundlePassphrase.length < 8) {
      onNotify('Bitte mindestens 8 Zeichen als Verschlüsselungs-Passphrase eingeben.');
      return;
    }
    if (!isLive) {
      const id = `${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-snapshot.arctis-bundle.json`;
      const rec: ConfigBundleRecord = {
        id,
        label: bundleLabel.trim() || 'Snapshot',
        hostname: state.hostname,
        apiVersion: '2.79.0',
        createdAt: new Date().toISOString(),
        sizeBytes: 19240,
        sectionsCount: 10,
        sectionsList: PREVIEW_BUNDLES[0].sectionsList,
        plainSha256: 'c42f81b3a910e4d2',
      };
      setBundles((prev) => [rec, ...prev]);
      setSelectedBundleId(id);
      triggerJsonDownload(id, { format: 'arctis-config-bundle-v1', cipher: 'aes-256-gcm', label: rec.label, hostname: state.hostname, createdAt: rec.createdAt, preview: true });
      onNotify(`Vorschau: Verschlüsseltes Bundle „${rec.label}“ erstellt und heruntergeladen.`);
      return;
    }
    setBusy(true);
    try {
      const res = await createLiveConfigBundle(adminToken, { passphrase: bundlePassphrase, label: bundleLabel.trim() });
      setBundles(res.bundles);
      setSelectedBundleId(res.id);
      if (res.envelope) {
        triggerJsonDownload(res.id, res.envelope);
      }
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Config-Bundle konnte nicht erstellt werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadBundleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || parsed.format !== 'arctis-config-bundle-v1') {
        throw new Error('Datei ist kein gültiges ArctisOS Config-Bundle (.arctis-bundle.json).');
      }
      setUploadedEnvelope(parsed);
      setUploadedFileName(file.name);
      onNotify(`Externes Bundle „${file.name}“ geladen — Passphrase eingeben für Diff & Rollback.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bundle-Datei konnte nicht gelesen werden.');
    }
  };

  const handleRunDiff = async () => {
    if (!requireLiveRoot()) return;
    if (!diffPassphrase) {
      onNotify('Bitte die Passphrase des gewählten Bundles eingeben.');
      return;
    }
    if (!isLive) {
      const mockDiff: ConfigBundleDiffResponse = {
        ok: true,
        label: uploadedFileName || bundles.find((b) => b.id === selectedBundleId)?.label || 'Snapshot',
        bundleMeta: { hostname: state.hostname, apiVersion: '2.79.0', codename: 'Norda Urio', createdAt: new Date(Date.now() - 3600000 * 5).toISOString() },
        changedCount: 3,
        diffs: [
          { section: 'nasConfig', label: 'NAS-Hauptkonfiguration (Pools, Dienste, Zeitpläne)', status: 'modified', changedKeys: ['powerSchedule', 'zfsReplications'], summary: 'Änderungen in: powerSchedule, zfsReplications' },
          { section: 'smbConf', label: 'Samba-Konfiguration (/etc/samba/smb.conf)', status: 'modified', changedKeys: ['Zeilen: 84 → 79'], summary: 'Änderungen in: Zeilen: 84 → 79' },
          { section: 'energyWol', label: 'Smart-Energie & WoL-Orchestrierung', status: 'added', changedKeys: ['profiles', 'idlePolicy'], summary: 'Änderungen in: profiles, idlePolicy' },
          { section: 'nfsExports', label: 'NFS-Exporte (/etc/exports)', status: 'unchanged', changedKeys: [], summary: 'Identisch mit aktivem Host-Stand' },
          { section: 'fleetReplication', label: 'Cross-Node ZFS-Replikationspläne', status: 'unchanged', changedKeys: [], summary: 'Identisch mit aktivem Host-Stand' },
        ],
      };
      setDiffResult(mockDiff);
      setSelectedRollbackSections(mockDiff.diffs.filter((d) => d.status !== 'unchanged').map((d) => d.section));
      setConfirmRollback(false);
      return;
    }
    setBusy(true);
    try {
      const res = await diffLiveConfigBundle(adminToken, {
        bundleId: uploadedEnvelope ? undefined : selectedBundleId,
        uploadedEnvelope: uploadedEnvelope || undefined,
        passphrase: diffPassphrase,
      });
      setDiffResult(res);
      setSelectedRollbackSections(res.diffs.filter((d) => d.status !== 'unchanged').map((d) => d.section));
      setConfirmRollback(false);
      onNotify(`Diff geladen: ${res.changedCount} geänderte Sektion(en) erkannt.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Diff fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteRollback = async () => {
    if (!requireLiveRoot()) return;
    if (selectedRollbackSections.length === 0) {
      onNotify('Bitte mindestens eine Sektion für das Rollback auswählen.');
      return;
    }
    if (!isLive) {
      onNotify(`Vorschau: Pre-Rollback-Sicherungsstand angelegt und ${selectedRollbackSections.length} Sektion(en) zurückgerollt.`);
      setConfirmRollback(false);
      return;
    }
    setBusy(true);
    try {
      const res = await rollbackLiveConfigBundle(adminToken, {
        bundleId: uploadedEnvelope ? undefined : selectedBundleId,
        uploadedEnvelope: uploadedEnvelope || undefined,
        passphrase: diffPassphrase,
        selectedSections: selectedRollbackSections,
      });
      setBundles(res.bundles);
      setConfirmRollback(false);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rollback fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  if (!rwStatus || !tfaStatus) {
    return (
      <div className="space-y-4">
        <LiveHostPendingCard
          title="Sicherheits- & Abwehr-Zentrale"
          loading={loading}
          needsAuth={isLive && !adminToken}
          onRequireAuth={onRequireAuth}
          onRetry={() => void loadAll()}
        />
      </div>
    );
  }

  const activeIncidents = rwStatus.incidents.filter((i) => i.status === 'active');

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white tracking-tight">
            Sicherheits- &amp; Abwehr-Zentrale
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Aktiver Ransomware-Kanarienvogel · TOTP-2FA &amp; Passkeys · AES-256-GCM Config-Bundles mit Diff &amp; 1-Klick-Rollback
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
            <button
              type="button"
              onClick={() => setTab('ransomware')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'ransomware'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
              Ransomware-Kanarienvogel
            </button>
            <button
              type="button"
              onClick={() => setTab('2fa')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === '2fa'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Fingerprint className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              TOTP-2FA &amp; Passkeys
            </button>
            <button
              type="button"
              onClick={() => setTab('config-bundles')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'config-bundles'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ArchiveRestore className="w-3.5 h-3.5 text-emerald-500" />
              Config-Backup &amp; Rollback
            </button>
            <button
              type="button"
              onClick={() => setTab('ssh-bastion')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'ssh-bastion'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-500" />
              SSH-Bastion &amp; Audit
            </button>
            <button
              type="button"
              onClick={() => setTab('local-ca')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'local-ca'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-emerald-500" />
              Lokale HTTPS-CA
            </button>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            title="Live-Sicherheitsstatus aktualisieren"
            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/[0.1] inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ransomware-Wächter</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className={`text-lg font-semibold tabular-nums ${activeIncidents.length > 0 ? 'text-red-500' : rwStatus.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {activeIncidents.length > 0 ? `${activeIncidents.length} Alarm` : rwStatus.enabled ? 'Scharf' : 'Pausiert'}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {rwStatus.watchedTargets.length} Pfade
            </span>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Admin TOTP-2FA</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className={`text-lg font-semibold ${tfaStatus.totpEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {tfaStatus.totpEnabled ? 'Aktiv' : 'Nicht aktiv'}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {tfaStatus.remainingRecoveryCodes}/{tfaStatus.totalRecoveryCodes} Recovery
            </span>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Passkeys / FIDO2</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {tfaStatus.passkeyCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              registriert
            </span>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Config-Bundles (AES-256)</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {bundles.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              gesichert
            </span>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: RANSOMWARE CANARY HONEYPOT & AUTO-DEFENSE                  */}
      {/* ================================================================= */}
      {tab === 'ransomware' && (
        <div className="space-y-6">
          {(activeIncidents.length > 0 || rwStatus.smbLockedByGuard) && (
            <div className="bg-red-500/10 border border-red-500/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-red-600 dark:text-red-400">
                    Notfall-Schutz ausgelöst — {activeIncidents.length} offener Vorfall {rwStatus.smbLockedByGuard ? '· SMB-Freigaben gesperrt' : ''}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                    Prüfe die betroffenen Clients und ZFS-Snapshots, bevor du die Freigaben wieder aktivierst.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleRansomwareAction({ action: 'unlock_smb' }, () => {
                    setRwStatus((p) => ({
                      ...p,
                      smbLockedByGuard: false,
                      smbServiceActive: true,
                      incidents: p.incidents.map((i) => (i.status === 'active' ? { ...i, status: 'resolved', resolvedAt: new Date().toISOString() } : i)),
                    }));
                    onNotify('Vorschau: SMB-Freigaben wieder aktiviert und Vorfall quittiert.');
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white whitespace-nowrap shrink-0"
              >
                <Unlock className="w-3.5 h-3.5" />
                Entwarnung &amp; SMB freigeben
              </button>
            </div>
          )}

          {/* Policy & Quick Controls */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Automatische Reaktionskette bei Köder-Manipulation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Überwacht unauffällige Köderdateien per Dateisystem-Watcher und SHA-256-Prüfsumme.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleRansomwareAction({ action: 'verify_now' }, () => {
                      setRwStatus((p) => ({ ...p, lastVerifiedAt: new Date().toISOString() }));
                      onNotify('Vorschau: Alle Kanarienvogel-Köderdateien sind unverändert (SHA-256 intakt).');
                    })
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap shrink-0"
                >
                  SHA-256 jetzt prüfen
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleRansomwareAction({ action: 'simulate_drill' }, () => {
                      const drillInc = {
                        id: `sim-${Date.now()}`,
                        detectedAt: new Date().toISOString(),
                        targetPath: rwStatus.watchedTargets[0]?.path || '/mnt/tank/projekte',
                        canaryFile: '!000_arctis_guard_index.txt',
                        reason: 'Manueller Sicherheits-Drill (Simulierte Köder-Änderung)',
                        isSimulation: true,
                        status: 'simulated' as const,
                        snapshotCreated: `tank/projekte@ransomware-drill-${new Date().toISOString().slice(0, 10)}`,
                        actionsTaken: ['Simulation: SMB-Sperre geprüft', 'ZFS-Notfall-Snapshot simuliert'],
                        resolvedAt: new Date().toISOString(),
                      };
                      setRwStatus((p) => ({ ...p, incidents: [drillInc, ...p.incidents] }));
                      onNotify('Sicherheits-Drill abgeschlossen — Alarm- und Snapshot-Kette verifiziert.');
                    })
                  }
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white whitespace-nowrap shrink-0"
                >
                  Sicherheits-Drill ausführen
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.07]">
              {(
                [
                  { key: 'enabled', label: 'Wächter aktiv', desc: 'Dateisystem-Watcher scharf' },
                  { key: 'autoLockSmb', label: 'Sofort-SMB-Sperre', desc: 'Stoppt smb.service bei Alarm' },
                  { key: 'autoZfsSnapshot', label: 'ZFS-Notfall-Snapshot', desc: 'Friert Dataset sofort ein' },
                  { key: 'autoWebPush', label: 'PWA Web-Push Alarm', desc: 'Kritische Push-Meldung' },
                ] as const
              ).map((item) => {
                const active = Boolean(rwStatus[item.key]);
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleRansomwareAction({ action: 'configure', [item.key]: !active }, () => {
                        setRwStatus((p) => ({ ...p, [item.key]: !active }));
                        onNotify(`Vorschau: ${item.label} ${!active ? 'aktiviert' : 'deaktiviert'}.`);
                      })
                    }
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">{item.label}</span>
                      <span className={`text-[11px] font-mono ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                        {active ? 'AN' : 'AUS'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{item.desc}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Watched Share Paths */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Überwachte Freigabe-Pfade ({rwStatus.watchedTargets.length})
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newCanaryPath.trim()) return;
                  void handleRansomwareAction({ action: 'add_path', path: newCanaryPath.trim() }, () => {
                    const p = newCanaryPath.trim();
                    setRwStatus((prev) => ({
                      ...prev,
                      enabled: true,
                      watchedTargets: [
                        ...prev.watchedTargets,
                        {
                          id: `preview-ct-${Date.now()}`,
                          path: p,
                          armed: true,
                          status: 'healthy',
                          files: [{ filename: '!000_arctis_guard_index.txt', path: `${p}/!000_arctis_guard_index.txt`, sha256: 'c0ffee1234567890', sizeBytes: 148 }],
                          createdAt: new Date().toISOString(),
                          lastCheckedAt: new Date().toISOString(),
                        },
                      ],
                    }));
                    onNotify(`Vorschau: Kanarienvogel-Köder in ${p} platziert.`);
                  });
                }}
                className="flex items-center gap-2 flex-1 max-w-md"
              >
                <input
                  type="text"
                  value={newCanaryPath}
                  onChange={(e) => setNewCanaryPath(e.target.value)}
                  placeholder="/mnt/tank/freigabe"
                  className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={busy || !newCanaryPath.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Pfad schützen
                </button>
              </form>
            </div>

            {rwStatus.watchedTargets.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Noch kein Freigabe-Pfad mit Kanarienvogel-Ködern bestückt. Füge oben einen Share-Pfad unterhalb von /mnt/, /srv/ oder /tank/ hinzu.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {rwStatus.watchedTargets.map((target) => (
                  <div key={target.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">{target.path}</span>
                        <span className="text-slate-400">·</span>
                        <span className={target.status === 'triggered' ? 'text-red-500 font-semibold' : 'text-emerald-600 dark:text-emerald-400'}>
                          {target.status === 'triggered' ? 'Manipuliert' : 'Intakt'}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {target.files.length} Köderdateien
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {target.files.map((f) => `${f.filename} (${f.sha256.slice(0, 12)})`).join(' · ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleRansomwareAction({ action: 'remove_path', targetId: target.id }, () => {
                          setRwStatus((p) => ({ ...p, watchedTargets: p.watchedTargets.filter((t) => t.id !== target.id) }));
                          onNotify('Vorschau: Überwachten Pfad entfernt.');
                        })
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                      title="Pfad & Köderdateien entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Incident History */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Vorfalls- &amp; Drill-Protokoll ({rwStatus.incidents.length})
            </h2>
            {rwStatus.incidents.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Keine Alarme oder Drills protokolliert.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {rwStatus.incidents.slice(0, 10).map((inc) => (
                  <div key={inc.id} className="py-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`font-semibold ${inc.status === 'active' ? 'text-red-500' : inc.status === 'simulated' ? 'text-[#0067C0] dark:text-[#4CC2FF]' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {inc.status === 'active' ? 'AKTIVER ALARM' : inc.status === 'simulated' ? 'Drill' : 'Quittiert'}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-900 dark:text-white">{inc.targetPath}</span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {new Date(inc.detectedAt).toLocaleString('de-DE')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">{inc.reason}</div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {inc.actionsTaken.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: TOTP-2FA, RECOVERY-CODES & PASSKEYS                        */}
      {/* ================================================================= */}
      {tab === '2fa' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* TOTP-2FA Card */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Authenticator-App (RFC 6238 TOTP-2FA)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Schützt die Admin-Anmeldung mit zeitbasierten 6-stelligen Einmalcodes und gehashten Recovery-Codes.
                </p>
              </div>
              <span className={`text-xs font-mono font-semibold ${tfaStatus.totpEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
                {tfaStatus.totpEnabled ? 'AKTIV' : 'AUS'}
              </span>
            </div>

            {!tfaStatus.totpEnabled && !enrollData && (
              <div className="pt-2 space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Kompatibel mit Bitwarden, 1Password, KeePassXC, Aegis und Google/Apple Authenticator. Nach Bestätigung des ersten Codes wird TOTP automatisch beim Admin-Login abgefragt.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartTotpEnroll()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  TOTP-2FA jetzt einrichten
                </button>
              </div>
            )}

            {enrollData && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.09] space-y-2">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    1. Geheimschlüssel in deiner Authenticator-App eintragen (Issuer: {enrollData.issuer})
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-xs font-mono font-semibold text-slate-900 dark:text-white break-all">
                      {enrollData.secretFormatted}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(enrollData.secretBase32);
                        setCopiedKey(true);
                        setTimeout(() => setCopiedKey(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 shrink-0"
                    >
                      {copiedKey ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedKey ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                    {enrollData.otpauthUri}
                  </div>
                </div>

                <form onSubmit={handleConfirmTotpEnroll} className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    2. Aktuellen 6-stelligen Code zur Aktivierung bestätigen
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={enrollCode}
                      onChange={(e) => setEnrollCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="flex-1 px-3 py-2 text-sm font-mono tracking-widest tabular-nums rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={busy || enrollCode.length !== 6}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white whitespace-nowrap shrink-0"
                    >
                      Aktivieren
                    </button>
                  </div>
                </form>
              </div>
            )}

            {recoveryCodesOnce && (
              <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                    Einmalige Notfall-Recovery-Codes (nur jetzt sichtbar)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(recoveryCodesOnce.join('\n'));
                      onNotify('Recovery-Codes in Zwischenablage kopiert.');
                    }}
                    className="text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:underline"
                  >
                    Alle kopieren
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-white">
                  {recoveryCodesOnce.map((code) => (
                    <div key={code} className="px-2 py-1 rounded bg-white/70 dark:bg-black/50">
                      {code}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tfaStatus.totpEnabled && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>
                    Konto: <strong className="font-mono text-slate-900 dark:text-white">{tfaStatus.accountName}</strong> · Verbleibende Recovery-Codes:{' '}
                    <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{tfaStatus.remainingRecoveryCodes}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRotateRecovery()}
                    className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                  >
                    Recovery-Codes neu erzeugen
                  </button>
                </div>

                <form onSubmit={handleDisableTotp} className="flex gap-2">
                  <input
                    type="text"
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                    placeholder="Aktueller TOTP- oder Recovery-Code zum Deaktivieren"
                    className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={busy || !disableCode.trim()}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 whitespace-nowrap shrink-0"
                  >
                    TOTP deaktivieren
                  </button>
                </form>
              </div>
            )}
          </section>

          {/* Passkeys / WebAuthn Card */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Passkeys &amp; Hardware-Sicherheitsschlüssel (WebAuthn)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Phishing-sichere Anmeldung per YubiKey, Touch ID, Windows Hello oder Smartphone-Passkey.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={passkeyLabel}
                onChange={(e) => setPasskeyLabel(e.target.value)}
                placeholder="Bezeichnung (z. B. YubiKey 5C)"
                className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRegisterPasskey()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white whitespace-nowrap shrink-0"
              >
                <Fingerprint className="w-3.5 h-3.5" />
                Passkey registrieren
              </button>
            </div>

            {tfaStatus.passkeys.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Noch kein Passkey registriert. Klicke oben auf „Passkey registrieren“, um einen FIDO2-Schlüssel zu koppeln.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {tfaStatus.passkeys.map((pk) => (
                  <div key={pk.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-white">{pk.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        Konto: {pk.username} · Erstellt: {new Date(pk.createdAt).toLocaleDateString('de-DE')}
                      </div>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: ZERO-TOUCH ENCRYPTED CONFIG BUNDLE, DIFF & ROLLBACK        */}
      {/* ================================================================= */}
      {tab === 'config-bundles' && (
        <div className="space-y-6">
          {/* Create Encrypted Bundle */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Verschlüsseltes NAS-Config-Bundle erstellen (AES-256-GCM)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sichert Pools-Metadaten, Freigaben, Samba/NFS-Konfiguration, Flotten-Replikation, Backup-Pläne, Drive-Bays und Energie-Regeln als kompakte, passwortgeschützte Datei.
              </p>
            </div>

            <form onSubmit={handleCreateBundle} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={bundleLabel}
                onChange={(e) => setBundleLabel(e.target.value)}
                placeholder="Bezeichnung (z. B. Stand vor Update)"
                className="px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <input
                type="password"
                value={bundlePassphrase}
                onChange={(e) => setBundlePassphrase(e.target.value)}
                placeholder="Verschlüsselungs-Passphrase (mind. 8 Zeichen)"
                className="px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={busy || bundlePassphrase.length < 8}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] disabled:opacity-50 text-white whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Bundle sichern &amp; laden
              </button>
            </form>
          </section>

          {/* Diff & 1-Click Rollback */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Config-Diff-Vergleich &amp; 1-Klick-Rollback
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Vor jedem Rollback legt der Host automatisch eine Pre-Rollback-Sicherheitskopie an.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {uploadedFileName ? `Geladen: ${uploadedFileName}` : 'Bundle-Datei hochladen'}
                <input type="file" accept=".json" onChange={handleUploadBundleFile} className="hidden" />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                value={selectedBundleId}
                onChange={(e) => {
                  setSelectedBundleId(e.target.value);
                  setUploadedEnvelope(null);
                  setUploadedFileName('');
                }}
                className="px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              >
                {bundles.length === 0 && <option value="">Kein lokales Bundle vorhanden</option>}
                {bundles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label} ({new Date(b.createdAt).toLocaleDateString('de-DE')})
                  </option>
                ))}
              </select>
              <input
                type="password"
                value={diffPassphrase}
                onChange={(e) => setDiffPassphrase(e.target.value)}
                placeholder="Passphrase zum Entschlüsseln"
                className="px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={busy || !diffPassphrase || (!selectedBundleId && !uploadedEnvelope)}
                onClick={() => void handleRunDiff()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#0067C0] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <FileDiff className="w-3.5 h-3.5" />
                Entschlüsseln &amp; Diff prüfen
              </button>
            </div>

            {diffResult && (
              <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Vergleich mit <strong className="text-slate-900 dark:text-white">{diffResult.label}</strong> · Host{' '}
                    <span className="font-mono">{diffResult.bundleMeta.hostname}</span> (v{diffResult.bundleMeta.apiVersion}) ·{' '}
                    <strong className="font-mono tabular-nums">{diffResult.changedCount}</strong> abweichende Sektionen
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
                  {diffResult.diffs.map((d) => {
                    const checked = selectedRollbackSections.includes(d.section);
                    return (
                      <label
                        key={d.section}
                        className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-white/[0.03] cursor-pointer"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedRollbackSections((prev) =>
                                e.target.checked ? [...prev, d.section] : prev.filter((x) => x !== d.section)
                              );
                            }}
                            className="mt-0.5 rounded"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-white">{d.label}</div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{d.summary}</div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-mono shrink-0 ${
                            d.status === 'unchanged'
                              ? 'text-slate-400'
                              : d.status === 'added'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : d.status === 'removed'
                              ? 'text-red-500'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {d.status === 'unchanged' ? 'Identisch' : d.status === 'added' ? 'Neu' : d.status === 'removed' ? 'Fehlt' : 'Geändert'}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {!confirmRollback ? (
                    <button
                      type="button"
                      disabled={busy || selectedRollbackSections.length === 0}
                      onClick={() => setConfirmRollback(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      1-Klick-Rollback vorbereiten ({selectedRollbackSections.length})
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmRollback(false)}
                        className="px-3 py-2 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        Abbrechen
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExecuteRollback()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Jetzt mit Auto-Pre-Rollback zurückrollen
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Stored Local Bundles List */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Lokales Bundle-Archiv ({bundles.length})
            </h2>
            {bundles.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Noch keine lokalen Config-Bundles gespeichert.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {bundles.map((b) => (
                  <div key={b.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-white">{b.label}</div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {new Date(b.createdAt).toLocaleString('de-DE')} · v{b.apiVersion} · {b.sectionsCount} Sektionen · {formatBytes(b.sizeBytes)} · SHA {b.plainSha256}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Lock className="w-3.5 h-3.5 text-emerald-500" />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!requireLiveRoot()) return;
                          if (!isLive) {
                            setBundles((prev) => prev.filter((x) => x.id !== b.id));
                            onNotify('Vorschau: Config-Bundle entfernt.');
                            return;
                          }
                          setBusy(true);
                          try {
                            const res = await deleteLiveConfigBundle(adminToken, b.id);
                            setBundles(res.bundles);
                            onNotify(res.message);
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                        title="Bundle löschen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'ssh-bastion' && (
        <SshBastionAuditPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {tab === 'local-ca' && (
        <LocalHttpsCaPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
