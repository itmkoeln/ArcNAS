import React, { useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Plus,
  Server,
  Copy,
  Check,
  X,
  Star,
  AlertTriangle,
} from 'lucide-react';
import { NasState, PxeBootImage, PxeServerConfig } from '../../types/nas';
import { generatePxeDnsmasqConf, generatePxeGrubCfg } from '../../utils/archConfigGenerators';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { LiveOpsDaemonsPanel } from './LiveOpsDaemonsPanel';

interface PxeServerViewProps {
  state: NasState;
  onUpdatePxe: (cfg: PxeServerConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
}

export const PxeServerView: React.FC<PxeServerViewProps> = ({
  state,
  onUpdatePxe,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
}) => {
  const defaultMount = state.pools[0]?.mountpoint || '/srv/storage';
  const [tab, setTab] = useState<'images' | 'secureboot' | 'configs'>('images');
  const [showAddModal, setShowAddModal] = useState(false);
  const [cfgFile, setCfgFile] = useState<'dnsmasq' | 'grub'>('dnsmasq');
  const [copied, setCopied] = useState(false);
  const [pxeBusy, setPxeBusy] = useState(false);

  // Add image modal state
  const [imgName, setImgName] = useState('');
  const [imgFamily, setImgFamily] = useState<PxeBootImage['osFamily']>('Arch Linux');
  const [imgIso, setImgIso] = useState(`${defaultMount.replace(/\/+$/, '')}/isos/netboot.iso`);
  const [imgKernel, setImgKernel] = useState('images/custom/vmlinuz.signed');
  const [imgInitrd, setImgInitrd] = useState('images/custom/initrd.img');
  const [imgParams, setImgParams] = useState('ip=dhcp quiet');
  const [imgSignNow, setImgSignNow] = useState(true);

  const pxe = state.pxe;
  const cfgOutput =
    cfgFile === 'dnsmasq' ? generatePxeDnsmasqConf(state) : generatePxeGrubCfg(state);

  const applyPxeToHost = async (nextCfg: PxeServerConfig, stopOnly = false) => {
    onUpdatePxe(nextCfg);
    if (connectionMode !== 'live-host') {
      onNotify(
        stopOnly
          ? 'PXE Dienst (dnsmasq) gestoppt.'
          : 'PXE dnsmasq Konfiguration gespeichert & Dienst aktualisiert.'
      );
      return;
    }
    setPxeBusy(true);
    try {
      const dnsmasqConf = generatePxeDnsmasqConf({ ...state, pxe: nextCfg });
      const res = await executeLiveAction(adminToken, 'operations_action', {
        subsystem: 'pxe',
        subAction: stopOnly ? 'stop' : 'apply',
        configText: dnsmasqConf,
      });
      onNotify(res.message || 'PXE-Konfiguration auf dem Arch-Host angewendet.');
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'PXE-Host-Aktion fehlgeschlagen.');
      }
    } finally {
      setPxeBusy(false);
    }
  };

  const handleSignImage = async (imageId: string) => {
    const target = pxe.images.find((img) => img.id === imageId);
    if (!target) return;
    if (connectionMode === 'live-host') {
      setPxeBusy(true);
      try {
        const res = await executeLiveAction(adminToken, 'pxe_mok_action', {
          subAction: 'sign_kernel',
          kernelPath: target.kernelPath,
        });
        onNotify(res.message);
        if (!res.ok) return;
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'sbsign-Signierung fehlgeschlagen.');
        }
        return;
      } finally {
        setPxeBusy(false);
      }
    }
    onUpdatePxe({
      ...pxe,
      images: pxe.images.map((img) =>
        img.id === imageId
          ? {
              ...img,
              secureBootSigned: true,
              signerAuthority: 'Custom MOK (sbsign)',
              kernelPath: img.kernelPath.endsWith('.signed')
                ? img.kernelPath
                : `${img.kernelPath}.signed`,
            }
          : img
      ),
    });
    if (connectionMode !== 'live-host') {
      onNotify('Kernel-Binary mit ArctisOS MOK-Zertifikat via sbsign signiert (Vorschau).');
    }
  };

  const handleSetDefault = (imageId: string) => {
    onUpdatePxe({
      ...pxe,
      images: pxe.images.map((img) => ({ ...img, isDefault: img.id === imageId })),
    });
    onNotify('Standard-Boot-Eintrag im UEFI GRUB-Menü aktualisiert.');
  };

  const handleToggleImage = (imageId: string) => {
    onUpdatePxe({
      ...pxe,
      images: pxe.images.map((img) =>
        img.id === imageId ? { ...img, enabled: !img.enabled } : img
      ),
    });
  };

  const handleRotateMok = async () => {
    if (connectionMode === 'live-host') {
      setPxeBusy(true);
      try {
        const res = await executeLiveAction(adminToken, 'pxe_mok_action', {
          subAction: 'generate_mok',
          cn: pxe.mokCertCn || 'ArctisOS Secure Boot MOK',
        });
        let fp = pxe.mokCertFingerprint;
        let expires = pxe.mokCertExpires;
        if (res.output) {
          try {
            const parsed = JSON.parse(res.output) as { fingerprint?: string; expires?: string };
            if (parsed.fingerprint) fp = parsed.fingerprint;
            if (parsed.expires) expires = parsed.expires;
          } catch {
            // keep existing display fallback if output wasn't JSON
          }
        }
        if (res.ok) {
          onUpdatePxe({
            ...pxe,
            mokCertFingerprint: fp,
            mokCertExpires: expires,
            mokKeyEnrolled: true,
          });
        }
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'MOK-Erzeugung fehlgeschlagen.');
        }
      } finally {
        setPxeBusy(false);
      }
      return;
    }
    const hex = () =>
      Math.floor(Math.random() * 256)
        .toString(16)
        .toUpperCase()
        .padStart(2, '0');
    const fp = Array.from({ length: 20 }, hex).join(':');
    onUpdatePxe({
      ...pxe,
      mokCertFingerprint: fp,
      mokCertExpires: '09.12.2036',
      mokKeyEnrolled: true,
    });
    onNotify('Neues 4096-Bit MOK-Schlüsselpaar (MOK.key / MOK.der) erzeugt (Vorschau).');
  };

  const handleCreateImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgName.trim()) return;
    const nextImg: PxeBootImage = {
      id: `pxe-img-${Date.now()}`,
      name: imgName.trim(),
      osFamily: imgFamily,
      arch: 'x86_64',
      kernelPath: imgKernel.trim(),
      initrdPath: imgInitrd.trim(),
      bootParams: imgParams.trim(),
      secureBootSigned: imgSignNow,
      signerAuthority: imgSignNow ? 'Custom MOK (sbsign)' : 'Unsigniert',
      isoSourcePath: imgIso.trim(),
      enabled: true,
      isDefault: false,
      sizeMb: connectionMode === 'live-host' ? 0 : 980,
    };
    onUpdatePxe({ ...pxe, images: [nextImg, ...pxe.images] });
    setImgName('');
    setShowAddModal(false);
    onNotify(`PXE Boot-Image "${nextImg.name}" zum Netboot-Menü hinzugefügt.`);
  };

  return (
    <div className="space-y-6">
      {connectionMode === 'live-host' && (
        <LiveOpsDaemonsPanel
          mode="pxe"
          connectionMode={connectionMode}
          authToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* Top Status Banner / Core Controls */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-white/[0.09]">
          <div>
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                PXE &amp; HTTP Netboot-Server mit UEFI Secure Boot
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Startet Bare-Metal-Server und VMs (ESXi, Proxmox, Arch, Windows, Ubuntu) über{' '}
              <span className="font-mono">dnsmasq</span> + <span className="font-mono">nginx HTTP Boot</span> mit signierter{' '}
              <span className="font-mono">shimx64.efi → grubx64.efi → sbsign</span> Vertrauenskette.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdatePxe({ ...pxe, secureBootEnabled: !pxe.secureBootEnabled })
              }
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                pxe.secureBootEnabled
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {pxe.secureBootEnabled ? 'UEFI Secure Boot: Aktiv' : 'UEFI Secure Boot: Aus'}
            </button>
            <button
              type="button"
              disabled={pxeBusy}
              onClick={() => void applyPxeToHost({ ...pxe, enabled: !pxe.enabled }, pxe.enabled)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                pxe.enabled
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {pxe.enabled ? 'PXE Dienst: Online' : 'PXE Dienst: Gestoppt'}
            </button>
          </div>
        </div>

        {/* Network & Boot Protocol Quick Settings */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">DHCP Betriebsmodus</label>
            <select
              value={pxe.dhcpMode}
              onChange={(e) =>
                onUpdatePxe({ ...pxe, dhcpMode: e.target.value as PxeServerConfig['dhcpMode'] })
              }
              className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="proxy-dhcp">Proxy-DHCP (Neben bestehendem DHCP)</option>
              <option value="standalone-dhcp">Standalone DHCP + PXE Server</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Schnittstelle &amp; Server-IP</label>
            <select
              value={pxe.interfaceName}
              onChange={(e) => {
                const nic = state.networkInterfaces.find((n) => n.name === e.target.value);
                onUpdatePxe({
                  ...pxe,
                  interfaceName: e.target.value,
                  serverIp: nic ? nic.ipv4.split('/')[0] : pxe.serverIp,
                });
              }}
              className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
            >
              {state.networkInterfaces.map((nic) => (
                <option key={nic.id} value={nic.name}>
                  {nic.name} ({nic.ipv4.split('/')[0]})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">TFTP-Root &amp; HTTP-Boot</label>
            <input
              type="text"
              value={pxe.tftpRoot}
              onChange={(e) => onUpdatePxe({ ...pxe, tftpRoot: e.target.value })}
              className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Architektur-Optionen</label>
            <div className="flex items-center gap-3 pt-1.5">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pxe.arm64UefiSupport}
                  onChange={(e) => onUpdatePxe({ ...pxe, arm64UefiSupport: e.target.checked })}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>ARM64</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pxe.legacyBiosFallback}
                  onChange={(e) => onUpdatePxe({ ...pxe, legacyBiosFallback: e.target.checked })}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>BIOS</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pxe.ipxeHttpBootEnabled}
                  onChange={(e) => onUpdatePxe({ ...pxe, ipxeHttpBootEnabled: e.target.checked })}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>HTTP-Boot</span>
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('images')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'images'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Boot-Images &amp; Menüs ({pxe.images.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('secureboot')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'secureboot'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Secure Boot Kette &amp; MOK-Keys
          </button>
          {connectionMode !== 'live-host' && (
            <button
              type="button"
              onClick={() => setTab('configs')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'configs'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              dnsmasq &amp; GRUB Konfig
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connectionMode === 'live-host' && (
            <button
              type="button"
              disabled={pxeBusy}
              onClick={() => void applyPxeToHost(pxe, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              PXE-Einstellungen anwenden
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Boot-Image hinzufügen
          </button>
        </div>
      </div>

      {/* TAB 1: PXE BOOT IMAGES */}
      {tab === 'images' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Boot-Eintrag &amp; Kernel</th>
                  <th className="py-2.5 px-4 font-medium">OS / Architektur</th>
                  <th className="py-2.5 px-4 font-medium">Secure Boot Signatur</th>
                  <th className="py-2.5 px-4 font-medium text-right">Größe</th>
                  <th className="py-2.5 px-6 font-medium text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {pxe.images.map((img) => (
                  <tr key={img.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                    <td className="py-3 px-6">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {img.name}
                        </span>
                        {img.isDefault && (
                          <span className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF]">Standard</span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate max-w-md">
                        {img.kernelPath} · {img.isoSourcePath}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      <div>{img.osFamily}</div>
                      <div className="font-mono text-slate-500">{img.arch}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {img.secureBootSigned ? (
                        <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>{img.signerAuthority}</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Unsigniert
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSignImage(img.id)}
                            className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                          >
                            Mit sbsign signieren
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {img.sizeMb >= 1024
                        ? `${(img.sizeMb / 1024).toFixed(2)} GB`
                        : `${img.sizeMb} MB`}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center gap-2">
                        {!img.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleSetDefault(img.id)}
                            title="Als Standard-Boot festlegen"
                            className="p-1.5 text-slate-400 hover:text-[#0067C0] dark:text-[#4CC2FF] rounded"
                          >
                            <Star className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleImage(img.id)}
                          className={`text-xs font-semibold ${
                            img.enabled
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {img.enabled ? 'Aktiv' : 'Aus'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: SECURE BOOT CHAIN & MOK CERTIFICATES */}
      {tab === 'secureboot' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                UEFI Secure Boot Vertrauenskette (Chain of Trust)
              </h3>
            </div>

            <ol className="space-y-3 text-xs">
              <li className="p-3.5 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  1. UEFI Firmware → Microsoft 3rd Party UEFI CA
                </div>
                <p className="mt-1 text-slate-500 dark:text-slate-400 font-mono">
                  Lädt {pxe.shimBinary} per TFTP/HTTP (RFC 4578 Client-Arch Option 93 = 0x07).
                </p>
              </li>
              <li className="p-3.5 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  2. Shim Bootloader → MOK-Verifikation ({pxe.grubSignedBinary})
                </div>
                <p className="mt-1 text-slate-500 dark:text-slate-400 font-mono">
                  Verifiziert signiertes GRUB-Binary &amp; MOK-Datenbank (mokutil --import MOK.der).
                </p>
              </li>
              <li className="p-3.5 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  3. GRUB2 UEFI → Signierte Kernel / Chainloader (HTTP Boot)
                </div>
                <p className="mt-1 text-slate-500 dark:text-slate-400 font-mono">
                  Lädt Kernel via {pxe.httpBootBaseUrl} mit erzwungener Signaturprüfung (check_signatures=enforce).
                </p>
              </li>
            </ol>
          </section>

          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Machine Owner Key (MOK) Verwaltung
                </h3>
              </div>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {pxe.mokKeyEnrolled ? 'Aktiv & Signierbereit' : 'Nicht erstellt'}
              </span>
            </div>

            <dl className="divide-y divide-slate-100 dark:divide-white/[0.07] text-xs">
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">Zertifikat CN</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {pxe.mokCertCn}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">SHA-1 Fingerabdruck</dt>
                <dd className="font-mono text-slate-700 dark:text-slate-300 text-right break-all">
                  {pxe.mokCertFingerprint}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">Gültig bis</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {pxe.mokCertExpires}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">Enroll-URL für Clients</dt>
                <dd className="font-mono text-[#0067C0] dark:text-[#4CC2FF]">{pxe.httpBootBaseUrl}/MOK.der</dd>
              </div>
            </dl>

            <div className="pt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRotateMok}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
              >
                Neues MOK-Zertifikat erzeugen
              </button>
              <button
                type="button"
                onClick={() => {
                  const script = [
                    '#!/usr/bin/env bash',
                    '# ArctisOS UEFI Secure Boot MOK Enrollment Helper',
                    'set -euo pipefail',
                    `# CN: ${pxe.mokCertCn}`,
                    `# Fingerprint: ${pxe.mokCertFingerprint}`,
                    'mkdir -p /etc/arctis-mok',
                    'openssl req -newkey rsa:4096 -nodes -keyout /etc/arctis-mok/MOK.key -new -x509 -sha256 -days 3650 -subj "/CN=ArctisOS-MOK/" -out /etc/arctis-mok/MOK.crt',
                    'openssl x509 -outform DER -in /etc/arctis-mok/MOK.crt -out /etc/arctis-mok/MOK.der',
                    'echo "MOK.der erzeugt. Auf Clients ausführen: mokutil --import MOK.der"',
                  ].join('\n');
                  const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'arctisos-mok-setup.sh';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  URL.revokeObjectURL(url);
                  onNotify('MOK-Erzeugungs- & Enroll-Skript (arctisos-mok-setup.sh) heruntergeladen.');
                }}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
              >
                MOK Setup-Skript laden
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: DNSMASQ & GRUB CONFIG */}
      {connectionMode !== 'live-host' && tab === 'configs' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg">
              <button
                type="button"
                onClick={() => setCfgFile('dnsmasq')}
                className={`px-3 py-1.5 text-xs font-mono rounded-md ${
                  cfgFile === 'dnsmasq'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                /etc/dnsmasq.d/archvault-pxe-secureboot.conf
              </button>
              <button
                type="button"
                onClick={() => setCfgFile('grub')}
                className={`px-3 py-1.5 text-xs font-mono rounded-md ${
                  cfgFile === 'grub'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {pxe.tftpRoot}/grub/grub.cfg
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(cfgOutput);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Kopiert' : 'Kopieren'}
              </button>
            </div>
          </div>
          <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1] max-h-[460px]">
            {cfgOutput}
          </pre>
        </section>
      )}

      {/* Modal: Add Boot Image */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Neues PXE / UEFI Secure Boot Image registrieren
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateImage} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Menü-Bezeichnung
                  </label>
                  <input
                    type="text"
                    required
                    value={imgName}
                    onChange={(e) => setImgName(e.target.value)}
                    placeholder="z. B. Debian 13 Bookworm Netinstall"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    System-Familie
                  </label>
                  <select
                    value={imgFamily}
                    onChange={(e) => setImgFamily(e.target.value as PxeBootImage['osFamily'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="Arch Linux">Arch Linux</option>
                    <option value="Proxmox VE">Proxmox VE</option>
                    <option value="VMware ESXi">VMware ESXi</option>
                    <option value="Ubuntu / Debian">Ubuntu / Debian</option>
                    <option value="Windows PE">Windows PE</option>
                    <option value="Diagnose / Rescue">Diagnose / Rescue</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ISO-Quellpfad auf dem NAS
                </label>
                <input
                  type="text"
                  value={imgIso}
                  onChange={(e) => setImgIso(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kernel / EFI Binary
                  </label>
                  <input
                    type="text"
                    value={imgKernel}
                    onChange={(e) => setImgKernel(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Initrd / Boot-Config
                  </label>
                  <input
                    type="text"
                    value={imgInitrd}
                    onChange={(e) => setImgInitrd(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Kernel Boot-Parameter
                </label>
                <input
                  type="text"
                  value={imgParams}
                  onChange={(e) => setImgParams(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={imgSignNow}
                  onChange={(e) => setImgSignNow(e.target.checked)}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Kernel automatisch mit MOK-Zertifikat signieren (sbsign)</span>
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  Image registrieren
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
