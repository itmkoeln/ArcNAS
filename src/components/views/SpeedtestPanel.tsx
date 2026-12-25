import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Clock,
  Gauge,
  HardDrive,
  Loader2,
  Lock,
  Network,
  Play,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import {
  DiskSpeedtestResult,
  fetchSpeedtestHistory,
  LanSpeedtestResult,
  LiveConnectionMode,
  runLiveDiskSpeedtest,
  runLiveLanSpeedtest,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SpeedtestPanelProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function classifyLanSpeed(mbit: number): { label: string; hint: string; tone: string } {
  if (mbit >= 4500) {
    return {
      label: '10 Gigabit-Niveau',
      hint: 'Hervorragende 10G-Verbindung für 4K/8K-Videoschnitt & schnelle Backups.',
      tone: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (mbit >= 1600) {
    return {
      label: '2,5 Gigabit-Niveau',
      hint: 'Schnelle 2,5G-Heimnetzverbindung — ideal für große Foto- & Videomediatheken.',
      tone: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (mbit >= 750) {
    return {
      label: 'Volles 1 Gigabit LAN',
      hint: 'Stabiler 1-Gigabit-Durchsatz. Für noch mehr Tempo empfiehlt sich ein 2,5G-Switch.',
      tone: 'text-[#0067C0] dark:text-[#4CC2FF]',
    };
  }
  if (mbit >= 200) {
    return {
      label: 'WLAN / Teilauslastung',
      hint: 'Typisch für schnelles WLAN 6. Per LAN-Kabel erreichst du deutlich stabilere Werte.',
      tone: 'text-amber-600 dark:text-amber-400',
    };
  }
  return {
    label: 'Engpass erkannt (100 Mbit / schwaches WLAN)',
    hint: 'Prüfe Netzwerkkabel (mind. Cat 5e/6), Switch-Port oder WLAN-Abstand.',
    tone: 'text-rose-600 dark:text-rose-400',
  };
}

function classifyDiskSpeed(writeMb: number, readMb: number): { label: string; tone: string } {
  const peak = Math.max(writeMb, readMb);
  if (peak >= 1200) return { label: 'NVMe SSD-Leistung', tone: 'text-emerald-600 dark:text-emerald-400' };
  if (peak >= 400) return { label: 'SATA SSD / Schnelles RAID', tone: 'text-emerald-600 dark:text-emerald-400' };
  if (peak >= 140) return { label: 'Gesunde NAS-Festplatte (HDD)', tone: 'text-[#0067C0] dark:text-[#4CC2FF]' };
  return { label: 'Langsamer Datenträger / hohe Last', tone: 'text-amber-600 dark:text-amber-400' };
}

export const SpeedtestPanel: React.FC<SpeedtestPanelProps> = ({
  state,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';

  const targets = useMemo(() => {
    const list: Array<{ label: string; path: string; sub: string }> = [];
    const seen = new Set<string>();
    for (const p of state.pools) {
      if (p.mountpoint && p.mountpoint !== '/' && !seen.has(p.mountpoint)) {
        seen.add(p.mountpoint);
        list.push({
          label: `${p.name} (${p.fsType})`,
          path: p.mountpoint,
          sub: `${p.topology} · ${p.mountpoint}`,
        });
      }
    }
    for (const s of state.smbShares) {
      if (s.path && !seen.has(s.path)) {
        seen.add(s.path);
        list.push({
          label: `Freigabe ${s.name}`,
          path: s.path,
          sub: s.path,
        });
      }
    }
    if (list.length === 0) {
      list.push({ label: 'NAS-Datenbereich (/srv)', path: '/srv', sub: '/srv' });
    }
    return list;
  }, [state.pools, state.smbShares]);

  const [selectedPath, setSelectedPath] = useState(targets[0]?.path || '/srv');
  const [diskSizeMb, setDiskSizeMb] = useState<number>(128);
  const [lanSizeMb, setLanSizeMb] = useState<number>(24);

  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lanBusyPhase, setLanBusyPhase] = useState<'idle' | 'ping' | 'download' | 'upload'>('idle');
  const [diskBusy, setDiskBusy] = useState(false);

  const [lanResult, setLanResult] = useState<LanSpeedtestResult | null>(
    isLive
      ? null
      : {
          pingMs: 0.8,
          downloadMbPerSec: 274.5,
          downloadMbitPerSec: 2302.4,
          uploadMbPerSec: 251.2,
          uploadMbitPerSec: 2107.2,
          testedAt: new Date().toISOString(),
        }
  );
  const [diskResult, setDiskResult] = useState<DiskSpeedtestResult | null>(
    isLive
      ? null
      : {
          id: 'spd-prev-1',
          testedAt: new Date().toISOString(),
          targetPath: targets[0]?.path || '/srv/tank',
          sizeMb: 128,
          writeMbPerSec: 468.4,
          readMbPerSec: 892.1,
          randomReadIops: 18420,
          randomReadMbPerSec: 72.0,
          writeMs: 273,
          readMs: 143,
        }
  );
  const [history, setHistory] = useState<DiskSpeedtestResult[]>([]);

  useEffect(() => {
    if (!targets.some((t) => t.path === selectedPath) && targets[0]) {
      setSelectedPath(targets[0].path);
    }
  }, [targets, selectedPath]);

  const loadHistory = useCallback(async () => {
    if (!isLive) return;
    if (!adminToken) {
      setAuthNeeded(true);
      return;
    }
    setAuthNeeded(false);
    try {
      const list = await fetchSpeedtestHistory(adminToken);
      setHistory(list);
      if (list[0] && !diskResult) {
        setDiskResult(list[0]);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
      }
    }
  }, [isLive, adminToken]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleRunLan = async () => {
    setErrorMsg(null);
    if (!isLive) {
      setLanBusyPhase('ping');
      await new Promise((r) => setTimeout(r, 250));
      setLanBusyPhase('download');
      await new Promise((r) => setTimeout(r, 350));
      setLanBusyPhase('upload');
      await new Promise((r) => setTimeout(r, 350));
      setLanResult({
        pingMs: 0.7,
        downloadMbPerSec: 281.2,
        downloadMbitPerSec: 2358.8,
        uploadMbPerSec: 264.6,
        uploadMbitPerSec: 2219.6,
        testedAt: new Date().toISOString(),
      });
      setLanBusyPhase('idle');
      onNotify('Netzwerk-Speedtest abgeschlossen (Vorschau).');
      return;
    }
    if (!adminToken) {
      setAuthNeeded(true);
      onRequireAuth?.();
      return;
    }
    try {
      const res = await runLiveLanSpeedtest(adminToken, lanSizeMb, (p) => setLanBusyPhase(p));
      setLanResult(res);
      onNotify(
        `LAN-Speedtest: ↓ ${res.downloadMbPerSec} MB/s (${res.downloadMbitPerSec} Mbit/s) · ↑ ${res.uploadMbPerSec} MB/s · Ping ${res.pingMs} ms`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'LAN-Speedtest fehlgeschlagen.');
      }
    } finally {
      setLanBusyPhase('idle');
    }
  };

  const handleRunDisk = async () => {
    setErrorMsg(null);
    setDiskBusy(true);
    try {
      if (!isLive) {
        await new Promise((r) => setTimeout(r, 600));
        const res: DiskSpeedtestResult = {
          id: `spd-prev-${Date.now()}`,
          testedAt: new Date().toISOString(),
          targetPath: selectedPath,
          sizeMb: diskSizeMb,
          writeMbPerSec: 512.4,
          readMbPerSec: 945.8,
          randomReadIops: 21340,
          randomReadMbPerSec: 83.4,
          writeMs: Math.round((diskSizeMb / 512.4) * 1000),
          readMs: Math.round((diskSizeMb / 945.8) * 1000),
        };
        setDiskResult(res);
        setHistory((prev) => [res, ...prev].slice(0, 8));
        onNotify(`Speicher-Speedtest für ${selectedPath} abgeschlossen (Vorschau).`);
        return;
      }
      if (!adminToken) {
        setAuthNeeded(true);
        onRequireAuth?.();
        return;
      }
      const res = await runLiveDiskSpeedtest(adminToken, selectedPath, diskSizeMb);
      setDiskResult(res);
      setHistory((prev) => [res, ...prev].slice(0, 12));
      onNotify(
        `Pool-Speedtest (${res.targetPath}): Schreiben ${res.writeMbPerSec} MB/s · Lesen ${res.readMbPerSec} MB/s · ${res.randomReadIops} IOPS`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Speicher-Speedtest fehlgeschlagen.');
      }
    } finally {
      setDiskBusy(false);
    }
  };

  const handleRunBoth = async () => {
    await handleRunLan();
    await handleRunDisk();
  };

  if (isLive && authNeeded) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-8 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <div className="max-w-md space-y-1">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Admin-Anmeldung für den NAS- &amp; Netzwerk-Speedtest erforderlich
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Misst die echte Übertragungsrate zwischen deinem Gerät und dem NAS sowie die Lese-/Schreibgeschwindigkeit
            deiner Speicher-Pools direkt auf dem Host.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
        >
          <Lock className="w-3.5 h-3.5" />
          Als Administrator anmelden
        </button>
      </div>
    );
  }

  const lanClass = lanResult ? classifyLanSpeed(Math.max(lanResult.downloadMbitPerSec, lanResult.uploadMbitPerSec)) : null;
  const diskClass = diskResult ? classifyDiskSpeed(diskResult.writeMbPerSec, diskResult.readMbPerSec) : null;
  const busy = lanBusyPhase !== 'idle' || diskBusy;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="NAS- & Heimnetz-Speedtest Studio (1G / 2,5G / 10G)"
        subtitle="Non-destruktive Durchsatz- und Latenzmessung für LAN-Verbindungen sowie sequenzielle & 4K-Random-Pool-Benchmarks."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-speedtest-benchmark-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Netzwerk- & Speicher-Speedtest Bericht',
            `LAN Download: ${lanResult ? `${lanResult.downloadMbPerSec} MB/s (${lanResult.downloadMbitPerSec} Mbit/s)` : 'n/a'}`,
            `LAN Upload: ${lanResult ? `${lanResult.uploadMbPerSec} MB/s (${lanResult.uploadMbitPerSec} Mbit/s)` : 'n/a'}`,
            `LAN Latenz (Ping): ${lanResult ? `${lanResult.pingMs} ms` : 'n/a'}`,
            `Pool (${selectedPath}): Lesen ${diskResult?.readMbPerSec ?? 'n/a'} MB/s · Schreiben ${diskResult?.writeMbPerSec ?? 'n/a'} MB/s · 4K IOPS ${diskResult?.randomReadIops ?? 'n/a'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'LAN Download',
            value: lanResult ? `${lanResult.downloadMbitPerSec} Mbit/s` : '—',
            sublabel: lanResult ? `${lanResult.downloadMbPerSec} MB/s` : 'Nicht gemessen',
            tone: (lanResult?.downloadMbitPerSec ?? 0) >= 750 ? 'ok' : 'warn',
          },
          {
            label: 'LAN Ping',
            value: lanResult ? `${lanResult.pingMs} ms` : '—',
            sublabel: lanClass ? lanClass.label : 'Heimnetz-Latenz',
          },
          {
            label: 'Pool Lesen / Schreiben',
            value: diskResult ? `${diskResult.readMbPerSec} / ${diskResult.writeMbPerSec} MB/s` : '—',
            sublabel: selectedPath,
            tone: (diskResult?.readMbPerSec ?? 0) >= 140 ? 'ok' : 'default',
          },
          {
            label: '4K Random Read',
            value: diskResult ? `${diskResult.randomReadIops.toLocaleString('de-DE')} IOPS` : '—',
            sublabel: diskClass ? diskClass.label : 'Speicher-Reaktion',
          },
        ]}
        templates={[
          {
            id: 'tpl-spd-full',
            title: 'Kompletter LAN + Pool Speedtest',
            description: 'Misst nacheinander Netzwerk-Latenz, Download/Upload und die Pool-Geschwindigkeit.',
            actionLabel: 'Volltest starten',
            onApply: () => void handleRunBoth(),
          },
          {
            id: 'tpl-spd-10g',
            title: '10G-LAN Durchsatz-Check (48 MB)',
            description: 'Nutzt das größte 48-MB-Testpaket für präzise 2,5GbE- und 10GbE-Messungen.',
            actionLabel: '48-MB LAN-Test',
            onApply: () => {
              setLanSizeMb(48);
              void handleRunLan();
            },
          },
          {
            id: 'tpl-spd-disk-256',
            title: 'Präziser Pool-Benchmark (256 MB)',
            description: 'Schreibt 256 MB unkomprimierbare Daten mit fsync zur echten Cache-Umgehung.',
            actionLabel: '256-MB Pool-Test',
            onApply: () => {
              setDiskSizeMb(256);
              void handleRunDisk();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-spd-iperf3',
            title: 'iperf3 Server für 10GbE-Client-Tests',
            description: 'Startet einen iperf3-Endpunkt für mehrstreamige Durchsatzmessungen vom Arbeits-PC.',
            command: 'iperf3 -s',
          },
          {
            id: 'chk-spd-ethtool',
            title: 'Ausgehandelte Link-Geschwindigkeit prüfen',
            description: 'Zeigt an, ob der Switch-Port mit 1000Mb/s, 2500Mb/s oder 10000Mb/s verhandelt wurde.',
            command: 'ethtool eth0 | grep -i speed',
          },
          {
            id: 'chk-spd-fio',
            title: 'Direkter fio Speicher-Benchmark',
            description: 'Führt einen sequenziellen Direct-I/O-Lesetest ohne Page-Cache-Verfälschung aus.',
            command: 'fio --name=seqread --rw=read --bs=1M --size=256M --direct=1',
          },
        ]}
      />
      {/* Top 1-Click Hero */}
      <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Gauge className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                1-Klick NAS- &amp; Netzwerk-Speedtest
              </h2>
              {!isLive && (
                <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                  Vorschau-Modus
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Prüft mit einem Klick, ob dein Heimnetzwerk (1G / 2,5G / 10G) und deine NAS-Speicherpools die volle
              Geschwindigkeit erreichen — ohne bestehende Dateien zu verändern.
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunBoth()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50 shrink-0"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {busy ? 'Messung läuft…' : 'Kompletten Speedtest starten'}
          </button>
        </div>

        {errorMsg && (
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Two Main Cards: LAN Speedtest & Disk/Pool Speedtest */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Card 1: LAN Speedtest (Browser <-> NAS) */}
        <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Netzwerk-Verbindung (Dein Gerät ↔ NAS)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Misst echte Latenz, Download- und Upload-Rate direkt über dein lokales Netz.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={lanSizeMb}
                onChange={(e) => setLanSizeMb(Number(e.target.value))}
                disabled={busy}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12]"
              >
                <option value={16}>16 MB Paket</option>
                <option value={24}>24 MB Paket</option>
                <option value={48}>48 MB Paket</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunLan()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] disabled:opacity-50"
              >
                {lanBusyPhase !== 'idle' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                LAN testen
              </button>
            </div>
          </div>

          {lanBusyPhase !== 'idle' && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-xs text-[#0067C0] dark:text-[#4CC2FF] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {lanBusyPhase === 'ping'
                ? 'Messe Reaktionszeit (Ping)…'
                : lanBusyPhase === 'download'
                ? 'Messe Download-Rate vom NAS…'
                : 'Messe Upload-Rate zum NAS…'}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-4 space-y-1">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-500" />
                Download
              </div>
              <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {lanResult ? `${lanResult.downloadMbPerSec}` : '—'}
                <span className="text-xs font-normal text-slate-500 ml-1">MB/s</span>
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {lanResult ? `${lanResult.downloadMbitPerSec} Mbit/s` : 'Noch nicht getestet'}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-4 space-y-1">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <ArrowUpFromLine className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Upload
              </div>
              <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {lanResult ? `${lanResult.uploadMbPerSec}` : '—'}
                <span className="text-xs font-normal text-slate-500 ml-1">MB/s</span>
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {lanResult ? `${lanResult.uploadMbitPerSec} Mbit/s` : 'Noch nicht getestet'}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-4 space-y-1">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-amber-500" />
                Latenz
              </div>
              <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {lanResult ? `${lanResult.pingMs}` : '—'}
                <span className="text-xs font-normal text-slate-500 ml-1">ms</span>
              </div>
              <div className="text-[11px] text-slate-500">Median (5 Messungen)</div>
            </div>
          </div>

          {lanClass && (
            <div className="rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-3.5 text-xs space-y-1">
              <div className={`font-semibold flex items-center gap-1.5 ${lanClass.tone}`}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Bewertung: {lanClass.label}
              </div>
              <p className="text-slate-600 dark:text-slate-400">{lanClass.hint}</p>
            </div>
          )}
        </section>

        {/* Card 2: Pool / Disk Speedtest */}
        <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Speicher-Pool &amp; Laufwerks-Benchmark
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Schreibt unkomprimierbare Testdaten (mit fsync), liest sie zurück und räumt automatisch auf.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunDisk()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] disabled:opacity-50 shrink-0"
            >
              {diskBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              Pool testen
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select
              value={selectedPath}
              onChange={(e) => setSelectedPath(e.target.value)}
              disabled={busy}
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12]"
            >
              {targets.map((t) => (
                <option key={t.path} value={t.path}>
                  {t.label} — {t.path}
                </option>
              ))}
            </select>
            <select
              value={diskSizeMb}
              onChange={(e) => setDiskSizeMb(Number(e.target.value))}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12]"
            >
              <option value={64}>64 MB (Schnell)</option>
              <option value={128}>128 MB (Empfohlen)</option>
              <option value={256}>256 MB (Genau)</option>
              <option value={512}>512 MB (Intensiv)</option>
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-4 space-y-1">
              <div className="text-[11px] text-slate-500">Schreiben (Seq.)</div>
              <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {diskResult ? `${diskResult.writeMbPerSec}` : '—'}
                <span className="text-xs font-normal text-slate-500 ml-1">MB/s</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {diskResult ? `${diskResult.sizeMb} MB in ${diskResult.writeMs} ms` : '—'}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-4 space-y-1">
              <div className="text-[11px] text-slate-500">Lesen (Seq.)</div>
              <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {diskResult ? `${diskResult.readMbPerSec}` : '—'}
                <span className="text-xs font-normal text-slate-500 ml-1">MB/s</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {diskResult ? `${diskResult.sizeMb} MB in ${diskResult.readMs} ms` : '—'}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-4 space-y-1">
              <div className="text-[11px] text-slate-500">4K Zufalls-Lesen</div>
              <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {diskResult ? diskResult.randomReadIops.toLocaleString('de-DE') : '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {diskResult ? `IOPS (${diskResult.randomReadMbPerSec} MB/s)` : 'IOPS'}
              </div>
            </div>
          </div>

          {diskClass && diskResult && (
            <div className="rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] p-3.5 text-xs flex items-center justify-between gap-2">
              <span className={`font-semibold flex items-center gap-1.5 ${diskClass.tone}`}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                {diskClass.label}
              </span>
              <span className="text-slate-500 font-mono truncate">{diskResult.targetPath}</span>
            </div>
          )}
        </section>
      </div>

      {/* Benchmark History */}
      {history.length > 0 && (
        <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Letzte Speicher-Messungen
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500">
                  <th className="py-2 pr-4 font-medium">Zeitpunkt</th>
                  <th className="py-2 pr-4 font-medium">Zielpfad</th>
                  <th className="py-2 pr-4 font-medium">Testgröße</th>
                  <th className="py-2 pr-4 font-medium">Schreiben</th>
                  <th className="py-2 pr-4 font-medium">Lesen</th>
                  <th className="py-2 font-medium">4K IOPS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 pr-4 text-slate-500">
                      {new Date(h.testedAt).toLocaleString('de-DE')}
                    </td>
                    <td className="py-2 pr-4 font-mono text-slate-800 dark:text-slate-200">
                      {h.targetPath}
                    </td>
                    <td className="py-2 pr-4">{h.sizeMb} MB</td>
                    <td className="py-2 pr-4 font-semibold text-slate-900 dark:text-white">
                      {h.writeMbPerSec} MB/s
                    </td>
                    <td className="py-2 pr-4 font-semibold text-emerald-600 dark:text-emerald-400">
                      {h.readMbPerSec} MB/s
                    </td>
                    <td className="py-2 tabular-nums">{h.randomReadIops.toLocaleString('de-DE')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
