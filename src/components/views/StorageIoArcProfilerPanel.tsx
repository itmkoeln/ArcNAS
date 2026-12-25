import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import { Gauge, Pause, Play, RefreshCw, Sliders } from 'lucide-react';
import {
  fetchLiveStoragePerfStatus,
  LiveConnectionMode,
  LiveStoragePerfResponse,
  tuneLiveZfsArcMax,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface StorageIoArcProfilerPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_PERF: LiveStoragePerfResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  totalRamMb: 65536,
  recommendedMinArcMb: 512,
  recommendedMaxArcMb: 55705,
  zfsAvailable: true,
  arc: {
    sizeBytes: 24.4 * 1024 ** 3,
    targetBytes: 28 * 1024 ** 3,
    maxBytes: 32 * 1024 ** 3,
    minBytes: 2 * 1024 ** 3,
    mfuBytes: 15.8 * 1024 ** 3,
    mruBytes: 7.9 * 1024 ** 3,
    hitRatioPct: 97.4,
    l2SizeBytes: 118 * 1024 ** 3,
    l2HitRatioPct: 84.2,
  },
  poolIo: [
    { name: 'tank', poolName: 'tank', isPool: true, allocBytes: 11.4 * 1024 ** 4, freeBytes: 12.6 * 1024 ** 4, readOps: 412, writeOps: 185, readBytesPerSec: 328 * 1024 ** 2, writeBytesPerSec: 164 * 1024 ** 2 },
    { name: 'raidz2-0', poolName: 'tank', isPool: false, allocBytes: 11.4 * 1024 ** 4, freeBytes: 12.6 * 1024 ** 4, readOps: 412, writeOps: 185, readBytesPerSec: 328 * 1024 ** 2, writeBytesPerSec: 164 * 1024 ** 2 },
    { name: 'nvme-fast', poolName: 'nvme-fast', isPool: true, allocBytes: 1.2 * 1024 ** 4, freeBytes: 2.8 * 1024 ** 4, readOps: 1640, writeOps: 780, readBytesPerSec: 1120 * 1024 ** 2, writeBytesPerSec: 540 * 1024 ** 2 },
  ],
};

function fmtGib(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 GiB';
  return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
}

function fmtMbps(bytesPerSec: number): string {
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MiB/s`;
}

export const StorageIoArcProfilerPanel: React.FC<StorageIoArcProfilerPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [data, setData] = useLiveDataState<LiveStoragePerfResponse>(isLive, PREVIEW_PERF);
  const [livePolling, setLivePolling] = useState(true);
  const [arcMaxMb, setArcMaxMb] = useState(32768);
  const [persistArc, setPersistArc] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLiveStoragePerfStatus(adminToken);
      setData(res);
      if (res.arc?.maxBytes) {
        setArcMaxMb(Math.round(res.arc.maxBytes / (1024 * 1024)));
      }
    } catch {
      // ignore until auth
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void load();
    if (!livePolling || !isLive || !adminToken) return;
    const t = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(t);
  }, [adminToken, isLive, livePolling, load]);

  const handleApplyArc = async () => {
    setSaving(true);
    try {
      if (!isLive) {
        setData((prev) => ({
          ...prev,
          arc: prev.arc ? { ...prev.arc, maxBytes: arcMaxMb * 1024 * 1024 } : prev.arc,
        }));
        onNotify?.(`ZFS ARC-Maximum auf ${arcMaxMb} MiB angepasst${persistArc ? ' (bootfest)' : ''} (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await tuneLiveZfsArcMax(adminToken, arcMaxMb, persistArc);
      setData(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ARC-Tuning fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setSaving(false);
    }
  };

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
        title="Storage I/O-Profiler & ZFS ARC-Tuner Studio"
        subtitle="Echtzeit-Pool-/VDEV-IOPS aus zpool iostat sowie sichere bootfeste Steuerung von zfs_arc_max"
        versionTag="v3.11.0 Arktika Somaterio"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'ARC Hit-Ratio',
            value: data.arc ? `${data.arc.hitRatioPct.toFixed(1)} %` : '—',
            sublabel: data.arc ? `L2ARC: ${data.arc.l2HitRatioPct.toFixed(1)} %` : 'ZFS Cache',
            tone: (data.arc?.hitRatioPct ?? 0) >= 90 ? 'ok' : 'warn',
          },
          {
            label: 'ARC Belegt / Max',
            value: data.arc ? fmtGib(data.arc.sizeBytes) : '—',
            sublabel: `Ziel-Max: ${(arcMaxMb / 1024).toFixed(1)} GiB`,
          },
          {
            label: 'Überwachte Pools',
            value: String(data.poolIo.filter((p) => p.isPool).length),
            sublabel: `${data.poolIo.length} VDEV-Einträge`,
          },
          {
            label: 'Live-Polling',
            value: livePolling ? 'Aktiv (5s)' : 'Pausiert',
            sublabel: persistArc ? 'Bootfest (/etc/modprobe.d)' : 'Nur Laufzeit',
            tone: livePolling ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-arc-balanced',
            title: '50 % RAM Balanced (NAS + Docker)',
            actionLabel: '50 % RAM setzen',
            description: 'Reserviert die Hälfte des System-RAM für ZFS ARC und schützt Container/VMs.',
            onApply: () => {
              const target = Math.max(2048, Math.round(data.totalRamMb * 0.5));
              setArcMaxMb(target);
              setPersistArc(true);
              onNotify?.(`ARC-Profil „50 % RAM“ (${target} MiB, bootfest) vorbereitet.`);
            },
          },
          {
            id: 'tpl-arc-vm-safe',
            title: '30 % RAM KVM/Docker-Schonprofil',
            actionLabel: 'KVM-Safe setzen',
            description: 'Hält 70 % RAM frei für intensive KVM-VMs, K3s-Pods und KI-Workloads.',
            onApply: () => {
              const target = Math.max(1024, Math.round(data.totalRamMb * 0.3));
              setArcMaxMb(target);
              setPersistArc(true);
              onNotify?.(`ARC-Profil „KVM-Schonprofil“ (${target} MiB) vorbereitet.`);
            },
          },
          {
            id: 'tpl-arc-max-cache',
            title: '70 % RAM Studio-Lesecache',
            actionLabel: '10GbE Studio setzen',
            description: 'Maximiert die ARC-Trefferquote für 4K/8K-Videoschnitt und SMB3-Multichannel.',
            onApply: () => {
              const target = Math.min(data.recommendedMaxArcMb, Math.round(data.totalRamMb * 0.7));
              setArcMaxMb(target);
              setPersistArc(true);
              onNotify?.(`ARC-Profil „Studio-Lesecache“ (${target} MiB) vorbereitet.`);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-arc-iostat',
            title: 'Live ZFS Pool- & VDEV-Durchsatz messen',
            command: 'zpool iostat -v -y 1 3',
            description: 'Zeigt echte Lese-/Schreib-IOPS und Bandbreite je VDEV.',
          },
          {
            id: 'chk-arc-params',
            title: 'Aktuelles zfs_arc_max & Modprobe-Persistenz prüfen',
            command: 'cat /sys/module/zfs/parameters/zfs_arc_max && cat /etc/modprobe.d/zfs.conf 2>/dev/null || true',
            description: 'Laufzeitwert stimmt mit persistenter modprobe-Konfiguration überein.',
          },
          {
            id: 'chk-arc-summary',
            title: 'ARC/L2ARC Trefferquote detailliert auslesen',
            command: 'arc_summary 2>/dev/null | head -n 35 || grep -E "^(hits|misses|size|c_max)" /proc/spl/kstat/zfs/arcstats',
            description: 'ARC Hit-Ratio stabil über 90 % bei warmem Cache.',
          },
        ]}
        reportFilename="arctisos-storage-io-arc-profiler.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.11.0 (Arktika Somaterio) — Storage I/O & ZFS ARC Profiler',
            `Gesamt-RAM: ${data.totalRamMb} MiB | ARC-Ziel: ${arcMaxMb} MiB (Bootfest: ${persistArc ? 'Ja' : 'Nein'})`,
            `ARC Hit-Ratio: ${data.arc ? `${data.arc.hitRatioPct.toFixed(1)} %` : '—'}`,
            `Überwachte Einträge: ${data.poolIo.length}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Gauge className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            Live I/O-Profiler & ZFS ARC-Tuner
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Durchsatz und IOPS je Pool/VDEV aus `zpool iostat` sowie sichere Live-Steuerung von `zfs_arc_max` mit RAM-Schutzboden.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLivePolling((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5"
          >
            {livePolling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {livePolling ? 'Auto-Refresh aktiv' : 'Pausiert'}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ARC Metrics Strip */}
      {data.arc && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">ARC Hit-Ratio</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {data.arc.hitRatioPct.toFixed(1)} %
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              L2ARC: {data.arc.l2HitRatioPct.toFixed(1)} %
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">ARC Belegt / Max</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {fmtGib(data.arc.sizeBytes)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Limit: {fmtGib(data.arc.maxBytes)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">MFU / MRU Aufteilung</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {fmtGib(data.arc.mfuBytes)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              MRU: {fmtGib(data.arc.mruBytes)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">Host-RAM / Schutzgrenze</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {(data.totalRamMb / 1024).toFixed(0)} GiB
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Max ARC: {(data.recommendedMaxArcMb / 1024).toFixed(1)} GiB
            </div>
          </div>
        </div>
      )}

      {/* Safe ZFS ARC Tuner */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[260px] space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              ZFS ARC-Maximum (`zfs_arc_max`)
            </span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
              {arcMaxMb} MiB ({(arcMaxMb / 1024).toFixed(1)} GiB)
            </span>
          </div>
          <input
            type="range"
            min={data.recommendedMinArcMb}
            max={data.recommendedMaxArcMb}
            step={256}
            value={Math.min(data.recommendedMaxArcMb, Math.max(data.recommendedMinArcMb, arcMaxMb))}
            onChange={(e) => setArcMaxMb(Number(e.target.value))}
            className="w-full accent-[#0077e6]"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>Min: {data.recommendedMinArcMb} MiB</span>
            <span>Sicherheits-Maximum: {data.recommendedMaxArcMb} MiB (mind. 2 GiB OS-Reserve)</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={persistArc}
              onChange={(e) => setPersistArc(e.target.checked)}
              className="rounded border-slate-300"
            />
            Bootfest (`/etc/modprobe.d/zfs.conf`)
          </label>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleApplyArc()}
            className="px-3.5 py-2 rounded-lg bg-[#0077e6] hover:bg-[#0064c4] text-white text-xs font-medium whitespace-nowrap"
          >
            {saving ? 'Wird angewendet…' : 'ARC-Limit anwenden'}
          </button>
        </div>
      </div>

      {/* Per-Pool / VDEV Live IO Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-lg">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5 font-medium">Pool / VDEV</th>
              <th className="px-3 py-2.5 font-medium text-right">Read IOPS</th>
              <th className="px-3 py-2.5 font-medium text-right">Write IOPS</th>
              <th className="px-3 py-2.5 font-medium text-right">Lesedurchsatz</th>
              <th className="px-3 py-2.5 font-medium text-right">Schreibdurchsatz</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-white/10 font-mono tabular-nums">
            {data.poolIo.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center font-sans text-slate-500 dark:text-slate-400">
                  Keine ZFS-Pool-I/O-Daten gemeldet.
                </td>
              </tr>
            ) : (
              data.poolIo.map((row, idx) => (
                <tr key={`${row.name}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                  <td className={`px-3 py-2 ${row.isPool ? 'font-semibold text-slate-900 dark:text-white' : 'pl-7 text-slate-600 dark:text-slate-300'}`}>
                    {row.name}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-800 dark:text-slate-200">{row.readOps}</td>
                  <td className="px-3 py-2 text-right text-slate-800 dark:text-slate-200">{row.writeOps}</td>
                  <td className="px-3 py-2 text-right text-[#0067C0] dark:text-[#4CC2FF]">{fmtMbps(row.readBytesPerSec)}</td>
                  <td className="px-3 py-2 text-right text-amber-600 dark:text-amber-400">{fmtMbps(row.writeBytesPerSec)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
