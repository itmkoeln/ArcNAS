import React, { useState } from 'react';
import {
  KeyRound,
  Lock,
  Unlock,
  Plus,
  RefreshCw,
  FolderOpen,
  Terminal,
  Trash2,
  X,
  ShieldCheck,
  Copy,
  Check,
} from 'lucide-react';
import {
  BitwardenCliConfig,
  NasState,
  SmbShare,
  VeraCryptContainer,
} from '../../types/nas';
import { executeHostAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface VeraCryptBitwardenPanelProps {
  state: NasState;
  onUpdateBitwardenCli: (cfg: BitwardenCliConfig) => void;
  onUpdateVeraCryptContainers: (containers: VeraCryptContainer[]) => void;
  onAddSmbShare: (share: SmbShare) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRefreshLiveHost?: () => void | Promise<void>;
  initialViewMode?: DualViewMode;
}

export const VeraCryptBitwardenPanel: React.FC<VeraCryptBitwardenPanelProps> = ({
  state,
  onUpdateBitwardenCli,
  onUpdateVeraCryptContainers,
  onAddSmbShare,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRefreshLiveHost,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [showAddModal, setShowAddModal] = useState(false);
  const [previewContainer, setPreviewContainer] = useState<VeraCryptContainer | null>(null);
  const [copied, setCopied] = useState(false);
  const [liveMasterPassDraft, setLiveMasterPassDraft] = useState('');
  const [liveVcPassDraft, setLiveVcPassDraft] = useState('');
  const [liveBusy, setLiveBusy] = useState(false);

  // Add Container modal fields
  const [vcName, setVcName] = useState('');
  const [vcPath, setVcPath] = useState('/srv/tank/vaults/projekt-geheim.hc');
  const [vcMount, setVcMount] = useState('/mnt/veracrypt/projekt-geheim');
  const [vcCipher, setVcCipher] = useState<VeraCryptContainer['cipher']>('AES-Twofish-Serpent');
  const [vcFs, setVcFs] = useState<VeraCryptContainer['filesystem']>('XFS');
  const [vcPim, setVcPim] = useState(485);
  const [vcBwItem, setVcBwItem] = useState('ArctisOS / VeraCrypt Projekt-Geheim');
  const [vcBwId, setVcBwId] = useState('9f1a4b22-7c8d-4e5f-a1b2-3c4d5e6f7a8b');
  const [vcUseKeyfile, setVcUseKeyfile] = useState(true);
  const [vcKeyfileName, setVcKeyfileName] = useState('keyfile.bin');
  const [vcShareSmb, setVcShareSmb] = useState(true);
  const [vcSmbName, setVcSmbName] = useState('Tresor-Projekt');
  const [vcSizeGb, setVcSizeGb] = useState(200);

  const bw = state.bitwardenCli;

  const buildCliScript = (c: VeraCryptContainer) => `#!/usr/bin/env bash
# ArctisOS VeraCrypt Auto-Mount via Bitwarden CLI (bw) + RAM-only tmpfs Keyfile
set -euo pipefail
export BW_SESSION="\${BW_SESSION:-\$(cat /run/arctis-bw.session)}"

bw config server "${bw.serverUrl}" >/dev/null
bw sync --session "\${BW_SESSION}" >/dev/null

mkdir -p "${c.mountpoint}"
${
  c.useKeyfileFromBwAttachment && c.keyfileAttachmentName
    ? `KEYFILE="/dev/shm/vc-key-${c.slot}.bin"
trap 'shred -u "\${KEYFILE}" 2>/dev/null || true' EXIT
bw get attachment "${c.keyfileAttachmentName}" --itemid "${c.bitwardenItemId}" --output "\${KEYFILE}" --session "\${BW_SESSION}" >/dev/null`
    : '# Kein Bitwarden Keyfile-Anhang konfiguriert'
}

bw get password "${c.bitwardenItemId}" --session "\${BW_SESSION}" | \\
  veracrypt --text --non-interactive \\
    --slot=${c.slot} \\
    --hash=${c.hash.toLowerCase()} \\
    ${c.pim > 0 ? `--pim=${c.pim} \\` : '--pim=0 \\'}
    ${c.useKeyfileFromBwAttachment && c.keyfileAttachmentName ? '--keyfiles="${KEYFILE}" \\' : ''}
    ${c.readonly ? '--mount-options=ro \\' : ''}
    --stdin \\
    "${c.containerPath}" "${c.mountpoint}"

${
  c.shareAsSmb
    ? `# Freigabe als SMB3 Share "${c.smbShareName}" aktivieren
smbcontrol smbd reload-config`
    : '# Kein SMB3 Share aktiv'
}
${c.shareAsNfs ? 'exportfs -ra # NFS-Export aktualisieren' : ''}
echo "VeraCrypt Container ${c.name} unter ${c.mountpoint} eingehängt."`;

  const handleToggleMount = async (c: VeraCryptContainer) => {
    const nextMounted = !c.mounted;

    if (isLiveHost) {
      setLiveBusy(true);
      try {
        const useBw = nextMounted && Boolean(c.bitwardenItemId) && bw.sessionStatus === 'Entsperrt (BW_SESSION aktiv)';
        if (nextMounted && !useBw && !liveVcPassDraft) {
          onNotify('Bitte oben eine VeraCrypt-Passphrase eingeben oder Bitwarden CLI entsperren.');
          return;
        }
        const res = await executeHostAction(adminToken, 'veracrypt_action', {
          subAction: nextMounted ? 'mount' : 'dismount',
          containerPath: c.containerPath,
          mountpoint: c.mountpoint,
          useBitwarden: useBw,
          bitwardenItemId: c.bitwardenItemId,
          password: useBw ? '' : liveVcPassDraft,
        });
        setLiveVcPassDraft('');
        await onRefreshLiveHost?.();
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Bitte als Administrator anmelden, um VeraCrypt-Container zu mounten/dismounten.');
        } else {
          onNotify(`VeraCrypt: ${err instanceof Error ? err.message : 'Host-Aktion fehlgeschlagen.'}`);
        }
      } finally {
        setLiveBusy(false);
      }
      return;
    }

    if (!c.mounted && bw.sessionStatus !== 'Entsperrt (BW_SESSION aktiv)') {
      onNotify('Bitwarden CLI Tresor ist gesperrt — bitte zuerst oben entsperren (bw unlock).');
      return;
    }
    const nowStr = `Heute ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} (via bw CLI)`;
    onUpdateVeraCryptContainers(
      state.veraCryptContainers.map((item) =>
        item.id === c.id
          ? {
              ...item,
              mounted: nextMounted,
              lastMountedAt: nextMounted ? nowStr : 'Sicher ausgehängt (veracrypt -d)',
            }
          : item
      )
    );
    if (nextMounted && c.shareAsSmb) {
      const shareExists = state.smbShares.some(
        (s) => s.name.toLowerCase() === c.smbShareName.toLowerCase()
      );
      if (!shareExists && c.smbShareName.trim()) {
        onAddSmbShare({
          id: `smb-vc-${Date.now()}`,
          name: c.smbShareName.trim(),
          path: c.mountpoint,
          comment: `VeraCrypt Container (${c.cipher}) · Bitwarden CLI`,
          enabled: true,
          readonly: c.readonly,
          browseable: true,
          guestOk: false,
          encryption: 'required',
          recycleBin: false,
          shadowCopies: false,
          timeMachine: false,
          multichannelOverride: true,
          validUsers: ['@CORP\\Domain Admins', 't.mueller'],
          activeClients: 0,
        });
      }
      onNotify(
        `VeraCrypt "${c.name}" via Bitwarden CLI unter ${c.mountpoint} gemountet und als SMB3 Share \\\\${state.hostname.split('.')[0]}\\${c.smbShareName} freigegeben.`
      );
    } else if (nextMounted) {
      onNotify(`VeraCrypt "${c.name}" via Bitwarden CLI unter ${c.mountpoint} als Laufwerk gemountet.`);
    } else {
      onNotify(`VeraCrypt "${c.name}" sauber ausgehängt (Slot ${c.slot} freigegeben).`);
    }
  };

  const handleAddContainer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vcName.trim()) return;
    const nextSlot =
      state.veraCryptContainers.reduce((max, c) => Math.max(max, c.slot), 0) + 1;
    const next: VeraCryptContainer = {
      id: `vc-${Date.now()}`,
      name: vcName.trim(),
      containerPath: vcPath.trim(),
      mountpoint: vcMount.trim(),
      slot: nextSlot,
      cipher: vcCipher,
      hash: 'SHA-512',
      filesystem: vcFs,
      pim: vcPim,
      bitwardenItemId: vcBwId.trim(),
      bitwardenItemName: vcBwItem.trim(),
      useKeyfileFromBwAttachment: vcUseKeyfile,
      keyfileAttachmentName: vcKeyfileName.trim(),
      mounted: false,
      shareAsSmb: vcShareSmb,
      smbShareName: vcSmbName.trim() || `Tresor-Slot${nextSlot}`,
      shareAsNfs: false,
      readonly: false,
      sizeGb: vcSizeGb,
      lastMountedAt: 'Noch nicht gemountet',
    };
    onUpdateVeraCryptContainers([next, ...state.veraCryptContainers]);
    setVcName('');
    setShowAddModal(false);
    onNotify(`VeraCrypt Container "${next.name}" mit Bitwarden-Eintrag verknüpft.`);
  };

  const mountedVcCount = state.veraCryptContainers.filter((c) => c.mounted).length;
  const bwUnlocked = bw.sessionStatus === 'Entsperrt (BW_SESSION aktiv)';

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="VeraCrypt & Bitwarden-Tresor Studio"
        subtitle="Zero-Disk-Keyfile-Entsperrung über Bitwarden/Vaultwarden CLI (/dev/shm) mit SMB3-Pflichtverschlüsselung."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-veracrypt-bitwarden-audit-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — VeraCrypt & Bitwarden Sicherheitsbericht',
            `Bitwarden Server: ${bw.serverUrl} (${bw.sessionStatus})`,
            `Container gesamt: ${state.veraCryptContainers.length} · Aktiv gemountet: ${mountedVcCount}`,
            `Slots: ${state.veraCryptContainers.map((c) => `${c.name} [${c.cipher}, PIM=${c.pim}, ${c.mounted ? 'mounted' : 'locked'}]`).join('; ') || 'keine'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Bitwarden CLI',
            value: bwUnlocked ? 'Entsperrt' : 'Gesperrt',
            sublabel: bw.serverUrl,
            tone: bwUnlocked ? 'ok' : 'warn',
          },
          {
            label: 'VeraCrypt Container',
            value: `${state.veraCryptContainers.length}`,
            sublabel: `${mountedVcCount} aktuell gemountet`,
          },
          {
            label: 'Keyfile-Speicher',
            value: '/dev/shm',
            sublabel: 'RAM-only · Auto-Shred',
            tone: 'ok',
          },
          {
            label: 'Standard-Kaskade',
            value: vcCipher,
            sublabel: `PIM ${vcPim} · SHA-512`,
          },
        ]}
        templates={[
          {
            id: 'vc-tpl-vaultwarden',
            title: 'Vaultwarden LAN + AES-Twofish-Serpent',
            description: 'Öffnet den Assistenten mit 3-fach-Kaskade, PIM 485, RAM-Keyfile und SMB3-Verschlüsselung.',
            actionLabel: 'Hochsicherheits-Container',
            onApply: () => {
              setVcName('Hochsicherheits-Tresor');
              setVcCipher('AES-Twofish-Serpent');
              setVcPim(485);
              setVcUseKeyfile(true);
              setVcShareSmb(true);
              setShowAddModal(true);
              onNotify('Hochsicherheits-Vorlage (AES-Twofish-Serpent, PIM 485) vorbereitet.');
            },
          },
          {
            id: 'vc-tpl-dismount-all',
            title: 'Alle Container sofort aushängen',
            description: 'Sperrt alle eingehängten VeraCrypt-Slots in einem Schritt.',
            actionLabel: 'Alle aushängen',
            onApply: () => {
              if (mountedVcCount === 0) {
                onNotify('Alle VeraCrypt-Container sind bereits sicher ausgehängt.');
                return;
              }
              onUpdateVeraCryptContainers(
                state.veraCryptContainers.map((item) => ({
                  ...item,
                  mounted: false,
                  lastMountedAt: 'Sicher ausgehängt (veracrypt -d)',
                }))
              );
              onNotify(`${mountedVcCount} VeraCrypt-Container sicher ausgehängt.`);
            },
          },
          {
            id: 'vc-tpl-lock-bw',
            title: 'Bitwarden-Sitzung sperren',
            description: 'Löscht BW_SESSION sofort und blockiert automatische Nach-Entsperrungen.',
            actionLabel: 'bw lock ausführen',
            onApply: () => {
              onUpdateBitwardenCli({
                ...bw,
                sessionStatus: 'Gesperrt',
              });
              onNotify('Bitwarden CLI Sitzung gesperrt (bw lock).');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'vc-chk-bw-status',
            title: 'Bitwarden CLI Verbindungs- & Tresorstatus prüfen',
            description: 'Validiert Server-URL, Sync-Zeitstempel und Sperrstatus von bw.',
            command: 'bw status | jq .',
          },
          {
            id: 'vc-chk-shm',
            title: 'RAM-only tmpfs (/dev/shm) auf Keyfile-Rückstände prüfen',
            description: 'Stellt sicher, dass nach dem Mounten keine Keyfiles im RAM verbleiben.',
            command: 'ls -la /dev/shm/vc-key-* 2>/dev/null || echo "Sauber: keine Keyfiles im RAM"',
          },
          {
            id: 'vc-chk-list',
            title: 'Aktive VeraCrypt-Slots & Mount-Optionen prüfen',
            description: 'Listet Slot-Nummer, Container-Pfad und Einhängepunkt.',
            command: 'sudo veracrypt --text --list',
          },
          {
            id: 'vc-chk-smb-enc',
            title: 'SMB3-Pflichtverschlüsselung für Tresor-Shares prüfen',
            description: 'Verifiziert smb encrypt = required in der Samba-Konfiguration.',
            command: 'testparm -s 2>/dev/null | grep -iE "smb encrypt|Tresor"',
          },
        ]}
      />
      {/* Bitwarden CLI Connection Card */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Bitwarden CLI Anbindung (bw · Vaultwarden / Bitwarden Cloud)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bezieht VeraCrypt-Passphrasen &amp; Keyfiles ausschließlich im RAM (<span className="font-mono">/dev/shm</span>) ohne Klartext-Speicherung auf Disk.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={liveBusy}
              onClick={async () => {
                if (isLiveHost) {
                  setLiveBusy(true);
                  try {
                    const res = await executeHostAction(adminToken, 'bitwarden_cli_action', {
                      subAction: 'sync',
                    });
                    await onRefreshLiveHost?.();
                    onNotify(res.message);
                  } catch (err) {
                    if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
                      onRequireAuth?.();
                      onNotify('Bitte als Administrator anmelden, um bw sync auszuführen.');
                    } else {
                      onNotify(`Bitwarden CLI: ${err instanceof Error ? err.message : 'bw sync fehlgeschlagen.'}`);
                    }
                  } finally {
                    setLiveBusy(false);
                  }
                  return;
                }
                onUpdateBitwardenCli({
                  ...bw,
                  lastSync: `Heute ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} (bw sync OK)`,
                });
                onNotify(`Bitwarden CLI Tresor mit ${bw.serverUrl} synchronisiert (bw sync).`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${liveBusy ? 'animate-spin' : ''}`} />
              bw sync
            </button>
            <button
              type="button"
              disabled={liveBusy}
              onClick={async () => {
                const unlock = bw.sessionStatus !== 'Entsperrt (BW_SESSION aktiv)';
                if (isLiveHost) {
                  setLiveBusy(true);
                  try {
                    const res = await executeHostAction(adminToken, 'bitwarden_cli_action', {
                      subAction: unlock ? 'unlock' : 'lock',
                      serverUrl: bw.serverUrl,
                      masterPassword: unlock ? liveMasterPassDraft : '',
                    });
                    setLiveMasterPassDraft('');
                    await onRefreshLiveHost?.();
                    onNotify(res.message);
                  } catch (err) {
                    if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
                      onRequireAuth?.();
                      onNotify('Bitte als Administrator anmelden, um Bitwarden CLI zu entsperren/sperren.');
                    } else {
                      onNotify(`Bitwarden CLI: ${err instanceof Error ? err.message : 'Aktion fehlgeschlagen.'}`);
                    }
                  } finally {
                    setLiveBusy(false);
                  }
                  return;
                }
                onUpdateBitwardenCli({
                  ...bw,
                  sessionStatus: unlock ? 'Entsperrt (BW_SESSION aktiv)' : 'Gesperrt',
                });
                onNotify(
                  unlock
                    ? 'Bitwarden CLI entsperrt (BW_SESSION im tmpfs aktiv).'
                    : 'Bitwarden CLI Tresor gesperrt (bw lock).'
                );
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border disabled:opacity-50 ${
                bw.sessionStatus === 'Entsperrt (BW_SESSION aktiv)'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                  : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400'
              }`}
            >
              {bw.sessionStatus === 'Entsperrt (BW_SESSION aktiv)' ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              {bw.sessionStatus}
            </button>
          </div>
        </div>

        {isLiveHost && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <label className="block text-slate-500 mb-1">
                Bitwarden Master-Passwort (nur flüchtig im RAM für <span className="font-mono">bw unlock</span>)
              </label>
              <input
                type="password"
                value={liveMasterPassDraft}
                onChange={(e) => setLiveMasterPassDraft(e.target.value)}
                placeholder="Wird nie gespeichert"
                className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                Direkte VeraCrypt-Passphrase (optional ohne Bitwarden-Item)
              </label>
              <input
                type="password"
                value={liveVcPassDraft}
                onChange={(e) => setLiveVcPassDraft(e.target.value)}
                placeholder="Nur im RAM · Übergabe per --stdin"
                className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Bitwarden / Vaultwarden Server</label>
            <input
              type="text"
              value={bw.serverUrl}
              onChange={(e) => onUpdateBitwardenCli({ ...bw, serverUrl: e.target.value })}
              className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Service-Konto (E-Mail)</label>
            <input
              type="text"
              value={bw.email}
              onChange={(e) => onUpdateBitwardenCli({ ...bw, email: e.target.value })}
              className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">CLI Auth-Verfahren</label>
            <select
              value={bw.authMode}
              onChange={(e) =>
                onUpdateBitwardenCli({
                  ...bw,
                  authMode: e.target.value as BitwardenCliConfig['authMode'],
                })
              }
              className="w-full px-3 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            >
              <option value="API-Key (BW_CLIENTID/SECRET)">API-Key (BW_CLIENTID/SECRET)</option>
              <option value="Master-Passwort + Session">Master-Passwort + Session</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Letzter Vault-Sync</label>
            <div className="px-3 py-1.5 font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.09] rounded-lg truncate">
              {bw.lastSync}
            </div>
          </div>
        </div>
      </section>

      {/* VeraCrypt Containers List */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                VeraCrypt Container &amp; automatische Share-Freigabe ({state.veraCryptContainers.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mountet `.hc`-Container oder verschlüsselte Partitionen als Laufwerk und gibt sie direkt als SMB3- oder NFS-Share frei.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            VeraCrypt Container hinzufügen
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
          {state.veraCryptContainers.map((c) => (
            <div key={c.id} className="p-5 flex flex-wrap items-start justify-between gap-4 text-xs">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {c.name}
                  </span>
                  <span className="font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                    Slot {c.slot} · {c.cipher} ({c.hash})
                  </span>
                  <span
                    className={`font-semibold ${
                      c.mounted
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    · {c.mounted ? 'Gemountet' : 'Ausgehängt'}
                  </span>
                </div>
                <div className="font-mono text-slate-600 dark:text-slate-300">
                  Container: {c.containerPath} ({c.sizeGb} GB · {c.filesystem}) → Laufwerk: {c.mountpoint}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400">
                  <span>
                    Bitwarden CLI Item: <span className="font-mono text-slate-700 dark:text-slate-200">{c.bitwardenItemName}</span>
                    {c.useKeyfileFromBwAttachment && ` + Keyfile (${c.keyfileAttachmentName})`}
                  </span>
                  {c.shareAsSmb && (
                    <span className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF] font-mono">
                      <FolderOpen className="w-3 h-3" />
                      SMB3: \\{state.hostname.split('.')[0]}\{c.smbShareName}
                    </span>
                  )}
                  {c.shareAsNfs && <span className="font-mono">NFS-Export aktiv</span>}
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  Status: {c.lastMountedAt} {c.pim > 0 ? `· PIM ${c.pim}` : ''}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {connectionMode !== 'live-host' && (
                  <button
                    type="button"
                    onClick={() => setPreviewContainer(c)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    bw + CLI Skript
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleMount(c)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold rounded-lg ${
                    c.mounted
                      ? 'border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                      : 'text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4]'
                  }`}
                >
                  {c.mounted ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {c.mounted ? 'Aushängen (Dismount)' : 'Via Bitwarden mounten & teilen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateVeraCryptContainers(
                      state.veraCryptContainers.filter((item) => item.id !== c.id)
                    );
                    onNotify(`VeraCrypt Profil "${c.name}" entfernt.`);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-500"
                  aria-label="Container entfernen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Modal: Add VeraCrypt Container */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                VeraCrypt Container mit Bitwarden CLI verknüpfen
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddContainer} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Bezeichnung</label>
                <input
                  type="text"
                  required
                  value={vcName}
                  onChange={(e) => setVcName(e.target.value)}
                  placeholder="z. B. Forschung-Tresor"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Container-Datei / Partition</label>
                  <input
                    type="text"
                    required
                    value={vcPath}
                    onChange={(e) => setVcPath(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Laufwerk-Mountpoint</label>
                  <input
                    type="text"
                    required
                    value={vcMount}
                    onChange={(e) => setVcMount(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Cipher</label>
                  <select
                    value={vcCipher}
                    onChange={(e) => setVcCipher(e.target.value as VeraCryptContainer['cipher'])}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="AES-Twofish-Serpent">AES-Twofish-Serpent</option>
                    <option value="AES">AES-256</option>
                    <option value="Serpent">Serpent</option>
                    <option value="Camellia">Camellia</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Dateisystem</label>
                  <select
                    value={vcFs}
                    onChange={(e) => setVcFs(e.target.value as VeraCryptContainer['filesystem'])}
                    className="w-full px-2.5 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="XFS">XFS</option>
                    <option value="ext4">ext4</option>
                    <option value="Btrfs">Btrfs</option>
                    <option value="exFAT">exFAT</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">PIM / Größe (GB)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      value={vcPim}
                      onChange={(e) => setVcPim(Number(e.target.value))}
                      className="w-1/2 px-2 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    />
                    <input
                      type="number"
                      value={vcSizeGb}
                      onChange={(e) => setVcSizeGb(Number(e.target.value))}
                      className="w-1/2 px-2 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                    />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Bitwarden Eintrag (Name)</label>
                  <input
                    type="text"
                    required
                    value={vcBwItem}
                    onChange={(e) => setVcBwItem(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Bitwarden Item-UUID</label>
                  <input
                    type="text"
                    required
                    value={vcBwId}
                    onChange={(e) => setVcBwId(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vcUseKeyfile}
                    onChange={(e) => setVcUseKeyfile(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Keyfile aus Bitwarden-Anhang laden</span>
                </label>
                {vcUseKeyfile && (
                  <input
                    type="text"
                    value={vcKeyfileName}
                    onChange={(e) => setVcKeyfileName(e.target.value)}
                    placeholder="keyfile.bin"
                    className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vcShareSmb}
                    onChange={(e) => setVcShareSmb(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span>Nach Mount als SMB3 Share freigeben</span>
                </label>
                {vcShareSmb && (
                  <input
                    type="text"
                    value={vcSmbName}
                    onChange={(e) => setVcSmbName(e.target.value)}
                    placeholder="SMB Share-Name"
                    className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                )}
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100 dark:border-white/[0.09]">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg">
                  Container speichern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: CLI Preview (Mockup/Preview only) */}
      {connectionMode !== 'live-host' && previewContainer && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-2xl w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                /usr/local/bin/arctis-veracrypt-bw-mount.sh ({previewContainer.name})
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(buildCliScript(previewContainer));
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-white/[0.14] rounded-md"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Kopiert' : 'Kopieren'}
                </button>
                <button type="button" onClick={() => setPreviewContainer(null)} className="p-1 text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto max-h-[420px] border border-white/[0.1]">
              {buildCliScript(previewContainer)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
