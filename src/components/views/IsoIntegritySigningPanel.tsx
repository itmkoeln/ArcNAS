import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  Fingerprint,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { IsoBuilderConfig } from '../../types/nas';
import {
  executeHostAction,
  IsoGpgKeyInfo,
  IsoHostArtifact,
  LiveConnectionMode,
} from '../../utils/liveHostClient';
import { formatSha256SumLine, sha256BlobStreaming } from '../../utils/sha256Stream';

export interface LastTarHashInfo {
  filename: string;
  sha256: string;
  sizeBytes: number;
  computedAt: string;
}

import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface IsoIntegritySigningPanelProps {
  iso: IsoBuilderConfig;
  onUpdateIsoConfig: (cfg: IsoBuilderConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  lastTarHash: LastTarHashInfo | null;
  initialViewMode?: DualViewMode;
}

interface LiveSignResult {
  filename: string;
  sha256: string;
  fingerprint: string | null;
  sigFile?: string | null;
  signedManifest?: string;
  sigArmoredPreview?: string;
  publicKeyArmored?: string;
  verified: boolean;
  verifyOutput?: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

function triggerTextDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const IsoIntegritySigningPanel: React.FC<IsoIntegritySigningPanelProps> = ({
  iso,
  onUpdateIsoConfig,
  onNotify,
  connectionMode,
  adminToken,
  onRequireAuth,
  lastTarHash,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const generateSha256 = iso.generateSha256 !== false;
  const gpgSignEnabled = iso.gpgSignEnabled !== false;
  const gpgKeyType = iso.gpgKeyType === 'rsa4096' ? 'rsa4096' : 'ed25519';
  const gpgArmor = iso.gpgArmorSignature !== false;
  const signerName = iso.gpgSignerName ?? 'ArctisOS Release by itm';
  const signerEmail = iso.gpgSignerEmail ?? 'tm@itm.koeln';
  const isLiveHost = connectionMode === 'live-host';

  // Local browser streaming SHA256 state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [localFileName, setLocalFileName] = useState<string>('');
  const [localFileSize, setLocalFileSize] = useState<number>(0);
  const [localHashHex, setLocalHashHex] = useState<string>('');
  const [hashProgress, setHashProgress] = useState<number>(0);
  const [isHashingLocal, setIsHashingLocal] = useState<boolean>(false);
  const [expectedHashInput, setExpectedHashInput] = useState<string>('');
  const [copiedHashKey, setCopiedHashKey] = useState<string | null>(null);

  // Live host GPG keyring & artifacts state
  const [gpgLoading, setGpgLoading] = useState<boolean>(false);
  const [gpgBusyAction, setGpgBusyAction] = useState<string | null>(null);
  const [gpgAvailable, setGpgAvailable] = useState<boolean | null>(null);
  const [gpgVersion, setGpgVersion] = useState<string | null>(null);
  const [gpgKeys, setGpgKeys] = useState<IsoGpgKeyInfo[]>([]);
  const [hostArtifacts, setHostArtifacts] = useState<IsoHostArtifact[]>([]);
  const [selectedKeyFpr, setSelectedKeyFpr] = useState<string>(iso.gpgKeyId || '');
  const [selectedArtifactPath, setSelectedArtifactPath] = useState<string>('');
  const [customArtifactPath, setCustomArtifactPath] = useState<string>('');
  const [keyPassphrase, setKeyPassphrase] = useState<string>('');
  const [publicKeyArmored, setPublicKeyArmored] = useState<string>('');
  const [liveResult, setLiveResult] = useState<LiveSignResult | null>(null);
  const [hostError, setHostError] = useState<string | null>(null);

  const selectedKeyObj = gpgKeys.find((k) => k.fingerprint === selectedKeyFpr) ?? gpgKeys[0] ?? null;

  const loadHostGpgStatus = useCallback(async () => {
    if (!isLiveHost || !adminToken) return;
    setGpgLoading(true);
    setHostError(null);
    try {
      const res = await executeHostAction(adminToken, 'iso_gpg_status', {});
      setGpgAvailable(Boolean(res.gpgAvailable));
      setGpgVersion(res.gpgVersion ?? null);
      const keys = res.keys ?? [];
      setGpgKeys(keys);
      const artifacts = res.artifacts ?? [];
      setHostArtifacts(artifacts);
      if (res.publicKeyArmored) setPublicKeyArmored(res.publicKeyArmored);
      if (keys.length > 0) {
        setSelectedKeyFpr((prev) =>
          prev && keys.some((k) => k.fingerprint === prev) ? prev : keys[keys.length - 1].fingerprint
        );
      }
      if (artifacts.length > 0) {
        setSelectedArtifactPath((prev) =>
          prev && artifacts.some((a) => a.path === prev) ? prev : artifacts[0].path
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GPG-Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setHostError(msg);
      }
    } finally {
      setGpgLoading(false);
    }
  }, [isLiveHost, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLiveHost && adminToken) {
      void loadHostGpgStatus();
    }
  }, [isLiveHost, adminToken, loadHostGpgStatus]);

  const handleHashLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsHashingLocal(true);
    setLocalFileName(file.name);
    setLocalFileSize(file.size);
    setLocalHashHex('');
    setHashProgress(0);
    try {
      const hex = await sha256BlobStreaming(file, (pct) => setHashProgress(pct));
      setLocalHashHex(hex);
      onNotify(`SHA256 für „${file.name}“ berechnet (${hex.slice(0, 16)}…).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SHA256-Berechnung fehlgeschlagen.');
    } finally {
      setIsHashingLocal(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyText = (key: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedHashKey(key);
    window.setTimeout(() => setCopiedHashKey((cur) => (cur === key ? null : cur)), 1800);
    onNotify(`${label} in die Zwischenablage kopiert.`);
  };

  const handleGenerateHostGpgKey = async () => {
    if (!isLiveHost) {
      onNotify('Live-Schlüsselerzeugung läuft auf dem installierten Arch-NAS-Host (im ISO-Build erzeugt sign-iso-gpg.sh den Schlüssel automatisch).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setGpgBusyAction('generate_key');
    setHostError(null);
    try {
      const res = await executeHostAction(adminToken, 'iso_gpg_generate_key', {
        signerName,
        signerEmail,
        keyType: gpgKeyType,
      });
      const keys = res.keys ?? [];
      setGpgKeys(keys);
      setGpgAvailable(true);
      if (res.publicKeyArmored) setPublicKeyArmored(res.publicKeyArmored);
      if (res.generatedKey?.fingerprint) {
        setSelectedKeyFpr(res.generatedKey.fingerprint);
        onUpdateIsoConfig({ ...iso, gpgKeyId: res.generatedKey.fingerprint });
      }
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GPG-Schlüsselerzeugung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        setHostError(msg);
        onNotify(msg);
      }
    } finally {
      setGpgBusyAction(null);
    }
  };

  const handleLiveSignManifest = async (filename: string, sha256Hex: string) => {
    if (!isLiveHost) {
      onNotify('Live-GPG-Signierung erfordert eine aktive Verbindung zum Arch-NAS-Host.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setGpgBusyAction('sign_manifest');
    setHostError(null);
    try {
      const res = await executeHostAction(adminToken, 'iso_sha256_and_sign', {
        mode: 'manifest',
        filename,
        sha256Hex,
        gpgSign: true,
        fingerprint: selectedKeyObj?.fingerprint || selectedKeyFpr,
        keyring: selectedKeyObj?.keyring || 'arctisos',
        passphrase: keyPassphrase,
      });
      setKeyPassphrase('');
      if (res.publicKeyArmored) setPublicKeyArmored(res.publicKeyArmored);
      setLiveResult({
        filename,
        sha256: res.sha256 || sha256Hex,
        fingerprint: res.fingerprint ?? null,
        signedManifest: res.signedManifest,
        publicKeyArmored: res.publicKeyArmored,
        verified: Boolean(res.verified),
        verifyOutput: res.verifyOutput,
      });
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live-GPG-Signierung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        setHostError(msg);
        onNotify(msg);
      }
    } finally {
      setGpgBusyAction(null);
    }
  };

  const handleLiveSignHostFile = async () => {
    const targetPath = (customArtifactPath.trim() || selectedArtifactPath).trim();
    if (!targetPath) {
      onNotify('Bitte eine ISO- oder TAR-Datei auf dem Host auswählen oder einen gültigen Pfad angeben.');
      return;
    }
    if (!isLiveHost || !adminToken) {
      onRequireAuth?.();
      return;
    }
    setGpgBusyAction('sign_file');
    setHostError(null);
    try {
      const res = await executeHostAction(adminToken, 'iso_sha256_and_sign', {
        mode: 'file',
        targetPath,
        gpgSign: gpgSignEnabled,
        armor: gpgArmor,
        fingerprint: selectedKeyObj?.fingerprint || selectedKeyFpr,
        keyring: selectedKeyObj?.keyring || 'arctisos',
        passphrase: keyPassphrase,
      });
      setKeyPassphrase('');
      if (res.artifacts) setHostArtifacts(res.artifacts);
      if (res.publicKeyArmored) setPublicKeyArmored(res.publicKeyArmored);
      setLiveResult({
        filename: targetPath.split('/').pop() || targetPath,
        sha256: res.sha256 || '',
        fingerprint: res.fingerprint ?? null,
        sigFile: res.sigFile,
        sigArmoredPreview: res.sigArmoredPreview,
        signedManifest: res.signedManifest,
        publicKeyArmored: res.publicKeyArmored,
        verified: Boolean(res.verified),
        verifyOutput: res.verifyOutput,
      });
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Signierung auf dem Host fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        setHostError(msg);
        onNotify(msg);
      }
    } finally {
      setGpgBusyAction(null);
    }
  };

  const handleVerifyHostFile = async () => {
    const targetPath = (customArtifactPath.trim() || selectedArtifactPath).trim();
    if (!targetPath) {
      onNotify('Bitte eine ISO- oder TAR-Datei auf dem Host auswählen.');
      return;
    }
    if (!isLiveHost || !adminToken) {
      onRequireAuth?.();
      return;
    }
    setGpgBusyAction('verify_file');
    setHostError(null);
    try {
      const res = await executeHostAction(adminToken, 'iso_gpg_verify', {
        targetPath,
        keyring: selectedKeyObj?.keyring || 'arctisos',
      });
      setLiveResult({
        filename: targetPath.split('/').pop() || targetPath,
        sha256: res.computedSha256 || '',
        fingerprint: selectedKeyObj?.fingerprint ?? null,
        sigFile: res.sigFile,
        verified: Boolean(res.gpgVerified) && res.sha256Match !== false,
        verifyOutput: res.verifyOutput,
      });
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verifikation fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        setHostError(msg);
        onNotify(msg);
      }
    } finally {
      setGpgBusyAction(null);
    }
  };

  const cleanedExpected = expectedHashInput.trim().toLowerCase().split(/\s+/)[0] || '';
  const localHashComparison =
    localHashHex && cleanedExpected.length === 64
      ? localHashHex.toLowerCase() === cleanedExpected
        ? 'match'
        : 'mismatch'
      : null;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="ISO-Integrität, SHA-256 & GPG-Signatur-Studio"
        subtitle="Streaming-SHA-256-Prüfsummen im Browser, automatische SHA256SUMS und Ed25519/RSA-4096 GPG-Signaturen."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-iso-gpg-integrity.txt"
        buildReportText={() =>
          [
            `ArctisOS ISO Integritäts- & Signaturbericht`,
            `SHA-256 Aktiv: ${generateSha256 ? 'Ja' : 'Nein'} · GPG-Signierung: ${gpgSignEnabled ? 'Ja' : 'Nein'}`,
            `Schlüsseltyp: ${gpgKeyType.toUpperCase()} · Signer: ${signerName} <${signerEmail}>`,
            `Letzter lokaler Hash: ${localHashHex || lastTarHash?.sha256 || 'noch nicht berechnet'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'SHA-256 Manifest',
            value: generateSha256 ? 'Aktiv' : 'Aus',
            sublabel: 'SHA256SUMS + .sha256',
            tone: generateSha256 ? 'ok' : 'warn',
          },
          {
            label: 'GPG-Signierung',
            value: gpgSignEnabled ? gpgKeyType.toUpperCase() : 'Aus',
            sublabel: gpgArmor ? 'ASCII-Armor (.asc)' : 'Binär (.sig)',
            tone: gpgSignEnabled ? 'ok' : 'warn',
          },
          {
            label: 'Lokaler Hash-Check',
            value:
              localHashComparison === 'match'
                ? 'Verifiziert'
                : localHashComparison === 'mismatch'
                  ? 'Abweichung!'
                  : localHashHex
                    ? 'Berechnet'
                    : 'Bereit',
            sublabel: localFileName || 'ISO-Datei zum Prüfen wählen',
            tone:
              localHashComparison === 'match'
                ? 'ok'
                : localHashComparison === 'mismatch'
                  ? 'crit'
                  : 'default',
          },
          {
            label: 'Signierer',
            value: signerName.split(' ')[0] || 'ArctisOS',
            sublabel: signerEmail,
          },
        ]}
        templates={[
          {
            id: 'gpg-hardened-ed25519',
            title: 'Empfohlene Ed25519 + SHA-256 Signatur',
            description: 'Aktiviert SHA256SUMS, Ed25519 GPG-Signierung und ASCII-Armor (.asc).',
            actionLabel: 'Profil aktivieren',
            onApply: () => {
              onUpdateIsoConfig({
                ...iso,
                generateSha256: true,
                gpgSignEnabled: true,
                gpgKeyType: 'ed25519',
                gpgArmorSignature: true,
              });
              onNotify('Signatur-Profil „Ed25519 + SHA-256 (.asc)“ aktiviert.');
            },
          },
          {
            id: 'gpg-rsa4096-compat',
            title: 'Enterprise RSA-4096 Kompatibilität',
            description: 'Wechselt auf RSA-4096 für klassische Enterprise-GPG-Keyrings.',
            actionLabel: 'RSA-4096 wählen',
            onApply: () => {
              onUpdateIsoConfig({
                ...iso,
                generateSha256: true,
                gpgSignEnabled: true,
                gpgKeyType: 'rsa4096',
                gpgArmorSignature: true,
              });
              onNotify('Signatur-Profil auf RSA-4096 umgestellt.');
            },
          },
          {
            id: 'gpg-pick-local-file',
            title: 'Lokale ISO-Datei prüfen',
            description: 'Öffnet die Dateiauswahl zur lokalen Browser-SHA-256-Verifikation.',
            actionLabel: 'ISO wählen',
            onApply: () => fileInputRef.current?.click(),
          },
        ]}
        expertChecks={[
          {
            id: 'gpg-verify-sums',
            title: 'SHA256SUMS.asc mit GnuPG verifizieren',
            description: 'Prüft die kryptografische Signatur der Prüfsummen-Datei vor dem Flashen.',
            command: 'gpg --verify SHA256SUMS.asc SHA256SUMS',
          },
          {
            id: 'sha256sum-check',
            title: 'ISO-Prüfsumme lokal abgleichen',
            description: 'Verifiziert die heruntergeladene ISO-Datei gegen das signierte Manifest.',
            command: 'sha256sum -c --ignore-missing SHA256SUMS',
          },
          {
            id: 'gpg-list-keys',
            title: 'Release-Signierschlüssel im Keyring prüfen',
            description: 'Zeigt Fingerprints und Ablaufdaten der hinterlegten GPG-Signierschlüssel.',
            command: 'gpg --list-secret-keys --keyid-format=long',
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
        <div>
          <div className="flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              SHA256-Prüfsummen &amp; Live-GPG-Signierung
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            Erzeugt automatisch <span className="font-mono">SHA256SUMS</span>,{' '}
            <span className="font-mono">.sha256</span> und GPG-Signaturen (
            <span className="font-mono">{gpgArmor ? '.asc' : '.sig'}</span> +{' '}
            <span className="font-mono">SHA256SUMS.asc</span> + Public Key) beim ISO-Build, berechnet
            SHA256-Hashes im Browser für Multi-GB-ISOs und signiert Artefakte live über den GnuPG-Keyring des Arch-Hosts.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[11px] px-2.5 py-1 rounded-md border ${
              isLiveHost
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#141414] text-slate-600 dark:text-slate-300'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {isLiveHost
              ? gpgVersion
                ? `Live-Host · ${gpgVersion}`
                : 'Live-Host GPG bereit'
              : 'Build-Skript + Browser-SHA256 aktiv'}
          </span>
        </div>
      </div>

      {/* Build Pipeline Options */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] cursor-pointer">
          <input
            type="checkbox"
            checked={generateSha256}
            onChange={(e) => onUpdateIsoConfig({ ...iso, generateSha256: e.target.checked })}
            className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
          />
          <span>
            <strong className="font-medium text-slate-900 dark:text-slate-100 block">
              SHA256 beim Build erzeugen
            </strong>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Schreibt <span className="font-mono">out/*.sha256</span> &amp;{' '}
              <span className="font-mono">SHA256SUMS</span>
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] cursor-pointer">
          <input
            type="checkbox"
            checked={gpgSignEnabled}
            onChange={(e) => onUpdateIsoConfig({ ...iso, gpgSignEnabled: e.target.checked })}
            className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
          />
          <span>
            <strong className="font-medium text-slate-900 dark:text-slate-100 block">
              ISO &amp; SHA256 mit GPG signieren
            </strong>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Startet <span className="font-mono">sign-iso-gpg.sh</span> + Verifikation
            </span>
          </span>
        </label>

        <div>
          <label className="block text-slate-500 dark:text-slate-400 mb-1">
            GPG Schlüssel-Algorithmus
          </label>
          <select
            value={gpgKeyType}
            onChange={(e) =>
              onUpdateIsoConfig({
                ...iso,
                gpgKeyType: e.target.value as 'ed25519' | 'rsa4096',
              })
            }
            className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="ed25519">Ed25519 (Modern · Empfohlen)</option>
            <option value="rsa4096">RSA-4096 (Legacy-kompatibel)</option>
          </select>
        </div>

        <div>
          <label className="block text-slate-500 dark:text-slate-400 mb-1">Signatur-Format</label>
          <select
            value={gpgArmor ? 'armor' : 'binary'}
            onChange={(e) =>
              onUpdateIsoConfig({ ...iso, gpgArmorSignature: e.target.value === 'armor' })
            }
            className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="armor">ASCII-Armored (.asc + SHA256SUMS.asc)</option>
            <option value="binary">Binär Detached (.sig + SHA256SUMS.asc)</option>
          </select>
        </div>
      </div>

      {/* Signer Identity & Optional Fingerprint */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div>
          <label className="block text-slate-500 dark:text-slate-400 mb-1">
            GPG Signierer-Name (UID)
          </label>
          <input
            type="text"
            value={signerName}
            onChange={(e) => onUpdateIsoConfig({ ...iso, gpgSignerName: e.target.value })}
            placeholder="ArctisOS Release by itm"
            className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label className="block text-slate-500 dark:text-slate-400 mb-1">
            GPG Signierer-E-Mail
          </label>
          <input
            type="email"
            value={signerEmail}
            onChange={(e) => onUpdateIsoConfig({ ...iso, gpgSignerEmail: e.target.value })}
            placeholder="tm@itm.koeln"
            className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label className="block text-slate-500 dark:text-slate-400 mb-1">
            Feste GPG Key-ID / Fingerprint (optional)
          </label>
          <input
            type="text"
            value={iso.gpgKeyId ?? ''}
            onChange={(e) =>
              onUpdateIsoConfig({
                ...iso,
                gpgKeyId: e.target.value.replace(/[^0-9A-Fa-f]/g, '').slice(0, 40),
              })
            }
            placeholder="Leer = automatischer lokaler Keyring"
            className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Two-Column Interactive Engine: Browser SHA256 + Live Host GPG Signing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
        {/* Left: Browser Streaming SHA256 Checksum Engine */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#050505] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Browser SHA256-Prüfsummen (Tar-Paket &amp; lokale ISO)
              </h4>
            </div>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              FIPS 180-4 · 4 MiB Stream
            </span>
          </div>

          {/* Automatic SHA256 of the downloaded .tar bundle */}
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0B0B] space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Letztes erzeugtes Archiso-Paket (.tar)
              </span>
              {lastTarHash && (
                <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatBytes(lastTarHash.sizeBytes)}
                </span>
              )}
            </div>
            {lastTarHash ? (
              <>
                <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate">
                  {lastTarHash.filename}
                </div>
                <div className="p-2 rounded bg-[#050505] text-emerald-400 font-mono text-[11px] break-all border border-white/[0.08] select-all">
                  {lastTarHash.sha256}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        'tar',
                        formatSha256SumLine(lastTarHash.sha256, lastTarHash.filename).trim(),
                        'SHA256-Zeile'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                  >
                    {copiedHashKey === 'tar' ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Kopieren
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerTextDownload(
                        `${lastTarHash.filename}.sha256`,
                        formatSha256SumLine(lastTarHash.sha256, lastTarHash.filename)
                      );
                      onNotify(`Prüfsummendatei „${lastTarHash.filename}.sha256“ heruntergeladen.`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                  >
                    <Download className="w-3 h-3" />
                    .sha256 laden
                  </button>
                  {isLiveHost && (
                    <button
                      type="button"
                      disabled={gpgBusyAction !== null}
                      onClick={() =>
                        void handleLiveSignManifest(lastTarHash.filename, lastTarHash.sha256)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#0067C0] hover:bg-[#00549e] text-white rounded-md disabled:opacity-50"
                    >
                      <KeyRound className="w-3 h-3" />
                      Live GPG-signieren
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Wird beim Klick auf <strong className="text-slate-700 dark:text-slate-300">Komplettes Archiso-Paket (.tar) laden</strong> automatisch berechnet und hier angezeigt.
              </p>
            )}
          </div>

          {/* Local Multi-GB ISO / TAR file SHA256 Calculator & Verifier */}
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0B0B] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Lokale ISO- / TAR-Datei prüfen (kein Upload, 100 % lokal)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".iso,.tar,.gz,.tgz"
                onChange={handleHashLocalFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={isHashingLocal}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold border border-[#0067C0]/40 bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/15 rounded-md disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {isHashingLocal ? `Berechne (${hashProgress}%)…` : 'ISO / TAR wählen'}
              </button>
            </div>

            {isHashingLocal && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span className="truncate">{localFileName}</span>
                  <span>{hashProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.1] overflow-hidden">
                  <div
                    className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-150"
                    style={{ width: `${hashProgress}%` }}
                  />
                </div>
              </div>
            )}

            {localHashHex && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  <span className="truncate">{localFileName}</span>
                  <span className="shrink-0 tabular-nums text-slate-500">
                    {formatBytes(localFileSize)}
                  </span>
                </div>
                <div className="p-2 rounded bg-[#050505] text-sky-400 font-mono text-[11px] break-all border border-white/[0.08] select-all">
                  {localHashHex}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        'local',
                        formatSha256SumLine(localHashHex, localFileName).trim(),
                        'Lokale SHA256-Zeile'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                  >
                    {copiedHashKey === 'local' ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Kopieren
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerTextDownload(
                        `${localFileName}.sha256`,
                        formatSha256SumLine(localHashHex, localFileName)
                      );
                      onNotify(`Datei „${localFileName}.sha256“ heruntergeladen.`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                  >
                    <Download className="w-3 h-3" />
                    .sha256 laden
                  </button>
                  {isLiveHost && (
                    <button
                      type="button"
                      disabled={gpgBusyAction !== null}
                      onClick={() => void handleLiveSignManifest(localFileName, localHashHex)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#0067C0] hover:bg-[#00549e] text-white rounded-md disabled:opacity-50"
                    >
                      <KeyRound className="w-3 h-3" />
                      SHA256SUMS live signieren
                    </button>
                  )}
                </div>

                <div>
                  <input
                    type="text"
                    value={expectedHashInput}
                    onChange={(e) => setExpectedHashInput(e.target.value)}
                    placeholder="Erwartete SHA256 zum Abgleich einfügen (64 Hex-Zeichen)…"
                    className="w-full px-2.5 py-1.5 font-mono text-[11px] bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-900 dark:text-slate-100"
                  />
                  {localHashComparison === 'match' && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      SHA256 stimmt 100 % überein — Datei ist unverändert.
                    </div>
                  )}
                  {localHashComparison === 'mismatch' && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      ABWEICHUNG: Die berechnete SHA256-Prüfsumme stimmt nicht überein!
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Host GPG Signing Console */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#050505] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Live-GPG-Signierung (Arch-NAS Keyring)
              </h4>
            </div>
            {isLiveHost && (
              <button
                type="button"
                disabled={gpgLoading}
                onClick={() => void loadHostGpgStatus()}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
              >
                <RefreshCw className={`w-3 h-3 ${gpgLoading ? 'animate-spin' : ''}`} />
                Aktualisieren
              </button>
            )}
          </div>

          {!isLiveHost ? (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0B0B] space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <p className="leading-relaxed">
                Im Vorschau-/Demo-Modus wird die GPG-Signierung automatisch über{' '}
                <span className="font-mono text-slate-900 dark:text-slate-100">sign-iso-gpg.sh</span>{' '}
                direkt nach <span className="font-mono">mkarchiso</span> im Docker-Container bzw. auf Arch Linux ausgeführt. Sobald die WebUI auf Ihrem laufenden ArctisOS-NAS-Host verbunden ist, stehen hier die Echtzeit-Schlüsselerzeugung (<span className="font-mono">Ed25519</span> / <span className="font-mono">RSA-4096</span>) und die Live-Signierung aller NAS-ISOs direkt im Browser bereit.
              </p>
              <div className="p-2.5 rounded bg-[#050505] text-slate-200 font-mono text-[11px] border border-white/[0.08] overflow-x-auto">
                ./sign-iso-gpg.sh ./out ./gpg-keys &amp;&amp; ./verify-iso.sh ./out
              </div>
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    'sign-cmd',
                    './sign-iso-gpg.sh ./out ./gpg-keys && ./verify-iso.sh ./out',
                    'Signier- & Prüf-Befehl'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
              >
                {copiedHashKey === 'sign-cmd' ? (
                  <Check className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                Signier-Befehl kopieren
              </button>
            </div>
          ) : !adminToken ? (
            <div className="p-3.5 rounded-lg border border-amber-400/40 bg-amber-50/70 dark:bg-amber-500/[0.07] flex items-center justify-between gap-3 text-xs">
              <span className="text-amber-900 dark:text-amber-200">
                Für die Live-GPG-Signierung und Schlüsselverwaltung ist eine Admin-Anmeldung im Root-Kontext erforderlich.
              </span>
              <button
                type="button"
                onClick={() => onRequireAuth?.()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0067C0] text-white font-semibold shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                Anmelden
              </button>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {hostError && (
                <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[11px]">
                  {hostError}
                </div>
              )}

              {/* Key Selection + Generate New Key */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-500 dark:text-slate-400 text-[11px]">
                    Aktiver GPG-Signaturschlüssel ({gpgKeys.length} verfügbar)
                  </label>
                  <button
                    type="button"
                    disabled={gpgBusyAction !== null || gpgAvailable === false}
                    onClick={() => void handleGenerateHostGpgKey()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0067C0] hover:bg-[#00549e] text-white rounded-md disabled:opacity-50"
                  >
                    <KeyRound className="w-3 h-3" />
                    {gpgBusyAction === 'generate_key'
                      ? 'Erzeuge Schlüssel…'
                      : `Neuen ${gpgKeyType.toUpperCase()}-Key erzeugen`}
                  </button>
                </div>

                {gpgKeys.length > 0 ? (
                  <select
                    value={selectedKeyFpr}
                    onChange={(e) => setSelectedKeyFpr(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono text-[11px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {gpgKeys.map((k) => (
                      <option key={`${k.keyring}-${k.fingerprint}`} value={k.fingerprint}>
                        [{k.keyring}] {k.algorithm} · {k.fingerprint.slice(-16)} · {k.uid || 'Kein UID'}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-2.5 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.15] text-[11px] text-slate-500 dark:text-slate-400">
                    Noch kein geheimer GPG-Schlüssel im Keyring (<span className="font-mono">/var/lib/arctisos/gnupg</span>). Klicke oben auf „Neuen {gpgKeyType.toUpperCase()}-Key erzeugen“.
                  </div>
                )}
              </div>

              {/* Host ISO/TAR Artifact Selector */}
              <div className="space-y-1.5">
                <label className="block text-slate-500 dark:text-slate-400 text-[11px]">
                  ISO-/TAR-Artefakt auf dem NAS-Host ({hostArtifacts.length} gefunden)
                </label>
                {hostArtifacts.length > 0 && (
                  <select
                    value={selectedArtifactPath}
                    onChange={(e) => {
                      setSelectedArtifactPath(e.target.value);
                      setCustomArtifactPath('');
                    }}
                    className="w-full px-2.5 py-2 font-mono text-[11px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {hostArtifacts.map((a) => (
                      <option key={a.path} value={a.path}>
                        {a.name} ({formatBytes(a.sizeBytes)}) {a.hasSha256 ? '[SHA256]' : ''}{' '}
                        {a.hasGpgAsc || a.hasGpgSig ? '[GPG]' : ''}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={customArtifactPath}
                  onChange={(e) => setCustomArtifactPath(e.target.value)}
                  placeholder="Oder absoluter Host-Pfad (z. B. /srv/iso/arctis-os-nas.iso)"
                  className="w-full px-2.5 py-1.5 font-mono text-[11px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Optional Passphrase for protected system keys */}
              {selectedKeyObj?.keyring === 'system' && (
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 text-[11px] mb-1">
                    GPG-Passphrase (optional, nur bei passwortgeschütztem System-Schlüssel)
                  </label>
                  <input
                    type="password"
                    value={keyPassphrase}
                    onChange={(e) => setKeyPassphrase(e.target.value)}
                    autoComplete="off"
                    placeholder="Wird per stdin übergeben & niemals gespeichert"
                    className="w-full px-2.5 py-1.5 text-[11px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              {/* Live Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={gpgBusyAction !== null || (!selectedArtifactPath && !customArtifactPath.trim())}
                  onClick={() => void handleLiveSignHostFile()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {gpgBusyAction === 'sign_file'
                    ? 'Berechne & signiere…'
                    : 'SHA256 + GPG Live-Signieren'}
                </button>
                <button
                  type="button"
                  disabled={gpgBusyAction !== null || (!selectedArtifactPath && !customArtifactPath.trim())}
                  onClick={() => void handleVerifyHostFile()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  {gpgBusyAction === 'verify_file' ? 'Prüfe…' : 'SHA256 & GPG prüfen'}
                </button>
                {publicKeyArmored && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerTextDownload('arctisos-release-signing.pub.asc', publicKeyArmored);
                      onNotify('Öffentlicher GPG-Schlüssel „arctisos-release-signing.pub.asc“ geladen.');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Public Key (.pub.asc)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Live Signing / Verification Result Box */}
          {liveResult && (
            <div className="p-3 rounded-lg border border-emerald-500/35 bg-emerald-500/[0.07] space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {liveResult.verified ? 'Kryptografisch verifiziert' : 'Prüfsumme erstellt'}:{' '}
                  <span className="font-mono">{liveResult.filename}</span>
                </span>
                {liveResult.fingerprint && (
                  <span className="font-mono text-[10px] text-slate-600 dark:text-slate-400">
                    FPR: {liveResult.fingerprint.slice(-16)}
                  </span>
                )}
              </div>
              {liveResult.sha256 && (
                <div className="font-mono text-[10px] text-slate-700 dark:text-slate-200 break-all">
                  SHA256: {liveResult.sha256}
                </div>
              )}
              {liveResult.signedManifest && (
                <pre className="p-2 rounded bg-[#050505] text-slate-200 font-mono text-[10px] overflow-x-auto max-h-32 border border-white/[0.08]">
                  {liveResult.signedManifest}
                </pre>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {liveResult.signedManifest && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerTextDownload('SHA256SUMS.asc', liveResult.signedManifest || '');
                      onNotify('Signiertes Manifest „SHA256SUMS.asc“ heruntergeladen.');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-800 dark:text-slate-100"
                  >
                    <Download className="w-3 h-3" />
                    SHA256SUMS.asc laden
                  </button>
                )}
                {liveResult.sigArmoredPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerTextDownload(`${liveResult.filename}.asc`, liveResult.sigArmoredPreview || '');
                      onNotify(`Detached-Signatur „${liveResult.filename}.asc“ heruntergeladen.`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-800 dark:text-slate-100"
                  >
                    <Download className="w-3 h-3" />
                    {liveResult.filename}.asc laden
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      </section>
    </div>
  );
};
