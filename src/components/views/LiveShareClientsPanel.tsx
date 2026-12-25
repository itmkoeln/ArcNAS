import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import { Lock, RefreshCw, Search, Unplug, Users } from 'lucide-react';
import {
  disconnectLiveShareClient,
  fetchLiveShareClients,
  LiveConnectionMode,
  LiveShareClientsResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveShareClientsPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_CLIENTS: LiveShareClientsResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  smbAvailable: true,
  sessions: [
    {
      id: 'smb-101',
      protocol: 'SMB3_11',
      username: 'thomas',
      group: 'users',
      clientIp: '192.168.10.42',
      pid: 4821,
      share: 'projekte, medien',
      encryption: 'AES-256-GCM',
      connectedSince: 'Heute 08:14',
      canDisconnect: true,
    },
    {
      id: 'smb-102',
      protocol: 'SMB3_11',
      username: 'studio-mac',
      group: 'media',
      clientIp: '192.168.10.77',
      pid: 5190,
      share: 'timemachine',
      encryption: 'AES-128-GCM',
      connectedSince: 'Heute 09:42',
      canDisconnect: true,
    },
    {
      id: 'nfs-1',
      protocol: 'NFSv4.2',
      username: 'nfs-client',
      group: 'nfs',
      clientIp: '192.168.10.15',
      pid: null,
      share: '/srv/nfs/proxmox-vm',
      encryption: 'AUTH_SYS',
      connectedSince: 'Dauer-Mount',
      canDisconnect: false,
    },
  ],
  locks: [
    {
      path: 'Schnittprojekt_2026/master.prproj',
      sharePath: '/tank/projekte',
      pid: 4821,
      accessMode: 'RW-EXCL',
      oplock: 'LEASE(RWH)',
    },
    {
      path: 'MacBookPro.sparsebundle/bands/3a2f',
      sharePath: '/tank/timemachine',
      pid: 5190,
      accessMode: 'RW',
      oplock: 'LEASE(RW)',
    },
  ],
};

export const LiveShareClientsPanel: React.FC<LiveShareClientsPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [data, setData] = useLiveDataState<LiveShareClientsResponse>(isLive, PREVIEW_CLIENTS);
  const [query, setQuery] = useState('');
  const [protoFilter, setProtoFilter] = useState<'all' | 'smb' | 'nfs'>('all');
  const [confirmPid, setConfirmPid] = useState<number | null>(null);
  const [busyPid, setBusyPid] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLiveShareClients(adminToken);
      setData(res);
    } catch {
      // ignore until auth
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDisconnect = async (pid: number) => {
    setBusyPid(pid);
    try {
      if (!isLive) {
        setData((prev) => ({
          ...prev,
          sessions: prev.sessions.filter((s) => s.pid !== pid),
          locks: prev.locks.filter((l) => l.pid !== pid),
        }));
        setConfirmPid(null);
        onNotify?.(`SMB-Sitzung (PID ${pid}) getrennt & Datei-Locks freigegeben (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await disconnectLiveShareClient(adminToken, pid);
      setConfirmPid(null);
      onNotify?.(res.message);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Trennen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyPid(null);
    }
  };

  const q = query.trim().toLowerCase();
  const filteredSessions = (data?.sessions || []).filter((s) => {
    if (protoFilter === 'smb' && !s.protocol.toUpperCase().includes('SMB')) return false;
    if (protoFilter === 'nfs' && !s.protocol.toUpperCase().includes('NFS')) return false;
    if (!q) return true;
    return (
      s.username.toLowerCase().includes(q) ||
      s.clientIp.toLowerCase().includes(q) ||
      s.share.toLowerCase().includes(q)
    );
  });

  if (!data) {
    return (
      <LiveHostPendingCard
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void load()}
      />
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-5">
      <DualViewStudioBanner
        title="Live SMB- & NFS-Client- & Lock-Studio"
        subtitle="Echtzeit-Übersicht aktiver Freigabe-Clients, AES-GCM-Verschlüsselung, Oplocks & 1-Klick-Trennung"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Aktive Sitzungen',
            value: String(data.sessions.length),
            sublabel: isLive ? 'Live-Host' : 'Vorschau',
            tone: 'ok',
          },
          {
            label: 'SMB3-Clients',
            value: String(data.sessions.filter((s) => s.protocol.toUpperCase().includes('SMB')).length),
            sublabel: 'AES-GCM Cipher',
          },
          {
            label: 'NFS-Mounts',
            value: String(data.sessions.filter((s) => s.protocol.toUpperCase().includes('NFS')).length),
            sublabel: 'NFSv4 / AUTH_SYS',
          },
          {
            label: 'Offene Datei-Locks',
            value: String(data.locks.length),
            sublabel: 'Oplocks / Leases',
            tone: data.locks.length > 0 ? 'warn' : 'ok',
          },
        ]}
        templates={[
          {
            id: 'tpl-clients-smb',
            title: 'Nur SMB3-Clients filtern',
            description: 'Blendet ausschließlich aktive Windows-/macOS-Samba-Sitzungen ein.',
            actionLabel: 'SMB-Filter',
            onApply: () => {
              setProtoFilter('smb');
              setQuery('');
              onNotify?.('Ansicht auf SMB3-Clients gefiltert.');
            },
          },
          {
            id: 'tpl-clients-nfs',
            title: 'Nur NFS-Mounts filtern',
            description: 'Zeigt alle aktiven Linux-/Proxmox-NFS-Verbindungen an.',
            actionLabel: 'NFS-Filter',
            onApply: () => {
              setProtoFilter('nfs');
              setQuery('');
              onNotify?.('Ansicht auf NFS-Clients gefiltert.');
            },
          },
          {
            id: 'tpl-clients-all',
            title: 'Alle Sitzungen & Locks aktualisieren',
            description: 'Setzt Filter zurück und liest smbstatus & NFS-Clients neu ein.',
            actionLabel: 'Alle zeigen',
            onApply: () => {
              setProtoFilter('all');
              setQuery('');
              void load();
              onNotify?.('Client- & Lock-Liste aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-smbstatus-brief',
            title: 'Aktive SMB3-Sitzungen & Verschlüsselung prüfen',
            description: 'Zeigt Protokollversion, Client-IP und AES-Cipher pro Session.',
            command: 'smbstatus --processes --encryption',
          },
          {
            id: 'cli-smbstatus-locks',
            title: 'Offene Samba-Dateisperren (Oplocks) auflisten',
            description: 'Identifiziert gesperrte Projektdateien vor Wartungsfenstern.',
            command: 'smbstatus --locks | head -n 30',
          },
          {
            id: 'cli-nfs-clients',
            title: 'Verbundene NFSv4-Clients am Kernel prüfen',
            description: 'Listet aktive NFS-Clients und Export-Pfade.',
            command: 'showmount -a 2>/dev/null || ls /proc/fs/nfsd/clients 2>/dev/null || true',
          },
        ]}
        reportFilename="arctisos-live-share-clients.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Live Share Clients & Locks Audit',
            `Sitzungen: ${data.sessions.length} | Datei-Locks: ${data.locks.length}`,
            ...data.sessions.map((s) => `- ${s.protocol} ${s.username}@${s.clientIp} -> ${s.share} (${s.encryption})`),
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            Aktive SMB- & NFS-Clients & Offene Datei-Locks
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live-Abfrage via `smbstatus` & NFSv4-Kernel-Clients — hängende SMB-Verbindungen kontrolliert per PID trennen.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Neu einlesen
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
          {(['all', 'smb', 'nfs'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setProtoFilter(f)}
              className={`px-3 py-1 text-xs rounded-md font-medium transition-colors ${
                protoFilter === f
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {f === 'all' ? `Alle (${data.sessions.length})` : f.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Benutzer, IP oder Freigabe suchen…"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-lg">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5 font-medium">Benutzer / Client-IP</th>
              <th className="px-3 py-2.5 font-medium">Protokoll</th>
              <th className="px-3 py-2.5 font-medium">Freigaben</th>
              <th className="px-3 py-2.5 font-medium">Verschlüsselung</th>
              <th className="px-3 py-2.5 font-medium text-right">Sitzung</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-white/10">
            {filteredSessions.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-slate-500 dark:text-slate-400">
                  Keine aktiven Client-Verbindungen gefunden.
                </td>
              </tr>
            ) : (
              filteredSessions.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-slate-900 dark:text-white">{s.username}</div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {s.clientIp}{s.pid ? ` · PID ${s.pid}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-700 dark:text-slate-300">{s.protocol}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-700 dark:text-slate-300">{s.share || '—'}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-500 dark:text-slate-400">{s.encryption}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {s.canDisconnect && s.pid ? (
                      confirmPid === s.pid ? (
                        <span className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyPid === s.pid}
                            onClick={() => void handleDisconnect(s.pid!)}
                            className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
                          >
                            Wirklich trennen
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmPid(null)}
                            className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/10 text-xs"
                          >
                            Abbrechen
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmPid(s.pid)}
                          className="px-2.5 py-1 rounded-md border border-red-300 dark:border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-500/10 text-xs font-medium inline-flex items-center gap-1"
                        >
                          <Unplug className="w-3 h-3" />
                          Trennen
                        </button>
                      )
                    ) : (
                      <span className="text-[11px] text-slate-400 font-mono">Kernel-Mount</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Open File Locks */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-amber-500" />
          Offene Datei-Sperren ({data.locks.length})
        </div>
        {data.locks.length === 0 ? (
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400">
            Aktuell keine offenen SMB-Datei-Locks gemeldet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
            {data.locks.map((l, i) => (
              <div key={`${l.path}-${i}`} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 font-mono text-slate-900 dark:text-white truncate">
                  {l.sharePath ? `${l.sharePath}/` : ''}{l.path}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {l.accessMode} · {l.oplock}{l.pid ? ` · PID ${l.pid}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
