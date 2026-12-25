import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  CheckCircle2,
  Clock,
  FileText,
  Play,
  RefreshCw,
  RotateCw,
  Search,
  Server,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import {
  fetchLiveSystemdLogs,
  fetchLiveSystemdStatus,
  runLiveSystemdAction,
  SystemdManagerStatusResponse,
  SystemdUnitRow,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SystemdServiceManagerPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_SYSTEMD: SystemdManagerStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  systemctlAvailable: true,
  summary: { total: 8, active: 6, failed: 1, timers: 2 },
  bootSummary: {
    raw: 'Startup finished in 4.812s (firmware) + 1.240s (loader) + 2.318s (kernel) + 5.940s (userspace) = 14.310s',
    firmwareMs: 4812,
    loaderMs: 1240,
    kernelMs: 2318,
    userspaceMs: 5940,
    totalMs: 14310,
  },
  blame: [
    { unit: 'zfs-import-cache.service', durationLabel: '1.842s', durationMs: 1842 },
    { unit: 'docker.service', durationLabel: '1.310s', durationMs: 1310 },
    { unit: 'NetworkManager-wait-online.service', durationLabel: '980ms', durationMs: 980 },
    { unit: 'libvirtd.service', durationLabel: '640ms', durationMs: 640 },
    { unit: 'smb.service', durationLabel: '412ms', durationMs: 412 },
    { unit: 'arctis-nas.service', durationLabel: '215ms', durationMs: 215 },
  ],
  units: [
    { unit: 'arctis-nas.service', type: 'service', load: 'loaded', active: 'active', sub: 'running', description: 'ArctisOS NAS WebGUI & Host-Daemon', protected: true },
    { unit: 'sshd.service', type: 'service', load: 'loaded', active: 'active', sub: 'running', description: 'OpenSSH Daemon', protected: true },
    { unit: 'smb.service', type: 'service', load: 'loaded', active: 'active', sub: 'running', description: 'Samba SMB3 Dateiserver', protected: false },
    { unit: 'docker.service', type: 'service', load: 'loaded', active: 'active', sub: 'running', description: 'Docker Application Container Engine', protected: false },
    { unit: 'libvirtd.service', type: 'service', load: 'loaded', active: 'active', sub: 'running', description: 'KVM/QEMU Virtualization Daemon', protected: false },
    { unit: 'zfs-scrub@tank.timer', type: 'timer', load: 'loaded', active: 'active', sub: 'waiting', description: 'Monatlicher ZFS Scrub-Timer (tank)', protected: false },
    { unit: 'fstrim.timer', type: 'timer', load: 'loaded', active: 'active', sub: 'waiting', description: 'Wöchentlicher SSD/NVMe TRIM-Timer', protected: false },
    { unit: 'minidlna.service', type: 'service', load: 'loaded', active: 'failed', sub: 'failed', description: 'MiniDLNA Medienserver', protected: false },
  ],
};

export const SystemdServiceManagerPanel: React.FC<SystemdServiceManagerPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [data, setData] = useLiveDataState<SystemdManagerStatusResponse>(liveConnected, PREVIEW_SYSTEMD);
  const [subTab, setSubTab] = useState<'units' | 'boot'>('units');
  const [filter, setFilter] = useState<'all' | 'active' | 'failed' | 'timer'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyUnit, setBusyUnit] = useState<string | null>(null);
  const [logModal, setLogModal] = useState<{ unit: string; lines: string[]; loading: boolean } | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!liveConnected) return;
    setLoading(true);
    try {
      const resp = await fetchLiveSystemdStatus(liveAuthToken);
      setData(resp);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Systemd-Status konnte nicht geladen werden.',
      });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.units || []).filter((u) => {
      if (filter === 'active' && u.active !== 'active') return false;
      if (filter === 'failed' && u.active !== 'failed') return false;
      if (filter === 'timer' && u.type !== 'timer') return false;
      if (!q) return true;
      return u.unit.toLowerCase().includes(q) || u.description.toLowerCase().includes(q);
    });
  }, [data, filter, search]);

  const handleUnitAction = async (
    unit: SystemdUnitRow,
    action: 'start' | 'stop' | 'restart'
  ) => {
    setBusyUnit(`${unit.unit}:${action}`);
    setFeedback(null);
    try {
      if (!liveConnected) {
        setData((prev) => ({
          ...prev,
          units: prev.units.map((u) => {
            if (u.unit !== unit.unit) return u;
            if (action === 'stop') return { ...u, active: 'inactive', sub: 'dead' };
            return { ...u, active: 'active', sub: 'running' };
          }),
        }));
        const msg = `Vorschau: systemctl ${action} ${unit.unit} ausgeführt.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'Systemd-Manager', msg);
        return;
      }
      const resp = await runLiveSystemdAction(liveAuthToken, { unit: unit.unit, action });
      setData(resp.status);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'Systemd-Manager', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Systemd-Aktion fehlgeschlagen.',
      });
    } finally {
      setBusyUnit(null);
    }
  };

  const handleOpenLogs = async (unitName: string) => {
    setLogModal({ unit: unitName, lines: [], loading: true });
    try {
      if (!liveConnected) {
        setLogModal({
          unit: unitName,
          loading: false,
          lines: [
            `${new Date().toISOString()} arctis-nas ${unitName}: Dienst bereit und aktiv.`,
            `${new Date().toISOString()} arctis-nas ${unitName}: Keine kritischen Fehler im aktuellen Boot-Zyklus.`,
          ],
        });
        return;
      }
      const resp = await fetchLiveSystemdLogs(liveAuthToken, unitName, 80);
      setLogModal({ unit: unitName, lines: resp.lines, loading: false });
    } catch (err) {
      setLogModal({
        unit: unitName,
        lines: [err instanceof Error ? err.message : 'Logs konnten nicht geladen werden.'],
        loading: false,
      });
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const maxBlameMs = Math.max(1, ...data.blame.map((b) => b.durationMs));
  const bootTotal = Math.max(1, data.bootSummary.totalMs);

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Systemd-Dienste & Boot-Analyse Studio"
        subtitle="Zentrale Dienst-Steuerung, Timer-Überwachung, Live-Journal-Logs und Boot-Blame-Diagnose."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={(msg) => {
          setFeedback({ tone: 'ok', text: msg });
          onAddLog?.('info', 'Systemd-Manager', msg);
        }}
        reportFilename="arctis-systemd-audit-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Systemd & Boot-Zeit Prüfbericht',
            `Units gesamt: ${data.summary.total} · Aktiv: ${data.summary.active} · Fehlgeschlagen: ${data.summary.failed} · Timer: ${data.summary.timers}`,
            `Boot-Zeit gesamt: ${(data.bootSummary.totalMs / 1000).toFixed(2)}s (${data.bootSummary.raw})`,
            'Top Boot-Blame:',
            ...data.blame.slice(0, 8).map((b) => `- ${b.unit}: ${b.durationLabel}`),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktive Units',
            value: `${data.summary.active} / ${data.summary.total}`,
            sublabel: 'geladen & laufend',
            tone: 'ok',
          },
          {
            label: 'Fehlgeschlagen',
            value: String(data.summary.failed),
            sublabel: data.summary.failed > 0 ? 'Prüfung empfohlen' : 'Alle gesund',
            tone: data.summary.failed > 0 ? 'crit' : 'ok',
          },
          {
            label: 'Systemd-Timer',
            value: String(data.summary.timers),
            sublabel: 'geplante Jobs',
          },
          {
            label: 'Boot-Zeit',
            value: `${(data.bootSummary.totalMs / 1000).toFixed(2)} s`,
            sublabel: `Userspace ${(data.bootSummary.userspaceMs / 1000).toFixed(1)}s`,
          },
        ]}
        templates={[
          {
            id: 'tpl-systemd-failed',
            title: 'Fehlerhafte Dienste prüfen',
            description: 'Filtert die Unit-Liste sofort auf fehlgeschlagene Dienste für gezielten Neustart oder Log-Analyse.',
            actionLabel: 'Fehler filtern',
            onApply: () => {
              setSubTab('units');
              setFilter('failed');
              setSearch('');
            },
          },
          {
            id: 'tpl-systemd-timers',
            title: 'Autopilot-Timer prüfen',
            description: 'Zeigt alle aktiven Systemd-Timer für Scrubs, TRIM und geplante Wartungsaufgaben.',
            actionLabel: 'Timer anzeigen',
            onApply: () => {
              setSubTab('units');
              setFilter('timer');
              setSearch('');
            },
          },
          {
            id: 'tpl-systemd-boot',
            title: 'Boot-Engpässe analysieren',
            description: 'Wechselt direkt zur Boot-Phasen- und systemd-analyze-blame-Auswertung.',
            actionLabel: 'Boot-Analyse öffnen',
            onApply: () => {
              setSubTab('boot');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-systemd-failed',
            title: 'Fehlgeschlagene Units abfragen',
            description: 'Listet alle Systemd-Units im Fehlerzustand ohne Paging.',
            command: 'systemctl --failed --no-pager',
          },
          {
            id: 'chk-systemd-blame',
            title: 'Langsamste Start-Dienste messen',
            description: 'Ermittelt die Top-20-Dienste nach Startdauer im aktuellen Boot.',
            command: 'systemd-analyze blame | head -n 20',
          },
          {
            id: 'chk-systemd-journal',
            title: 'Kritische Boot-Fehler im Journal',
            description: 'Zeigt alle Einträge ab Priorität Error seit dem letzten Systemstart.',
            command: 'journalctl -p err -b --no-pager',
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <Server className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Systemd-Service-Manager &amp; Boot-Zeit-Analyse
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Dienste, Timer &amp; Sockets steuern · Live-Journal-Logs · <span className="font-mono">systemd-analyze blame</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setSubTab('units')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                subTab === 'units'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-zinc-100 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              Units ({data.summary.total})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('boot')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 ${
                subTab === 'boot'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-zinc-100 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Boot-Analyse
            </button>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-600 dark:text-zinc-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tone === 'ok' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {subTab === 'units' ? (
        <div className="space-y-3">
          {/* Filter + Search */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: `Alle (${data.summary.total})` },
                  { id: 'active', label: `Aktiv (${data.summary.active})` },
                  { id: 'failed', label: `Fehlgeschlagen (${data.summary.failed})` },
                  { id: 'timer', label: `Timer (${data.summary.timers})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-md border font-medium transition-colors ${
                    filter === f.id
                      ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Unit oder Beschreibung suchen..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-black text-slate-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Units Table */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-[11px] text-slate-500 dark:text-zinc-500">
                  <tr>
                    <th className="py-2 px-3 font-medium">Unit</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium">Beschreibung</th>
                    <th className="py-2 px-3 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-900">
                  {filteredUnits.map((u) => (
                    <tr key={u.unit} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/40">
                      <td className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        {u.unit}
                        {u.protected && (
                          <span className="ml-1.5 text-[10px] text-slate-400 dark:text-zinc-500">· geschützt</span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        <span
                          className={
                            u.active === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : u.active === 'failed'
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {u.active} ({u.sub})
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-zinc-400 max-w-xs truncate">
                        {u.description}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {u.active !== 'active' ? (
                            <button
                              type="button"
                              disabled={busyUnit !== null}
                              onClick={() => void handleUnitAction(u, 'start')}
                              className="p-1.5 rounded border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                              title="Starten"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyUnit !== null || u.protected}
                              onClick={() => void handleUnitAction(u, 'stop')}
                              className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-30"
                              title={u.protected ? 'Geschützte Kern-Unit' : 'Stoppen'}
                            >
                              <Square className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyUnit !== null}
                            onClick={() => void handleUnitAction(u, 'restart')}
                            className="p-1.5 rounded border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900"
                            title="Neu starten"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOpenLogs(u.unit)}
                            className="p-1.5 rounded border border-sky-500/30 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10"
                            title="Journal-Logs anzeigen"
                          >
                            <FileText className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Inline Live Log Drawer */}
          {logModal && (
            <div className="bg-slate-950 text-zinc-100 border border-zinc-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between text-xs font-mono">
                <span>journalctl -u {logModal.unit} -n 80</span>
                <button
                  type="button"
                  onClick={() => setLogModal(null)}
                  className="p-1 text-zinc-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <pre className="p-3 text-[11px] font-mono overflow-x-auto max-h-60 leading-relaxed whitespace-pre-wrap">
                {logModal.loading ? 'Lade Journal-Einträge...' : logModal.lines.join('\n')}
              </pre>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Boot Phase Stacked Bar */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-zinc-100">
                Gesamt-Boot-Zeit: {(data.bootSummary.totalMs / 1000).toFixed(2)}s
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                Firmware {(data.bootSummary.firmwareMs / 1000).toFixed(1)}s · Loader {(data.bootSummary.loaderMs / 1000).toFixed(1)}s · Kernel {(data.bootSummary.kernelMs / 1000).toFixed(1)}s · Userspace {(data.bootSummary.userspaceMs / 1000).toFixed(1)}s
              </span>
            </div>
            <div className="h-3 rounded-full overflow-hidden flex bg-slate-100 dark:bg-zinc-900">
              <div className="bg-slate-500" style={{ width: `${(data.bootSummary.firmwareMs / bootTotal) * 100}%` }} title="Firmware" />
              <div className="bg-indigo-500" style={{ width: `${(data.bootSummary.loaderMs / bootTotal) * 100}%` }} title="Loader" />
              <div className="bg-amber-500" style={{ width: `${(data.bootSummary.kernelMs / bootTotal) * 100}%` }} title="Kernel" />
              <div className="bg-sky-500" style={{ width: `${(data.bootSummary.userspaceMs / bootTotal) * 100}%` }} title="Userspace" />
            </div>
          </div>

          {/* Blame List */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
              Langsamste Dienste beim Systemstart (systemd-analyze blame)
            </div>
            <div className="space-y-2">
              {data.blame.map((b) => (
                <div key={b.unit} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-800 dark:text-zinc-200 truncate">{b.unit}</span>
                    <span className="text-slate-500 dark:text-zinc-400 tabular-nums shrink-0 ml-2">
                      {b.durationLabel}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full bg-sky-500"
                      style={{ width: `${Math.max(3, (b.durationMs / maxBlameMs) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
