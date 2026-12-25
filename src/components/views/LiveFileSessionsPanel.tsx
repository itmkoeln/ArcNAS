import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Monitor,
  Network,
  RefreshCw,
  Search,
  Trash2,
  UserX,
  XCircle,
} from 'lucide-react';
import { NasUser } from '../../types/nas';
import {
  executeHostAction,
  fetchLiveFileSessions,
  LiveConnectionMode,
  LiveFileSessionsPayload,
  LiveRecycleBin,
  LiveSmbSession,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveFileSessionsPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  users: NasUser[];
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_FILE_SESSIONS: LiveFileSessionsPayload = {
  ok: true,
  collectedAt: new Date().toISOString(),
  smbSessions: [
    {
      pid: 14820,
      username: 'tmueller',
      group: 'users',
      remoteIp: '192.168.10.42',
      hostname: 'WS-DEV-WIN11',
      protocol: 'SMB3_11',
      encryption: 'AES-256-GCM',
      signing: 'AES-128-GMAC',
      shares: ['medien', 'projekte'],
      connectedAt: '2026-12-12 08:14:22',
      openFilesCount: 2,
    },
    {
      pid: 15104,
      username: 'backup',
      group: 'backup',
      remoteIp: '192.168.10.18',
      hostname: 'PVE-NODE-01',
      protocol: 'SMB3_11',
      encryption: 'AES-128-GCM',
      signing: 'AES-128-CMAC',
      shares: ['backups'],
      connectedAt: '2026-12-12 09:02:11',
      openFilesCount: 1,
    },
  ],
  smbOpenFiles: [
    {
      pid: 14820,
      sharePath: '/srv/tank/projekte',
      filePath: 'Architektur/ArctisOS-Spec.pdf',
      accessMode: 'RDWR',
      oplock: 'LEASE(RWH)',
    },
    {
      pid: 14820,
      sharePath: '/srv/tank/medien',
      filePath: 'Aufnahmen/Demo-4K.mkv',
      accessMode: 'RDONLY',
      oplock: 'LEASE(RH)',
    },
    {
      pid: 15104,
      sharePath: '/srv/tank/backups',
      filePath: 'vzdump-qemu-104.vma.zst',
      accessMode: 'WRONLY',
      oplock: 'NONE',
    },
  ],
  nfsClients: [
    {
      clientIp: '10.10.20.11',
      exportPath: '/srv/nvme-fast/esxi-datastore',
      version: 'NFSv4.2',
      state: 'confirmed',
    },
    {
      clientIp: '10.10.20.15',
      exportPath: '/srv/tank/k3s-pv',
      version: 'NFSv4.1',
      state: 'confirmed',
    },
  ],
  sambaUsers: ['tmueller', 'backup'],
  recycleBins: [
    {
      shareName: 'projekte',
      sharePath: '/srv/tank/projekte',
      recyclePath: '/srv/tank/projekte/.recycle',
      exists: true,
      fileCount: 2,
      totalMb: 18.4,
      items: [
        { relPath: 'tmueller/Entwurf_alt.docx', sizeKb: 1420, modifiedAt: '2026-12-11 17:40' },
        { relPath: 'tmueller/Export_2026-12-09.zip', sizeKb: 17420, modifiedAt: '2026-12-10 11:05' },
      ],
    },
    {
      shareName: 'medien',
      sharePath: '/srv/tank/medien',
      recyclePath: '/srv/tank/medien/.recycle',
      exists: true,
      fileCount: 0,
      totalMb: 0,
      items: [],
    },
  ],
};

const EMPTY_LIVE_SESSIONS: LiveFileSessionsPayload = {
  ok: true,
  collectedAt: '',
  smbSessions: [],
  smbOpenFiles: [],
  nfsClients: [],
  sambaUsers: [],
  recycleBins: [],
};

export const LiveFileSessionsPanel: React.FC<LiveFileSessionsPanelProps> = ({
  connectionMode,
  adminToken,
  users,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [data, setData] = useState<LiveFileSessionsPayload>(() =>
    isLive ? EMPTY_LIVE_SESSIONS : PREVIEW_FILE_SESSIONS
  );
  const [loading, setLoading] = useState(isLive);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [disconnectingPid, setDisconnectingPid] = useState<number | null>(null);
  const [disconnectingUser, setDisconnectingUser] = useState<string | null>(null);
  const [disconnectingNfs, setDisconnectingNfs] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState('');

  // SMB Password form
  const candidateUsers = users
    .map((u) => u.username)
    .filter((name) => name && name !== 'root');
  const [selectedSmbUser, setSelectedSmbUser] = useState<string>(candidateUsers[0] || '');
  const [smbPassword, setSmbPassword] = useState('');
  const [smbPasswordConfirm, setSmbPasswordConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);

  // Recycle bin state
  const [expandedBin, setExpandedBin] = useState<string | null>(null);
  const [purgingKey, setPurgingKey] = useState<string | null>(null);

  useEffect(() => {
    if (candidateUsers.length > 0 && !candidateUsers.includes(selectedSmbUser)) {
      setSelectedSmbUser(candidateUsers[0]);
    } else if (candidateUsers.length === 0 && selectedSmbUser) {
      setSelectedSmbUser('');
    }
  }, [candidateUsers, selectedSmbUser]);

  const loadSessions = useCallback(
    async (silent = false) => {
      if (!isLive) return;
      if (!silent) setLoading(true);
      setErrorMsg(null);
      try {
        const payload = await fetchLiveFileSessions();
        setData(payload);
      } catch (err) {
        if (!silent) {
          setErrorMsg(err instanceof Error ? err.message : 'Sitzungen nicht erreichbar.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isLive]
  );

  useEffect(() => {
    if (isLive) {
      setData(EMPTY_LIVE_SESSIONS);
      void loadSessions(false);
    } else {
      setData(PREVIEW_FILE_SESSIONS);
    }
  }, [isLive, loadSessions]);

  useEffect(() => {
    if (!isLive || !autoRefresh) return;
    const timer = window.setInterval(() => {
      void loadSessions(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isLive, autoRefresh, loadSessions]);

  const handleDisconnectSmb = async (session: LiveSmbSession) => {
    setErrorMsg(null);
    if (!isLive) {
      setData((prev) => ({
        ...prev,
        smbSessions: prev.smbSessions.filter((s) => s.pid !== session.pid),
        smbOpenFiles: prev.smbOpenFiles.filter((f) => f.pid !== session.pid),
      }));
      onNotify(`Vorschau: SMB-Client ${session.username}@${session.remoteIp} (PID ${session.pid}) getrennt.`);
      return;
    }
    setDisconnectingPid(session.pid);
    try {
      const res = await executeHostAction(adminToken, 'disconnect_smb_client', { pid: session.pid });
      onNotify(res.message);
      await loadSessions(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Trennen fehlgeschlagen.');
      }
    } finally {
      setDisconnectingPid(null);
    }
  };

  const handleDisconnectSmbUser = async (username: string) => {
    setErrorMsg(null);
    if (!isLive) {
      const removedPids = new Set(
        data.smbSessions.filter((s) => s.username === username).map((s) => s.pid)
      );
      setData((prev) => ({
        ...prev,
        smbSessions: prev.smbSessions.filter((s) => s.username !== username),
        smbOpenFiles: prev.smbOpenFiles.filter((f) => !removedPids.has(f.pid)),
      }));
      onNotify(`Vorschau: Alle SMB-Sitzungen von „${username}“ getrennt.`);
      return;
    }
    setDisconnectingUser(username);
    try {
      const res = await executeHostAction(adminToken, 'disconnect_smb_user', { username });
      onNotify(res.message);
      await loadSessions(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Benutzer-Trennen fehlgeschlagen.');
      }
    } finally {
      setDisconnectingUser(null);
    }
  };

  const handleDisconnectNfsClient = async (clientIp: string, exportPath: string) => {
    setErrorMsg(null);
    const key = `${clientIp}:${exportPath}`;
    if (!isLive) {
      setData((prev) => ({
        ...prev,
        nfsClients: prev.nfsClients.filter(
          (c) => !(c.clientIp === clientIp && c.exportPath === exportPath)
        ),
      }));
      onNotify(`Vorschau: NFS-Client ${clientIp} (${exportPath}) getrennt.`);
      return;
    }
    setDisconnectingNfs(key);
    try {
      const res = await executeHostAction(adminToken, 'disconnect_nfs_client', {
        clientIp,
        exportPath,
      });
      onNotify(res.message);
      await loadSessions(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'NFS-Client konnte nicht getrennt werden.');
      }
    } finally {
      setDisconnectingNfs(null);
    }
  };

  const handleSetSmbPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedSmbUser) {
      setErrorMsg('Bitte zuerst einen Linux-Benutzer auswählen.');
      return;
    }
    if (smbPassword.length < 6) {
      setErrorMsg('SMB-Passwort muss mindestens 6 Zeichen lang sein.');
      return;
    }
    if (smbPassword !== smbPasswordConfirm) {
      setErrorMsg('Die beiden Passwörter stimmen nicht überein.');
      return;
    }

    if (!isLive) {
      setData((prev) => ({
        ...prev,
        sambaUsers: Array.from(new Set([...prev.sambaUsers, selectedSmbUser])),
      }));
      setSmbPassword('');
      setSmbPasswordConfirm('');
      onNotify(`Vorschau: smbpasswd für „${selectedSmbUser}“ gesetzt.`);
      return;
    }

    setSavingPwd(true);
    try {
      const res = await executeHostAction(adminToken, 'set_smb_password', {
        username: selectedSmbUser,
        password: smbPassword,
      });
      setSmbPassword('');
      setSmbPasswordConfirm('');
      onNotify(res.message);
      await loadSessions(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'SMB-Passwort konnte nicht gesetzt werden.');
      }
    } finally {
      setSavingPwd(false);
    }
  };

  const handlePurgeRecycle = async (bin: LiveRecycleBin, relPath?: string) => {
    setErrorMsg(null);
    const key = relPath ? `${bin.shareName}:${relPath}` : `${bin.shareName}:ALL`;

    if (!isLive) {
      setData((prev) => ({
        ...prev,
        recycleBins: prev.recycleBins.map((b) => {
          if (b.shareName !== bin.shareName) return b;
          const nextItems = relPath ? b.items.filter((i) => i.relPath !== relPath) : [];
          const nextMb = Number(
            (nextItems.reduce((sum, i) => sum + i.sizeKb, 0) / 1024).toFixed(2)
          );
          return { ...b, items: nextItems, fileCount: nextItems.length, totalMb: nextMb };
        }),
      }));
      onNotify(
        relPath
          ? `Vorschau: „${relPath}“ aus .recycle von ${bin.shareName} entfernt.`
          : `Vorschau: Papierkorb von ${bin.shareName} geleert.`
      );
      return;
    }

    setPurgingKey(key);
    try {
      const res = await executeHostAction(adminToken, 'purge_recycle_bin', {
        shareName: bin.shareName,
        purgeAll: !relPath,
        relPath: relPath || '',
      });
      onNotify(res.message);
      await loadSessions(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Papierkorb-Aktion fehlgeschlagen.');
      }
    } finally {
      setPurgingKey(null);
    }
  };

  const totalRecycleFiles = data.recycleBins.reduce((sum, b) => sum + b.fileCount, 0);
  const totalRecycleMb = data.recycleBins.reduce((sum, b) => sum + b.totalMb, 0);

  const q = filterQuery.trim().toLowerCase();
  const filteredSmbSessions = q
    ? data.smbSessions.filter(
        (s) =>
          s.username.toLowerCase().includes(q) ||
          s.remoteIp.toLowerCase().includes(q) ||
          s.hostname.toLowerCase().includes(q) ||
          s.shares.some((sh) => sh.toLowerCase().includes(q)) ||
          String(s.pid).includes(q)
      )
    : data.smbSessions;
  const filteredSmbFiles = q
    ? data.smbOpenFiles.filter(
        (f) =>
          f.filePath.toLowerCase().includes(q) ||
          f.sharePath.toLowerCase().includes(q) ||
          String(f.pid).includes(q)
      )
    : data.smbOpenFiles;
  const filteredNfsClients = q
    ? data.nfsClients.filter(
        (c) =>
          c.clientIp.toLowerCase().includes(q) ||
          c.exportPath.toLowerCase().includes(q) ||
          c.version.toLowerCase().includes(q)
      )
    : data.nfsClients;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Live-Dateisitzungen & SMB/NFS-Sperren-Studio"
        subtitle="Aktive SMB3- & NFSv4-Clients, geöffnete Dateisperren, Papierkorb-Bestände und sauberes Trennen."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-live-file-sessions.txt"
        buildReportText={() =>
          [
            `ArctisOS Live-Dateisitzungen Bericht`,
            `Aktive SMB-Clients: ${data.smbSessions.length} · Offene SMB-Dateien: ${data.smbOpenFiles.length}`,
            `Aktive NFS-Clients: ${data.nfsClients.length} · Papierkorb-Dateien: ${totalRecycleFiles}`,
            `Auto-Refresh: ${autoRefresh ? 'aktiv' : 'pausiert'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'SMB-Clients',
            value: `${data.smbSessions.length}`,
            sublabel: `${data.smbOpenFiles.length} offene Dateisperren`,
            tone: 'ok',
          },
          {
            label: 'NFS-Clients',
            value: `${data.nfsClients.length}`,
            sublabel: 'NFSv4 / Mount-Verbindungen',
          },
          {
            label: 'Papierkorb-Dateien',
            value: `${totalRecycleFiles}`,
            sublabel: `${data.recycleBins.length} Share-Papierkörbe`,
          },
          {
            label: 'Live-Abtastung',
            value: autoRefresh ? 'Aktiv' : 'Pausiert',
            sublabel: `${data.sambaUsers.length} Samba-Konten`,
          },
        ]}
        templates={[
          {
            id: 'sessions-pause-inspect',
            title: 'Ansicht für Analyse einfrieren',
            description: 'Pausiert Auto-Refresh, um offene Dateisperren in Ruhe zu prüfen.',
            actionLabel: autoRefresh ? 'Pausieren' : 'Fortsetzen',
            onApply: () => {
              setAutoRefresh((v) => !v);
              onNotify(autoRefresh ? 'Sitzungs-Auto-Refresh pausiert.' : 'Sitzungs-Auto-Refresh aktiviert.');
            },
          },
          {
            id: 'sessions-filter-smb',
            title: 'SMB3-Verschlüsselungs-Check',
            description: 'Prüft aktive SMB-Verbindungen auf AES-GCM-Verschlüsselung und Signing.',
            actionLabel: 'Prüfen',
            onApply: () => {
              const encrypted = data.smbSessions.filter((s) => s.encryption && s.encryption !== 'NONE').length;
              onNotify(`${encrypted}/${data.smbSessions.length} aktive SMB-Sitzungen sind verschlüsselt.`);
            },
          },
          {
            id: 'sessions-recycle-summary',
            title: 'Papierkorb-Speicher prüfen',
            description: 'Berechnet den aktuellen Speicherverbrauch über alle Share-Papierkörbe.',
            actionLabel: 'Auswerten',
            onApply: () => {
              const mb = data.recycleBins.reduce((s, r) => s + r.totalMb, 0).toFixed(1);
              onNotify(`Papierkörbe belegen aktuell ${mb} MB in ${totalRecycleFiles} Dateien.`);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'smbstatus-locks',
            title: 'Aktive SMB-Sitzungen & Dateisperren anzeigen',
            description: 'Listet verbundene Clients, Protokollversion, Verschlüsselung und Locks auf.',
            command: 'sudo smbstatus -b && sudo smbstatus -L',
          },
          {
            id: 'nfs-exports-clients',
            title: 'Aktive NFS-Mounts & Export-Tabelle prüfen',
            description: 'Zeigt exportierte Pfade und aktuell verbundene NFS-Clients.',
            command: 'sudo exportfs -v && ss -tnp state established "( sport = :2049 )"',
          },
          {
            id: 'smb-kill-pid',
            title: 'Blockierte SMB-Client-Sitzung gezielt trennen',
            description: 'Beendet eine hängende smbd-Client-PID sauber ohne Dienst-Neustart.',
            command: 'sudo smbcontrol smbd close-share <SHARE_NAME>',
          },
        ]}
      />

      {/* Top KPI & Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1]">
        <div className="flex items-center gap-6 flex-wrap">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktive SMB-Clients</div>
            <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {data.smbSessions.length}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-white/[0.08]" />
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Geöffnete SMB-Dateien</div>
            <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {data.smbOpenFiles.length}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-white/[0.08]" />
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktive NFS-Clients</div>
            <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {data.nfsClients.length}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-white/[0.08]" />
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">SMB-Papierkorb (.recycle)</div>
            <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {totalRecycleFiles}
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                ({totalRecycleMb.toFixed(1)} MB)
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className={`text-[11px] font-mono px-2 py-1 rounded ${
              isLive
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-400'
            }`}
          >
            {isLive ? 'Live: smbstatus & nfsd' : 'Vorschau-Daten'}
          </span>

          {isLive && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              Auto-Refresh (5s)
            </label>
          )}

          {isLive && !adminToken && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin-Login
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadSessions(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Live Filter Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
        <input
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Live filtern nach Benutzer, Client-IP, Freigabe, Datei oder NFS-Export..."
          className="w-full pl-10 pr-4 py-2 text-xs bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
        />
      </div>

      {/* 1. Live SMB Sessions Table */}
      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Live SMB-Verbindungen (smbstatus)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            smbcontrol &lt;PID&gt; shutdown
          </span>
        </div>

        {filteredSmbSessions.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
            {q
              ? 'Keine SMB-Verbindungen passen zum Suchfilter.'
              : 'Derzeit sind keine aktiven SMB-Client-Sitzungen verbunden.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#111111] text-[11px] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Benutzer</th>
                  <th className="py-2.5 px-4 font-medium">Client / IP</th>
                  <th className="py-2.5 px-4 font-medium">Freigaben</th>
                  <th className="py-2.5 px-4 font-medium">Protokoll &amp; Verschlüsselung</th>
                  <th className="py-2.5 px-4 font-medium">PID / Dateien</th>
                  <th className="py-2.5 px-4 font-medium text-right">Aktion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {filteredSmbSessions.map((s) => (
                  <tr key={`${s.pid}-${s.username}`} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {s.username}
                      <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        {s.group}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <div className="text-slate-900 dark:text-slate-100">{s.remoteIp}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.hostname}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {s.shares.length > 0 ? s.shares.join(', ') : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <div className="text-slate-900 dark:text-slate-100">{s.protocol}</div>
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Enc: {s.encryption} · Sign: {s.signing}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      PID {s.pid} · {s.openFilesCount} offen
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() => void handleDisconnectSmb(s)}
                          disabled={disconnectingPid === s.pid}
                          title="Nur diese einzelne SMB-PID trennen"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          {disconnectingPid === s.pid ? 'Trenne...' : 'PID trennen'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDisconnectSmbUser(s.username)}
                          disabled={disconnectingUser === s.username}
                          title={`Alle aktiven SMB-Sitzungen von ${s.username} trennen`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-50"
                        >
                          {disconnectingUser === s.username ? 'Trenne...' : 'Alle User-PIDs'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Open SMB Files */}
        {filteredSmbFiles.length > 0 && (
          <div className="border-t border-slate-200 dark:border-white/[0.08] px-5 py-3 bg-slate-50/60 dark:bg-[#0D0D0D]">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
              <FileText className="w-3.5 h-3.5" />
              Aktuell geöffnete Dateien ({filteredSmbFiles.length})
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto font-mono text-[11px]">
              {filteredSmbFiles.map((f, idx) => (
                <div
                  key={`${f.pid}-${f.filePath}-${idx}`}
                  className="flex items-center justify-between gap-3 text-slate-700 dark:text-slate-300"
                >
                  <span className="truncate">
                    <span className="text-slate-400">[{f.pid}]</span> {f.sharePath}/{f.filePath}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">
                    {f.accessMode} · {f.oplock}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Live NFS Clients + SMB Password Management (2 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Live NFS Clients */}
        <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live NFS-Clients &amp; Mounts
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              nfsd / showmount
            </span>
          </div>
          {filteredNfsClients.length === 0 ? (
            <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
              {q
                ? 'Keine NFS-Clients passen zum Suchfilter.'
                : 'Keine aktiven NFSv4- oder NFSv3-Clients verbunden.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredNfsClients.map((c, idx) => {
                const nfsKey = `${c.clientIp}:${c.exportPath}`;
                return (
                  <div
                    key={`${c.clientIp}-${c.exportPath}-${idx}`}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {c.clientIp}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {c.exportPath}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="font-mono font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                          {c.version}
                        </div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          {c.state}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDisconnectNfsClient(c.clientIp, c.exportPath)}
                        disabled={disconnectingNfs === nfsKey}
                        title="NFS TCP:2049 Verbindung sofort trennen (ss -K / exportfs)"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                      >
                        <UserX className="w-3 h-3" />
                        {disconnectingNfs === nfsKey ? 'Trenne...' : 'Trennen'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* SMB Password Management (smbpasswd) */}
        <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                SMB-Passwort setzen (smbpasswd)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {data.sambaUsers.length} Samba-Konten
            </span>
          </div>

          <form onSubmit={handleSetSmbPassword} className="p-5 space-y-3.5 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Linux NAS-Benutzer
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={selectedSmbUser}
                  onChange={(e) => setSelectedSmbUser(e.target.value)}
                  className="flex-1 px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {candidateUsers.length === 0 ? (
                    <option value="">Kein Standard-Benutzer vorhanden</option>
                  ) : (
                    candidateUsers.map((u) => (
                      <option key={u} value={u}>
                        {u} {data.sambaUsers.includes(u) ? '(SMB aktiv)' : '(noch kein SMB-Passwort)'}
                      </option>
                    ))
                  )}
                </select>
                {selectedSmbUser && data.sambaUsers.includes(selectedSmbUser) && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Aktiv
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Neues SMB-Passwort
                </label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={smbPassword}
                    onChange={(e) => setSmbPassword(e.target.value)}
                    minLength={6}
                    required
                    autoComplete="new-password"
                    placeholder="Mind. 6 Zeichen"
                    className="w-full px-3 py-2 pr-9 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Passwort anzeigen"
                  >
                    {showPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Passwort bestätigen
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={smbPasswordConfirm}
                  onChange={(e) => setSmbPasswordConfirm(e.target.value)}
                  minLength={6}
                  required
                  autoComplete="new-password"
                  placeholder="Wiederholen"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Übergabe erfolgt ausschließlich via Stdin an <code className="font-mono">smbpasswd -s -a</code>.
              </span>
              <button
                type="submit"
                disabled={savingPwd || !selectedSmbUser}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50 shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {savingPwd ? 'Speichere...' : 'SMB-Passwort speichern'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* 3. SMB Recycle Bin Manager (.recycle) */}
      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              SMB Netzwerk-Papierkorb (.recycle)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            vfs_recycle pro Freigabe
          </span>
        </div>

        {data.recycleBins.length === 0 ? (
          <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
            Keine Samba-Freigaben mit Papierkorb-Verzeichnis konfiguriert.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {data.recycleBins.map((bin) => {
              const isOpen = expandedBin === bin.shareName;
              const allKey = `${bin.shareName}:ALL`;
              return (
                <div key={bin.shareName} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                          [{bin.shareName}]
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {bin.recyclePath}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {bin.exists
                          ? `${bin.fileCount} Datei(en) · ${bin.totalMb.toFixed(2)} MB belegt`
                          : 'Noch kein .recycle-Ordner angelegt (wird bei erster Löschung erstellt)'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {bin.fileCount > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => setExpandedBin(isOpen ? null : bin.shareName)}
                            className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                          >
                            {isOpen ? 'Dateien ausblenden' : `Dateien anzeigen (${bin.fileCount})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePurgeRecycle(bin)}
                            disabled={purgingKey === allKey}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {purgingKey === allKey ? 'Leere...' : 'Papierkorb leeren'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isOpen && bin.items.length > 0 && (
                    <div className="mt-3 rounded-lg border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] max-h-52 overflow-y-auto">
                      {bin.items.map((item) => {
                        const itemKey = `${bin.shareName}:${item.relPath}`;
                        return (
                          <div
                            key={item.relPath}
                            className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-slate-800 dark:text-slate-200 truncate">
                                {item.relPath}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                {item.sizeKb >= 1024
                                  ? `${(item.sizeKb / 1024).toFixed(2)} MB`
                                  : `${item.sizeKb} KB`}{' '}
                                · {item.modifiedAt}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handlePurgeRecycle(bin, item.relPath)}
                              disabled={purgingKey === itemKey}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                              title="Endgültig löschen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
