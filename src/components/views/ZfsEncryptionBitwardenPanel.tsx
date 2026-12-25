import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Unlock,
} from 'lucide-react';
import { BitwardenCliConfig, NasState, ZfsEncryptedDataset } from '../../types/nas';
import { executeHostAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface ZfsEncryptionBitwardenPanelProps {
  state: NasState;
  onUpdateBitwardenCli: (cfg: BitwardenCliConfig) => void;
  onUpdateEncryptedDatasets: (datasets: ZfsEncryptedDataset[]) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRefreshLiveHost?: () => void | Promise<void>;
  initialViewMode?: DualViewMode;
}

function generateZfsBitwardenKeystoreBundle(
  bw: BitwardenCliConfig,
  datasets: ZfsEncryptedDataset[]
): string {
  const isVaultwarden = (bw.providerFlavor ?? 'Vaultwarden (Self-Hosted)').includes('Vaultwarden');
  const caExport =
    isVaultwarden && bw.customCaCertPath
      ? `export NODE_EXTRA_CA_CERTS="${bw.customCaCertPath}"`
      : '# Optional für selbstsignierte Vaultwarden-CA:\n# export NODE_EXTRA_CA_CERTS="/etc/ca-certificates/trust-source/anchors/vaultwarden-ca.crt"';

  const unlockLines = datasets
    .filter((d) => d.keySource === 'bitwarden-cli' && d.autoUnlockBoot)
    .map((d) => {
      const jqExpr =
        d.bitwardenField === 'password'
          ? '.login.password'
          : d.bitwardenField === 'notes'
          ? '.notes'
          : '(.fields[]? | select(.name == "zfs_key") | .value) // .login.password';
      return [
        `# Dataset: ${d.dataset} (${d.cipher.toUpperCase()} · ${d.keyFormat})`,
        `KEY_TMP="/dev/shm/arctis-zfs-${d.dataset.replace(/[^a-zA-Z0-9]/g, '_')}.key"`,
        `bw get item "${d.bitwardenItemId}" --session "\${BW_SESSION}" | jq -r '${jqExpr}' | tr -d '\\r\\n' > "\${KEY_TMP}"`,
        `chmod 600 "\${KEY_TMP}"`,
        `zfs load-key -L "file://\${KEY_TMP}" "${d.dataset}" || true`,
        `shred -u -z "\${KEY_TMP}"`,
        `zfs mount "${d.dataset}" 2>/dev/null || true`,
      ].join('\n');
    })
    .join('\n\n');

  return `# ==============================================================================
# 1) /etc/arctisos/bw-keystore.env (chmod 600 root:root — NIEMALS in Git speichern)
# Kompatibel mit Bitwarden Cloud (EU/US) & Self-Hosted Vaultwarden via Personal API Key
# ==============================================================================
BW_SERVER_URL="${bw.serverUrl}"
BW_CLIENTID="${bw.clientId || 'user.xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'}"
BW_CLIENTSECRET="<IHR_BITWARDEN_ODER_VAULTWARDEN_CLIENT_SECRET>"
BW_PASSWORD_FILE="/etc/arctisos/bw-master.cred"

# ==============================================================================
# 2) /usr/local/bin/arctis-zfs-bw-unlock.sh (chmod 700 root:root)
# ==============================================================================
#!/usr/bin/env bash
set -euo pipefail
umask 077

source /etc/arctisos/bw-keystore.env
${caExport}

# Server auf Vaultwarden / Bitwarden Cloud setzen & per API-Key anmelden
bw config server "\${BW_SERVER_URL}" >/dev/null
if ! bw login --check >/dev/null 2>&1; then
  bw login --apikey
fi

# Vault mit Master-Credential entsperren & frischen Sync erzwingen
BW_SESSION="$(bw unlock --passwordfile "\${BW_PASSWORD_FILE}" --raw)"
export BW_SESSION
trap 'bw lock >/dev/null 2>&1 || true; unset BW_SESSION BW_CLIENTSECRET' EXIT

bw sync --session "\${BW_SESSION}" >/dev/null

${unlockLines || '# Keine Datasets mit autoUnlockBoot=true konfiguriert.'}

echo "[ArctisOS Keystore] ZFS-Verschlüsselungs-Unlock über ${bw.providerFlavor ?? 'Vaultwarden'} abgeschlossen."

# ==============================================================================
# 3) /etc/systemd/system/arctis-zfs-bw-unlock.service
# ==============================================================================
[Unit]
Description=ArctisOS ZFS Native Encryption Auto-Unlock (Bitwarden CLI / Vaultwarden API-Key)
After=network-online.target zfs-import.target
Wants=network-online.target
Before=zfs-mount.service smb.service nfs-server.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/arctis-zfs-bw-unlock.sh
RemainAfterExit=yes
ProtectSystem=strict
PrivateTmp=yes

[Install]
WantedBy=zfs.target`;
}

export const ZfsEncryptionBitwardenPanel: React.FC<ZfsEncryptionBitwardenPanelProps> = ({
  state,
  onUpdateBitwardenCli,
  onUpdateEncryptedDatasets,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRefreshLiveHost,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLiveHost = connectionMode === 'live-host';
  const bw = state.bitwardenCli;
  const datasets = state.zfsEncryptedDatasets;

  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1);
  const [clientSecretDraft, setClientSecretDraft] = useState('');
  const [masterPasswordDraft, setMasterPasswordDraft] = useState('');
  const [datasetPassphraseDraft, setDatasetPassphraseDraft] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [showScripts, setShowScripts] = useState(false);
  const [copied, setCopied] = useState(false);

  const [showAddDataset, setShowAddDataset] = useState(false);
  const [newPool, setNewPool] = useState(
    state.pools.find((p) => p.fsType === 'ZFS')?.name ?? state.pools[0]?.name ?? 'tank'
  );
  const [newDatasetSub, setNewDatasetSub] = useState('buchhaltung-neu');
  const [newCipher, setNewCipher] = useState<ZfsEncryptedDataset['cipher']>('aes-256-gcm');
  const [newKeyFormat, setNewKeyFormat] = useState<ZfsEncryptedDataset['keyFormat']>('hex');
  const [newBwItemName, setNewBwItemName] = useState('ArctisOS ZFS Key · tank/buchhaltung-neu');
  const [newBwField, setNewBwField] =
    useState<ZfsEncryptedDataset['bitwardenField']>('custom_zfs_key');
  const [newAutoUnlock, setNewAutoUnlock] = useState(true);

  const unlockedCount = datasets.filter((d) => d.keyStatus === 'available').length;
  const autoUnlockCount = datasets.filter((d) => d.autoUnlockBoot).length;
  const totalEncryptedGb = datasets.reduce((sum, d) => sum + d.usedGb, 0);

  const bundleScript = useMemo(
    () => generateZfsBitwardenKeystoreBundle(bw, datasets),
    [bw, datasets]
  );

  const handleSelectFlavor = (
    flavor: NonNullable<BitwardenCliConfig['providerFlavor']>
  ) => {
    const defaultUrl =
      flavor === 'Bitwarden Cloud (EU)'
        ? 'https://vault.bitwarden.eu'
        : flavor === 'Bitwarden Cloud (US)'
        ? 'https://vault.bitwarden.com'
        : bw.serverUrl.includes('bitwarden.')
        ? 'https://vault.corp.local'
        : bw.serverUrl;
    onUpdateBitwardenCli({
      ...bw,
      providerFlavor: flavor,
      serverUrl: defaultUrl,
      authMode: 'API-Key (BW_CLIENTID/SECRET)',
    });
  };

  const handleVerifyAndSync = async () => {
    setVerifying(true);
    if (isLiveHost) {
      try {
        const res = await executeHostAction(adminToken, 'bitwarden_cli_action', {
          subAction: 'unlock',
          serverUrl: bw.serverUrl,
          clientId: bw.clientId || '',
          clientSecret: clientSecretDraft,
          masterPassword: masterPasswordDraft,
        });
        await onRefreshLiveHost?.();
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Bitte als Administrator anmelden, um Bitwarden CLI auf dem Host auszuführen.');
        } else {
          onNotify(`Bitwarden CLI: ${err instanceof Error ? err.message : 'Fehler bei bw sync/unlock.'}`);
        }
      } finally {
        setClientSecretDraft('');
        setMasterPasswordDraft('');
        setVerifying(false);
      }
      return;
    }

    window.setTimeout(() => {
      const now = new Date();
      const ts = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(
        2,
        '0'
      )}.${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      onUpdateBitwardenCli({
        ...bw,
        enabled: true,
        authMode: 'API-Key (BW_CLIENTID/SECRET)',
        clientSecretConfigured: true,
        sessionStatus: 'Entsperrt (BW_SESSION aktiv)',
        lastSync: `${ts} (${bw.providerFlavor ?? 'Vaultwarden'} API-Key OK)`,
      });
      setClientSecretDraft('');
      setVerifying(false);
      onNotify(
        `Bitwarden CLI via API-Key erfolgreich mit ${bw.serverUrl} synchronisiert (${bw.providerFlavor ?? 'Vaultwarden'}).`
      );
    }, 350);
  };

  const handleToggleUnlock = async (dsId: string) => {
    const target = datasets.find((d) => d.id === dsId);
    if (!target) return;
    const nextUnlocked = target.keyStatus === 'unavailable';

    if (isLiveHost) {
      try {
        const useBw = nextUnlocked && target.keySource === 'bitwarden-cli' && Boolean(target.bitwardenItemId);
        if (nextUnlocked && !useBw && datasetPassphraseDraft.length < 4) {
          onNotify('Bitte oben eine ZFS-Passphrase (mind. 4 Zeichen) für zfs load-key eingeben.');
          return;
        }
        const res = await executeHostAction(adminToken, 'zfs_encryption_action', {
          subAction: nextUnlocked ? 'load_key' : 'unload_key',
          dataset: target.dataset,
          useBitwarden: useBw,
          bitwardenItemId: target.bitwardenItemId,
          passphrase: useBw ? '' : datasetPassphraseDraft,
        });
        setDatasetPassphraseDraft('');
        await onRefreshLiveHost?.();
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Bitte als Administrator anmelden, um ZFS-Schlüssel zu laden/entladen.');
        } else {
          onNotify(`ZFS Verschlüsselung: ${err instanceof Error ? err.message : 'Fehler auf dem Host.'}`);
        }
      }
      return;
    }

    if (
      target.keyStatus === 'unavailable' &&
      target.keySource === 'bitwarden-cli' &&
      bw.sessionStatus !== 'Entsperrt (BW_SESSION aktiv)'
    ) {
      onNotify('Bitte zuerst den Bitwarden/Vaultwarden Keystore per API-Key entsperren.');
      return;
    }
    onUpdateEncryptedDatasets(
      datasets.map((d) =>
        d.id === dsId
          ? {
              ...d,
              keyStatus: nextUnlocked ? 'available' : 'unavailable',
              mounted: nextUnlocked,
            }
          : d
      )
    );
    onNotify(
      nextUnlocked
        ? `Dataset "${target.dataset}" über Bitwarden CLI entsperrt (zfs load-key) und gemountet.`
        : `Dataset "${target.dataset}" ausgehängt und Schlüssel entladen (zfs unload-key).`
    );
  };

  const handleUnlockAll = async () => {
    if (isLiveHost) {
      const locked = datasets.filter((d) => d.keyStatus === 'unavailable');
      if (locked.length === 0) {
        onNotify('Alle erkannten ZFS-Datasets sind bereits entsperrt.');
        return;
      }
      for (const ds of locked) {
        await handleToggleUnlock(ds.id);
      }
      return;
    }
    if (bw.sessionStatus !== 'Entsperrt (BW_SESSION aktiv)') {
      void handleVerifyAndSync();
    }
    onUpdateEncryptedDatasets(
      datasets.map((d) => ({ ...d, keyStatus: 'available', mounted: true }))
    );
    onNotify('Alle verschlüsselten ZFS-Datasets über Bitwarden/Vaultwarden entsperrt.');
  };

  const handleRotateKey = (dsId: string) => {
    if (isLiveHost) {
      onNotify('Für die produktive Schlüsselrotation bitte direkt auf der Konsole „zfs change-key“ mit neuer Passphrase ausführen.');
      return;
    }
    const now = new Date();
    const dateStr = `${String(now.getDate()).padStart(2, '0')}.${String(
      now.getMonth() + 1
    ).padStart(2, '0')}.${now.getFullYear()}`;
    const target = datasets.find((d) => d.id === dsId);
    onUpdateEncryptedDatasets(
      datasets.map((d) => (d.id === dsId ? { ...d, lastKeyRotation: dateStr } : d))
    );
    if (target) {
      onNotify(
        `Neuer 256-Bit ZFS-Schlüssel für "${target.dataset}" erzeugt (zfs change-key) und in Vaultwarden aktualisiert.`
      );
    }
  };

  const handleCreateEncryptedDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSub = newDatasetSub
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '-');
    if (!cleanSub) return;
    const fullPath = `${newPool}/${cleanSub}`;

    if (isLiveHost) {
      if (datasetPassphraseDraft.length < 8) {
        onNotify('Bitte eine ZFS-Passphrase (mindestens 8 Zeichen) im Keystore-Feld oben eingeben.');
        return;
      }
      try {
        const res = await executeHostAction(adminToken, 'zfs_encryption_action', {
          subAction: 'create_dataset',
          dataset: fullPath,
          cipher: newCipher,
          passphrase: datasetPassphraseDraft,
        });
        setDatasetPassphraseDraft('');
        setShowAddDataset(false);
        setNewDatasetSub('');
        await onRefreshLiveHost?.();
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Bitte als Administrator anmelden, um ein verschlüsseltes ZFS-Dataset anzulegen.');
        } else {
          onNotify(`ZFS Dataset: ${err instanceof Error ? err.message : 'Fehler beim Erstellen.'}`);
        }
      }
      return;
    }

    const now = new Date();
    const dateStr = `${String(now.getDate()).padStart(2, '0')}.${String(
      now.getMonth() + 1
    ).padStart(2, '0')}.${now.getFullYear()}`;
    const created: ZfsEncryptedDataset = {
      id: `zenc-${Date.now()}`,
      dataset: fullPath,
      poolName: newPool,
      mountpoint: `/srv/${fullPath}`,
      cipher: newCipher,
      keyFormat: newKeyFormat,
      keySource: 'bitwarden-cli',
      bitwardenItemId: `bw-zfs-${Math.random().toString(16).slice(2, 10)}`,
      bitwardenItemName: newBwItemName.trim() || `ArctisOS ZFS Key · ${fullPath}`,
      bitwardenField: newBwField,
      keyStatus: 'available',
      mounted: true,
      autoUnlockBoot: newAutoUnlock,
      lastKeyRotation: dateStr,
      usedGb: 0,
    };
    onUpdateEncryptedDatasets([created, ...datasets]);
    setShowAddDataset(false);
    setNewDatasetSub('');
    onNotify(
      `Verschlüsseltes ZFS-Dataset "${fullPath}" (${newCipher.toUpperCase()}) erstellt & Schlüssel in ${bw.providerFlavor ?? 'Vaultwarden'} abgelegt.`
    );
  };

  const handleCopyScripts = () => {
    navigator.clipboard?.writeText(bundleScript);
    setCopied(true);
    onNotify('Bitwarden/Vaultwarden ZFS-Keystore Skripte & Systemd-Unit kopiert.');
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="ZFS Native Encryption & Bitwarden/Vaultwarden Keystore Studio"
        subtitle="AES-256-GCM Dataset-Verschlüsselung, Boot-Auto-Unlock via /dev/shm & systemd-Hardening"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Keystore-Status',
            value: bw.sessionStatus,
            sublabel: bw.providerFlavor ?? 'Vaultwarden',
            tone: 'ok',
          },
          {
            label: 'Entsperrte Datasets',
            value: `${unlockedCount}/${datasets.length}`,
            sublabel: `${totalEncryptedGb} GB verschlüsselt`,
            tone: unlockedCount === datasets.length ? 'ok' : 'warn',
          },
          {
            label: 'Auto-Unlock Boot',
            value: String(autoUnlockCount),
            sublabel: 'systemd-Unit',
          },
          {
            label: 'Standard-Cipher',
            value: newCipher.toUpperCase(),
            sublabel: `Format: ${newKeyFormat}`,
          },
        ]}
        templates={[
          {
            id: 'tpl-bw-vaultwarden',
            title: 'Self-Hosted Vaultwarden (LAN)',
            description: 'Konfiguriert lokalen Vaultwarden-Server per Personal API-Key.',
            actionLabel: 'Vaultwarden wählen',
            onApply: () => {
              handleSelectFlavor('Vaultwarden (Self-Hosted)');
              setSetupStep(1);
              onNotify('Vaultwarden Self-Hosted Keystore-Profil geladen.');
            },
          },
          {
            id: 'tpl-bw-cloud-eu',
            title: 'Bitwarden Cloud (EU-Rechenzentrum)',
            description: 'Setzt vault.bitwarden.eu mit strikter API-Key-Authentifizierung.',
            actionLabel: 'EU-Cloud laden',
            onApply: () => {
              handleSelectFlavor('Bitwarden Cloud (EU)');
              setSetupStep(1);
              onNotify('Bitwarden Cloud (EU) Profil geladen.');
            },
          },
          {
            id: 'tpl-bw-scripts',
            title: 'Keystore-Skripte & Systemd-Unit anzeigen',
            description: 'Öffnet das vollständige /dev/shm-Unlock-Bundle zur Prüfung.',
            actionLabel: 'Skripte öffnen',
            onApply: () => {
              setShowScripts(true);
              onNotify('ZFS-Bitwarden systemd-Unlock-Bundle eingeblendet.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-zfs-keystatus',
            title: 'ZFS-Verschlüsselungs- & Key-Status prüfen',
            description: 'Listet Cipher, Key-Location und Entsperr-Zustand aller Datasets.',
            command: 'zfs get -r encryption,keyformat,keylocation,keystatus',
          },
          {
            id: 'cli-bw-env-perms',
            title: 'Dateirechte von /etc/arctisos/bw-keystore.env auditieren',
            description: 'Verifiziert chmod 600 root:root für alle gespeicherten API-Secrets.',
            command: 'stat -c "%a %U:%G %n" /etc/arctisos/bw-keystore.env /etc/arctisos/bw-master.cred 2>/dev/null || true',
          },
          {
            id: 'cli-bw-unit',
            title: 'Auto-Unlock Systemd-Unit & Boot-Reihenfolge prüfen',
            description: 'Stellt sicher, dass Unlock vor smb.service und nfs-server.service läuft.',
            command: 'systemctl status arctis-zfs-bw-unlock.service --no-pager 2>/dev/null || true',
          },
        ]}
        reportFilename="arctisos-zfs-bitwarden-keystore.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — ZFS Native Encryption & Bitwarden Keystore Audit',
            `Provider: ${bw.providerFlavor ?? 'Vaultwarden'} (${bw.serverUrl}) | Status: ${bw.sessionStatus}`,
            `Datasets: ${unlockedCount}/${datasets.length} entsperrt | Auto-Unlock: ${autoUnlockCount} | Volumen: ${totalEncryptedGb} GB`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Keystore-Status (Bitwarden CLI)</span>
            <KeyRound className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400 truncate">
            {bw.sessionStatus}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
            {bw.providerFlavor ?? 'Vaultwarden (Self-Hosted)'} · API-Key
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Entsperrte ZFS-Datasets</span>
            <Unlock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {unlockedCount} / {datasets.length}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
            AES-256-GCM · Native OpenZFS
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Boot Auto-Unlock</span>
            <ShieldCheck className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {autoUnlockCount} Datasets
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
            /dev/shm tmpfs + shred -u
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Geschütztes Volumen</span>
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {(totalEncryptedGb / 1024).toFixed(2)} TB
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
            Sync: {bw.lastSync}
          </p>
        </div>
      </div>

      {/* Guided Bitwarden CLI / Vaultwarden API-Key GUI Setup */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
          <div>
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Bitwarden CLI &amp; Vaultwarden Keystore — GUI-Einrichtung (API-Key)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Verbindet <span className="font-mono">bitwarden-cli (bw)</span> per Personal API-Key (<span className="font-mono">BW_CLIENTID / BW_CLIENTSECRET</span>) mit Ihrer selbst gehosteten Vaultwarden-Instanz oder Bitwarden Cloud für automatisches ZFS-Dataset-Entsperren ohne Klartext-Schlüssel auf der Festplatte.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {connectionMode !== 'live-host' && (
              <button
                type="button"
                onClick={() => setShowScripts((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
              >
                <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                {showScripts ? 'Skripte ausblenden' : 'systemd & bw Skript'}
              </button>
            )}
            <button
              type="button"
              onClick={handleVerifyAndSync}
              disabled={verifying}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
              API-Key testen &amp; bw sync
            </button>
          </div>
        </div>

        {/* Step Navigation Bar */}
        <div className="flex flex-wrap items-center gap-2 text-xs border-b border-slate-100 dark:border-white/[0.08] pb-3">
          {[
            { id: 1 as const, label: '1. Server & Vaultwarden' },
            { id: 2 as const, label: '2. Personal API-Key (BW_CLIENTID/SECRET)' },
            { id: 3 as const, label: '3. Boot Auto-Unlock & Sicherheit' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSetupStep(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
                setupStep === tab.id
                  ? 'bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {setupStep === 1 && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  'Vaultwarden (Self-Hosted)',
                  'Bitwarden Cloud (EU)',
                  'Bitwarden Cloud (US)',
                ] as const
              ).map((flavor) => {
                const active = (bw.providerFlavor ?? 'Vaultwarden (Self-Hosted)') === flavor;
                return (
                  <button
                    key={flavor}
                    type="button"
                    onClick={() => handleSelectFlavor(flavor)}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08]'
                        : 'border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center justify-between">
                      <span>{flavor}</span>
                      {active && <CheckCircle2 className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {flavor === 'Vaultwarden (Self-Hosted)'
                        ? 'Eigene URL + optional interne CA'
                        : flavor === 'Bitwarden Cloud (EU)'
                        ? 'https://vault.bitwarden.eu'
                        : 'https://vault.bitwarden.com'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Server-URL (<span className="font-mono">bw config server</span>)
                </label>
                <input
                  type="url"
                  value={bw.serverUrl}
                  onChange={(e) => onUpdateBitwardenCli({ ...bw, serverUrl: e.target.value })}
                  placeholder="https://vault.corp.local"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Interne CA-Zertifikatsdatei (optional für Self-Hosted Vaultwarden ·{' '}
                  <span className="font-mono">NODE_EXTRA_CA_CERTS</span>)
                </label>
                <input
                  type="text"
                  value={bw.customCaCertPath ?? ''}
                  onChange={(e) =>
                    onUpdateBitwardenCli({ ...bw, customCaCertPath: e.target.value })
                  }
                  placeholder="/etc/ca-certificates/trust-source/anchors/vaultwarden-ca.crt"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>
        )}

        {setupStep === 2 && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#121212] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 leading-relaxed">
              In Vaultwarden / Bitwarden unter{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                Kontoeinstellungen → Sicherheit → Schlüssel → API-Schlüssel anzeigen
              </span>{' '}
              erzeugen Sie <span className="font-mono">client_id</span> und{' '}
              <span className="font-mono">client_secret</span>. Die Anmeldung erfolgt headless über{' '}
              <span className="font-mono">bw login --apikey</span> ohne 2FA-Interaktion beim Booten.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Service-Konto E-Mail
                </label>
                <input
                  type="email"
                  value={bw.email}
                  onChange={(e) => onUpdateBitwardenCli({ ...bw, email: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  <span className="font-mono">BW_CLIENTID</span>
                </label>
                <input
                  type="text"
                  value={bw.clientId ?? ''}
                  onChange={(e) => onUpdateBitwardenCli({ ...bw, clientId: e.target.value })}
                  placeholder="user.xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  <span className="font-mono">BW_CLIENTSECRET</span> (nur lokal in{' '}
                  <span className="font-mono">chmod 600</span>)
                </label>
                <input
                  type="password"
                  value={clientSecretDraft}
                  onChange={(e) => setClientSecretDraft(e.target.value)}
                  placeholder={
                    bw.clientSecretConfigured
                      ? '•••••••••••••••••••• (hinterlegt)'
                      : 'API Client Secret eingeben'
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>
            {isLiveHost && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Bitwarden Master-Passwort (nur flüchtig im RAM für <span className="font-mono">bw unlock</span>)
                  </label>
                  <input
                    type="password"
                    value={masterPasswordDraft}
                    onChange={(e) => setMasterPasswordDraft(e.target.value)}
                    placeholder="Wird nie gespeichert"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Direkte ZFS-Passphrase (optional für <span className="font-mono">zfs load-key / create</span>)
                  </label>
                  <input
                    type="password"
                    value={datasetPassphraseDraft}
                    onChange={(e) => setDatasetPassphraseDraft(e.target.value)}
                    placeholder="Nur im RAM · für direktes Entsperren/Anlegen"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {setupStep === 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                Vault-Ordner für ZFS-Schlüssel
              </label>
              <input
                type="text"
                value={bw.vaultFolder ?? 'ArctisOS-NAS-Keys'}
                onChange={(e) => onUpdateBitwardenCli({ ...bw, vaultFolder: e.target.value })}
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">
                Session Auto-Lock (Minuten)
              </label>
              <input
                type="number"
                min={1}
                max={240}
                value={bw.autoLockMinutes}
                onChange={(e) =>
                  onUpdateBitwardenCli({ ...bw, autoLockMinutes: Number(e.target.value) || 15 })
                }
                className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-col justify-center gap-2 pt-3">
              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bw.autoUnlockZfsOnBoot ?? true}
                  onChange={(e) =>
                    onUpdateBitwardenCli({ ...bw, autoUnlockZfsOnBoot: e.target.checked })
                  }
                  className="accent-[#0067C0]"
                />
                ZFS Boot Auto-Unlock aktivieren (systemd)
              </label>
              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bw.pqcTlsEnforced}
                  onChange={(e) =>
                    onUpdateBitwardenCli({ ...bw, pqcTlsEnforced: e.target.checked })
                  }
                  className="accent-[#0067C0]"
                />
                TLS 1.3 + Zertifikatsprüfung erzwingen
              </label>
            </div>
          </div>
        )}

        {connectionMode !== 'live-host' && showScripts && (
          <div className="border border-slate-200 dark:border-white/[0.1] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                Bitwarden CLI / Vaultwarden API-Key ZFS Unlock Bundle (env + bash + systemd)
              </span>
              <button
                type="button"
                onClick={handleCopyScripts}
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
            <pre className="p-4 text-[11px] font-mono leading-relaxed bg-[#090B0E] text-slate-200 overflow-x-auto max-h-96">
              {bundleScript}
            </pre>
          </div>
        )}
      </section>

      {/* Encrypted ZFS Datasets Manager */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Native OpenZFS-Verschlüsselung (Datasets &amp; Schlüsselzuordnung)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hardware-beschleunigte AES-256-GCM-Verschlüsselung mit Schlüsselabruf über Bitwarden CLI / Vaultwarden im RAM (<span className="font-mono">/dev/shm</span>).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUnlockAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <Unlock className="w-3.5 h-3.5 text-emerald-500" />
              Alle entsperren
            </button>
            <button
              type="button"
              onClick={() => setShowAddDataset((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Verschlüsseltes Dataset
            </button>
          </div>
        </div>

        {showAddDataset && (
          <form
            onSubmit={handleCreateEncryptedDataset}
            className="p-5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.09] grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs items-end"
          >
            <div>
              <label className="block text-slate-500 mb-1">ZFS Pool</label>
              <select
                value={newPool}
                onChange={(e) => setNewPool(e.target.value)}
                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              >
                {state.pools.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} ({p.fsType})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Dataset-Name</label>
              <input
                type="text"
                required
                value={newDatasetSub}
                onChange={(e) => {
                  setNewDatasetSub(e.target.value);
                  setNewBwItemName(`ArctisOS ZFS Key · ${newPool}/${e.target.value}`);
                }}
                className="w-full px-2.5 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Cipher / Format</label>
              <div className="flex gap-1.5">
                <select
                  value={newCipher}
                  onChange={(e) =>
                    setNewCipher(e.target.value as ZfsEncryptedDataset['cipher'])
                  }
                  className="w-full px-2 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="aes-256-gcm">AES-256-GCM</option>
                  <option value="aes-256-ccm">AES-256-CCM</option>
                </select>
                <select
                  value={newKeyFormat}
                  onChange={(e) =>
                    setNewKeyFormat(e.target.value as ZfsEncryptedDataset['keyFormat'])
                  }
                  className="w-20 px-1.5 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="hex">hex</option>
                  <option value="raw">raw</option>
                  <option value="passphrase">pass</option>
                </select>
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-slate-500 mb-1">Bitwarden / Vaultwarden Eintrag</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newBwItemName}
                  onChange={(e) => setNewBwItemName(e.target.value)}
                  className="flex-1 px-2.5 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
                <select
                  value={newBwField}
                  onChange={(e) =>
                    setNewBwField(e.target.value as ZfsEncryptedDataset['bitwardenField'])
                  }
                  className="w-28 px-2 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="custom_zfs_key">zfs_key</option>
                  <option value="password">password</option>
                  <option value="notes">notes</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAutoUnlock}
                  onChange={(e) => setNewAutoUnlock(e.target.checked)}
                  className="accent-[#0067C0]"
                />
                Auto
              </label>
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold whitespace-nowrap"
              >
                Anlegen
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <th className="py-3 px-6 font-medium">Dataset &amp; Mountpoint</th>
                <th className="py-3 px-4 font-medium">Verschlüsselung</th>
                <th className="py-3 px-4 font-medium">Bitwarden / Vaultwarden Eintrag</th>
                <th className="py-3 px-4 font-medium">Key-Status</th>
                <th className="py-3 px-4 font-medium">Boot Auto-Unlock</th>
                <th className="py-3 px-4 font-medium">Rotation</th>
                <th className="py-3 px-6 font-medium text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {datasets.map((ds) => {
                const isUnlocked = ds.keyStatus === 'available';
                return (
                  <tr
                    key={ds.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                  >
                    <td className="py-3 px-6">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {ds.dataset}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {ds.mountpoint} · {ds.usedGb} GB belegt
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-200">
                      {ds.cipher.toUpperCase()} · {ds.keyFormat}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800 dark:text-slate-200 font-medium">
                        {ds.bitwardenItemName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Feld: {ds.bitwardenField} · ID: {ds.bitwardenItemId.slice(0, 18)}…
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <span
                        className={
                          isUnlocked
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                        }
                      >
                        {isUnlocked ? 'Entsperrt · Gemountet' : 'Gesperrt (Unloaded)'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEncryptedDatasets(
                            datasets.map((d) =>
                              d.id === ds.id ? { ...d, autoUnlockBoot: !d.autoUnlockBoot } : d
                            )
                          )
                        }
                        className={`font-mono text-xs ${
                          ds.autoUnlockBoot
                            ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {ds.autoUnlockBoot ? 'Aktiv (systemd)' : 'Manuell'}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {ds.lastKeyRotation}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleUnlock(ds.id)}
                        className={`font-medium mr-3 hover:underline ${
                          isUnlocked
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isUnlocked ? 'Sperren' : 'Entsperren'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRotateKey(ds.id)}
                        className="text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                      >
                        Key rotieren
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
