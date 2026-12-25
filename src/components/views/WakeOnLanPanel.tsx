import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Laptop,
  Monitor,
  Plus,
  Power,
  RefreshCw,
  Server,
  Trash2,
  Tv,
  Wifi,
} from 'lucide-react';
import {
  fetchLiveWolStatus,
  LiveConnectionMode,
  saveLiveWolDevice,
  wakeLiveWolDevice,
  WolDevice,
  WolStatus,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface WakeOnLanPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

const PREVIEW_WOL_STATUS: WolStatus = {
  ok: true,
  devices: [
    {
      id: 'wol-prev-1',
      name: 'Arbeitszimmer-PC',
      mac: 'D8:BB:C1:42:9A:10',
      ip: '192.168.178.42',
      broadcast: '255.255.255.255',
      port: 9,
      deviceType: 'pc',
      scheduleEnabled: true,
      scheduleTime: '07:45',
      scheduleDays: ['Mo', 'Di', 'Mi', 'Do', 'Fr'],
      lastWakeAt: new Date(Date.now() - 3600_000 * 6).toISOString(),
      online: true,
      latencyMs: 0.7,
    },
    {
      id: 'wol-prev-2',
      name: 'Backup-Server Keller',
      mac: 'A4:5E:60:C1:88:03',
      ip: '192.168.178.55',
      broadcast: '255.255.255.255',
      port: 9,
      deviceType: 'server',
      scheduleEnabled: false,
      scheduleTime: '03:00',
      scheduleDays: ['So'],
      lastWakeAt: null,
      online: false,
      latencyMs: null,
    },
  ],
  history: [
    {
      id: 'wol-prev-run-1',
      deviceName: 'Arbeitszimmer-PC',
      mac: 'D8:BB:C1:42:9A:10',
      broadcast: '255.255.255.255',
      port: 9,
      sentAt: new Date(Date.now() - 3600_000 * 6).toISOString(),
      trigger: 'Zeitplan',
    },
  ],
  discoveredNeighbors: [
    { ip: '192.168.178.64', mac: 'B0:41:6F:12:33:9E', iface: 'eth0', state: 'REACHABLE' },
  ],
  timerInstalled: true,
  timerActive: true,
};

function DeviceIcon({ type }: { type: WolDevice['deviceType'] }) {
  if (type === 'server') return <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />;
  if (type === 'tv') return <Tv className="w-4 h-4 text-purple-500" />;
  if (type === 'mac') return <Laptop className="w-4 h-4 text-slate-600 dark:text-slate-300" />;
  return <Monitor className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />;
}

export const WakeOnLanPanel: React.FC<WakeOnLanPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<WolStatus | null>(isLive ? null : PREVIEW_WOL_STATUS);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add device form
  const [name, setName] = useState('');
  const [mac, setMac] = useState('');
  const [ip, setIp] = useState('');
  const [deviceType, setDeviceType] = useState<WolDevice['deviceType']>('pc');
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleTime, setScheduleTime] = useState('07:30');
  const [scheduleDays, setScheduleDays] = useState<string[]>(['Mo', 'Di', 'Mi', 'Do', 'Fr']);

  const loadStatus = useCallback(async (withPing = false) => {
    if (!isLive) {
      setStatus(PREVIEW_WOL_STATUS);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveWolStatus(adminToken, withPing);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Wake-on-LAN konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  const handleWake = async (dev: WolDevice) => {
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              devices: prev.devices.map((d) =>
                d.id === dev.id ? { ...d, online: true, latencyMs: 1.2, lastWakeAt: new Date().toISOString() } : d
              ),
              history: [
                {
                  id: `wol-prev-w-${Date.now()}`,
                  deviceName: dev.name,
                  mac: dev.mac,
                  broadcast: dev.broadcast,
                  port: dev.port,
                  sentAt: new Date().toISOString(),
                  trigger: 'Manuell',
                },
                ...prev.history,
              ],
            }
          : prev
      );
      onNotify(`Magic Packet (102 Bytes) an ${dev.name} (${dev.mac}) gesendet (Vorschau).`);
      return;
    }
    setBusyId(dev.id);
    setError(null);
    try {
      const res = await wakeLiveWolDevice(adminToken, { id: dev.id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Aufwecken fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLive) {
      const newDev: WolDevice = {
        id: `wol-prev-${Date.now()}`,
        name: name.trim() || 'Heimnetz-PC',
        mac: mac.trim().toUpperCase(),
        ip: ip.trim(),
        broadcast: '255.255.255.255',
        port: 9,
        deviceType,
        scheduleEnabled,
        scheduleTime,
        scheduleDays,
        lastWakeAt: null,
        online: null,
        latencyMs: null,
      };
      setStatus((prev) => (prev ? { ...prev, devices: [...prev.devices, newDev] } : prev));
      setName('');
      setMac('');
      setIp('');
      onNotify(`Gerät "${newDev.name}" gespeichert (Vorschau).`);
      return;
    }
    setBusyId('add');
    setError(null);
    try {
      const res = await saveLiveWolDevice(adminToken, {
        name,
        mac,
        ip,
        deviceType,
        scheduleEnabled,
        scheduleTime,
        scheduleDays,
      });
      setStatus(res.status);
      setName('');
      setMac('');
      setIp('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Gerät konnte nicht gespeichert werden.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, devices: prev.devices.filter((d) => d.id !== id) } : prev));
      onNotify('Gerät entfernt (Vorschau).');
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      const res = await saveLiveWolDevice(adminToken, { deleteId: id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleDay = (day: string) => {
    setScheduleDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const wolDevices = status?.devices || [];
  const wolOnlineCount = wolDevices.filter((d) => d.online === true).length;
  const wolScheduledCount = wolDevices.filter((d) => d.scheduleEnabled).length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Wake-on-LAN Schaltzentrale & Zeitplan-Wecker"
        subtitle="102-Byte Magic Packets, Live-ICMP-Ping-Status, ARP-Heimnetz-Erkennung und automatisierte Weck-Zeitpläne."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-wol-fleet-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Wake-on-LAN Flottenbericht',
            `Gespeicherte Geräte: ${wolDevices.length} (${wolOnlineCount} online)`,
            `Zeitplan-Geräte: ${wolScheduledCount} · Timer: ${status?.timerActive ? 'aktiv' : 'inaktiv'}`,
            `Erkannte ARP-Nachbarn: ${status?.discoveredNeighbors.length ?? 0}`,
            ...wolDevices.map(
              (d) => `- ${d.name} (${d.mac} / ${d.ip || 'ohne IP'}) · ${d.online ? 'Online' : 'Standby'} · Zeitplan: ${d.scheduleEnabled ? `${d.scheduleDays.join(',')} ${d.scheduleTime}` : 'Aus'}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'WoL-Geräte',
            value: String(wolDevices.length),
            sublabel: `${wolOnlineCount} aktuell online`,
            tone: wolOnlineCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'Weck-Zeitpläne',
            value: String(wolScheduledCount),
            sublabel: status?.timerActive ? 'Timer aktiv' : 'Timer inaktiv',
            tone: status?.timerActive ? 'ok' : 'warn',
          },
          {
            label: 'ARP-Nachbarn',
            value: String(status?.discoveredNeighbors.length ?? 0),
            sublabel: 'im LAN entdeckt',
          },
          {
            label: 'Magic Packets',
            value: String(status?.history.length ?? 0),
            sublabel: 'gesendete Signale',
          },
        ]}
        templates={[
          {
            id: 'tpl-wol-ping',
            title: 'Heimnetz-Ping-Prüfung',
            description: 'Prüft die Live-Erreichbarkeit und Latenz aller gespeicherten Wake-on-LAN-Geräte.',
            actionLabel: 'Alle anpingen',
            onApply: () => void loadStatus(true),
          },
          {
            id: 'tpl-wol-wake-offline',
            title: 'Offline-Backup-Host wecken',
            description: 'Sendet sofort ein 102-Byte Magic Packet an das erste derzeit im Standby befindliche Gerät.',
            actionLabel: 'Jetzt wecken',
            onApply: () => {
              const target = wolDevices.find((d) => d.online === false) || wolDevices[0];
              if (target) {
                void handleWake(target);
              } else {
                onNotify('Noch kein WoL-Gerät gespeichert — lege unten ein Gerät an.');
              }
            },
          },
          {
            id: 'tpl-wol-workday',
            title: 'Werktags-Weckvorlage (Mo–Fr 07:30)',
            description: 'Füllt das Formular mit einem automatischen Werktags-Zeitplan für Arbeits-PCs oder Backup-Server vor.',
            actionLabel: 'Vorlage laden',
            onApply: () => {
              setScheduleEnabled(true);
              setScheduleTime('07:30');
              setScheduleDays(['Mo', 'Di', 'Mi', 'Do', 'Fr']);
              onNotify('Werktags-Weckvorlage (Mo–Fr 07:30 Uhr) im Formular aktiviert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-wol-ethtool',
            title: 'NIC Wake-on-LAN-Modus prüfen',
            description: 'Verifiziert, dass die Netzwerkkarte Magic-Packet-Wecken (g) unterstützt.',
            command: 'sudo ethtool eth0 | grep -i wake-on',
          },
          {
            id: 'chk-wol-neigh',
            title: 'ARP-/NDP-Nachbartabelle auslesen',
            description: 'Listet erkannte IP- und MAC-Adressen im lokalen Netzwerksegment.',
            command: 'ip neigh show',
          },
          {
            id: 'chk-wol-send',
            title: 'Magic Packet manuell per CLI senden',
            description: 'Sendet ein UDP-Port-9-Magic-Packet direkt über das Arch-CLI.',
            command: 'wol AA:BB:CC:DD:EE:FF',
          },
        ]}
      />
      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2">
            <Power className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Wake-on-LAN Schaltzentrale fürs Heimnetz
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Wecke ausgeschaltete PCs, Workstations, Backup-Server oder Smart-TVs per 1-Klick oder Zeitplan aus dem Heimnetz oder unterwegs über VPN — direkt mit echten 102-Byte-Magic-Packets und Live-Erreichbarkeitsprüfung (Ping).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadStatus(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
          >
            <Activity className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Alle per Ping prüfen
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Saved Devices Grid */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Gespeicherte Geräte ({status?.devices.length ?? 0})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Zeitplan-Dienst: {status?.timerActive ? 'aktiv' : 'inaktiv'}
          </span>
        </div>

        {!status || status.devices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            Noch keine Geräte angelegt. Füge unten einen PC per MAC-Adresse hinzu oder übernimm ein erkanntes Gerät aus deinem Heimnetz.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status.devices.map((dev) => (
              <div key={dev.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <DeviceIcon type={dev.deviceType} />
                    <span className="font-semibold text-slate-900 dark:text-white">{dev.name}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">{dev.mac}</span>
                    {dev.ip && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">{dev.ip}</span>
                      </>
                    )}
                    <span className="text-slate-400">·</span>
                    <span className={
                      dev.online === true
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : dev.online === false
                        ? 'text-slate-500 dark:text-slate-400'
                        : 'text-slate-400'
                    }>
                      {dev.online === true
                        ? `Online${dev.latencyMs ? ` (${dev.latencyMs} ms)` : ''}`
                        : dev.online === false
                        ? 'Offline / Standby'
                        : 'Status unbekannt'}
                    </span>
                  </div>
                  <div className="pl-6 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {dev.scheduleEnabled
                      ? `Weck-Zeitplan: ${dev.scheduleDays.join(', ')} um ${dev.scheduleTime} Uhr`
                      : 'Nur manuelles Wecken'}
                    {dev.lastWakeAt ? ` · Zuletzt geweckt: ${new Date(dev.lastWakeAt).toLocaleString('de-DE')}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === dev.id}
                    onClick={() => void handleWake(dev)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white whitespace-nowrap disabled:opacity-50"
                  >
                    <Power className="w-3.5 h-3.5" />
                    {busyId === dev.id ? 'Sende...' : 'Jetzt wecken'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === dev.id}
                    onClick={() => void handleDelete(dev.id)}
                    className="p-2 text-slate-400 hover:text-rose-500 rounded-lg border border-slate-200 dark:border-white/[0.12]"
                    title="Gerät entfernen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Device Form & Discovered LAN Neighbors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={(e) => void handleAddDevice(e)}
          className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3.5 text-xs"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Neues Gerät hinzufügen
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Gerätename</label>
              <input
                type="text"
                required
                placeholder="z. B. Wohnzimmer-PC"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Typ</label>
              <select
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value as WolDevice['deviceType'])}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              >
                <option value="pc">Windows / Linux PC</option>
                <option value="mac">Mac / Laptop</option>
                <option value="server">Zweit-Server / NAS</option>
                <option value="tv">Smart-TV / Media-Box</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">MAC-Adresse</label>
              <input
                type="text"
                required
                placeholder="AA:BB:CC:DD:EE:FF"
                value={mac}
                onChange={(e) => setMac(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Heimnetz-IP (für Ping)</label>
              <input
                type="text"
                placeholder="192.168.178.42"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
          </div>

          <div className="pt-1 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={scheduleEnabled}
                onChange={(e) => setScheduleEnabled(e.target.checked)}
              />
              <span>Automatisch nach Zeitplan aufwecken</span>
            </label>
            {scheduleEnabled && (
              <div className="flex flex-wrap items-center gap-2 pl-5">
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono text-slate-900 dark:text-slate-100"
                />
                <div className="flex items-center gap-1">
                  {WEEKDAYS.map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      className={`px-2 py-1 rounded text-[11px] font-medium ${
                        scheduleDays.includes(day)
                          ? 'bg-[#0067C0] text-white'
                          : 'bg-slate-100 dark:bg-[#161616] text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={busyId === 'add'}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Gerät speichern
          </button>
        </form>

        {/* Discovered LAN Neighbors + History */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Im Heimnetz erkannte Geräte ({status?.discoveredNeighbors.length ?? 0})
            </h3>
            <button
              type="button"
              onClick={() => void loadStatus(false)}
              className="text-xs text-[#0067C0] dark:text-[#4CC2FF] hover:underline inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Neu scannen
            </button>
          </div>
          <p className="text-slate-500 dark:text-slate-400">
            Klicke auf „Übernehmen“, um MAC- und IP-Adresse direkt ins Formular links einzufügen.
          </p>
          {!status || status.discoveredNeighbors.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400 py-3">Aktuell keine neuen ARP-Nachbarn sichtbar.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-44 overflow-y-auto">
              {status.discoveredNeighbors.map((n) => (
                <div key={n.mac} className="py-2 flex items-center justify-between gap-2">
                  <div className="font-mono">
                    <span className="text-slate-900 dark:text-slate-100">{n.ip}</span>
                    <span className="text-slate-400"> · </span>
                    <span className="text-slate-500 dark:text-slate-400">{n.mac}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMac(n.mac);
                      setIp(n.ip);
                      if (!name) setName(`Gerät ${n.ip}`);
                    }}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
                  >
                    Übernehmen
                  </button>
                </div>
              ))}
            </div>
          )}

          {status && status.history.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-1.5">
              <div className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                Letzte Weck-Signale
              </div>
              {status.history.slice(0, 5).map((h) => (
                <div key={h.id} className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    <strong className="text-slate-800 dark:text-slate-200">{h.deviceName}</strong> ({h.trigger})
                  </span>
                  <span className="font-mono tabular-nums">{new Date(h.sentAt).toLocaleString('de-DE')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
