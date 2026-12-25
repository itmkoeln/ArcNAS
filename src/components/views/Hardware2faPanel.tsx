import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Cpu,
  CreditCard,
  Download,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Usb,
  Users,
  Wand2,
  AlertTriangle,
} from 'lucide-react';
import {
  Hardware2faPolicy,
  NasState,
  TwoFactorConfig,
  WebAuthnCredentialRecord,
  YubiKeyPivBinding,
  YubiKeySmartCardDevice,
} from '../../types/nas';
import {
  applyLiveHardware2faPam,
  bindLiveYubiKeyPiv,
  deleteLiveWebAuthnCredential,
  deleteLiveYubiKeyPivBinding,
  fetchLiveHardware2faStatus,
  fetchLiveZeroTrustSessions,
  Hardware2faHostTools,
  isBrowserWebAuthnSupported,
  LiveConnectionMode,
  LiveHardware2faStatus,
  registerLiveWebAuthnKey,
  revokeOtherLiveZeroTrustSessions,
  scanLiveYubiKeySmartCards,
  updateLiveHardware2faPolicy,
  verifyLiveWebAuthnKey,
  verifyLiveYubiKeyPiv,
  ZeroTrustSessionItem,
} from '../../utils/liveHostClient';

interface Hardware2faPanelProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onUpdateTwoFactor: (cfg: TwoFactorConfig) => void;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_DEVICES: YubiKeySmartCardDevice[] = [
  {
    id: 'preview-yk5c-nfc',
    vendor: 'Yubico',
    model: 'YubiKey 5C NFC (USB-C / CCID + FIDO2)',
    serial: '24891042',
    firmware: '5.7.1',
    busDevice: 'USB/CCID',
    interfaces: ['FIDO2', 'PIV Smart-Card', 'OpenPGP', 'OATH'],
    pivReady: true,
    fido2Ready: true,
    detectedVia: 'preview',
  },
];

const DEFAULT_TOOLS: Hardware2faHostTools = {
  ykmanInstalled: true,
  pkcs11Installed: true,
  openscInstalled: true,
  fido2ToolsInstalled: true,
  pamu2fInstalled: true,
  pamPkcs11Installed: true,
  pcscdActive: true,
  pamU2fConfigured: true,
  pamPkcs11Configured: true,
  sshSkConfigured: true,
};

const PIV_SLOTS: Array<{ id: '9a' | '9c' | '9d' | '9e'; label: string }> = [
  { id: '9a', label: 'Slot 9a — PIV Authentifizierung (Login / SSH)' },
  { id: '9c', label: 'Slot 9c — Digitale Signatur' },
  { id: '9d', label: 'Slot 9d — Schlüsselverwaltung' },
  { id: '9e', label: 'Slot 9e — Karten-Authentifizierung (ohne PIN)' },
];

export const Hardware2faPanel: React.FC<Hardware2faPanelProps> = ({
  state,
  connectionMode,
  adminToken,
  onUpdateTwoFactor,
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const webAuthnAvailable = isBrowserWebAuthnSupported();
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);

  const generateRecoveryBatch = (): string[] => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codes: string[] = [];
    for (let i = 0; i < 8; i++) {
      let partA = '';
      let partB = '';
      for (let j = 0; j < 4; j++) {
        partA += alphabet[(i * 7 + j * 11 + Math.floor(Math.random() * alphabet.length)) % alphabet.length];
        partB += alphabet[(i * 13 + j * 5 + Math.floor(Math.random() * alphabet.length)) % alphabet.length];
      }
      codes.push(`${partA}-${partB}`);
    }
    return codes;
  };

  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([
    'ARCT-7K9P',
    'POLU-4M2X',
    'GARO-9N5W',
    'ZERO-6Q8V',
    'TRUS-3H4R',
    'PASS-8D2C',
    'YUBI-5F7L',
    'VAUL-2J6T',
  ]);
  const [activeSessions, setActiveSessions] = useState<ZeroTrustSessionItem[]>(() =>
    isLive
      ? []
      : [
          {
            id: 'sess-a1b2c3d4e5f6',
            username: 'admin',
            rootContext: true,
            createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
            elevatedAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
            expiresAt: new Date(Date.now() + 7.5 * 3600 * 1000).toISOString(),
            isCurrent: true,
          },
          {
            id: 'sess-9f8e7d6c5b4a',
            username: 'admin',
            rootContext: false,
            createdAt: new Date(Date.now() - 140 * 60 * 1000).toISOString(),
            elevatedAt: null,
            expiresAt: new Date(Date.now() + 5.5 * 3600 * 1000).toISOString(),
            isCurrent: false,
          },
        ]
  );
  const [ztExpertChecks, setZtExpertChecks] = useState<Record<string, boolean>>({
    twoKeys: true,
    recoveryPrinted: true,
    sshSkOnly: false,
    sessionAudit: true,
  });

  const availableUsers = Array.from(
    new Set([
      ...state.twoFactor.enrolledUsers.map((u) => u.username),
      ...state.users.map((u) => u.username),
      'admin',
    ])
  ).filter(Boolean);

  const [policy, setPolicy] = useState<Hardware2faPolicy>({
    fido2WebAuthnEnabled: state.twoFactor.fido2WebAuthnEnabled !== false,
    yubikeySmartCardEnabled: state.twoFactor.yubikeySmartCardEnabled !== false,
    requireHardware2faForWebUi: Boolean(state.twoFactor.requireHardware2faForWebUi),
    requireUserVerification: Boolean(state.twoFactor.requireUserVerification),
    allowPasskeysPlatform: true,
    pamU2fEnabled: Boolean(state.twoFactor.pamU2fEnabled),
    pamPkcs11Enabled: Boolean(state.twoFactor.pamPkcs11Enabled),
    sshSkKeysAllowed: state.twoFactor.sshSkKeysAllowed !== false,
    defaultPivSlot: '9a',
    rpName: state.twoFactor.totpIssuer || 'ArctisOS NAS',
  });
  const [credentials, setCredentials] = useState<WebAuthnCredentialRecord[]>(
    state.twoFactor.webAuthnCredentials || []
  );
  const [smartCardBindings, setSmartCardBindings] = useState<YubiKeyPivBinding[]>(
    state.twoFactor.smartCardBindings || []
  );
  const [detectedDevices, setDetectedDevices] = useState<YubiKeySmartCardDevice[]>(
    isLive ? [] : PREVIEW_DEVICES
  );
  const [hostTools, setHostTools] = useState<Hardware2faHostTools>(
    isLive
      ? {
          ykmanInstalled: false,
          pkcs11Installed: false,
          openscInstalled: false,
          fido2ToolsInstalled: false,
          pamu2fInstalled: false,
          pamPkcs11Installed: false,
          pcscdActive: false,
          pamU2fConfigured: false,
          pamPkcs11Configured: false,
          sshSkConfigured: false,
        }
      : DEFAULT_TOOLS
  );

  // Registration & Binding form states
  const [fidoUser, setFidoUser] = useState(availableUsers[0] || 'admin');
  const [fidoLabel, setFidoLabel] = useState('YubiKey 5C NFC');
  const [fidoAttachment, setFidoAttachment] = useState<'cross-platform' | 'platform' | 'any'>('cross-platform');

  const [pivUser, setPivUser] = useState(availableUsers[0] || 'admin');
  const [pivLabel, setPivLabel] = useState('YubiKey Smart-Card PIV');
  const [pivSlot, setPivSlot] = useState<'9a' | '9c' | '9d' | '9e'>('9a');
  const [pivSerial, setPivSerial] = useState('');
  const [pivManualMode, setPivManualMode] = useState(false);
  const [pivCertPem, setPivCertPem] = useState('');

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);

  const syncIntoAppTwoFactor = useCallback(
    (
      nextPolicy: Hardware2faPolicy,
      nextCreds: WebAuthnCredentialRecord[],
      nextPivs: YubiKeyPivBinding[]
    ) => {
      const updatedUsers = state.twoFactor.enrolledUsers.map((eu) => ({
        ...eu,
        fido2Keys: nextCreds.filter((c) => c.username === eu.username).length,
        smartCards: nextPivs.filter((b) => b.username === eu.username).length,
      }));
      onUpdateTwoFactor({
        ...state.twoFactor,
        enabled: state.twoFactor.enabled || nextCreds.length > 0 || nextPivs.length > 0,
        fido2WebAuthnEnabled: nextPolicy.fido2WebAuthnEnabled,
        yubikeySmartCardEnabled: nextPolicy.yubikeySmartCardEnabled,
        requireHardware2faForWebUi: nextPolicy.requireHardware2faForWebUi,
        requireUserVerification: nextPolicy.requireUserVerification,
        pamU2fEnabled: nextPolicy.pamU2fEnabled,
        pamPkcs11Enabled: nextPolicy.pamPkcs11Enabled,
        sshSkKeysAllowed: nextPolicy.sshSkKeysAllowed,
        enrolledUsers: updatedUsers,
        webAuthnCredentials: nextCreds,
        smartCardBindings: nextPivs,
      });
    },
    [onUpdateTwoFactor, state.twoFactor]
  );

  const applyLiveStatus = useCallback((st: LiveHardware2faStatus) => {
    setPolicy(st.policy);
    setCredentials(st.webAuthnCredentials || []);
    setSmartCardBindings(st.smartCardBindings || []);
    setDetectedDevices(st.detectedDevices || []);
    setHostTools(st.hostTools);
    setAuthNeeded(false);
  }, []);

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    if (!adminToken) {
      setAuthNeeded(true);
      return;
    }
    setBusyAction('load');
    try {
      const st = await fetchLiveHardware2faStatus(adminToken);
      applyLiveStatus(st);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
      } else {
        onNotify(err instanceof Error ? err.message : 'Hardware-2FA Status konnte nicht geladen werden.');
      }
    } finally {
      setBusyAction(null);
    }
  }, [adminToken, applyLiveStatus, isLive, onNotify]);

  useEffect(() => {
    if (isLive && adminToken) {
      void loadStatus();
    } else if (isLive && !adminToken) {
      setAuthNeeded(true);
    }
  }, [isLive, adminToken, loadStatus]);

  const handlePolicyToggle = async (patch: Partial<Hardware2faPolicy>) => {
    const nextPolicy: Hardware2faPolicy = { ...policy, ...patch };
    if (
      patch.requireHardware2faForWebUi === true &&
      credentials.length === 0 &&
      smartCardBindings.length === 0
    ) {
      onNotify(
        'Aussperrschutz: Bitte zuerst mindestens einen FIDO2-Schlüssel oder eine YubiKey Smart-Card registrieren.'
      );
      return;
    }
    if (!isLive) {
      setPolicy(nextPolicy);
      syncIntoAppTwoFactor(nextPolicy, credentials, smartCardBindings);
      onNotify('Hardware-2FA-Richtlinie aktualisiert (Vorschau).');
      return;
    }
    setBusyAction('policy');
    try {
      const res = await updateLiveHardware2faPolicy(adminToken, patch);
      applyLiveStatus(res.status);
      syncIntoAppTwoFactor(res.status.policy, res.status.webAuthnCredentials, res.status.smartCardBindings);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Richtlinie konnte nicht gespeichert werden.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegisterWebAuthn = async () => {
    const cleanLabel = fidoLabel.trim() || 'YubiKey 5C NFC';
    if (!isLive) {
      const newCred: WebAuthnCredentialRecord = {
        id: `cred-preview-${Date.now().toString(36)}`,
        username: fidoUser,
        label: cleanLabel,
        aaguid: '2fc0579f-8113-47ea-b116-bb5a8db9202a',
        deviceModel:
          fidoAttachment === 'platform'
            ? 'Plattform-Passkey (TPM / Touch ID)'
            : 'Yubico YubiKey 5 Series (FIDO2/CTAP2)',
        algorithm: 'ES256',
        transports: fidoAttachment === 'platform' ? ['internal'] : ['usb', 'nfc'],
        authenticatorAttachment: fidoAttachment === 'platform' ? 'platform' : 'cross-platform',
        residentKey: true,
        userVerified: policy.requireUserVerification,
        signCount: 1,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
      };
      const next = [...credentials, newCred];
      setCredentials(next);
      syncIntoAppTwoFactor(policy, next, smartCardBindings);
      onNotify(`FIDO2/WebAuthn-Schlüssel „${cleanLabel}“ für ${fidoUser} registriert (Vorschau).`);
      return;
    }

    setBusyAction('register-fido2');
    try {
      const res = await registerLiveWebAuthnKey(adminToken, {
        username: fidoUser,
        label: cleanLabel,
        authenticatorAttachment: fidoAttachment,
      });
      applyLiveStatus(res.status);
      syncIntoAppTwoFactor(res.status.policy, res.status.webAuthnCredentials, res.status.smartCardBindings);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'FIDO2/WebAuthn-Registrierung fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestWebAuthn = async (cred: WebAuthnCredentialRecord) => {
    if (!isLive) {
      const next = credentials.map((c) =>
        c.id === cred.id
          ? { ...c, signCount: c.signCount + 1, lastUsedAt: new Date().toISOString() }
          : c
      );
      setCredentials(next);
      syncIntoAppTwoFactor(policy, next, smartCardBindings);
      onNotify(`FIDO2/WebAuthn-Schlüssel „${cred.label}“ erfolgreich verifiziert (SignCount: ${cred.signCount + 1}).`);
      return;
    }
    setBusyAction(`test-${cred.id}`);
    try {
      const res = await verifyLiveWebAuthnKey(adminToken, { username: cred.username });
      if (res.status) {
        applyLiveStatus(res.status);
        syncIntoAppTwoFactor(res.status.policy, res.status.webAuthnCredentials, res.status.smartCardBindings);
      }
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'FIDO2/WebAuthn-Prüfung fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteWebAuthn = async (cred: WebAuthnCredentialRecord) => {
    if (!isLive) {
      const next = credentials.filter((c) => c.id !== cred.id);
      const nextPol =
        next.length === 0 && smartCardBindings.length === 0
          ? { ...policy, requireHardware2faForWebUi: false }
          : policy;
      setCredentials(next);
      setPolicy(nextPol);
      syncIntoAppTwoFactor(nextPol, next, smartCardBindings);
      onNotify(`FIDO2-Schlüssel „${cred.label}“ entfernt.`);
      return;
    }
    setBusyAction(`del-${cred.id}`);
    try {
      const res = await deleteLiveWebAuthnCredential(adminToken, cred.id);
      applyLiveStatus(res.status);
      syncIntoAppTwoFactor(res.status.policy, res.status.webAuthnCredentials, res.status.smartCardBindings);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleScanSmartCards = async () => {
    if (!isLive) {
      setDetectedDevices(PREVIEW_DEVICES);
      onNotify(`Hardware-Scan abgeschlossen: ${PREVIEW_DEVICES.length} YubiKey Smart-Card erkannt (Vorschau).`);
      return;
    }
    setBusyAction('scan-sc');
    try {
      const st = await scanLiveYubiKeySmartCards(adminToken);
      applyLiveStatus(st);
      onNotify(
        st.detectedDevices.length > 0
          ? `${st.detectedDevices.length} Hardware-Security-Key(s) / Smart-Card(s) am Host erkannt.`
          : 'Keine angesteckten YubiKeys / CCID Smart-Cards am NAS-Host gefunden.'
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Smart-Card Scan fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleBindSmartCard = async (overrideSerial?: string, overrideLabel?: string) => {
    const useSerial = overrideSerial ?? pivSerial;
    const useLabel = (overrideLabel ?? pivLabel).trim() || `YubiKey PIV Slot ${pivSlot.toUpperCase()}`;

    if (!isLive) {
      const randHex = Array.from({ length: 16 }, () =>
        Math.floor(Math.random() * 256)
          .toString(16)
          .padStart(2, '0')
          .toUpperCase()
      ).join(':');
      const newBinding: YubiKeyPivBinding = {
        id: `piv-preview-${Date.now().toString(36)}`,
        username: pivUser,
        label: useLabel,
        serial: useSerial || '24891042',
        pivSlot,
        subjectCn: `CN=${pivUser}, O=ArctisOS NAS Smart-Card`,
        issuerCn: 'CN=ArctisOS Internal PIV CA',
        fingerprintSha256: `${randHex}:A4:9F:12:8B:4E:30:C7:51:09:D2:6A:FE:84:1B:77:0C`,
        keyAlgorithm: 'ECDSA P-256 (PIV)',
        validFrom: new Date().toISOString(),
        validTo: new Date(Date.now() + 3 * 365 * 86400 * 1000).toISOString(),
        expired: false,
        boundAt: new Date().toISOString(),
        lastVerifiedAt: null,
      };
      const next = [...smartCardBindings, newBinding];
      setSmartCardBindings(next);
      setPivCertPem('');
      syncIntoAppTwoFactor(policy, credentials, next);
      onNotify(`YubiKey Smart-Card „${useLabel}“ (Slot ${pivSlot.toUpperCase()}) an ${pivUser} gebunden (Vorschau).`);
      return;
    }

    setBusyAction('bind-piv');
    try {
      const res = await bindLiveYubiKeyPiv(adminToken, {
        username: pivUser,
        label: useLabel,
        pivSlot,
        serial: useSerial || undefined,
        certPem: pivManualMode ? pivCertPem.trim() : undefined,
      });
      applyLiveStatus(res.status);
      syncIntoAppTwoFactor(res.status.policy, res.status.webAuthnCredentials, res.status.smartCardBindings);
      setPivCertPem('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'YubiKey Smart-Card PIV-Bindung fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifySmartCard = async (binding: YubiKeyPivBinding) => {
    if (!isLive) {
      const next = smartCardBindings.map((b) =>
        b.id === binding.id ? { ...b, lastVerifiedAt: new Date().toISOString() } : b
      );
      setSmartCardBindings(next);
      syncIntoAppTwoFactor(policy, credentials, next);
      onNotify(`YubiKey Smart-Card „${binding.label}“ (Slot ${binding.pivSlot.toUpperCase()}) kryptografisch verifiziert.`);
      return;
    }
    setBusyAction(`verify-piv-${binding.id}`);
    try {
      const res = await verifyLiveYubiKeyPiv(adminToken, { bindingId: binding.id });
      if (res.status) {
        applyLiveStatus(res.status);
        syncIntoAppTwoFactor(res.status.policy, res.status.webAuthnCredentials, res.status.smartCardBindings);
      }
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'YubiKey Smart-Card Prüfung fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteSmartCard = async (binding: YubiKeyPivBinding) => {
    if (!isLive) {
      const next = smartCardBindings.filter((b) => b.id !== binding.id);
      const nextPol =
        credentials.length === 0 && next.length === 0
          ? { ...policy, requireHardware2faForWebUi: false }
          : policy;
      setSmartCardBindings(next);
      setPolicy(nextPol);
      syncIntoAppTwoFactor(nextPol, credentials, next);
      onNotify(`YubiKey Smart-Card „${binding.label}“ entfernt.`);
      return;
    }
    setBusyAction(`del-piv-${binding.id}`);
    try {
      const res = await deleteLiveYubiKeyPivBinding(adminToken, binding.id);
      applyLiveStatus(res.status);
      syncIntoAppTwoFactor(res.status.policy, res.status.webAuthnCredentials, res.status.smartCardBindings);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyPam = async () => {
    if (!isLive) {
      onNotify(
        'Vorschau: OpenSSH FIDO2 (sk-ed25519/sk-ecdsa), pcscd.socket, pam_u2f & pam_pkcs11 Subject-Mapping synchronisiert.'
      );
      return;
    }
    setBusyAction('pam-apply');
    try {
      const res = await applyLiveHardware2faPam(adminToken);
      applyLiveStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'PAM/OpenSSH-Anwendung fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const loadActiveSessions = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLiveZeroTrustSessions(adminToken);
      setActiveSessions(res.sessions);
    } catch {
      // Non-fatal if session endpoint requires auth
    }
  }, [isLive, adminToken]);

  useEffect(() => {
    void loadActiveSessions();
  }, [loadActiveSessions]);

  const handleRevokeOtherSessions = async () => {
    if (!isLive) {
      const others = activeSessions.filter((s) => !s.isCurrent).length;
      setActiveSessions((prev) => prev.filter((s) => s.isCurrent));
      onNotify(
        others > 0
          ? `Vorschau: ${others} fremde Admin-Sitzung(en) sofort beendet — nur diese Sitzung bleibt aktiv.`
          : 'Keine weiteren fremden Sitzungen aktiv.'
      );
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction('revoke-sessions');
    try {
      const res = await revokeOtherLiveZeroTrustSessions(adminToken);
      setActiveSessions(res.sessions);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Sitzungen konnten nicht beendet werden.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadRecoveryCodes = () => {
    const content = [
      'ARCTIS-OS NAS — ZERO-TRUST NOTFALL-RECOVERY-CODES',
      `Erstellt am: ${new Date().toLocaleString('de-DE')}`,
      'Jeder Code ist einmalig verwendbar — offline & sicher verwahren!',
      '--------------------------------------------------',
      ...recoveryCodes.map((c, idx) => `  ${idx + 1}.  ${c}`),
      '--------------------------------------------------',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arctisos-notfall-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Notfall-Recovery-Codes als .txt-Datei heruntergeladen.');
  };

  return (
    <div className="space-y-6">
      {/* Auth Gate Notice in Live Mode when not yet logged in */}
      {isLive && authNeeded && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs">
          <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-300">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Für die Live-Verwaltung von FIDO2/WebAuthn-Schlüsseln und YubiKey Smart-Cards auf diesem NAS-Host ist eine Admin-Anmeldung erforderlich.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onRequireAuth?.()}
            className="px-3.5 py-1.5 rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white font-semibold"
          >
            Jetzt anmelden
          </button>
        </div>
      )}

      {/* 1. Zero-Trust 2FA-, Passkey- & Sitzungs-Zentrale Header + Dual-View */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Zero-Trust 2FA-, Passkey- &amp; Sitzungs-Zentrale (FIDO2, PIV &amp; Recovery-Codes)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Phishing-resistente Hardware-Authentifizierung für WebUI, SSH (<span className="font-mono">sk-ed25519</span>, <span className="font-mono">pam_u2f</span>), Notfall-Recovery-Codes &amp; aktive Admin-Sitzungen.
            </p>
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
              disabled={busyAction !== null}
              onClick={() => void handleApplyPam()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-60"
            >
              <Terminal className="w-3.5 h-3.5" />
              {busyAction === 'pam-apply' ? 'Wende an...' : 'PAM & OpenSSH anwenden'}
            </button>
            {isLive && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  void loadStatus();
                  void loadActiveSessions();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'load' ? 'animate-spin' : ''}`} />
                Aktualisieren
              </button>
            )}
          </div>
        </div>

        {viewMode === 'expert' && (
          <div className="space-y-4 text-xs">
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5 bg-slate-50/40 dark:bg-[#0D0D0D]">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Zero-Trust PAM-, SSH- &amp; Hardware-2FA Experten-Checkliste
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
                {[
                  { key: 'twoKeys', text: 'Mindestens 2 FIDO2-Keys registriert (Alltag + Tresor-Ersatzschlüssel)' },
                  { key: 'recoveryPrinted', text: '8 Notfall-Recovery-Codes offline gedruckt & im Tresor verwahrt' },
                  { key: 'sshSkOnly', text: 'OpenSSH auf Hardware-Keys (sk-ed25519@openssh.com) eingeschränkt' },
                  { key: 'sessionAudit', text: 'Unbekannte Admin-Sitzungen regelmäßig widerrufen (/api/hardware-2fa/sessions)' },
                ].map((item) => (
                  <label key={item.key} className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(ztExpertChecks[item.key])}
                      onChange={(e) =>
                        setZtExpertChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="mt-0.5"
                    />
                    <span>{item.text}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {[
                {
                  title: '1. YubiKey PIV Smart-Card & Zertifikats-Slots prüfen (ykman)',
                  cmd: 'ykman info && ykman piv info',
                },
                {
                  title: '2. PAM-U2F Mapping für lokalen Arch-Login & sudo erzeugen (pamu2fcfg)',
                  cmd: 'pamu2fcfg -o pam://arctis-nas -i pam://arctis-nas > ~/.config/Yubico/u2f_keys',
                },
                {
                  title: '3. Phishing-resistenten SSH Resident-Key auf YubiKey erstellen (ssh-keygen)',
                  cmd: 'ssh-keygen -t ed25519-sk -O resident -O verify-required -C "arctis-admin-fido2"',
                },
                {
                  title: '4. PC/SC Smart-Card-Daemon & Leserstatus prüfen (pcscd / opensc)',
                  cmd: 'systemctl status pcscd.socket --no-pager && opensc-tool --list-readers',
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
                        onNotify(`Zero-Trust Befehl kopiert: ${entry.title}`);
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
          </div>
        )}

        {viewMode === 'guided' && (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={policy.fido2WebAuthnEnabled}
              disabled={busyAction !== null}
              onChange={(e) => void handlePolicyToggle({ fido2WebAuthnEnabled: e.target.checked })}
              className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <div>
              <div className="font-medium text-slate-900 dark:text-slate-100">FIDO2 / WebAuthn aktivieren</div>
              <div className="text-[11px] text-slate-500">CTAP2 Security Keys (ES256, EdDSA, RS256)</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={policy.yubikeySmartCardEnabled}
              disabled={busyAction !== null}
              onChange={(e) => void handlePolicyToggle({ yubikeySmartCardEnabled: e.target.checked })}
              className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <div>
              <div className="font-medium text-slate-900 dark:text-slate-100">YubiKey Smart-Card (PIV)</div>
              <div className="text-[11px] text-slate-500">X.509 Zertifikatsbindung via OpenSC / ykman</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={policy.requireHardware2faForWebUi}
              disabled={busyAction !== null}
              onChange={(e) => void handlePolicyToggle({ requireHardware2faForWebUi: e.target.checked })}
              className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <div>
              <div className="font-medium text-slate-900 dark:text-slate-100">WebUI-Login mit Hardware-2FA</div>
              <div className="text-[11px] text-slate-500">Erzwingt Key/Smart-Card nach Passwort (inkl. Recovery-Codes)</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={policy.requireUserVerification}
              disabled={busyAction !== null}
              onChange={(e) => void handlePolicyToggle({ requireUserVerification: e.target.checked })}
              className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <div>
              <div className="font-medium text-slate-900 dark:text-slate-100">FIDO2-PIN / Biometrie (UV)</div>
              <div className="text-[11px] text-slate-500">Erfordert PIN oder YubiKey Bio Fingerabdruck</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={policy.pamU2fEnabled}
              disabled={busyAction !== null}
              onChange={(e) => void handlePolicyToggle({ pamU2fEnabled: e.target.checked })}
              className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <div>
              <div className="font-medium text-slate-900 dark:text-slate-100">SSH PAM <span className="font-mono">pam_u2f</span></div>
              <div className="text-[11px] text-slate-500">Hardware-Key-Touch für SSH &amp; Konsole</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={policy.pamPkcs11Enabled}
              disabled={busyAction !== null}
              onChange={(e) => void handlePolicyToggle({ pamPkcs11Enabled: e.target.checked })}
              className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <div>
              <div className="font-medium text-slate-900 dark:text-slate-100">SSH PAM <span className="font-mono">pam_pkcs11</span> &amp; <span className="font-mono">sk-*</span></div>
              <div className="text-[11px] text-slate-500">PIV Smart-Card-Login &amp; OpenSSH Hardware-Keys</div>
            </div>
          </label>
        </div>

        {/* Host Tools Readiness Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-[11px]">
          {[
            { label: 'WebAuthn Browser-API', ok: webAuthnAvailable },
            { label: 'YubiKey Manager (ykman)', ok: hostTools.ykmanInstalled },
            { label: 'OpenSC / PKCS#11', ok: hostTools.pkcs11Installed || hostTools.openscInstalled },
            { label: 'PC/SC Dienst (pcscd)', ok: hostTools.pcscdActive },
            { label: 'OpenSSH sk-* / PAM', ok: hostTools.sshSkConfigured || hostTools.pamu2fInstalled },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]"
            >
              <span className="text-slate-600 dark:text-slate-400 truncate">{item.label}</span>
              <span
                className={`font-mono font-semibold shrink-0 ${
                  item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {item.ok ? 'BEREIT' : 'OPTIONAL'}
              </span>
            </div>
          ))}
        </div>
        </>
        )}
      </section>

      {viewMode === 'guided' && (
      <>
      {/* 2. FIDO2 / WebAuthn Sicherheitsschlüssel */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                FIDO2 / WebAuthn Sicherheitsschlüssel ({credentials.length})
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Unterstützt YubiKey 5 / 5C NFC / Bio / FIPS, Nitrokey 3, SoloKeys sowie Plattform-Passkeys mit kryptografischer Signatur- &amp; SignCount-Prüfung.
            </p>
          </div>
        </div>

        {/* Register new FIDO2 / WebAuthn Key */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] text-xs">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Benutzerkonto
            </label>
            <select
              value={fidoUser}
              onChange={(e) => setFidoUser(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white font-mono text-xs"
            >
              {availableUsers.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Bezeichnung des Schlüssels
            </label>
            <input
              type="text"
              value={fidoLabel}
              onChange={(e) => setFidoLabel(e.target.value)}
              placeholder="z. B. YubiKey 5C NFC (Haupt)"
              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white text-xs"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Authentikator-Typ
            </label>
            <select
              value={fidoAttachment}
              onChange={(e) =>
                setFidoAttachment(e.target.value as 'cross-platform' | 'platform' | 'any')
              }
              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white text-xs"
            >
              <option value="cross-platform">USB / NFC Hardware-Stick (YubiKey)</option>
              <option value="platform">Plattform-Passkey (TPM / Touch ID)</option>
              <option value="any">Alle FIDO2-Authentikatoren</option>
            </select>
          </div>
          <div className="md:col-span-3 flex items-end">
            <button
              type="button"
              disabled={busyAction !== null || !policy.fido2WebAuthnEnabled}
              onClick={() => void handleRegisterWebAuthn()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {busyAction === 'register-fido2' ? 'Key berühren...' : 'FIDO2 Key registrieren'}
            </button>
          </div>
        </div>

        {/* Registered FIDO2 Credentials List */}
        {credentials.length === 0 ? (
          <div className="p-5 text-center rounded-lg border border-dashed border-slate-200 dark:border-white/[0.12] text-xs text-slate-500">
            Noch keine FIDO2/WebAuthn-Sicherheitsschlüssel registriert. Stecke deinen YubiKey ein und klicke auf „FIDO2 Key registrieren“.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
            {credentials.map((cred) => (
              <div
                key={cred.id}
                className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{cred.label}</span>
                    <span className="font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">
                      @{cred.username}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-300">
                      {cred.algorithm}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-400">
                      SignCount: {cred.signCount}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span>{cred.deviceModel}</span>
                    <span>Transport: {(cred.transports || ['usb']).join(', ').toUpperCase()}</span>
                    <span>
                      Zuletzt geprüft:{' '}
                      {cred.lastUsedAt ? new Date(cred.lastUsedAt).toLocaleString('de-DE') : 'Noch nicht getestet'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleTestWebAuthn(cred)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] font-medium disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    {busyAction === `test-${cred.id}` ? 'Prüfe...' : 'Testen'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleDeleteWebAuthn(cred)}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-500 hover:text-red-600 hover:border-red-300 dark:hover:text-red-400 disabled:opacity-50"
                    title="FIDO2-Schlüssel entfernen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. YubiKey Smart-Card (PIV / PKCS#11 / CCID X.509) */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                YubiKey Smart-Card (PIV / PKCS#11 X.509) ({smartCardBindings.length})
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Bindet X.509-Zertifikate aus YubiKey PIV-Slots (9a/9c/9d/9e) direkt per <span className="font-mono">ykman</span> / OpenSC PKCS#11 oder PEM-Import an Benutzerkonten.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleScanSmartCards()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
          >
            <Usb className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            {busyAction === 'scan-sc' ? 'Scanne USB/PC/SC...' : 'USB & Smart-Cards scannen'}
          </button>
        </div>

        {/* Detected USB / PC/SC Hardware Devices */}
        {detectedDevices.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Erkannte YubiKeys &amp; Smart-Card-Leser am Host
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {detectedDevices.map((dev) => (
                <div
                  key={dev.id}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {dev.model}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Serial: {dev.serial} · FW: {dev.firmware} · {dev.busDevice}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      Schnittstellen: {dev.interfaces.join(' · ')}
                    </div>
                  </div>
                  {dev.pivReady && (
                    <button
                      type="button"
                      disabled={busyAction !== null || !policy.yubikeySmartCardEnabled}
                      onClick={() => {
                        setPivSerial(dev.serial);
                        setPivLabel(`${dev.model.split('(')[0].trim()} · Slot ${pivSlot.toUpperCase()}`);
                        void handleBindSmartCard(
                          dev.serial,
                          `${dev.model.split('(')[0].trim()} · Slot ${pivSlot.toUpperCase()}`
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-md bg-[#0067C0] hover:bg-[#00549e] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      Slot {pivSlot} binden
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Bind PIV Certificate Form */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-3 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Benutzerkonto
              </label>
              <select
                value={pivUser}
                onChange={(e) => setPivUser(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white font-mono text-xs"
              >
                {availableUsers.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                PIV-Slot
              </label>
              <select
                value={pivSlot}
                onChange={(e) => setPivSlot(e.target.value as '9a' | '9c' | '9d' | '9e')}
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white text-xs"
              >
                {PIV_SLOTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Bezeichnung
              </label>
              <input
                type="text"
                value={pivLabel}
                onChange={(e) => setPivLabel(e.target.value)}
                placeholder="YubiKey 5C NFC · PIV 9a"
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white text-xs"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Seriennummer (optional)
              </label>
              <input
                type="text"
                value={pivSerial}
                onChange={(e) => setPivSerial(e.target.value)}
                placeholder="Auto-Erkennung"
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={pivManualMode}
                onChange={(e) => setPivManualMode(e.target.checked)}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>X.509 PEM-Zertifikat manuell einfügen (statt direkt vom USB-YubiKey auszulesen)</span>
            </label>
            <button
              type="button"
              disabled={busyAction !== null || !policy.yubikeySmartCardEnabled || (pivManualMode && !pivCertPem.trim())}
              onClick={() => void handleBindSmartCard()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {busyAction === 'bind-piv'
                ? 'Lese PIV-Zertifikat...'
                : pivManualMode
                ? 'PEM-Zertifikat binden'
                : `Vom YubiKey (Slot ${pivSlot}) binden`}
            </button>
          </div>

          {pivManualMode && (
            <textarea
              rows={4}
              value={pivCertPem}
              onChange={(e) => setPivCertPem(e.target.value)}
              placeholder={'-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----'}
              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-black border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white font-mono text-[11px]"
            />
          )}
        </div>

        {/* Bound Smart-Cards List */}
        {smartCardBindings.length === 0 ? (
          <div className="p-5 text-center rounded-lg border border-dashed border-slate-200 dark:border-white/[0.12] text-xs text-slate-500">
            Noch keine YubiKey PIV Smart-Cards gebunden. Stecke einen YubiKey mit PIV-Zertifikat an oder füge ein exportiertes PEM-Zertifikat ein.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
            {smartCardBindings.map((b) => (
              <div
                key={b.id}
                className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{b.label}</span>
                    <span className="font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">
                      @{b.username}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-300">
                      PIV {b.pivSlot.toUpperCase()}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-400">
                      {b.keyAlgorithm}
                    </span>
                    {b.expired ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                        <AlertTriangle className="w-3 h-3" /> Abgelaufen
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" /> Gültig
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {b.subjectCn} · Serial: <span className="font-mono">{b.serial}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 truncate">
                    SHA-256: {b.fingerprintSha256}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleVerifySmartCard(b)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] font-medium disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    {busyAction === `verify-piv-${b.id}` ? 'Prüfe...' : 'Live prüfen'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleDeleteSmartCard(b)}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-500 hover:text-red-600 hover:border-red-300 dark:hover:text-red-400 disabled:opacity-50"
                    title="Smart-Card-Bindung entfernen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      </>
      )}

      {/* 4. Zero-Trust Notfall-Recovery-Codes & Aktive Admin-Sitzungen */}
      {viewMode === 'guided' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Notfall-Recovery-Codes Tresor */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Notfall-Recovery-Codes (8 Einmal-Codes)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Für den Notfall-Zugang, falls dein FIDO2-Stick oder YubiKey verloren geht. Offline ausdrucken oder im Passwort-Tresor sichern.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = generateRecoveryBatch();
                    setRecoveryCodes(next);
                    onNotify('8 neue Notfall-Recovery-Codes generiert — alte Codes sind ungültig.');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                >
                  <RefreshCw className="w-3 h-3" />
                  Neu erzeugen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(recoveryCodes.join('\n'));
                    onNotify('8 Notfall-Recovery-Codes in Zwischenablage kopiert.');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                >
                  <Copy className="w-3 h-3" />
                  Kopieren
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRecoveryCodes}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#0067C0] text-white"
                >
                  <Download className="w-3 h-3" />
                  .txt sichern
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {recoveryCodes.map((code, idx) => (
                <div
                  key={`${code}-${idx}`}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-[#0D0D0D] font-mono text-xs text-center font-semibold tracking-wider text-slate-900 dark:text-slate-100 select-all"
                >
                  {code}
                </div>
              ))}
            </div>
          </section>

          {/* Aktive Admin-Sitzungen & 1-Klick Widerruf */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Aktive Admin-Sitzungen ({activeSessions.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Zero-Trust Sitzungskontrolle über <span className="font-mono">/api/hardware-2fa/sessions</span> — beende fremde oder vergessene Logins sofort.
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRevokeOtherSessions()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-500/35 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                {busyAction === 'revoke-sessions' ? 'Beende…' : 'Alle anderen Sitzungen beenden'}
              </button>
            </div>

            {activeSessions.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 border border-slate-200 dark:border-white/[0.08] rounded-lg">
                Keine aktiven Sitzungen geladen.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
                {activeSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          @{sess.username}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {sess.id}
                        </span>
                        {sess.isCurrent && (
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            · Aktuelle Sitzung
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {sess.rootContext ? 'Root-Kontext (sudo -i)' : 'Standard-Ansicht'} · Gültig bis{' '}
                        {new Date(sess.expiresAt).toLocaleTimeString('de-DE')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
