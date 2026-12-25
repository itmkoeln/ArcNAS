import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  FileText,
  MonitorSmartphone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unplug,
  UserCheck,
} from 'lucide-react';
import {
  disconnectLiveNetworkGuardSession,
  fetchLiveNetworkGuardStatus,
  LiveConnectionMode,
  NetworkGuardActiveDevice,
  NetworkGuardStatus,
  saveLiveNetworkGuardTrust,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface NetworkGuardPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_NETWORK_GUARD: NetworkGuardStatus = {
  ok: true,
  collectedAt: new Date().toISOString(),
  config: {
    notifyOnUnknownDevice: true,
    trustedDevices: [
      {
        key: 'D8:BB:C1:42:9A:10',
        ip: '192.168.178.42',
        mac: 'D8:BB:C1:42:9A:10',
        label: 'Arbeitszimmer-PC',
        trustedAt: new Date(Date.now() - 86400_000 * 5).toISOString(),
      },
    ],
    events: [
      {
        id: 'guard-prev-1',
        kind: 'unknown_device',
        ip: '192.168.178.89',
        mac: '5C:F9:38:AA:12:40',
        message: 'Neues unbekanntes Gerät 192.168.178.89 (5C:F9:38:AA:12:40) greift per SMB zu.',
        createdAt: new Date(Date.now() - 900_000).toISOString(),
      },
    ],
  },
  activeDevices: [
    {
      key: 'D8:BB:C1:42:9A:10',
      ip: '192.168.178.42',
      mac: 'D8:BB:C1:42:9A:10',
      hostname: 'Arbeitszimmer-PC',
      trusted: true,
      protocols: ['SMB', 'WebGUI'],
      users: ['thomas'],
      shares: ['Dokumente', 'Fotos'],
      openFiles: [
        { path: '/srv/daten/Dokumente/Steuer_2026.pdf', mode: 'RW', pid: 14210 },
      ],
      disconnectTargets: [{ protocol: 'smb', pid: 14210, label: 'SMB PID 14210 (thomas)' }],
    },
    {
      key: '5C:F9:38:AA:12:40',
      ip: '192.168.178.89',
      mac: '5C:F9:38:AA:12:40',
      hostname: '192.168.178.89',
      trusted: false,
      protocols: ['SMB'],
      users: ['gast'],
      shares: ['Medien'],
      openFiles: [],
      disconnectTargets: [{ protocol: 'smb', pid: 14908, label: 'SMB PID 14908 (gast)' }],
    },
  ],
  activeWebSessionsCount: 1,
  counts: {
    totalDevices: 2,
    trustedDevices: 1,
    unknownDevices: 1,
    openFiles: 1,
  },
};

export const NetworkGuardPanel: React.FC<NetworkGuardPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<NetworkGuardStatus | null>(isLive ? null : PREVIEW_NETWORK_GUARD);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [labelEdits, setLabelEdits] = useState<Record<string, string>>({});

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_NETWORK_GUARD);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveNetworkGuardStatus(adminToken);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Geräte-Wächter konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleToggleNotify = async (nextVal: boolean) => {
    if (!isLive) {
      setStatus((prev) =>
        prev ? { ...prev, config: { ...prev.config, notifyOnUnknownDevice: nextVal } } : prev
      );
      onNotify(nextVal ? 'Push-Warnung für unbekannte Geräte aktiviert (Vorschau).' : 'Push-Warnung deaktiviert (Vorschau).');
      return;
    }
    setBusyKey('settings');
    setError(null);
    try {
      const res = await saveLiveNetworkGuardTrust(adminToken, {
        updateSettings: true,
        notifyOnUnknownDevice: nextVal,
      });
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Einstellung konnte nicht gespeichert werden.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTrustDevice = async (dev: NetworkGuardActiveDevice, trusted: boolean) => {
    const label = (labelEdits[dev.key] ?? dev.hostname).trim() || dev.ip;
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              activeDevices: prev.activeDevices.map((d) =>
                d.key === dev.key ? { ...d, trusted, hostname: trusted ? label : d.ip } : d
              ),
              counts: {
                ...prev.counts,
                trustedDevices: prev.activeDevices.filter((d) => (d.key === dev.key ? trusted : d.trusted)).length,
                unknownDevices: prev.activeDevices.filter((d) => !(d.key === dev.key ? trusted : d.trusted)).length,
              },
            }
          : prev
      );
      onNotify(trusted ? `"${label}" als bekanntes Gerät gespeichert (Vorschau).` : `Vertrauen entfernt (Vorschau).`);
      return;
    }
    setBusyKey(dev.key);
    setError(null);
    try {
      const res = await saveLiveNetworkGuardTrust(adminToken, {
        ip: dev.ip,
        mac: dev.mac || '',
        label,
        trusted,
      });
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Vertrauensstatus konnte nicht geändert werden.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDisconnect = async (dev: NetworkGuardActiveDevice, target: { protocol: 'smb' | 'ssh'; pid: number; label: string }) => {
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              activeDevices: prev.activeDevices.filter((d) => d.key !== dev.key),
              counts: {
                ...prev.counts,
                totalDevices: Math.max(0, prev.counts.totalDevices - 1),
              },
            }
          : prev
      );
      onNotify(`${target.protocol.toUpperCase()}-Verbindung von ${dev.hostname} getrennt (Vorschau).`);
      return;
    }
    setBusyKey(`${dev.key}-${target.pid}`);
    setError(null);
    try {
      const res = await disconnectLiveNetworkGuardSession(adminToken, {
        protocol: target.protocol,
        pid: target.pid,
        ip: dev.ip,
      });
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Trennen fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const guardCounts = status?.counts || { totalDevices: 0, trustedDevices: 0, unknownDevices: 0, openFiles: 0 };

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Netzwerk- & Geräte-Wächter Studio"
        subtitle="Echtzeit-Transparenz über alle SMB-, NFS-, SSH- und VPN-Clients inklusive geöffneter Dateien, Geräte-Trust und 1-Klick-Trennung."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-network-guard-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Netzwerk- & Geräte-Wächter Audit',
            `Aktive Geräte: ${guardCounts.totalDevices} (Bekannt: ${guardCounts.trustedDevices}, Unbekannt: ${guardCounts.unknownDevices})`,
            `Geöffnete Dateien: ${guardCounts.openFiles} · Push bei Fremdgerät: ${status?.config.notifyOnUnknownDevice ? 'Aktiv' : 'Aus'}`,
            ...(status?.activeDevices || []).map(
              (d) => `- ${d.hostname} (${d.ip}${d.mac ? ` / ${d.mac}` : ''}) [${d.trusted ? 'BEKANNT' : 'UNBEKANNT'}] · ${d.protocols.join('/')}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktive Clients',
            value: String(guardCounts.totalDevices),
            sublabel: `${guardCounts.trustedDevices} vertrauenswürdig`,
          },
          {
            label: 'Unbekannte Geräte',
            value: String(guardCounts.unknownDevices),
            sublabel: guardCounts.unknownDevices > 0 ? 'Prüfung nötig' : 'Keine Fremdzugriffe',
            tone: guardCounts.unknownDevices > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Geöffnete Dateien',
            value: String(guardCounts.openFiles),
            sublabel: 'SMB / NFS aktiv',
          },
          {
            label: 'Fremdgeräte-Alarm',
            value: status?.config.notifyOnUnknownDevice ? 'Push aktiv' : 'Stumm',
            sublabel: `${status?.config.events.length ?? 0} Ereignisse`,
            tone: status?.config.notifyOnUnknownDevice ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-guard-scan',
            title: 'Live-Client-Scan ausführen',
            description: 'Aktualisiert sofort alle aktiven SMB-, NFS-, SSH- und WireGuard-Verbindungen.',
            actionLabel: 'Jetzt scannen',
            onApply: () => void loadStatus(),
          },
          {
            id: 'tpl-guard-push',
            title: 'Eindringlings-Push aktivieren',
            description: 'Aktiviert sofortige Push-Benachrichtigungen, sobald ein unbekanntes Gerät aufs NAS zugreift.',
            actionLabel: 'Alarm einschalten',
            onApply: () => void handleToggleNotify(true),
          },
          {
            id: 'tpl-guard-disconnect-unknown',
            title: 'Erstes unbekanntes Gerät trennen',
            description: 'Beendet sofort die aktive SMB/SSH-Sitzung des ersten nicht vertrauenswürdigen Clients.',
            actionLabel: 'Fremd-Sitzung trennen',
            onApply: () => {
              const unknown = status?.activeDevices.find((d) => !d.trusted && d.disconnectTargets.length > 0);
              if (unknown && unknown.disconnectTargets[0]) {
                void handleDisconnect(unknown, unknown.disconnectTargets[0]);
              } else {
                onNotify('Aktuell keine trennbare unbekannte Client-Sitzung aktiv.');
              }
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-guard-smbstatus',
            title: 'Aktive Samba-Sitzungen & PIDs anzeigen',
            description: 'Listet verbundene Benutzer, Client-IPs und SMB-Protokollversionen.',
            command: 'sudo smbstatus -b',
          },
          {
            id: 'chk-guard-ss',
            title: 'Etablierte TCP/UDP-Verbindungen prüfen',
            description: 'Zeigt alle offenen Netzwerksockets samt zugehörigem Host-Prozess.',
            command: 'ss -tupn state established',
          },
          {
            id: 'chk-guard-neigh',
            title: 'Erreichbare LAN-Geräte (ARP/NDP)',
            description: 'Zeigt aktuell aktive MAC-Adressen im lokalen Subnetz.',
            command: 'ip neigh show nud reachable',
          },
        ]}
      />
      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2">
            <MonitorSmartphone className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Netzwerk- &amp; Geräte-Wächter („Wer greift gerade aufs NAS zu?“)
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Zeigt dir live alle verbundenen Geräte über Windows-Freigaben (SMB), NFS, WebGUI, SSH und WireGuard-VPN samt geöffneten Dateien. Markiere deine eigenen Geräte als bekannt, trenne unerwünschte Verbindungen mit 1 Klick und erhalte eine Push-Warnung bei fremden Zugriffen.
          </p>
          {status && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>Aktive Geräte: {status.counts.totalDevices}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400">Bekannt: {status.counts.trustedDevices}</span>
              <span aria-hidden="true">·</span>
              <span className={status.counts.unknownDevices > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
                Unbekannt: {status.counts.unknownDevices}
              </span>
              <span aria-hidden="true">·</span>
              <span>Geöffnete Dateien: {status.counts.openFiles}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(status?.config.notifyOnUnknownDevice)}
              disabled={busyKey === 'settings'}
              onChange={(e) => void handleToggleNotify(e.target.checked)}
            />
            <Bell className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>Push bei unbekanntem Gerät</span>
          </label>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Live prüfen
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Active Connected Devices */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Aktive Verbindungen ({status?.activeDevices.length ?? 0})
        </h3>

        {!status || status.activeDevices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            Derzeit sind keine externen Clients über SMB, NFS, SSH oder VPN verbunden.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status.activeDevices.map((dev) => (
              <div key={dev.key} className="py-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {dev.trusted ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span className="font-semibold text-slate-900 dark:text-white">{dev.hostname}</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">{dev.ip}</span>
                      {dev.mac && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">{dev.mac}</span>
                        </>
                      )}
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                        {dev.protocols.join(' / ')}
                      </span>
                    </div>
                    <div className="pl-6 text-[11px] text-slate-500 dark:text-slate-400">
                      {dev.trusted ? 'Bekanntes Gerät' : 'Unbekanntes Gerät — bitte prüfen'}
                      {dev.users.length > 0 ? ` · Benutzer: ${dev.users.join(', ')}` : ''}
                      {dev.shares.length > 0 ? ` · Freigaben: ${dev.shares.join(', ')}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!dev.trusted ? (
                      <>
                        <input
                          type="text"
                          placeholder="Gerätename (z. B. MacBook)"
                          value={labelEdits[dev.key] ?? ''}
                          onChange={(e) => setLabelEdits((prev) => ({ ...prev, [dev.key]: e.target.value }))}
                          className="w-40 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={busyKey === dev.key}
                          onClick={() => void handleTrustDevice(dev, true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 whitespace-nowrap"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Als bekannt merken
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey === dev.key}
                        onClick={() => void handleTrustDevice(dev, false)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
                      >
                        Vertrauen entfernen
                      </button>
                    )}

                    {dev.disconnectTargets.map((t) => (
                      <button
                        key={`${t.protocol}-${t.pid}`}
                        type="button"
                        disabled={busyKey === `${dev.key}-${t.pid}`}
                        onClick={() => void handleDisconnect(dev, t)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white whitespace-nowrap disabled:opacity-50"
                      >
                        <Unplug className="w-3.5 h-3.5" />
                        {t.protocol.toUpperCase()} trennen
                      </button>
                    ))}
                  </div>
                </div>

                {dev.openFiles.length > 0 && (
                  <div className="pl-6 space-y-1">
                    {dev.openFiles.map((f, idx) => (
                      <div key={`${f.path}-${idx}`} className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{f.path}</span>
                        <span className="text-slate-400">({f.mode})</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Security Events */}
      {status && status.config.events.length > 0 && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Geräte-Wächter Ereignisverlauf ({status.config.events.length})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status.config.events.slice(0, 10).map((ev) => (
              <div key={ev.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-700 dark:text-slate-300">{ev.message}</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                  {new Date(ev.createdAt).toLocaleString('de-DE')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
