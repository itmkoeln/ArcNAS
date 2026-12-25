import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  HardDrive,
  Lightbulb,
  PlusCircle,
  PowerOff,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import {
  DiskReplaceStatusResponse,
  fetchLiveDiskReplaceStatus,
  runLiveDiskReplaceAction,
} from '../../utils/liveHostClient';

interface DiskReplaceWizardPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_DISK_REPLACE: DiskReplaceStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  zfsAvailable: true,
  ledctlAvailable: true,
  pools: [
    {
      name: 'tank',
      health: 'DEGRADED',
      topology: 'raidz1-0',
      redundant: true,
      size: '21.8T',
      alloc: '14.2T',
      free: '7.6T',
      cap: '65%',
      resilverActive: false,
      resilverProgressPct: 0,
      resilverSummary: 'Kein laufender Resilver — bereit für Laufwerkstausch',
      members: [
        { device: '/dev/sda', state: 'ONLINE', readErrors: 0, writeErrors: 0, cksumErrors: 0 },
        { device: '/dev/sdb', state: 'ONLINE', readErrors: 0, writeErrors: 0, cksumErrors: 0 },
        { device: '/dev/sdc', state: 'DEGRADED', readErrors: 14, writeErrors: 2, cksumErrors: 7 },
        { device: '/dev/sdd', state: 'ONLINE', readErrors: 0, writeErrors: 0, cksumErrors: 0 },
      ],
    },
  ],
  spareCandidates: [
    {
      path: '/dev/sde',
      model: 'Seagate IronWolf Pro 8TB',
      serial: 'ZA19X8KM',
      wwn: '0x5000c500d41a2b91',
      sizeBytes: 8001563222016,
    },
    {
      path: '/dev/sdf',
      model: 'WD Red Plus 8TB',
      serial: 'WD-WX42D981',
      wwn: '0x50014ee2149a3c10',
      sizeBytes: 8001563222016,
    },
  ],
};

function formatDiskBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(1)} TB`;
  return `${(bytes / 1e9).toFixed(0)} GB`;
}

export const DiskReplaceWizardPanel: React.FC<DiskReplaceWizardPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<DiskReplaceStatusResponse>(liveConnected, PREVIEW_DISK_REPLACE);
  const [selectedPoolName, setSelectedPoolName] = useState<string>('tank');
  const [selectedMemberDev, setSelectedMemberDev] = useState<string>('/dev/sdc');
  const [selectedReplacementDev, setSelectedReplacementDev] = useState<string>('/dev/sde');
  const [confirmPhrase, setConfirmPhrase] = useState<string>('');
  const [spareConfirmPhrase, setSpareConfirmPhrase] = useState<string>('');
  const [ledLitDev, setLedLitDev] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyOp, setBusyOp] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setData(PREVIEW_DISK_REPLACE);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveDiskReplaceStatus(liveAuthToken);
      setData(res);
      if (res.pools.length > 0 && !res.pools.some((p) => p.name === selectedPoolName)) {
        const firstPool = res.pools[0];
        setSelectedPoolName(firstPool.name);
        const flagged = firstPool.members.find((m) => m.state !== 'ONLINE') || firstPool.members[0];
        if (flagged) setSelectedMemberDev(flagged.device);
      }
      if (res.spareCandidates.length > 0 && !res.spareCandidates.some((s) => s.path === selectedReplacementDev)) {
        setSelectedReplacementDev(res.spareCandidates[0].path);
      }
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Pool-Status konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken, selectedPoolName, selectedReplacementDev]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activePool = data?.pools.find((p) => p.name === selectedPoolName) || data?.pools[0] || null;
  const activeMember = activePool?.members.find((m) => m.device === selectedMemberDev) || activePool?.members[0] || null;
  const effectiveReplacement =
    data?.spareCandidates.find((c) => c.path === selectedReplacementDev)?.path ||
    data?.spareCandidates[0]?.path ||
    '/dev/sde';

  const execAction = async (opKey: string, payload: Record<string, unknown>, previewUpdater?: () => string) => {
    setBusyOp(opKey);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const msg = previewUpdater ? previewUpdater() : 'Aktion im Vorschaumodus ausgeführt.';
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'Laufwerkstausch', msg);
        return;
      }
      const res = await runLiveDiskReplaceAction(liveAuthToken, payload);
      setData(res.status);
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'Laufwerkstausch', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Laufwerkstausch-Aktion fehlgeschlagen.';
      setFeedback({ tone: 'err', text: msg });
      onAddLog?.('error', 'Laufwerkstausch', msg);
    } finally {
      setBusyOp(null);
    }
  };

  const handleToggleLed = () => {
    if (!activeMember) return;
    const enable = ledLitDev !== activeMember.device;
    void execAction(
      'led',
      { action: 'locate_led', device: activeMember.device, enable },
      () => {
        setLedLitDev(enable ? activeMember.device : null);
        return `Schacht-LED für ${activeMember.device} ${enable ? 'eingeschaltet (Blinkt)' : 'ausgeschaltet'} (Vorschau).`;
      }
    ).then(() => {
      if (liveConnected) setLedLitDev(enable ? activeMember.device : null);
    });
  };

  const handleOffline = () => {
    if (!activePool || !activeMember) return;
    void execAction(
      'offline',
      { action: 'offline_disk', poolName: activePool.name, device: activeMember.device },
      () => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                pools: prev.pools.map((p) =>
                  p.name === activePool.name
                    ? {
                        ...p,
                        members: p.members.map((m) =>
                          m.device === activeMember.device ? { ...m, state: 'OFFLINE' } : m
                        ),
                      }
                    : p
                ),
              }
            : prev
        );
        return `Laufwerk ${activeMember.device} sicher offline geschaltet (Vorschau).`;
      }
    );
  };

  const handleReplace = () => {
    if (!activePool || !activeMember || !effectiveReplacement) return;
    if (confirmPhrase.trim().toUpperCase() !== 'REPLACE') {
      setFeedback({ tone: 'err', text: 'Bitte zur Sicherheit exakt REPLACE eintippen.' });
      return;
    }
    void execAction(
      'replace',
      {
        action: 'replace_disk',
        poolName: activePool.name,
        device: activeMember.device,
        newDevice: effectiveReplacement,
        confirmPhrase: confirmPhrase.trim(),
      },
      () => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                pools: prev.pools.map((p) =>
                  p.name === activePool.name
                    ? {
                        ...p,
                        resilverActive: true,
                        resilverProgressPct: 42.5,
                        resilverSummary: `resilver in progress: 42.5% done · 284 MB/s · ETA 01:18:00`,
                        members: p.members.map((m) =>
                          m.device === activeMember.device
                            ? { device: effectiveReplacement, state: 'ONLINE', readErrors: 0, writeErrors: 0, cksumErrors: 0 }
                            : m
                        ),
                      }
                    : p
                ),
                spareCandidates: prev.spareCandidates.filter((s) => s.path !== effectiveReplacement),
              }
            : prev
        );
        setConfirmPhrase('');
        return `zpool replace gestartet: ${activeMember.device} → ${effectiveReplacement} (Vorschau).`;
      }
    );
  };

  const handleAddSpare = () => {
    if (!activePool || !effectiveReplacement) return;
    if (spareConfirmPhrase.trim().toUpperCase() !== 'SPARE') {
      setFeedback({ tone: 'err', text: 'Bitte zur Bestätigung der Hot-Spare-Zuweisung exakt SPARE eintippen.' });
      return;
    }
    void execAction(
      'add_spare',
      {
        action: 'add_spare',
        poolName: activePool.name,
        newDevice: effectiveReplacement,
        confirmPhrase: spareConfirmPhrase.trim(),
      },
      () => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                pools: prev.pools.map((p) =>
                  p.name === activePool.name
                    ? {
                        ...p,
                        members: [
                          ...p.members,
                          { device: `${effectiveReplacement} (SPARE)`, state: 'AVAIL', readErrors: 0, writeErrors: 0, cksumErrors: 0 },
                        ],
                      }
                    : p
                ),
                spareCandidates: prev.spareCandidates.filter((s) => s.path !== effectiveReplacement),
              }
            : prev
        );
        setSpareConfirmPhrase('');
        return `Hot-Spare ${effectiveReplacement} erfolgreich zu Pool „${activePool.name}“ hinzugefügt (Vorschau).`;
      }
    );
  };

  const copyCommand = (id: string, cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const expertChecklist = useMemo(() => {
    const pool = activePool?.name || 'tank';
    const dev = activeMember?.device || '/dev/sdc';
    const spare = effectiveReplacement || '/dev/sde';
    return [
      {
        id: 'step-smart',
        title: '1. Zustand & Seriennummer verifizieren',
        detail: 'S.M.A.R.T.-Status und Seriennummer der betroffenen Platte vor dem Ausbau protokollieren.',
        command: `smartctl -i -H -A ${dev}`,
        canExec: false,
      },
      {
        id: 'step-led',
        title: '2. Laufwerksschacht per LED lokalisieren',
        detail: 'Aktiviert die rote/gelbe Schacht-Identifikations-LED über SES2/ledmon.',
        command: `ledctl locate=${dev}`,
        canExec: true,
        execLabel: 'LED umschalten',
        onExec: handleToggleLed,
      },
      {
        id: 'step-offline',
        title: '3. Defekte Platte sauber aus dem Pool abmelden',
        detail: 'Nur bei redundanten Pools (Mirror/RAIDZ): verhindert Schreibzugriffe beim Ziehen.',
        command: `zpool offline ${pool} ${dev}`,
        canExec: Boolean(activePool?.redundant && activeMember?.state !== 'OFFLINE'),
        execLabel: 'Offline schalten',
        onExec: handleOffline,
      },
      {
        id: 'step-replace',
        title: '4. Ersatzlaufwerk einbinden & Resilver starten',
        detail: 'Startet den sofortigen Neuaufbau auf das freie Blockgerät (WWN/by-id empfohlen).',
        command: `zpool replace -f ${pool} ${dev} ${spare}`,
        canExec: false,
      },
      {
        id: 'step-monitor',
        title: '5. Live-Resilver & Prüfsummen überwachen',
        detail: 'Kontrolliert Fortschritt, Restzeit (ETA) und eventuelle CKSUM-Fehler bis ONLINE.',
        command: `zpool status -v ${pool}`,
        canExec: true,
        execLabel: 'Status neu laden',
        onExec: () => void refresh(),
      },
      {
        id: 'step-spare',
        title: '6. Optional: Hot-Spare zur automatischen Ausfallsicherung zuweisen',
        detail: 'Bindet ein freies Laufwerk als automatische Reserve für zukünftige Ausfälle an.',
        command: `zpool add ${pool} spare ${spare}`,
        canExec: false,
      },
    ];
  }, [activePool, activeMember, effectiveReplacement, ledLitDev]);

  const completedChecklistCount = expertChecklist.filter((item) => checkedSteps[item.id]).length;

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Dual-View Switcher (View 1: Geführter Assistent | View 2: Experten-Checkliste) */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Festplatten-Tausch-, Pool-Erweiterungs- &amp; Notfall-Assistent
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {data.pools.length} ZFS-Pool(s) · {data.spareCandidates.length} freie Ersatzlaufwerke · ledctl {data.ledctlAvailable ? 'bereit' : 'optional'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Dual-View Switcher */}
          <div
            role="tablist"
            aria-label="Recovery-Ansichtsmodus"
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'guided'}
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Ansicht 1: Geführter Assistent
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'expert'}
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Ansicht 2: Experten-Checkliste &amp; Befehle
            </button>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!activePool ? (
        <div className="p-8 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] text-center text-xs text-slate-500">
          Keine aktiven ZFS-Pools auf diesem Host erkannt.
        </div>
      ) : (
        <>
          {/* Live Resilver Progress Banner */}
          {activePool.resilverActive && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-[#0067C0]/45 dark:border-[#4CC2FF]/40 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  Resilver aktiv — Pool {activePool.name}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {activePool.resilverProgressPct.toFixed(1)} %
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#141414] overflow-hidden">
                <div
                  className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] rounded-full transition-all"
                  style={{ width: `${Math.min(100, activePool.resilverProgressPct)}%` }}
                />
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {activePool.resilverSummary}
              </p>
            </section>
          )}

          {viewMode === 'guided' ? (
            <>
              {/* VIEW 1: 4-Step Guided Flow Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Step 1: Pool & Defekte Platte wählen */}
                <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      1. Betroffenes Pool-Laufwerk wählen
                    </h3>
                    <select
                      value={activePool.name}
                      onChange={(e) => {
                        const nextPool = data.pools.find((p) => p.name === e.target.value);
                        setSelectedPoolName(e.target.value);
                        if (nextPool?.members[0]) setSelectedMemberDev(nextPool.members[0].device);
                      }}
                      className="px-2.5 py-1 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14]"
                    >
                      {data.pools.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name} ({p.topology} · {p.health})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    {activePool.redundant ? (
                      <>
                        <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Redundanz aktiv ({activePool.topology}) — sicherer Online-Tausch möglich.
                        </span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0" />
                        <span className="text-rose-600 dark:text-rose-400">
                          Keine Redundanz ({activePool.topology}) — Offline-Schalten zum Datenschutz gesperrt!
                        </span>
                      </>
                    )}
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                    {activePool.members.map((m) => {
                      const selected = activeMember?.device === m.device;
                      const hasErrors = m.readErrors + m.writeErrors + m.cksumErrors > 0 || m.state !== 'ONLINE';
                      return (
                        <button
                          key={m.device}
                          type="button"
                          onClick={() => setSelectedMemberDev(m.device)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                            selected
                              ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-slate-900 dark:text-white'
                              : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-mono">
                            <HardDrive className={`w-3.5 h-3.5 ${hasErrors ? 'text-amber-500' : 'text-slate-400'}`} />
                            <span className="font-semibold">{m.device}</span>
                          </div>
                          <div className="font-mono tabular-nums flex items-center gap-3">
                            <span className="text-[11px] text-slate-500">
                              R:{m.readErrors} W:{m.writeErrors} C:{m.cksumErrors}
                            </span>
                            <span
                              className={`font-semibold ${
                                m.state === 'ONLINE' || m.state === 'AVAIL'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : m.state === 'OFFLINE'
                                  ? 'text-slate-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {m.state}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Step 2–4: LED-Ortung, Offline & zpool replace */}
                <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
                  <div className="pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      2. LED-Ortung, sicher Offline schalten &amp; Ersetzen
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      Ziel: {activeMember ? `${activePool.name} → ${activeMember.device} (${activeMember.state})` : '-'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    <button
                      type="button"
                      disabled={!activeMember || busyOp === 'led'}
                      onClick={handleToggleLed}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-medium ${
                        ledLitDev === activeMember?.device
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      {ledLitDev === activeMember?.device ? 'Schacht-LED ausschalten' : 'Schacht-LED blinken (ledctl)'}
                    </button>
                    <button
                      type="button"
                      disabled={!activePool.redundant || !activeMember || activeMember.state === 'OFFLINE' || busyOp === 'offline'}
                      onClick={handleOffline}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 font-semibold disabled:opacity-40"
                    >
                      <PowerOff className="w-3.5 h-3.5" />
                      Sicher offline schalten
                    </button>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-3 text-xs">
                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1">
                        3. Freies Ersatz-Laufwerk auswählen (nur ungemountete Blockgeräte)
                      </label>
                      {data.spareCandidates.length === 0 ? (
                        <div className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>Kein freies Ersatzlaufwerk erkannt. Neue Platte einsetzen &amp; Status aktualisieren.</span>
                        </div>
                      ) : (
                        <select
                          value={effectiveReplacement}
                          onChange={(e) => setSelectedReplacementDev(e.target.value)}
                          className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
                        >
                          {data.spareCandidates.map((c) => (
                            <option key={c.path} value={c.path}>
                              {c.path} — {c.model} ({formatDiskBytes(c.sizeBytes)} · S/N {c.serial})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1">
                        4. Sicherheitsbestätigung (<span className="font-mono font-semibold text-slate-900 dark:text-white">REPLACE</span> eintippen)
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={confirmPhrase}
                          onChange={(e) => setConfirmPhrase(e.target.value)}
                          placeholder="REPLACE"
                          className="flex-1 min-w-[140px] px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          disabled={
                            busyOp === 'replace' ||
                            data.spareCandidates.length === 0 ||
                            confirmPhrase.trim().toUpperCase() !== 'REPLACE'
                          }
                          onClick={handleReplace}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-40 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          zpool replace starten
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {/* Pool-Erweiterung & Hot-Spare Zuweisung */}
              <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <PlusCircle className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Pool-Erweiterung: Automatische Hot-Spare-Reserve hinzufügen
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bindet <span className="font-mono text-slate-900 dark:text-white">{effectiveReplacement}</span> als
                    Hot-Spare an Pool <span className="font-mono text-slate-900 dark:text-white">{activePool.name}</span>{' '}
                    (<code className="font-mono">zpool add {activePool.name} spare {effectiveReplacement}</code>). Bei künftigen Ausfällen übernimmt OpenZFS automatisch.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={spareConfirmPhrase}
                    onChange={(e) => setSpareConfirmPhrase(e.target.value)}
                    placeholder="SPARE"
                    className="w-28 px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={
                      busyOp === 'add_spare' ||
                      data.spareCandidates.length === 0 ||
                      spareConfirmPhrase.trim().toUpperCase() !== 'SPARE'
                    }
                    onClick={handleAddSpare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0067C0]/45 bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF] font-semibold disabled:opacity-40 whitespace-nowrap"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Hot-Spare zuweisen
                  </button>
                </div>
              </section>
            </>
          ) : (
            /* VIEW 2: Experten-Checkliste & Direkte Arch-Linux-Befehle */
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                <div>
                  <div className="flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Experten-Checkliste &amp; Direkte Arch-Linux-Befehle
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    Kontext: Pool {activePool.name} ({activePool.topology}) · Ziel {activeMember?.device || '-'} · Ersatz {effectiveReplacement}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={activePool.name}
                    onChange={(e) => {
                      const nextPool = data.pools.find((p) => p.name === e.target.value);
                      setSelectedPoolName(e.target.value);
                      if (nextPool?.members[0]) setSelectedMemberDev(nextPool.members[0].device);
                    }}
                    className="px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14]"
                  >
                    {data.pools.map((p) => (
                      <option key={p.name} value={p.name}>
                        Pool: {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={activeMember?.device || ''}
                    onChange={(e) => setSelectedMemberDev(e.target.value)}
                    className="px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14]"
                  >
                    {activePool.members.map((m) => (
                      <option key={m.device} value={m.device}>
                        Platte: {m.device} ({m.state})
                      </option>
                    ))}
                  </select>
                  <span className="font-mono tabular-nums px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200">
                    {completedChecklistCount}/{expertChecklist.length} erledigt
                  </span>
                  <button
                    type="button"
                    onClick={() => setCheckedSteps({})}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                {expertChecklist.map((step) => {
                  const done = Boolean(checkedSteps[step.id]);
                  return (
                    <div
                      key={step.id}
                      className={`p-3.5 flex flex-col gap-2.5 transition-colors ${
                        done ? 'bg-emerald-500/[0.04]' : 'bg-transparent'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={done}
                            onChange={(e) =>
                              setCheckedSteps((prev) => ({ ...prev, [step.id]: e.target.checked }))
                            }
                            className="mt-0.5 rounded border-slate-300 dark:border-white/25 accent-[#0067C0]"
                          />
                          <div>
                            <div
                              className={`text-xs font-semibold ${
                                done
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {step.title}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {step.detail}
                            </p>
                          </div>
                        </label>

                        {step.canExec && step.onExec && (
                          <button
                            type="button"
                            onClick={step.onExec}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#0067C0]/40 bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:opacity-90"
                          >
                            {step.execLabel}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] border border-white/[0.08]">
                        <code className="overflow-x-auto whitespace-nowrap">{step.command}</code>
                        <button
                          type="button"
                          onClick={() => copyCommand(step.id, step.command)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[10px] text-slate-200 shrink-0"
                        >
                          {copiedId === step.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              Kopiert
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Kopieren
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
