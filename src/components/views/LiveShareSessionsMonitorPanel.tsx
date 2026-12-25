import React, { useEffect, useState } from 'react';
import { FileLock2, RefreshCw, RotateCw, Server, UserX, Users } from 'lucide-react';
import {
  fetchLiveShareSessionsStatus,
  LiveShareSessionsStatusResponse,
  runLiveShareSessionsAction,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveShareSessionsMonitorPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const LiveShareSessionsMonitorPanel: React.FC<LiveShareSessionsMonitorPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<LiveShareSessionsStatusResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    try {
      const res = await fetchLiveShareSessionsStatus(adminToken);
      setStatus(res);
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      onNotify('Live SMB/NFS-Sitzungsmonitor erfordert eine aktive Arch-Host-Verbindung.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveShareSessionsAction(adminToken, payload);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <DualViewStudioBanner
        title="Live SMB-/NFS-Sitzungsmonitor & smbcontrol Studio"
        subtitle="Echte smbstatus-, showmount- & Reload-Steuerung mit gezieltem PID-Disconnect"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'SMB-Sitzungen',
            value: String(status?.smbSessions.length ?? 0),
            sublabel: isLive ? 'smbstatus live' : 'Vorschau',
          },
          {
            label: 'Offene Dateien',
            value: String(status?.openFiles.length ?? 0),
            sublabel: 'Aktive Locks',
          },
          {
            label: 'NFS-Clients',
            value: String(status?.nfsClients.length ?? 0),
            sublabel: 'showmount -a',
          },
          {
            label: 'Steuerung',
            value: busy ? 'Aktiv…' : 'Bereit',
            sublabel: 'Zero-Downtime Reload',
            tone: 'ok',
          },
        ]}
        templates={[
          {
            id: 'tpl-sess-smb-reload',
            title: 'Samba-Konfiguration neu laden',
            description: 'Übernimmt smb.conf-Änderungen ohne aktive Clients zu trennen.',
            actionLabel: 'SMB Reload',
            onApply: () => void runAction({ action: 'reload_smb' }),
          },
          {
            id: 'tpl-sess-nfs-reload',
            title: 'NFS-Exports neu einlesen',
            description: 'Aktualisiert /etc/exports via exportfs -ra im laufenden Betrieb.',
            actionLabel: 'NFS Reload',
            onApply: () => void runAction({ action: 'reload_nfs' }),
          },
          {
            id: 'tpl-sess-refresh',
            title: 'Sitzungen jetzt abfragen',
            description: 'Aktualisiert SMB-PIDs, geöffnete Dateien und NFS-Clients.',
            actionLabel: 'Aktualisieren',
            onApply: () => {
              void load();
              onNotify('Sitzungsmonitor-Abfrage ausgelöst.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-smbcontrol-reload',
            title: 'Samba-Konfiguration testen & sicher neu laden',
            description: 'Validiert smb.conf via testparm vor dem Live-Reload.',
            command: 'testparm -s >/dev/null && smbcontrol all reload-config',
          },
          {
            id: 'cli-exportfs-check',
            title: 'Aktive NFS-Export-Tabelle prüfen',
            description: 'Zeigt alle exportierten Pfade inklusive Optionen und Subnetz-Freigaben.',
            command: 'exportfs -v',
          },
          {
            id: 'cli-smb-ports',
            title: 'Offene TCP-Verbindungen auf Port 445 & 2049',
            description: 'Prüft alle etablierten SMB3- und NFSv4-Sockets auf Kernel-Ebene.',
            command: 'ss -tnp "( sport = :445 or sport = :2049 )"',
          },
        ]}
        reportFilename="arctisos-live-share-sessions.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Live SMB/NFS Sessions Audit',
            `Modus: ${isLive ? 'Live-Host' : 'Vorschau'} | SMB: ${status?.smbSessions.length ?? 0} | Locks: ${status?.openFiles.length ?? 0} | NFS: ${status?.nfsClients.length ?? 0}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Live SMB- (smbstatus) &amp; NFS- (showmount) Sitzungsmonitor
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            Aktive SMB3-Clients, offene Dateisperren, 1-Klick-Sitzungstrennung (smbcontrol) &amp; NFS-Clients
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'reload_smb' })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14]"
          >
            <RotateCw className="w-3.5 h-3.5" />
            SMB Reload
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'reload_nfs' })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14]"
          >
            <RotateCw className="w-3.5 h-3.5" />
            NFS Reload
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* Active SMB Sessions */}
      <div className="space-y-2">
        <div className="text-xs font-semibold">
          Aktive SMB-Sitzungen ({status?.smbSessions.length ?? 0})
        </div>
        {!status?.smbSessions.length ? (
          <div className="p-3 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500">
            {isLive
              ? 'Aktuell keine aktiven SMB-Clients über smbstatus verbunden.'
              : 'Live-SMB-Sitzungen werden bei aktiver Arch-Host-Verbindung angezeigt.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {status.smbSessions.map((s) => (
              <div key={`${s.pid}-${s.ip}`} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono">
                  <span className="font-semibold text-slate-900 dark:text-white">{s.username}</span>{' '}
                  <span className="text-slate-500">
                    ({s.ip} · PID {s.pid} · {s.protocol} · Cipher: {s.encryption})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction({ action: 'kick_smb_pid', pid: s.pid })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold"
                >
                  <UserX className="w-3.5 h-3.5" />
                  Trennen (Kick)
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Open Files & NFS Clients */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <FileLock2 className="w-3.5 h-3.5 text-slate-500" />
            Geöffnete Dateien / Locks ({status?.openFiles.length ?? 0})
          </div>
          <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06] text-xs font-mono">
            {!status?.openFiles.length ? (
              <div className="p-3 text-slate-500 font-sans">Keine offenen Dateisperren gemeldet.</div>
            ) : (
              status.openFiles.map((f, idx) => (
                <div key={`${f.pid}-${f.fileName}-${idx}`} className="px-3 py-2 truncate">
                  <span className="text-slate-400">PID {f.pid}</span> · {f.sharePath}/{f.fileName}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-slate-500" />
            Verbundene NFS-Clients ({status?.nfsClients.length ?? 0})
          </div>
          <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06] text-xs font-mono">
            {!status?.nfsClients.length ? (
              <div className="p-3 text-slate-500 font-sans">Keine aktiven NFS-Mounts über showmount erkannt.</div>
            ) : (
              status.nfsClients.map((c, idx) => (
                <div key={`${c.host}-${c.exportPath}-${idx}`} className="px-3 py-2 flex justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{c.host}</span>
                  <span className="text-slate-500 truncate">{c.exportPath}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
