import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  Download,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Unlock,
  Wand2,
} from 'lucide-react';
import {
  fetchLiveZfsCryptStatus,
  runLiveZfsCryptAction,
  ZfsCryptDatasetItem,
  ZfsCryptStatusResponse,
} from '../../utils/liveHostClient';

interface ZfsEncryptionTpm2PanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_ZFS_CRYPT: ZfsCryptStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  zfsAvailable: true,
  tpm2DevicePresent: true,
  cryptEnrollAvailable: true,
  clevisAvailable: true,
  datasets: [
    {
      name: 'tank/vault-finanzen',
      encrypted: true,
      encryption: 'aes-256-gcm',
      keystatus: 'available',
      keylocation: 'prompt',
      keyformat: 'passphrase',
      mounted: true,
      mountpoint: '/tank/vault-finanzen',
      used: '42.8G',
      tpm2Bound: true,
      tpm2Pcrs: '0+7',
    },
    {
      name: 'tank/offsite-backup',
      encrypted: true,
      encryption: 'aes-256-gcm',
      keystatus: 'unavailable',
      keylocation: 'prompt',
      keyformat: 'passphrase',
      mounted: false,
      mountpoint: '/tank/offsite-backup',
      used: '618G',
      tpm2Bound: false,
      tpm2Pcrs: null,
    },
    {
      name: 'tank/media',
      encrypted: false,
      encryption: 'off',
      keystatus: '-',
      keylocation: 'none',
      keyformat: 'none',
      mounted: true,
      mountpoint: '/tank/media',
      used: '1.92T',
      tpm2Bound: false,
      tpm2Pcrs: null,
    },
  ],
};

const VAULT_PRESETS = [
  {
    id: 'finanzen',
    title: 'Finanzen & Dokumente (AES-256-GCM + TPM2)',
    detail: 'Steuerunterlagen, Verträge & Scans mit Hardware-AES-NI und optionalem TPM2 PCR 0+7 Auto-Unlock.',
    dataset: 'tank/vault-finanzen',
    cipher: 'aes-256-gcm' as const,
  },
  {
    id: 'offsite',
    title: 'Offsite-Backup-Tresor (Manuell gesperrt)',
    detail: 'Hochsicherer Zero-Knowledge-Tresor für verschlüsselte Raw-Sends (zfs send -w) ohne Auto-Unlock.',
    dataset: 'tank/vault-offsite',
    cipher: 'aes-256-gcm' as const,
  },
  {
    id: 'familie',
    title: 'Familien-Foto-Tresor (AES-256-GCM)',
    detail: 'Verschlüsseltes Dataset für private Fotos, Videos und Passwort-Tresore.',
    dataset: 'tank/vault-familie',
    cipher: 'aes-256-gcm' as const,
  },
];

const ZFS_CRYPT_EXPERT_CHECKLIST = [
  {
    id: 'aes-256-gcm',
    title: 'AES-256-GCM mit CPU AES-NI Beschleunigung nutzen',
    detail: 'Bietet authentifizierte Verschlüsselung bei nahezu voller NVMe-/SATA-Geschwindigkeit.',
  },
  {
    id: 'offline-sheet',
    title: 'Offline-Notfall-Recovery-Blatt ausdrucken & getrennt vom NAS lagern',
    detail: 'Notiert Dataset-Namen, Cipher, TPM2-PCR-Profil und zfs load-key Wiederherstellungsbefehle (ohne Klartext-Passwort im Browser).',
  },
  {
    id: 'tpm2-pcr-bios',
    title: 'Nach BIOS-/UEFI-Updates TPM2-Bindung (PCR 0+7) erneuern',
    detail: 'Firmware-Updates verändern PCR 0; danach einmalig mit Passphrase entsperren und TPM2 neu binden.',
  },
  {
    id: 'raw-send',
    title: 'Für Offsite-Replikation zfs send -w (Raw-Send) aktivieren',
    detail: 'Überträgt Blöcke verschlüsselt zum Ziel-NAS, sodass der Remote-Host den Schlüssel niemals kennen muss.',
  },
  {
    id: 'keystatus-check',
    title: 'Schlüsselstatus nach jedem Neustart via zfs get keystatus verifizieren',
    detail: 'Stellt sicher, dass gesperrte Tresore nicht versehentlich leer übermountet werden.',
  },
];

const ZFS_CRYPT_CLI_SNIPPETS = [
  {
    label: 'Verschlüsselungs- & Schlüsselstatus aller Datasets prüfen',
    cmd: 'zfs get -o name,property,value encryption,keystatus,keylocation,mounted',
  },
  {
    label: 'Gesperrten Tresor manuell entsperren und einhängen',
    cmd: 'sudo zfs load-key tank/vault-finanzen && sudo zfs mount tank/vault-finanzen',
  },
  {
    label: 'Zero-Knowledge Raw-Send an Remote-NAS ohne Entschlüsselung',
    cmd: 'sudo zfs send -w tank/vault-finanzen@daily-01 | ssh backup@offsite-nas "sudo zfs recv -F backup/vault-finanzen"',
  },
  {
    label: 'Verfügbare TPM2-Geräte & PCR-Status auf dem Arch-Host prüfen',
    cmd: 'systemd-cryptenroll --tpm2-device=list && ls -l /dev/tpmrm0',
  },
];

export const ZfsEncryptionTpm2Panel: React.FC<ZfsEncryptionTpm2PanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useLiveDataState<ZfsCryptStatusResponse>(liveConnected, PREVIEW_ZFS_CRYPT);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'aes-256-gcm': true,
    'raw-send': true,
  });

  // Create encrypted dataset form
  const [newDataset, setNewDataset] = useState('');
  const [newCipher, setNewCipher] = useState<'aes-256-gcm' | 'aes-256-ccm' | 'aes-128-gcm'>('aes-256-gcm');
  const [newPassphrase, setNewPassphrase] = useState('');

  // Inline unlock / rotate key form
  const [activePrompt, setActivePrompt] = useState<{
    dataset: string;
    mode: 'unlock' | 'change_key' | 'bind_tpm2';
  } | null>(null);
  const [promptSecret, setPromptSecret] = useState('');
  const [selectedPcrs, setSelectedPcrs] = useState<'0+7' | '0+2+7' | '7'>('0+7');

  const loadStatus = useCallback(async () => {
    if (!liveConnected) return;
    setLoading(true);
    try {
      const resp = await fetchLiveZfsCryptStatus(liveAuthToken);
      setStatus(resp);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'ZFS-Verschlüsselungsstatus konnte nicht geladen werden.',
      });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const executeAction = async (payload: Record<string, unknown>, key: string) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const act = String(payload.action);
        const ds = String(payload.dataset);
        setStatus((prev) => {
          if (act === 'create_encrypted') {
            const added: ZfsCryptDatasetItem = {
              name: ds,
              encrypted: true,
              encryption: String(payload.cipher || 'aes-256-gcm'),
              keystatus: 'available',
              keylocation: 'prompt',
              keyformat: 'passphrase',
              mounted: true,
              mountpoint: `/${ds}`,
              used: '192K',
              tpm2Bound: false,
              tpm2Pcrs: null,
            };
            return { ...prev, datasets: [added, ...prev.datasets] };
          }
          return {
            ...prev,
            datasets: prev.datasets.map((d) => {
              if (d.name !== ds) return d;
              if (act === 'unlock') return { ...d, keystatus: 'available', mounted: true };
              if (act === 'lock') return { ...d, keystatus: 'unavailable', mounted: false };
              if (act === 'bind_tpm2') return { ...d, tpm2Bound: true, tpm2Pcrs: String(payload.pcrs || '0+7') };
              if (act === 'unbind_tpm2') return { ...d, tpm2Bound: false, tpm2Pcrs: null };
              return d;
            }),
          };
        });
        const msg = `Vorschau: ZFS-Verschlüsselungsaktion „${act}“ auf ${ds} erfolgreich ausgeführt.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'ZFS-Verschlüsselung', msg);
        setActivePrompt(null);
        setPromptSecret('');
        return;
      }

      const resp = await runLiveZfsCryptAction(liveAuthToken, payload);
      setStatus(resp.status);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'ZFS-Verschlüsselung', resp.message);
      setActivePrompt(null);
      setPromptSecret('');
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'ZFS-Aktion fehlgeschlagen.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateEncrypted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDataset.trim() || newPassphrase.length < 8) {
      setFeedback({ tone: 'err', text: 'Dataset-Name und mindestens 8 Zeichen Passphrase erforderlich.' });
      return;
    }
    await executeAction(
      {
        action: 'create_encrypted',
        dataset: newDataset.trim(),
        cipher: newCipher,
        passphrase: newPassphrase,
      },
      'create'
    );
    setNewDataset('');
    setNewPassphrase('');
  };

  const downloadRecoverySheet = () => {
    if (!status) return;
    const encrypted = status.datasets.filter((d) => d.encrypted);
    const lines = [
      'ArctisOS NAS — Offline Notfall-Key- & ZFS-Recovery-Blatt',
      `Erstellt am: ${new Date().toLocaleString('de-DE')}`,
      'HINWEIS: Aus Sicherheitsgründen enthält dieses Blatt KEINE Klartext-Passphrasen.',
      'Notieren Sie Ihre Passphrase handschriftlich oder im Passwort-Tresor (z. B. Vaultwarden / KeePassXC).',
      '========================================================================',
      `TPM2-Hardware erkannt: ${status.tpm2DevicePresent ? 'JA (/dev/tpmrm0)' : 'NEIN'}`,
      `Verschlüsselte ZFS-Datasets: ${encrypted.length}`,
      '------------------------------------------------------------------------',
      ...encrypted.flatMap((ds) => [
        `Dataset:      ${ds.name}`,
        `Cipher:       ${ds.encryption} · Key-Format: ${ds.keyformat} · Keylocation: ${ds.keylocation}`,
        `TPM2-Bindung: ${ds.tpm2Bound ? `Aktiv (PCR ${ds.tpm2Pcrs || '0+7'})` : 'Manuelle Entsperrung'}`,
        `Notfall-CLI:  sudo zfs load-key ${ds.name} && sudo zfs mount ${ds.name}`,
        `Passphrase (handschriftlich): ________________________________________`,
        '------------------------------------------------------------------------',
      ]),
      'NOTFALL-WIEDERHERSTELLUNG BEI MAINBOARD-/TPM2-WECHSEL:',
      '1. Arch-Live-ISO booten und Pool importieren:  sudo zpool import -f tank',
      '2. Alle verschlüsselten Datasets entsperren:   sudo zfs load-key -r tank',
      '3. Datasets einhängen:                         sudo zfs mount -a',
      '4. Optional nach BIOS-Update TPM2 neu binden im ArctisOS WebUI.',
    ];
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-zfs-recovery-blatt-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    const msg = 'Offline Notfall-Key- & ZFS-Recovery-Blatt (.txt) heruntergeladen (ohne Klartext-Passwörter).';
    setFeedback({ tone: 'ok', text: msg });
    onAddLog?.('info', 'ZFS-Verschlüsselung', msg);
  };

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setFeedback({ tone: 'ok', text: 'ZFS-/TPM2-Befehl in die Zwischenablage kopiert.' });
    } catch {
      setFeedback({ tone: 'err', text: 'Kopieren fehlgeschlagen.' });
    }
  };

  if (!status) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const encryptedCount = status.datasets.filter((d) => d.encrypted).length;
  const lockedCount = status.datasets.filter((d) => d.encrypted && d.keystatus !== 'available').length;
  const tpmBoundCount = status.datasets.filter((d) => d.tpm2Bound).length;
  const completedChecks = ZFS_CRYPT_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ZFS-Dataset-Verschlüsselung &amp; TPM2-Auto-Unlock Studio
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Native OpenZFS AES-256-GCM Verschlüsselung · Sichere Passphrase-Übergabe über stdin, TPM2-PCR-Bindung &amp; Offline-Recovery-Blatt
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#141414] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={downloadRecoverySheet}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Notfall-Recovery-Blatt (.txt)
          </button>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Flat Hardware & Vault KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-zinc-800 bg-white dark:bg-[#0A0A0A]">
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">Verschlüsselte Datasets</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
            {encryptedCount} / {status.datasets.length}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">Gesperrte Tresore</div>
          <div
            className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
              lockedCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {lockedCount}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">TPM2-Hardware</div>
          <div className="text-xs font-mono font-semibold text-slate-900 dark:text-zinc-100 mt-1.5">
            {status.tpm2DevicePresent ? '/dev/tpmrm0 erkannt' : 'Kein TPM2-Chip'}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">TPM2 Auto-Unlock</div>
          <div className="text-xs font-mono text-slate-700 dark:text-zinc-300 mt-1.5">
            {tpmBoundCount} gebunden · {status.cryptEnrollAvailable || status.clevisAvailable ? 'Tools bereit' : 'Manuell'}
          </div>
        </div>
      </div>

      {viewMode === 'expert' ? (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-zinc-800">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 inline-flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: OpenZFS Native Crypto &amp; TPM2 PCR-Bindung
            </h4>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {completedChecks}/{ZFS_CRYPT_EXPERT_CHECKLIST.length} geprüft
            </span>
          </div>

          <div className="space-y-2">
            {ZFS_CRYPT_EXPERT_CHECKLIST.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-[#111111] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[item.id])}
                  onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">{item.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{item.detail}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              OpenZFS &amp; TPM2 CLI-Befehle
            </div>
            {ZFS_CRYPT_CLI_SNIPPETS.map((snippet) => (
              <div
                key={snippet.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-zinc-200">{snippet.label}</span>
                  <button
                    type="button"
                    onClick={() => void copyCommand(snippet.cmd)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-900"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-800 dark:text-zinc-200 overflow-x-auto whitespace-pre-wrap break-all">
                  {snippet.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* 1-Click Vault Presets */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {VAULT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setNewDataset(preset.dataset);
                  setNewCipher(preset.cipher);
                  setFeedback({ tone: 'ok', text: `Vorlage „${preset.title}“ geladen — jetzt sichere Passphrase vergeben.` });
                }}
                className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] space-y-1"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">{preset.title}</div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400">{preset.detail}</div>
              </button>
            ))}
          </div>

          {/* Create New Encrypted Dataset */}
          <form
            onSubmit={handleCreateEncrypted}
            className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-sky-500" />
              Neues natives ZFS-Tresor-Dataset anlegen
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                type="text"
                required
                value={newDataset}
                onChange={(e) => setNewDataset(e.target.value)}
                placeholder="Dataset-Pfad (z. B. tank/tresor-privat)"
                className="md:col-span-4 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              />
              <select
                value={newCipher}
                onChange={(e) => setNewCipher(e.target.value as 'aes-256-gcm' | 'aes-256-ccm' | 'aes-128-gcm')}
                className="md:col-span-2 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              >
                <option value="aes-256-gcm">AES-256-GCM</option>
                <option value="aes-256-ccm">AES-256-CCM</option>
                <option value="aes-128-gcm">AES-128-GCM</option>
              </select>
              <input
                type="password"
                required
                minLength={8}
                value={newPassphrase}
                onChange={(e) => setNewPassphrase(e.target.value)}
                placeholder="Passphrase (min. 8 Zeichen)"
                className="md:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={busyKey === 'create'}
                className="md:col-span-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-50"
              >
                {busyKey === 'create' ? 'Erstelle...' : 'Erstellen'}
              </button>
            </div>
          </form>

          {/* Dataset Vault Table */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <div className="divide-y divide-slate-200 dark:divide-zinc-800">
              {status.datasets.map((ds) => {
                const isUnlocked = ds.encrypted && ds.keystatus === 'available';
                const isPromptOpen = activePrompt?.dataset === ds.name;
                return (
                  <div key={ds.name} className="p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                          {ds.encrypted ? (
                            isUnlocked ? (
                              <Unlock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )
                          ) : (
                            <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          {ds.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 mt-0.5">
                          {ds.encrypted ? `${ds.encryption} · Schlüssel: ${isUnlocked ? 'Entsperrt' : 'Gesperrt'}` : 'Unverschlüsselt'}
                          {' · '}Belegt: {ds.used}
                          {ds.tpm2Bound ? ` · TPM2 Auto-Unlock (PCR ${ds.tpm2Pcrs})` : ''}
                        </div>
                      </div>

                      {ds.encrypted && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isUnlocked ? (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void executeAction({ action: 'lock', dataset: ds.name }, `lock-${ds.name}`)}
                              className="px-2.5 py-1 text-xs font-medium rounded border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1"
                            >
                              <Lock className="w-3 h-3" />
                              Sperren
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setActivePrompt({ dataset: ds.name, mode: 'unlock' });
                                setPromptSecret('');
                              }}
                              className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1"
                            >
                              <Unlock className="w-3 h-3" />
                              Entsperren
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActivePrompt({ dataset: ds.name, mode: 'change_key' });
                              setPromptSecret('');
                            }}
                            className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1"
                          >
                            <KeyRound className="w-3 h-3" />
                            Key rotieren
                          </button>
                          {ds.tpm2Bound ? (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void executeAction({ action: 'unbind_tpm2', dataset: ds.name }, `unbind-${ds.name}`)
                              }
                              className="px-2.5 py-1 text-xs font-medium rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1"
                            >
                              <Cpu className="w-3 h-3" />
                              TPM2 lösen
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setActivePrompt({ dataset: ds.name, mode: 'bind_tpm2' })}
                              className="px-2.5 py-1 text-xs font-medium rounded border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 inline-flex items-center gap-1"
                            >
                              <Cpu className="w-3 h-3" />
                              TPM2 binden
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Inline Prompt for Unlock / Key Rotation / TPM2 Binding */}
                    {isPromptOpen && activePrompt && (
                      <div className="pt-2.5 border-t border-slate-100 dark:border-zinc-900 flex flex-wrap items-center gap-2 text-xs">
                        {activePrompt.mode === 'bind_tpm2' ? (
                          <>
                            <span className="text-slate-600 dark:text-zinc-400">PCR-Profil wählen:</span>
                            <select
                              value={selectedPcrs}
                              onChange={(e) => setSelectedPcrs(e.target.value as '0+7' | '0+2+7' | '7')}
                              className="px-2 py-1 font-mono rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                            >
                              <option value="0+7">PCR 0+7 (Firmware + Secure Boot)</option>
                              <option value="0+2+7">PCR 0+2+7 (Streng inkl. Option-ROM)</option>
                              <option value="7">PCR 7 (Nur Secure Boot Zustand)</option>
                            </select>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void executeAction(
                                  { action: 'bind_tpm2', dataset: ds.name, pcrs: selectedPcrs },
                                  `tpm-${ds.name}`
                                )
                              }
                              className="px-3 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white font-semibold"
                            >
                              TPM2-Bindung speichern
                            </button>
                          </>
                        ) : (
                          <>
                            <input
                              type="password"
                              value={promptSecret}
                              onChange={(e) => setPromptSecret(e.target.value)}
                              placeholder={
                                activePrompt.mode === 'unlock'
                                  ? 'ZFS Passphrase eingeben...'
                                  : 'Neue Passphrase (min. 8 Zeichen)...'
                              }
                              className="w-64 px-2.5 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                            />
                            <button
                              type="button"
                              disabled={busyKey !== null || promptSecret.length < 1}
                              onClick={() =>
                                void executeAction(
                                  activePrompt.mode === 'unlock'
                                    ? { action: 'unlock', dataset: ds.name, passphrase: promptSecret }
                                    : { action: 'change_key', dataset: ds.name, newPassphrase: promptSecret },
                                  `${activePrompt.mode}-${ds.name}`
                                )
                              }
                              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                            >
                              {activePrompt.mode === 'unlock' ? 'Jetzt entsperren' : 'Schlüssel ändern'}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActivePrompt(null);
                            setPromptSecret('');
                          }}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300"
                        >
                          Abbruch
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
