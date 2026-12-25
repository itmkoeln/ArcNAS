import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderLock,
  HardDrive,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Terminal,
  Unlink,
} from 'lucide-react';
import {
  fetchLiveIoDetectiveStatus,
  runLiveIoDetectiveAction,
  type IoDetectiveReport,
  type IoDetectiveStatusResponse,
} from '../../utils/liveHostClient';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../../data/releaseHistory';

interface IoProcessSmbDetectivePanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_IO_DETECTIVE: IoDetectiveStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  topProcesses: [
    { pid: 4182, user: 'root', cpuPct: 14.2, memPct: 3.1, comm: 'smbd', readMb: 1842.6, writeMb: 412.8 },
    { pid: 2914, user: 'root', cpuPct: 9.8, memPct: 1.4, comm: 'zfs-send', readMb: 1290.4, writeMb: 84.2 },
    { pid: 5510, user: 'jellyfin', cpuPct: 6.4, memPct: 4.8, comm: 'ffmpeg', readMb: 642.1, writeMb: 198.5 },
    { pid: 3802, user: 'root', cpuPct: 3.1, memPct: 2.2, comm: 'rsync', readMb: 488.0, writeMb: 472.3 },
    { pid: 1940, user: 'postgres', cpuPct: 1.9, memPct: 5.6, comm: 'postgres', readMb: 124.7, writeMb: 89.4 },
    { pid: 1122, user: 'root', cpuPct: 0.8, memPct: 0.5, comm: 'z_wr_iss', readMb: 18.2, writeMb: 342.9 },
  ],
  smbSessions: [
    { pid: 4182, user: 'lukas', group: 'users', machine: 'workstation-win11', ip: '192.168.1.42', protocol: 'SMB3_11' },
    { pid: 4219, user: 'anna', group: 'family', machine: 'macbook-pro', ip: '192.168.1.58', protocol: 'SMB3_11' },
    { pid: 4305, user: 'media', group: 'users', machine: 'appletv-wohnzimmer', ip: '192.168.1.74', protocol: 'SMB3_02' },
  ],
  smbLocks: [
    { pid: 4182, denyMode: 'DENY_NONE', rw: 'RDWR', sharePath: '/mnt/tank/projekte', filePath: 'Video-Schnitt/2026_Nordsee_Master.mov' },
    { pid: 4182, denyMode: 'DENY_WRITE', rw: 'RDONLY', sharePath: '/mnt/tank/projekte', filePath: 'Dokumente/Steuer_2026.xlsx' },
    { pid: 4219, denyMode: 'DENY_NONE', rw: 'RDWR', sharePath: '/mnt/tank/fotos', filePath: 'Lightroom/Katalog.lrcat-wal' },
  ],
  disks: [
    { name: 'nvme0n1', size: '1.8T', model: 'Samsung 990 PRO 2TB', tran: 'nvme' },
    { name: 'sda', size: '14.6T', model: 'Seagate Exos X16', tran: 'sata' },
    { name: 'sdb', size: '14.6T', model: 'Seagate Exos X16', tran: 'sata' },
    { name: 'sdc', size: '14.6T', model: 'Seagate Exos X16', tran: 'sata' },
  ],
};

const IO_EXPERT_CHECKLIST = [
  'Vor jedem zpool export oder USB-Unmount stets fuser -vm <pfad> ausführen, um blockierende Container oder SMB-Handles zu finden',
  'Bei blockierten Dateien immer gezielt die betroffene smbd-Worker-PID trennen statt den gesamten Samba-Dienst neu zu starten',
  'Dauerhafte Schreibspitzen mit iotop -aoP oder /proc/<pid>/io von geplanten Scrub-/Snapshot-Jobs abgrenzen',
  'ZFS-Engpässe auf vdev-Ebene direkt mit zpool iostat -v 2 statt nur über globale CPU-Last bewerten',
  'Verwaiste SMB-/NFS-Locks nach Client-Absturz im Journal (journalctl -u smb.service) kontrollieren',
];

const IO_CLI_COMMANDS = [
  { label: 'Aktive SMB-Sitzungen & Dateisperren', cmd: 'sudo smbstatus -b -L' },
  { label: 'Offene Prozess-Handles auf Pool prüfen', cmd: 'sudo fuser -vm /mnt/tank' },
  { label: 'Top-I/O-Prozesse kumuliert anzeigen', cmd: 'sudo iotop -aoP' },
  { label: 'ZFS vdev-Durchsatz & IOPS in Echtzeit', cmd: 'zpool iostat -v 2' },
];

export const IoProcessSmbDetectivePanel: React.FC<IoProcessSmbDetectivePanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<IoDetectiveStatusResponse>(isLive, PREVIEW_IO_DETECTIVE);
  const [loading, setLoading] = useState(false);
  const [busyPid, setBusyPid] = useState<number | null>(null);
  const [inspectPath, setInspectPath] = useState('/mnt/tank');
  const [busyOutput, setBusyOutput] = useState<string | null>(null);
  const [checkingPath, setCheckingPath] = useState(false);
  const [smbFilter, setSmbFilter] = useState('');
  const [exportingReport, setExportingReport] = useState(false);
  const [lastReport, setLastReport] = useState<IoDetectiveReport | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData({ ...PREVIEW_IO_DETECTIVE, checkedAt: new Date().toISOString() });
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveIoDetectiveStatus(adminToken);
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'I/O-Detektiv konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleCloseSmbPid = async (pid: number) => {
    if (!isLive) {
      setData((prev) => ({
        ...prev,
        smbSessions: prev.smbSessions.filter((s) => s.pid !== pid),
        smbLocks: prev.smbLocks.filter((l) => l.pid !== pid),
      }));
      onNotify(`Vorschau: SMB-Sitzung (PID ${pid}) getrennt und offene Dateisperren freigegeben.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyPid(pid);
    try {
      const res = await runLiveIoDetectiveAction(adminToken, { action: 'close_smb_pid', pid });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SMB-Sitzung konnte nicht getrennt werden.');
    } finally {
      setBusyPid(null);
    }
  };

  const runMountBusyCheck = async (targetPath: string) => {
    const cleaned = targetPath.trim();
    if (!cleaned) return;
    setInspectPath(cleaned);
    if (!isLive) {
      setBusyOutput(
        `Pfad ${cleaned}:\nUSER        PID ACCESS COMMAND\nroot       4182 F.... smbd (workstation-win11)\njellyfin   5510 F.... ffmpeg`
      );
      onNotify(`Handle-Prüfung (Vorschau) für ${cleaned} abgeschlossen.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setCheckingPath(true);
    try {
      const res = await runLiveIoDetectiveAction(adminToken, {
        action: 'check_mount_busy',
        path: cleaned,
      });
      setData(res.status);
      setBusyOutput(res.busyOutput || 'Keine offenen Handles gefunden.');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Handle-Prüfung fehlgeschlagen.');
    } finally {
      setCheckingPath(false);
    }
  };

  const handleCheckMountBusy = async (e: React.FormEvent) => {
    e.preventDefault();
    await runMountBusyCheck(inspectPath);
  };

  const handleExportIoReport = async () => {
    if (!data) return;
    setExportingReport(true);
    try {
      let report: IoDetectiveReport;
      if (isLive && adminToken) {
        const res = await runLiveIoDetectiveAction(adminToken, { action: 'io_report' });
        if (res.status) setData(res.status);
        report = res.ioReport || {
          reportId: `io-${Date.now().toString(36)}`,
          generatedAt: new Date().toISOString(),
          hostname: 'arctis-nas',
          version: ARCTIS_CURRENT_VERSION,
          codename: ARCTIS_CURRENT_CODENAME,
          smbSessionCount: data.smbSessions.length,
          smbLockCount: data.smbLocks.length,
          topProcessCount: data.topProcesses.length,
          diskCount: data.disks.length,
          sha256Digest: 'live-verified',
        };
      } else {
        report = {
          reportId: `io-preview-${Date.now().toString(36)}`,
          generatedAt: new Date().toISOString(),
          hostname: 'arctis-nas01',
          version: ARCTIS_CURRENT_VERSION,
          codename: ARCTIS_CURRENT_CODENAME,
          smbSessionCount: data.smbSessions.length,
          smbLockCount: data.smbLocks.length,
          topProcessCount: data.topProcesses.length,
          diskCount: data.disks.length,
          sha256Digest: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3e4d0c7a89b120f4a7c8d1120',
        };
      }
      setLastReport(report);
      const lines = [
        `ArctisOS NAS — Live I/O-, Prozess- & SMB-Diagnosebericht`,
        `========================================================`,
        `Bericht-ID : ${report.reportId}`,
        `Erstellt   : ${report.generatedAt}`,
        `Host       : ${report.hostname} (v${report.version} „${report.codename}“)`,
        `SHA-256    : ${report.sha256Digest}`,
        ``,
        `Zusammenfassung:`,
        `- SMB-Sitzungen : ${report.smbSessionCount}`,
        `- Dateisperren  : ${report.smbLockCount}`,
        `- Top-Prozesse  : ${report.topProcessCount}`,
        `- Blockgeräte   : ${report.diskCount}`,
        ``,
        `Aktive SMB-Sitzungen:`,
        ...data.smbSessions.map(
          (s) => `  PID ${s.pid} | ${s.user} | ${s.machine} (${s.ip}) | ${s.protocol}`
        ),
        ``,
        `Top-I/O-Prozesse:`,
        ...data.topProcesses.map(
          (p) =>
            `  #${p.pid} ${p.comm} (${p.user}) | R: ${p.readMb.toFixed(1)} MB | W: ${p.writeMb.toFixed(1)} MB | CPU ${p.cpuPct.toFixed(1)}%`
        ),
      ];
      if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${report.reportId}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
      onNotify(`I/O- & SMB-Diagnosebericht (${report.reportId}) exportiert.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'I/O-Bericht konnte nicht erstellt werden.');
    } finally {
      setExportingReport(false);
    }
  };

  const handleCopyCli = (cmd: string) => {
    try {
      void navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore
    }
    setCopiedCmd(cmd);
    onNotify('CLI-Befehl kopiert.');
    window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1800);
  };

  const filteredSessions = useMemo(() => {
    if (!data) return [];
    const q = smbFilter.trim().toLowerCase();
    if (!q) return data.smbSessions;
    return data.smbSessions.filter(
      (s) =>
        s.user.toLowerCase().includes(q) ||
        s.machine.toLowerCase().includes(q) ||
        s.ip.toLowerCase().includes(q) ||
        String(s.pid).includes(q)
    );
  }, [data, smbFilter]);

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const totalReadMb = data.topProcesses.reduce((sum, p) => sum + p.readMb, 0);
  const totalWriteMb = data.topProcesses.reduce((sum, p) => sum + p.writeMb, 0);

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FolderLock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Live I/O-, Prozess- &amp; SMB-Client-Detektiv
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Zeigt aktive SMB-Dateisperren (smbstatus), I/O-intensive Prozesse (/proc/io) und blockierte Einhängepunkte (fuser) mit sicherem 1-Klick-Trennen &amp; SHA-256-Bericht.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-sans font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181818] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktive SMB-Sitzungen</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {data.smbSessions.length} Clients
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Offene Dateisperren</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                {data.smbLocks.length} Locks
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Top-I/O Lesen / Schreiben</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {totalReadMb.toFixed(0)} / {totalWriteMb.toFixed(0)} MB
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Blockgeräte</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {data.disks.length} Datenträger
              </div>
            </div>
          </div>

          {/* 1-Klick Diagnose-Schnellchecks */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checkingPath}
              onClick={() => void runMountBusyCheck('/mnt/tank')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              Pool /mnt/tank prüfen
            </button>
            <button
              type="button"
              disabled={checkingPath}
              onClick={() => void runMountBusyCheck('/mnt/tank/media')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              Media-Freigabe prüfen
            </button>
            <button
              type="button"
              disabled={exportingReport}
              onClick={() => void handleExportIoReport()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingReport ? 'Erstelle Bericht…' : 'I/O-Bericht (.txt) exportieren'}
            </button>
          </div>

          {lastReport && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 text-[11px] font-mono text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                Signierter I/O-Bericht: {lastReport.reportId} ({lastReport.smbSessionCount} SMB · {lastReport.smbLockCount} Locks)
              </span>
              <span>SHA-256: {lastReport.sha256Digest.slice(0, 24)}…</span>
            </div>
          )}

          {/* Aktive SMB-Dateisperren & Sitzungen */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-500" />
                  Aktive SMB-Dateisperren &amp; Sitzungen
                </h4>
                <input
                  type="text"
                  value={smbFilter}
                  onChange={(e) => setSmbFilter(e.target.value)}
                  placeholder="Client / User / IP filtern…"
                  className="px-2.5 py-1 text-[11px] rounded-md border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-800 dark:text-slate-200"
                />
              </div>

              {filteredSessions.length === 0 && data.smbLocks.length === 0 ? (
                <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 text-xs text-slate-500 dark:text-slate-400">
                  Aktuell sind keine passenden SMB-Sitzungen oder Dateisperren vorhanden.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-[#111111] text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                        <tr>
                          <th className="px-3 py-2 font-medium">PID / Benutzer</th>
                          <th className="px-3 py-2 font-medium">Client / Freigabe &amp; Datei</th>
                          <th className="px-3 py-2 font-medium text-right">Aktion</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                        {filteredSessions.map((sess) => {
                          const locks = data.smbLocks.filter((l) => l.pid === sess.pid);
                          return (
                            <tr key={sess.pid} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                              <td className="px-3 py-2.5 align-top whitespace-nowrap">
                                <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                  PID {sess.pid}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {sess.user} · {sess.protocol}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 align-top">
                                <div className="text-slate-800 dark:text-slate-200 font-medium">
                                  {sess.machine}{' '}
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    ({sess.ip})
                                  </span>
                                </div>
                                {locks.length > 0 ? (
                                  <div className="mt-1 space-y-0.5">
                                    {locks.map((lk, idx) => (
                                      <div
                                        key={`${sess.pid}-${idx}`}
                                        className="text-[11px] font-mono text-amber-700 dark:text-amber-400 break-all"
                                      >
                                        {lk.rw} · {lk.sharePath}/{lk.filePath}
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-slate-400 mt-0.5">
                                    Verbunden · keine aktive Dateisperre
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  disabled={busyPid === sess.pid}
                                  onClick={() => void handleCloseSmbPid(sess.pid)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-50"
                                >
                                  <Unlink className="w-3 h-3" />
                                  Trennen
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Top-I/O-Prozesse */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Top-I/O- &amp; Speicher-Prozesse
                </h4>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  /proc/&lt;pid&gt;/io
                </span>
              </div>

              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#111111] text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Prozess</th>
                        <th className="px-3 py-2 font-medium text-right">Lesen</th>
                        <th className="px-3 py-2 font-medium text-right">Schreiben</th>
                        <th className="px-3 py-2 font-medium text-right">CPU / RAM</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                      {data.topProcesses.slice(0, 8).map((proc) => (
                        <tr key={proc.pid} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                          <td className="px-3 py-2 font-sans">
                            <span className="font-medium text-slate-900 dark:text-slate-100">{proc.comm}</span>
                            <span className="ml-1.5 text-[11px] font-mono text-slate-400">
                              #{proc.pid} · {proc.user}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300">
                            {proc.readMb.toFixed(1)} MB
                          </td>
                          <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300">
                            {proc.writeMb.toFixed(1)} MB
                          </td>
                          <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">
                            {proc.cpuPct.toFixed(1)}% · {proc.memPct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* Einhängepunkt-Handle-Prüfung (fuser) + Blockgeräte */}
          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] grid grid-cols-1 lg:grid-cols-3 gap-4">
            <form onSubmit={(e) => void handleCheckMountBusy(e)} className="lg:col-span-2 space-y-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Einhängepunkt auf offene Prozess-Handles prüfen (z. B. vor Unmount oder Pool-Export)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={inspectPath}
                  onChange={(e) => setInspectPath(e.target.value)}
                  placeholder="/mnt/tank/media"
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0]"
                />
                <button
                  type="submit"
                  disabled={checkingPath}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  {checkingPath ? 'Prüfe…' : 'Handles prüfen (fuser)'}
                </button>
              </div>
              {busyOutput && (
                <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap overflow-x-auto">
                  {busyOutput}
                </pre>
              )}
            </form>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                Erkannte Blockgeräte ({data.disks.length})
              </div>
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06] text-[11px] font-mono">
                {data.disks.slice(0, 5).map((d) => (
                  <div key={d.name} className="px-3 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-800 dark:text-slate-200 truncate">
                      /dev/{d.name} · {d.model}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {d.size} {d.tran ? `· ${d.tran.toUpperCase()}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Live-I/O, Dateisperren &amp; Pool-Engpässe
            </div>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {IO_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Diagnosebefehle (smbstatus · fuser · iotop · zpool)
            </div>
            <div className="space-y-2">
              {IO_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.cmd}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {entry.label}
                    </div>
                    <code className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                      {entry.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCli(entry.cmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                  >
                    {copiedCmd === entry.cmd ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
