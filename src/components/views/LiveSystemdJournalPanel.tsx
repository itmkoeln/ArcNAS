import React, { useEffect, useState } from 'react';
import { Play, RefreshCw, RotateCw, Search, Shield, Square, Terminal } from 'lucide-react';
import {
  fetchLiveSystemdJournalStatus,
  runLiveSystemdJournalAction,
  SystemdJournalStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveSystemdJournalPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const LiveSystemdJournalPanel: React.FC<LiveSystemdJournalPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<SystemdJournalStatusResponse | null>(null);
  const [unitFilter, setUnitFilter] = useState('');
  const [journalUnit, setJournalUnit] = useState('');
  const [priority, setPriority] = useState('6');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (override?: { unit?: string; priority?: string; search?: string }) => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    try {
      const res = await fetchLiveSystemdJournalStatus(adminToken, {
        unit: override?.unit ?? journalUnit,
        priority: override?.priority ?? priority,
        search: override?.search ?? search,
        lines: 80,
      });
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

  const runUnitOp = async (unit: string, op: 'start' | 'stop' | 'restart' | 'reload' | 'enable' | 'disable') => {
    if (!isLive) {
      onNotify('Live-systemctl-Steuerung erfordert eine aktive Arch-Host-Verbindung.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveSystemdJournalAction(adminToken, {
        action: 'unit_action',
        unit,
        op,
        priority,
        search,
      });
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

  const filteredUnits = (status?.units || []).filter((u) => {
    if (!unitFilter.trim()) return true;
    const q = unitFilter.toLowerCase();
    return u.unit.toLowerCase().includes(q) || u.description.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Systemd-Dienste & Journald-Forensik-Studio"
        subtitle="Live-systemctl-Steuerung mit Kritischer-Dienst-Schutz (sshd, networkd, webui) & strukturiertem journalctl-Filter."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Aktive Dienste',
            value: String(status?.activeCount ?? 0),
            sublabel: `${filteredUnits.length} sichtbar`,
            tone: (status?.activeCount ?? 0) > 0 ? 'ok' : 'default',
          },
          {
            label: 'Fehlerhafte Units',
            value: String(status?.failedCount ?? 0),
            sublabel: (status?.failedCount ?? 0) > 0 ? 'Untersuchung nötig' : 'Keine Failed-Units',
            tone: (status?.failedCount ?? 0) > 0 ? 'crit' : 'ok',
          },
          {
            label: 'Journald-Filter',
            value: `Prio ≤ ${priority}`,
            sublabel: journalUnit || 'Alle Units',
          },
          {
            label: 'Schutz-Policy',
            value: 'Aktiv',
            sublabel: 'sshd · networkd · webui',
            tone: 'ok',
          },
        ]}
        templates={[
          {
            id: 'sysd-err-triage',
            title: 'Fehler-Triage (err & kritisch)',
            description: 'Filtert das Systemd-Journal sofort auf Priorität ≤ 3 (Fehler, Kritisch, Alert).',
            actionLabel: 'Fehler filtern',
            onApply: () => {
              setPriority('3');
              setJournalUnit('');
              if (isLive && adminToken) void load({ unit: '', priority: '3' });
              else onNotify('Journald-Filter auf Priorität 3 (Fehler & kritisch) gestellt.');
            },
          },
          {
            id: 'sysd-storage-smb',
            title: 'Speicher- & Freigabe-Dienste fokussieren',
            description: 'Filtert die Dienstliste auf Samba (smb/nmb), NFS und ZFS-bezogene Units.',
            actionLabel: 'SMB/ZFS filtern',
            onApply: () => {
              setUnitFilter('smb');
              onNotify('Dienstfilter auf „smb“ gesetzt.');
            },
          },
          {
            id: 'sysd-refresh-all',
            title: 'Filter zurücksetzen & aktualisieren',
            description: 'Stellt Standard-Info-Level (Prio 6) wieder her und lädt alle Units neu.',
            actionLabel: 'Zurücksetzen',
            onApply: () => {
              setUnitFilter('');
              setJournalUnit('');
              setSearch('');
              setPriority('6');
              if (isLive && adminToken) void load({ unit: '', priority: '6', search: '' });
              else onNotify('Systemd- & Journald-Filter zurückgesetzt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'sysd-failed',
            title: 'Alle fehlgeschlagenen Systemd-Units anzeigen',
            description: 'Identifiziert abgestürzte Daemons oder fehlerhafte Boot-Abhängigkeiten.',
            command: 'systemctl --failed --no-pager',
          },
          {
            id: 'sysd-journal-err',
            title: 'Aktuelle Boot-Fehler im Journal prüfen',
            description: 'Zeigt die letzten 40 Einträge mit Schweregrad err oder höher seit Boot.',
            command: 'journalctl -p err -b -n 40 --no-pager',
          },
          {
            id: 'sysd-blame',
            title: 'Boot-Zeiten & langsame Dienste analysieren',
            description: 'Listet die Top-20-Units nach Initialisierungsdauer beim Systemstart.',
            command: 'systemd-analyze blame | head -n 20',
          },
        ]}
        reportFilename="arctis-systemd-journal-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Systemd-Dienste & Journald-Audit',
            `Aktive Units: ${status?.activeCount ?? 0} · Fehlerhafte Units: ${status?.failedCount ?? 0}`,
            `Aktiver Filter: Unit=${journalUnit || '*'} · Prio<=${priority} · Suche="${search || '—'}"`,
            `Journald-Einträge im Snapshot: ${status?.logs.length ?? 0}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Live Systemd-Dienste-Manager &amp; Journald-Filter-Suche
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            systemctl · journalctl -o json · Kritischer Systemdienst-Schutz aktiv (sshd, systemd-networkd, archvault-webui)
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono">
          <span className="text-emerald-600 dark:text-emerald-400">
            Aktiv: {status?.activeCount ?? 0}
          </span>
          <span className={status?.failedCount ? 'text-red-500 font-semibold' : 'text-slate-500'}>
            Fehlerhaft: {status?.failedCount ?? 0}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* Systemd Services Table */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold">Systemd-Dienste ({filteredUnits.length})</div>
          <input
            type="text"
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            placeholder="Dienst filtern (z. B. smb, docker, nginx)…"
            className="w-64 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
          />
        </div>

        <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
          {filteredUnits.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              {isLive
                ? 'Keine passenden Systemd-Dienste gefunden.'
                : 'Live-Systemd-Dienste werden bei aktiver Arch-Host-Verbindung geladen.'}
            </div>
          ) : (
            filteredUnits.slice(0, 60).map((u) => (
              <div key={u.unit} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-mono">
                    <span
                      className={`font-semibold ${
                        u.active === 'active'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : u.active === 'failed'
                          ? 'text-red-500'
                          : 'text-slate-500'
                      }`}
                    >
                      ●
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setJournalUnit(u.unit);
                        void load({ unit: u.unit });
                      }}
                      className="font-semibold text-slate-900 dark:text-white hover:text-[#0067C0] dark:hover:text-[#4CC2FF] truncate"
                    >
                      {u.unit}
                    </button>
                    <span className="text-[11px] text-slate-500">
                      {u.active}/{u.sub}
                    </span>
                    {u.critical && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400">
                        <Shield className="w-3 h-3" /> geschützt
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{u.description}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runUnitOp(u.unit, 'start')}
                    title="Starten"
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <Play className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runUnitOp(u.unit, 'restart')}
                    title="Neu starten"
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <RotateCw className="w-3 h-3" />
                  </button>
                  {!u.critical && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runUnitOp(u.unit, 'stop')}
                      title="Stoppen"
                      className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Square className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Live Journald Search */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold">Journald-Filter:</span>
          <input
            type="text"
            value={journalUnit}
            onChange={(e) => setJournalUnit(e.target.value)}
            placeholder="Unit (optional, z. B. nginx.service)"
            className="w-52 px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
          >
            <option value="3">Fehler (err &amp; kritisch)</option>
            <option value="4">Warnungen (warning+)</option>
            <option value="5">Hinweise (notice+)</option>
            <option value="6">Info (info+)</option>
            <option value="7">Alles (debug+)</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Suchbegriff…"
            className="flex-1 min-w-[160px] px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white"
          >
            <Search className="w-3.5 h-3.5" />
            Suchen
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-950 text-slate-200 p-3 font-mono text-[11px] space-y-1">
          {!status?.logs.length ? (
            <div className="text-slate-500">Keine Journald-Einträge für den aktuellen Filter.</div>
          ) : (
            status.logs.map((entry, idx) => (
              <div key={`${entry.timestamp}-${idx}`} className="leading-relaxed break-all">
                <span className="text-slate-500">{entry.timestamp.slice(11, 19)}</span>{' '}
                <span className="text-[#4CC2FF]">[{entry.unit}]</span>{' '}
                <span
                  className={
                    entry.priority <= 3
                      ? 'text-red-400'
                      : entry.priority === 4
                      ? 'text-amber-300'
                      : 'text-slate-200'
                  }
                >
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
      </section>
    </div>
  );
};
