import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Cpu, Download, HardDrive, Network, ShieldCheck, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLivePxeBaremetalStatus,
  runLivePxeBaremetalAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildPxeBaremetalEvidenceReport,
  DEFAULT_BURNIN_JOBS,
  DEFAULT_PXE_CLIENTS,
  DEFAULT_PXE_IMAGES,
  DEFAULT_SECURE_BOOT_STATE,
  evaluateBaremetalReadiness,
  generateDnsmasqPxeConfig,
  generateIpxeBootMenu,
  generateSecureBootAndBurnInScript,
  isProtectedBurnInDevice,
  isValidPrivateLanBootIp,
  isValidPxeMacAddress,
  type BurnInJobSlot,
  type BurnInTestProfile,
  type PxeBootImageSlot,
  type PxeClientAssignment,
  type SecureBootState,
} from '../utils/pxeBaremetalBurninEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface PxeBaremetalBurninModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const PxeBaremetalBurninModal: React.FC<PxeBaremetalBurninModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'pxe' | 'secure-boot' | 'burn-in' | 'export'>('pxe');
  const [serverIp, setServerIp] = useState('192.168.10.10');
  const [images, setImages] = useState<PxeBootImageSlot[]>(DEFAULT_PXE_IMAGES);
  const [clients, setClients] = useState<PxeClientAssignment[]>(DEFAULT_PXE_CLIENTS);
  const [secureBoot, setSecureBoot] = useState<SecureBootState>(DEFAULT_SECURE_BOOT_STATE);
  const [burnInJobs, setBurnInJobs] = useState<BurnInJobSlot[]>(DEFAULT_BURNIN_JOBS);

  const [newHost, setNewHost] = useState('pxe-node-03');
  const [newMac, setNewMac] = useState('52:54:00:4a:88:33');
  const [newIp, setNewIp] = useState('192.168.10.63');
  const [newImageId, setNewImageId] = useState('arch-linux-netboot');

  const [burnDevice, setBurnDevice] = useState('/dev/disk/by-id/ata-ST18000NM000J-STAGING-03');
  const [burnModel, setBurnModel] = useState('Seagate Exos X18 18TB (Neu)');
  const [burnProfile, setBurnProfile] = useState<BurnInTestProfile>('smart-long-non-destructive');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLivePxeBaremetalStatus(adminToken)
      .then((res) => {
        if (!active || !res.ok) return;
        if (typeof res.serverIp === 'string') setServerIp(res.serverIp);
        if (Array.isArray(res.images)) setImages(res.images as PxeBootImageSlot[]);
        if (Array.isArray(res.clients)) setClients(res.clients as PxeClientAssignment[]);
        if (res.secureBoot && typeof res.secureBoot === 'object') {
          setSecureBoot(res.secureBoot as SecureBootState);
        }
        if (Array.isArray(res.burnInJobs)) setBurnInJobs(res.burnInJobs as BurnInJobSlot[]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const readiness = useMemo(
    () => evaluateBaremetalReadiness(images, secureBoot, burnInJobs),
    [images, secureBoot, burnInJobs]
  );
  const ipxeMenu = useMemo(() => generateIpxeBootMenu(serverIp, images), [serverIp, images]);
  const dnsmasqConf = useMemo(() => generateDnsmasqPxeConfig(serverIp, clients), [serverIp, clients]);
  const burnScript = useMemo(
    () => generateSecureBootAndBurnInScript(secureBoot, burnInJobs),
    [secureBoot, burnInJobs]
  );

  if (!open) return null;

  const handleSaveClient = async () => {
    if (!newHost.trim() || !isValidPxeMacAddress(newMac) || !isValidPrivateLanBootIp(newIp)) {
      onNotify?.('Bitte gültigen Hostnamen, MAC-Adresse (aa:bb:cc:dd:ee:ff) und private LAN-IPv4 angeben.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLivePxeBaremetalAction(adminToken, {
          action: 'upsert_pxe_client',
          hostname: newHost.trim(),
          mac: newMac.trim(),
          ip: newIp.trim(),
          imageId: newImageId,
          secureBootRequired: true,
        });
        if (Array.isArray(res.clients)) setClients(res.clients as PxeClientAssignment[]);
        onNotify?.(String(res.message || 'PXE-Client gespeichert.'), 'success');
      } else {
        const entry: PxeClientAssignment = {
          id: `pxe-${Date.now().toString(36)}`,
          hostname: newHost.trim().toLowerCase(),
          mac: newMac.trim().toLowerCase(),
          ip: newIp.trim(),
          imageId: newImageId,
          secureBootRequired: true,
        };
        setClients((prev) => [entry, ...prev.filter((c) => c.mac !== entry.mac)]);
        onNotify?.(`PXE-Client „${entry.hostname}“ (${entry.mac}) im Demo-Modus gesichert.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleBurnIn = async () => {
    if (isProtectedBurnInDevice(burnDevice)) {
      onNotify?.(
        'Boot-Schutz aktiv: Systemlaufwerke (/dev/sda, /dev/nvme0n1, boot/efi) sind für Hardware-Burn-In gesperrt.',
        'error'
      );
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLivePxeBaremetalAction(adminToken, {
          action: 'schedule_burnin',
          devicePath: burnDevice.trim(),
          model: burnModel.trim(),
          profile: burnProfile,
        });
        if (Array.isArray(res.burnInJobs)) setBurnInJobs(res.burnInJobs as BurnInJobSlot[]);
        onNotify?.(String(res.message || 'Hardware-Burn-In geplant.'), 'success');
      } else {
        const job: BurnInJobSlot = {
          id: `burn-${Date.now().toString(36)}`,
          devicePath: burnDevice.trim(),
          model: burnModel.trim() || 'Staging-Datenträger',
          profile: burnProfile,
          status: 'scheduled',
          estimatedHours: burnProfile === 'smart-short-non-destructive' ? 0.2 : 16.5,
          maxTempC: 40,
        };
        setBurnInJobs((prev) => [job, ...prev.filter((j) => j.devicePath !== job.devicePath)]);
        onNotify?.(`Hardware-Burn-In (${burnProfile}) für ${job.devicePath} geplant.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Burn-In-Planung fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportAudit = () => {
    const report = buildPxeBaremetalEvidenceReport(nasState.hostname, images, clients, secureBoot, burnInJobs);
    appendEvidenceRecord({
      kind: 'power-burnin',
      title: 'Bare-Metal-PXE, Secure-Boot & Burn-In Audit',
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `Bereitschaft ${readiness.scorePct}% · ${readiness.activeImages} PXE-Images · ${readiness.signedCount} signierte EFI-Artefakte`,
      contentText: report.text,
    });
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(report.text);
    }
    onNotify?.(`SHA-256-Nachweis gesichert (${report.sha256.slice(0, 12)}…) und kopiert.`, 'success');
  };

  return (
    <div className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="arctis-surface-modal w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border overflow-hidden text-slate-900 dark:text-zinc-100">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full flex items-center justify-center border border-slate-900/12 dark:border-white/15 bg-white/75 dark:bg-zinc-900/80 text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              <Network className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">
                Bare-Metal-PXE-Netboot, UEFI-Secure-Boot &amp; Hardware-Burn-In
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                v3.24.0 Glacia Kalcario · Bereitschaft <span className="font-mono tabular-nums">{readiness.scorePct}%</span> · {readiness.activeImages} Boot-Images · {readiness.signedCount} sbctl-Signaturen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Studio schließen"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 border-b border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900/5 dark:bg-white/5 border border-slate-900/10 dark:border-white/10">
            {[
              { id: 'pxe', label: 'PXE & iPXE-Clients' },
              { id: 'secure-boot', label: 'UEFI Secure Boot' },
              { id: 'burn-in', label: 'Hardware-Burn-In' },
              { id: 'export', label: 'Konfig-Export' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`px-3 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportAudit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] dark:hover:bg-[#1688f5] text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            SHA-256 Nachweis
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'pxe' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {images.map((img) => (
                  <div key={img.id} className="arctis-surface-card rounded-xl border p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold">{img.label}</div>
                      <button
                        type="button"
                        onClick={() =>
                          setImages((prev) =>
                            prev.map((item) => (item.id === img.id ? { ...item, enabled: !item.enabled } : item))
                          )
                        }
                        className={`px-2 py-0.5 text-[11px] rounded-md font-semibold shrink-0 ${
                          img.enabled
                            ? 'bg-[#0067C0]/15 text-[#0067C0] dark:bg-[#4CC2FF]/20 dark:text-[#4CC2FF]'
                            : 'bg-slate-900/10 text-slate-500 dark:bg-white/10 dark:text-zinc-400'
                        }`}
                      >
                        {img.enabled ? 'Aktiv' : 'Aus'}
                      </button>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                      {img.arch} · {img.protocol} · {img.sizeMb} MB
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 dark:text-zinc-300 truncate">
                      {img.kernelPath}
                    </div>
                  </div>
                ))}
              </div>

              <div className="arctis-surface-card rounded-xl border p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">MAC-gebundene Bare-Metal-Clients</h3>
                  <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                    PXE-Server-IP:
                    <input
                      type="text"
                      value={serverIp}
                      onChange={(e) => setServerIp(e.target.value)}
                      className="px-2 py-1 rounded-md border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs w-32"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={newHost}
                    onChange={(e) => setNewHost(e.target.value)}
                    placeholder="Hostname"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 text-xs"
                  />
                  <input
                    type="text"
                    value={newMac}
                    onChange={(e) => setNewMac(e.target.value)}
                    placeholder="MAC-Adresse"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={newIp}
                    onChange={(e) => setNewIp(e.target.value)}
                    placeholder="Private LAN-IPv4"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveClient}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] text-white transition-colors"
                  >
                    Client zuweisen
                  </button>
                </div>
                <div className="divide-y divide-slate-900/10 dark:divide-white/10">
                  {clients.map((c) => (
                    <div key={c.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-semibold">{c.hostname}</div>
                      <div className="font-mono text-slate-600 dark:text-zinc-300 tabular-nums">
                        {c.mac} · {c.ip} · {c.imageId}
                      </div>
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                        {c.secureBootRequired ? 'Secure Boot aktiv' : 'Legacy erlaubt'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'secure-boot' && (
            <div className="arctis-surface-card rounded-xl border p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <div>
                    <h3 className="text-sm font-bold">UEFI Secure Boot &amp; sbctl-Schlüsselkette</h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      Status: {secureBoot.status} · sbctl v{secureBoot.sbctlVersion} · PK/KEK/db aktiv
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                  PK · KEK · db SIGNIERT
                </span>
              </div>
              <div className="divide-y divide-slate-900/10 dark:divide-white/10">
                {secureBoot.signedArtifacts.map((art) => (
                  <div key={art} className="py-2 flex items-center justify-between text-xs font-mono">
                    <span>{art}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">Signiert (db)</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'burn-in' && (
            <div className="arctis-surface-card rounded-xl border p-4 space-y-4">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
                <div>
                  <h3 className="text-sm font-bold">Geschützter Hardware-Burn-In-Prüfstand</h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    System- und Boot-Datenträger sind fest gesperrt — Tests laufen ausschließlich auf neuen Staging-Laufwerken.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={burnDevice}
                  onChange={(e) => setBurnDevice(e.target.value)}
                  placeholder="/dev/disk/by-id/..."
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs"
                />
                <select
                  value={burnProfile}
                  onChange={(e) => setBurnProfile(e.target.value as BurnInTestProfile)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 text-xs"
                >
                  <option value="smart-short-non-destructive">SMART Short (schonend)</option>
                  <option value="smart-long-non-destructive">SMART Long (schonend)</option>
                  <option value="badblocks-read-only">badblocks Read-Only</option>
                  <option value="badblocks-destructive-new-disk">Destruktiv (nur Neuplatte)</option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleScheduleBurnIn}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] text-white transition-colors"
                >
                  Burn-In planen
                </button>
              </div>
              <div className="divide-y divide-slate-900/10 dark:divide-white/10">
                {burnInJobs.map((job) => (
                  <div key={job.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold">{job.model}</div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">{job.devicePath}</div>
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 dark:text-zinc-300">
                      {job.profile} · ~{job.estimatedHours} h · Max {job.maxTempC}°C
                    </div>
                    <span className="font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                      {job.status === 'passed' ? 'Bestanden' : 'Geplant'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'export' && (
            <div className="space-y-3">
              {[
                { title: 'boot.ipxe (LAN Netboot-Menü)', content: ipxeMenu },
                { title: 'dnsmasq-pxe.conf (TFTP + MAC-Zuweisungen)', content: dnsmasqConf },
                { title: 'sbctl-secureboot-burnin.sh (Signierung & Prüfstand)', content: burnScript },
              ].map((block) => (
                <div key={block.title} className="arctis-surface-card rounded-xl border p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      {block.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          void navigator.clipboard.writeText(block.content);
                        }
                        onNotify?.(`${block.title} kopiert.`, 'info');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-slate-900/12 dark:border-white/15 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
                    >
                      <Copy className="w-3 h-3" />
                      Kopieren
                    </button>
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto max-h-44">
                    {block.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
