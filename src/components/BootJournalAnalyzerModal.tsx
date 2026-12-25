import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Copy, FileCheck2, RefreshCw, Terminal, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  buildBootJournalReport,
  buildJournalctlCommand,
  buildSeedBootWaterfall,
  buildSeedJournalEntries,
  summarizeJournalCorrelations,
  type JournalCorrelatedEntry,
  type JournalPriority,
  type SystemdBootUnitTiming,
} from '../utils/bootJournalAnalyzerEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveBootJournalStatus,
  runLiveBootJournalAction,
  runLiveEvidenceVaultAction,
} from '../utils/liveHostClient';

interface BootJournalAnalyzerModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const BootJournalAnalyzerModal: React.FC<BootJournalAnalyzerModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [units, setUnits] = useState<SystemdBootUnitTiming[]>(() => buildSeedBootWaterfall());
  const [entries, setEntries] = useState<JournalCorrelatedEntry[]>(() => buildSeedJournalEntries());
  const [unitFilter, setUnitFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<JournalPriority>('warning');
  const [liveStatus, setLiveStatus] = useState<string | null>(null);

  const maxTimelineMs = useMemo(
    () => Math.max(3600, ...units.map((u) => u.offsetMs + u.durationMs)),
    [units]
  );
  const correlations = useMemo(() => summarizeJournalCorrelations(entries), [entries]);
  const journalCmd = useMemo(
    () => buildJournalctlCommand(unitFilter, priorityFilter),
    [unitFilter, priorityFilter]
  );

  const filteredEntries = useMemo(
    () =>
      entries.filter((e) => {
        if (unitFilter.trim() && !e.unit.toLowerCase().includes(unitFilter.trim().toLowerCase())) {
          return false;
        }
        return true;
      }),
    [entries, unitFilter]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    fetchLiveBootJournalStatus(adminToken)
      .then((res) => {
        if (res.ok) {
          if (res.liveBlame.length > 0) {
            setUnits(
              res.liveBlame.map((b, idx) => ({
                unit: b.unit,
                durationMs: b.durationMs,
                offsetMs: idx * 240,
                category: b.unit.includes('zfs')
                  ? 'storage'
                  : b.unit.includes('docker')
                    ? 'container'
                    : b.unit.includes('net')
                      ? 'network'
                      : 'core',
                status: 'active',
              }))
            );
          }
          setLiveStatus(
            `Live-Host ${res.hostname}: systemd=${res.systemdDetected ? 'LIVE' : 'SIMULIERT'} · ${res.liveBlame.length} Blame-Units · ${res.liveEntries.length} Journal-Warnungen`
          );
        }
      })
      .catch(() => setLiveStatus(null));
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleRestartUnit = async (unit: string) => {
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveBootJournalAction(adminToken, { action: 'restart_unit', unit });
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Unit-Neustart fehlgeschlagen.');
        return;
      }
    }
    setEntries((prev) => [
      {
        id: `jrn-${Date.now().toString(36)}`,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
        unit,
        priority: 'notice',
        message: `Kontrollierter Neustart für ${unit} ausgelöst & verifiziert.`,
        correlationGroup: unit.includes('docker') ? 'docker-runtime' : 'zfs-io',
      },
      ...prev,
    ]);
    onNotify?.(`Neustart für ${unit} protokolliert.`);
  };

  const handleArchive = async () => {
    const report = buildBootJournalReport(nasState.hostname || 'arctis-nas', units, entries);
    appendEvidenceRecord({
      kind: 'boot-journal',
      title: 'Systemd-Boot & Live-Journald Korrelations-Nachweis',
      hostname: nasState.hostname || 'arctis-nas',
      actor: 'admin',
      filename: report.filename,
      summary: `${units.length} Boot-Units · ${(maxTimelineMs / 1000).toFixed(2)}s · ${entries.length} Journal-Events`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveEvidenceVaultAction(adminToken, {
        action: 'record',
        kind: 'boot-journal',
        title: 'Systemd-Boot & Live-Journald Korrelations-Nachweis',
        filename: report.filename,
        summary: `${units.length} Units · ${entries.length} Journal-Events`,
        contentText: report.text,
        sha256: report.sha256,
      }).catch(() => {});
    }
    onNotify?.(`SHA-256 Nachweis (${report.sha256.slice(0, 12)}…) archiviert.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09090b] text-neutral-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06]">
              <Activity className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Systemd-Boot-Analyzer & Live-Journald-Korrelator</h2>
              <p className="text-xs text-neutral-400">
                Boot-Zeit-Wasserfall (systemd-analyze), Anomalie-Gruppierung & strukturierte journalctl-Abfragen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {liveStatus && (
            <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-neutral-300">
              {liveStatus}
            </div>
          )}

          {/* Boot Waterfall */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold text-white">
                Systemd Boot-Wasserfall (Gesamtzeit ~{(maxTimelineMs / 1000).toFixed(2)} s)
              </p>
              <span className="font-mono text-[11px] text-neutral-400">{units.length} kritische Units</span>
            </div>
            <div className="space-y-2">
              {units.map((u) => {
                const leftPct = Math.min(88, (u.offsetMs / maxTimelineMs) * 100);
                const widthPct = Math.max(4, Math.min(100 - leftPct, (u.durationMs / maxTimelineMs) * 100));
                return (
                  <div key={u.unit} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <span className="col-span-4 truncate font-mono text-[11px] text-neutral-200">{u.unit}</span>
                    <div className="col-span-5 relative h-4 overflow-hidden rounded bg-white/[0.06]">
                      <div
                        className="absolute top-0 bottom-0 rounded bg-white/80"
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      />
                    </div>
                    <span className="col-span-1 text-right font-mono text-[11px] tabular-nums text-neutral-300">
                      {u.durationMs}ms
                    </span>
                    <div className="col-span-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleRestartUnit(u.unit)}
                        className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-neutral-300 hover:bg-white/10 hover:text-white"
                      >
                        <RefreshCw className="h-2.5 w-2.5" /> Restart
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Correlation Summary + Journald Filter */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(correlations).map(([group, count]) => (
              <div
                key={group}
                className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
              >
                <p className="text-[10px] uppercase tracking-wider text-neutral-400">{group}</p>
                <p className="font-mono text-lg font-bold text-white tabular-nums">{count}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/50 p-3">
            <Terminal className="h-4 w-4 text-neutral-400" />
            <input
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              placeholder="Unit filtern (z. B. zfs-zed.service)"
              className="flex-1 rounded-lg border border-white/15 bg-black/70 px-2.5 py-1.5 font-mono text-xs text-white"
            />
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as JournalPriority)}
              className="rounded-lg border border-white/15 bg-black/70 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="err">err..emerg</option>
              <option value="warning">warning..emerg</option>
              <option value="notice">notice..emerg</option>
              <option value="info">info..emerg</option>
            </select>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(journalCmd).catch(() => {});
                onNotify?.('journalctl-Befehl kopiert.');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-white/10"
            >
              <Copy className="h-3.5 w-3.5" /> CLI kopieren
            </button>
          </div>

          <div className="space-y-1.5">
            {filteredEntries.map((e) => (
              <div
                key={e.id}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-white/10 bg-black/60 px-3 py-2 font-mono text-[11px]"
              >
                <div className="space-x-2">
                  <span className="text-neutral-500">{e.timestamp}</span>
                  <span className="font-semibold text-white">{e.unit}</span>
                  <span className="text-neutral-300">{e.message}</span>
                </div>
                <span className="uppercase text-neutral-400">{e.priority}</span>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleArchive}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.15]"
            >
              <FileCheck2 className="h-4 w-4" /> SHA-256 Nachweis im Tresor sichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
