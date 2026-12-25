import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  HardDrive,
  Lock,
  Power,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Unplug,
  Usb,
} from 'lucide-react';
import { UsbIpDevice, UsbIpStatus } from '../../types/nas';
import {
  bindLiveUsbIpDevice,
  fetchLiveUsbIpStatus,
  LiveConnectionMode,
  toggleLiveUsbIpDaemon,
  unbindLiveUsbIpDevice,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface UsbIpPanelProps {
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  hostIpFallback?: string;
  initialViewMode?: DualViewMode;
}

const PREVIEW_USBIP_DEVICES: UsbIpDevice[] = [
  {
    busId: '2-1',
    vidPid: '0781:5583',
    vendor: 'SanDisk',
    product: 'Ultra Fit USB 3.2 Flash Drive 128 GB',
    serial: '4C530001090822109451',
    speedMbps: 5000,
    devicePath: '/dev/sdk',
    sizeGb: 119.2,
    removable: true,
    mounted: false,
    mountpoints: [],
    partitions: [{ path: '/dev/sdk1', mountpoint: '', fstype: 'exfat' }],
    bound: true,
    isSystemDisk: false,
  },
  {
    busId: '2-3',
    vidPid: '04e8:61f5',
    vendor: 'Samsung',
    product: 'Portable SSD T7 Shield 2 TB',
    serial: 'S6XNNS0T418922F',
    speedMbps: 10000,
    devicePath: '/dev/sdl',
    sizeGb: 1863.0,
    removable: true,
    mounted: true,
    mountpoints: ['/mnt/import/sdl1'],
    partitions: [{ path: '/dev/sdl1', mountpoint: '/mnt/import/sdl1', fstype: 'ntfs' }],
    bound: false,
    isSystemDisk: false,
  },
  {
    busId: '1-4',
    vidPid: '0951:1666',
    vendor: 'Kingston',
    product: 'DataTraveler 3.0 (ArctisOS Boot-Stick)',
    serial: '0019E06B9C88F0B1',
    speedMbps: 5000,
    devicePath: '/dev/sda',
    sizeGb: 32.0,
    removable: true,
    mounted: true,
    mountpoints: ['/boot'],
    partitions: [{ path: '/dev/sda1', mountpoint: '/boot', fstype: 'vfat' }],
    bound: false,
    isSystemDisk: true,
  },
];

export const UsbIpPanel: React.FC<UsbIpPanelProps> = ({
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  hostIpFallback = '10.11.0.212',
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [loading, setLoading] = useState(false);
  const [busyBusId, setBusyBusId] = useState<string | null>(null);
  const [busyDaemon, setBusyDaemon] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [autoUnmount, setAutoUnmount] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [status, setStatus] = useState<UsbIpStatus>(() => ({
    ok: true,
    hostIp: hostIpFallback,
    port: 3240,
    daemonActive: !isLiveHost,
    modules: { usbipCore: !isLiveHost, usbipHost: !isLiveHost },
    tools: { usbipInstalled: !isLiveHost, usbipdInstalled: !isLiveHost },
    devices: isLiveHost ? [] : PREVIEW_USBIP_DEVICES,
  }));

  const refreshLive = useCallback(async () => {
    if (!isLiveHost) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const next = await fetchLiveUsbIpStatus(adminToken);
      setStatus(next);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setErrorMsg('Admin-Anmeldung erforderlich, um USB-over-IP Geräte auszulesen.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'USB-over-IP Status fehlgeschlagen.');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLiveHost, onRequireAuth]);

  useEffect(() => {
    if (isLiveHost) {
      void refreshLive();
    }
  }, [isLiveHost, refreshLive]);

  const handleToggleDaemon = async () => {
    const nextEnable = !status.daemonActive;
    if (!isLiveHost) {
      setStatus((prev) => ({
        ...prev,
        daemonActive: nextEnable,
        modules: { usbipCore: nextEnable, usbipHost: nextEnable },
      }));
      onNotify(
        nextEnable
          ? 'USB-over-IP Daemon (usbipd, TCP 3240) aktiviert.'
          : 'USB-over-IP Daemon (usbipd) gestoppt.'
      );
      return;
    }
    setBusyDaemon(true);
    setErrorMsg(null);
    try {
      const res = await toggleLiveUsbIpDaemon(adminToken, nextEnable);
      onNotify(res.message);
      await refreshLive();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'Fehler beim Steuern von usbipd.';
        setErrorMsg(msg);
        onNotify(msg);
      }
    } finally {
      setBusyDaemon(false);
    }
  };

  const handleBindToggle = async (dev: UsbIpDevice) => {
    if (dev.isSystemDisk) {
      onNotify('System- oder Boot-USB-Datenträger sind hart gesperrt und dürfen nicht per USB/IP abgetrennt werden.');
      return;
    }
    if (!isLiveHost) {
      setStatus((prev) => ({
        ...prev,
        daemonActive: dev.bound ? prev.daemonActive : true,
        devices: prev.devices.map((d) =>
          d.busId === dev.busId
            ? {
                ...d,
                bound: !d.bound,
                mounted: dev.bound ? d.mounted : false,
                mountpoints: dev.bound ? d.mountpoints : [],
              }
            : d
        ),
      }));
      onNotify(
        dev.bound
          ? `USB-Gerät ${dev.busId} (${dev.product}) getrennt und wieder lokal eingebunden.`
          : `USB-Gerät ${dev.busId} (${dev.product}) über USB-over-IP (TCP 3240) freigegeben.`
      );
      return;
    }
    setBusyBusId(dev.busId);
    setErrorMsg(null);
    try {
      const res = dev.bound
        ? await unbindLiveUsbIpDevice(adminToken, dev.busId)
        : await bindLiveUsbIpDevice(adminToken, dev.busId, autoUnmount);
      onNotify(res.message);
      await refreshLive();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'USB/IP-Aktion fehlgeschlagen.';
        setErrorMsg(msg);
        onNotify(msg);
      }
    } finally {
      setBusyBusId(null);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedCmd(id);
    onNotify('Client-Befehl in die Zwischenablage kopiert.');
    window.setTimeout(() => setCopiedCmd(null), 1600);
  };

  const boundDevices = status.devices.filter((d) => d.bound);
  const effectiveHostIp = status.hostIp && status.hostIp !== '0.0.0.0' ? status.hostIp : hostIpFallback;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="USB/IP Netzwerk-Durchreichung Studio"
        subtitle="Hardware-USB-Geräte (Dongles, YubiKeys, Zigbee-Sticks, Laufwerke) sicher über TCP 3240 an VMs und Workstations durchreichen — mit Boot-Stick-Schutz."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-usbip-studio-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — USB/IP Durchreichungs- & Sicherheitsbericht',
            `Daemon (usbipd): ${status.daemonActive ? 'aktiv' : 'gestoppt'} · Host: ${effectiveHostIp}:${status.port}`,
            `Kernel-Module: usbip-core=${status.modules.usbipCore}, usbip-host=${status.modules.usbipHost}`,
            `Freigegebene Geräte: ${boundDevices.length}/${status.devices.length} (Auto-Unmount=${autoUnmount ? 'ja' : 'nein'})`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'usbipd Server',
            value: status.daemonActive ? 'AKTIV' : 'GESTOPPT',
            sublabel: `${effectiveHostIp}:${status.port}`,
            tone: status.daemonActive ? 'ok' : 'warn',
          },
          {
            label: 'Freigegebene Geräte',
            value: `${boundDevices.length}/${status.devices.length}`,
            sublabel: `${status.devices.filter((d) => d.isSystemDisk).length} Boot-Geräte geschützt`,
          },
          {
            label: 'Kernel-Module',
            value: status.modules.usbipHost ? 'Geladen' : 'Inaktiv',
            sublabel: 'usbip-core · usbip-host',
            tone: status.modules.usbipHost ? 'ok' : 'warn',
          },
          {
            label: 'Auto-Unmount Schutz',
            value: autoUnmount ? 'Aktiv' : 'Manuell',
            sublabel: 'Verhindert Dateisystem-Korruption',
            tone: autoUnmount ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'usbip-tpl-safe',
            title: 'Sicherer Start mit Auto-Unmount',
            description: 'Aktiviert den Auto-Unmount-Schutz und schaltet usbipd auf Port 3240 bereit.',
            actionLabel: status.daemonActive ? 'Status aktualisieren' : 'usbipd sicher starten',
            onApply: () => {
              setAutoUnmount(true);
              if (!status.daemonActive) {
                void handleToggleDaemon();
              } else {
                onNotify('USB/IP läuft aktiv mit Auto-Unmount- & Boot-Stick-Schutz.');
              }
            },
          },
          {
            id: 'usbip-tpl-unbind-all',
            title: 'Alle USB/IP-Freigaben trennen',
            description: 'Gibt sämtliche über das Netzwerk gebundenen USB-Geräte sicher an den Host zurück.',
            actionLabel: 'Alle freigeben',
            onApply: () => {
              if (boundDevices.length === 0) {
                onNotify('Derzeit sind keine USB-Geräte per USB/IP gebunden.');
                return;
              }
              if (!isLiveHost) {
                setStatus((prev) => ({
                  ...prev,
                  devices: prev.devices.map((d) => ({ ...d, bound: false })),
                }));
                onNotify(`${boundDevices.length} USB/IP-Gerät(e) sauber vom Netzwerk getrennt.`);
              } else {
                void handleBindToggle(boundDevices[0]);
              }
            },
          },
          {
            id: 'usbip-tpl-client-cmd',
            title: 'Linux-Client Attach-Befehl kopieren',
            description: 'Kopiert den fertigen usbip list/attach Befehl für den Ziel-Client.',
            actionLabel: 'Client-Befehl kopieren',
            onApply: () =>
              handleCopy(
                'tpl-client',
                `sudo modprobe vhci-hcd && sudo usbip list -r ${effectiveHostIp}`
              ),
          },
        ]}
        expertChecks={[
          {
            id: 'usbip-chk-mods',
            title: 'USB/IP Kernel-Module prüfen',
            description: 'Verifiziert, dass usbip_core und usbip_host im Kernel aktiv sind.',
            command: 'lsmod | grep usbip',
          },
          {
            id: 'usbip-chk-local',
            title: 'Lokale USB-Bus-IDs listen',
            description: 'Zeigt alle exportierbaren USB-Geräte samt Bus-ID und VID:PID.',
            command: 'sudo usbip list -l',
          },
          {
            id: 'usbip-chk-port',
            title: 'TCP-Port 3240 (LAN-Bindung) prüfen',
            description: 'Stellt sicher, dass usbipd nur im vertrauenswürdigen Subnetz erreichbar ist.',
            command: 'sudo ss -tlnp | grep 3240',
          },
          {
            id: 'usbip-chk-attach',
            title: 'Remote-Client Verbindungstest',
            description: 'Listet freigegebene Geräte auf dem NAS von einem Linux-Client aus.',
            command: `sudo usbip list -r ${effectiveHostIp}`,
          },
        ]}
      />
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>USB/IP Server (usbipd)</span>
            <Usb className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div
            className={`mt-1.5 text-2xl font-mono font-semibold ${
              status.daemonActive
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {status.daemonActive ? 'AKTIV' : 'GESTOPPT'}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500">
            TCP Port {status.port} · {effectiveHostIp}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Freigegebene USB-Laufwerke</span>
            <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {boundDevices.length} / {status.devices.length}
          </div>
          <p className="mt-1 text-xs text-slate-500">USB-Sticks &amp; Wechsellaufwerke</p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Kernel-Module</span>
            <Terminal className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1.5 text-sm font-mono font-semibold text-slate-900 dark:text-white">
            usbip-core: {status.modules.usbipCore ? 'geladen' : 'aus'}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500">
            usbip-host: {status.modules.usbipHost ? 'geladen' : 'aus'}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Boot-Datenträger-Schutz</span>
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-emerald-700 dark:text-emerald-400">
            GESICHERT
          </div>
          <p className="mt-1 text-xs text-slate-500">
            System-/Boot-USB automatisch blockiert
          </p>
        </div>
      </div>

      {/* Main USB-over-IP Section */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              USB-over-IP Anschluss (USB-Sticks &amp; USB-Wechsellaufwerke)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-3xl">
              Reicht lokal am NAS angeschlossene USB-Sticks und externe USB-Festplatten direkt per{' '}
              <span className="font-mono">usbipd</span> (TCP 3240) über das Netzwerk an Linux-, Proxmox-, VM- oder Windows-Clients weiter — so als steckten sie physisch am Zielrechner.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mr-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoUnmount}
                onChange={(e) => setAutoUnmount(e.target.checked)}
                className="accent-[#0077e6]"
              />
              Vor Bind automatisch aushängen
            </label>
            <button
              type="button"
              onClick={() => void refreshLive()}
              disabled={loading || !isLiveHost}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              USB-Bus scannen
            </button>
            <button
              type="button"
              onClick={() => void handleToggleDaemon()}
              disabled={busyDaemon}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                status.daemonActive
                  ? 'border border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-400 hover:bg-red-500/10'
                  : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {status.daemonActive ? 'usbipd stoppen' : 'usbipd starten'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isLiveHost && !status.tools.usbipInstalled && (
          <div className="mx-6 mt-4 p-3.5 rounded-lg bg-amber-50 dark:bg-[#141008] border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
            Das Arch-Linux-Paket <span className="font-mono font-semibold">usbip</span> ist noch nicht installiert.
            Installation auf dem Host: <span className="font-mono">pacman -S --needed usbip</span>
          </div>
        )}

        <div className="overflow-x-auto mt-2">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
              <tr>
                <th className="py-3 px-6 font-medium">USB Bus-ID &amp; VID:PID</th>
                <th className="py-3 px-4 font-medium">USB-Stick / Wechsellaufwerk</th>
                <th className="py-3 px-4 font-medium">Blockgerät &amp; Größe</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-6 font-medium text-right">USB-over-IP Aktion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {status.devices.map((dev) => {
                const isBusy = busyBusId === dev.busId;
                return (
                  <tr
                    key={dev.busId}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3.5 px-6 font-mono">
                      <div className="font-semibold text-slate-900 dark:text-white">{dev.busId}</div>
                      <div className="text-[11px] text-slate-500">
                        {dev.vidPid} · {dev.speedMbps >= 5000 ? `${dev.speedMbps / 1000} Gbps` : `${dev.speedMbps} Mbps`}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {dev.vendor} {dev.product}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        S/N: {dev.serial}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums">
                      <div className="text-slate-900 dark:text-slate-100">
                        {dev.devicePath || 'Gebunden an usbip-host'}
                        {dev.sizeGb > 0 ? ` · ${dev.sizeGb >= 1000 ? `${(dev.sizeGb / 1000).toFixed(2)} TB` : `${dev.sizeGb} GB`}` : ''}
                      </div>
                      {dev.mounted && dev.mountpoints.length > 0 && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400">
                          Lokal eingehängt: {dev.mountpoints.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {dev.isSystemDisk ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                          <Lock className="w-3.5 h-3.5" />
                          SYSTEM / BOOT GESPERRT
                        </span>
                      ) : dev.bound ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          ÜBER IP FREIGEGEBEN
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Lokal am NAS</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      {dev.isSystemDisk ? (
                        <span className="text-[11px] text-slate-400">Geschützt</span>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleBindToggle(dev)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                            dev.bound
                              ? 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                              : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white'
                          }`}
                        >
                          {dev.bound ? (
                            <>
                              <Unplug className="w-3.5 h-3.5" />
                              {isBusy ? 'Trenne...' : 'Unbind (Lokal)'}
                            </>
                          ) : (
                            <>
                              <Usb className="w-3.5 h-3.5" />
                              {isBusy ? 'Binde...' : 'Über IP freigeben'}
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {status.devices.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Keine angeschlossenen USB-Sticks oder USB-Wechsellaufwerke erkannt.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Client Attach Commands */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Client-Verbindung (Linux &amp; Windows) — USB-over-IP einhängen
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verbinden Sie freigegebene USB-Sticks oder Wechsellaufwerke auf beliebigen Linux- oder Windows-Rechnern im LAN.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {(() => {
            const sampleBus = boundDevices[0]?.busId || status.devices.find((d) => !d.isSystemDisk)?.busId || '2-1';
            const linuxCmd = `sudo modprobe vhci-hcd\nsudo usbip list -r ${effectiveHostIp}\nsudo usbip attach -r ${effectiveHostIp} -b ${sampleBus}`;
            const winCmd = `# Windows Client (usbip-win2):\nusbip.exe list -r ${effectiveHostIp}\nusbip.exe attach -r ${effectiveHostIp} -b ${sampleBus}`;
            return (
              <>
                <div className="border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                  <div className="px-4 py-2 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Linux / Proxmox VE Client (vhci-hcd)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('linux', linuxCmd)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.14] text-[11px]"
                    >
                      {copiedCmd === 'linux' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedCmd === 'linux' ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="p-3.5 font-mono text-[11px] bg-[#090B0E] text-slate-200 overflow-x-auto">
                    {linuxCmd}
                  </pre>
                </div>

                <div className="border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                  <div className="px-4 py-2 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Windows 10/11 / Server Client (usbip-win2)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('win', winCmd)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.14] text-[11px]"
                    >
                      {copiedCmd === 'win' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedCmd === 'win' ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="p-3.5 font-mono text-[11px] bg-[#090B0E] text-slate-200 overflow-x-auto">
                    {winCmd}
                  </pre>
                </div>
              </>
            );
          })()}
        </div>
      </section>
    </div>
  );
};
