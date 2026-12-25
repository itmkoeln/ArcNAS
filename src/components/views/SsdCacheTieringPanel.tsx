import React, { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  Flame,
  Gauge,
  HardDrive,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Zap,
} from 'lucide-react';
import { NasState, SsdCacheProfile, SsdCacheStatus, SsdTierMode } from '../../types/nas';
import {
  createLiveSsdCacheProfile,
  fetchLiveSsdCacheStatus,
  LiveConnectionMode,
  runLiveSsdCacheAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SsdCacheTieringPanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const MODE_LABELS: Record<SsdTierMode, { title: string; desc: string }> = {
  'zfs-l2arc': { title: 'ZFS L2ARC (Read-Cache)', desc: 'Beschleunigt zufällige Lesezugriffe auf HDD-Pools ohne Datenverlustrisiko.' },
  'zfs-slog': { title: 'ZFS SLOG / ZIL (Sync-Write)', desc: 'Beschleunigt NFS/iSCSI/VM synchrone Schreibvorgänge (PLP-SSD empfohlen).' },
  'zfs-special': { title: 'ZFS Special Metadata VDEV', desc: 'Hält Dateisystem-Metadaten & kleine Blöcke dauerhaft auf NVMe.' },
  'lvmcache-rw': { title: 'LVM-Cache (Read/Write)', desc: 'Universeller Linux-Blockcache (Write-Through oder Write-Back).' },
  bcache: { title: 'bcache Block-Beschleuniger', desc: 'Kernel-Block-Caching für XFS/ext4/Btrfs-Datenpools.' },
  'qtier-auto': { title: 'Qtier Auto-Tiering (Hot/Cold)', desc: 'Verschiebt häufig genutzte Blöcke zeitgesteuert zwischen NVMe und HDD.' },
};

export const SsdCacheTieringPanel: React.FC<SsdCacheTieringPanelProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<SsdCacheStatus | null>(null);
  const [previewProfiles, setPreviewProfiles] = useState<SsdCacheProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [step, setStep] = useState(0);

  // Wizard state
  const [name, setName] = useState('NVMe-Cache-Tier-01');
  const [poolName, setPoolName] = useState(
    state.pools.find((p) => p.mountpoint !== '/')?.name || state.pools[0]?.name || 'tank'
  );
  const [mode, setMode] = useState<SsdTierMode>('qtier-auto');
  const [selectedDevices, setSelectedDevices] = useState<string[]>([]);
  const [manualDevice, setManualDevice] = useState('/dev/nvme0n1');
  const [writePolicy, setWritePolicy] = useState<'read-only' | 'write-through' | 'write-back'>('write-through');
  const [wearThreshold, setWearThreshold] = useState(90);
  const [qtierSchedule, setQtierSchedule] = useState('Täglich 02:00 (Hot/Cold Rebalance)');

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await fetchLiveSsdCacheStatus(adminToken);
      setStatus(res);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  }, [adminToken, connectionMode, onRequireAuth]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const profiles = connectionMode === 'live-host' ? status?.profiles || [] : previewProfiles;
  const candidateSsds =
    connectionMode === 'live-host'
      ? status?.candidateSsds || []
      : state.disks
          .filter((d) => /nvme|ssd/i.test(d.interfaceType) || /ssd|solid/i.test(d.rpm))
          .map((d) => ({
            devicePath: d.devicePath,
            model: d.model,
            sizeGb: d.capacityGb,
            wearPct: 4,
            transport: d.interfaceType,
          }));

  const effectiveDevices = selectedDevices.length > 0 ? selectedDevices : manualDevice.trim() ? [manualDevice.trim()] : [];

  const handleCreate = async () => {
    const payload: Partial<SsdCacheProfile> = {
      name: name.trim(),
      poolName: poolName.trim(),
      mode,
      cacheDevices: effectiveDevices,
      writePolicy: mode === 'zfs-l2arc' ? 'read-only' : writePolicy,
      wearProtectThresholdPct: wearThreshold,
      qtierSchedule: mode === 'qtier-auto' ? qtierSchedule : undefined,
    };

    if (connectionMode !== 'live-host') {
      const created: SsdCacheProfile = {
        id: `ssdcache-${Date.now().toString(36)}`,
        name: payload.name || 'SSD-Cache',
        poolName: payload.poolName || 'tank',
        mode,
        cacheDevices: effectiveDevices,
        writePolicy: payload.writePolicy || 'write-through',
        wearProtectThresholdPct: wearThreshold,
        qtierSchedule: payload.qtierSchedule,
        hitRatePct: 91,
        dirtyRatioPct: payload.writePolicy === 'write-back' ? 8 : 0,
        ssdWearPct: 4,
        status: 'active',
        createdAt: new Date().toISOString(),
      };
      setPreviewProfiles((prev) => [created, ...prev]);
      setShowWizard(false);
      onNotify(`SSD-Cache / Tiering "${created.name}" aktiviert.`);
      return;
    }

    setBusyId('create');
    try {
      const res = await createLiveSsdCacheProfile(adminToken, payload);
      onNotify(res.message);
      setShowWizard(false);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'SSD-Cache konnte nicht erstellt werden.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAction = async (id: string, action: 'flush' | 'detach' | 'rebalance') => {
    if (connectionMode !== 'live-host') {
      if (action === 'detach') setPreviewProfiles((p) => p.filter((x) => x.id !== id));
      else {
        setPreviewProfiles((p) =>
          p.map((x) => (x.id === id ? { ...x, dirtyRatioPct: action === 'flush' ? 0 : x.dirtyRatioPct } : x))
        );
      }
      onNotify(`SSD-Cache Aktion "${action}" ausgeführt.`);
      return;
    }
    setBusyId(id);
    try {
      const res = await runLiveSsdCacheAction(adminToken, { id, action });
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const wizardSteps = [
    {
      id: 'mode',
      title: 'Pool & Caching-Modus',
      description: 'Qtier, ZFS oder LVM-Cache',
      canProceed: Boolean(name.trim() && poolName.trim()),
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Profil-Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ziel-Speicherpool</label>
              <select
                value={poolName}
                onChange={(e) => setPoolName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              >
                {state.pools.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} ({p.fsType})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(Object.keys(MODE_LABELS) as SsdTierMode[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  mode === k
                    ? 'border-[#0067C0] bg-[#0067C0]/10 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                    : 'border-slate-200 dark:border-white/10 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{MODE_LABELS[k].title}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{MODE_LABELS[k].desc}</div>
              </button>
            ))}
          </div>
        </div>
      ),
    },
    {
      id: 'devices',
      title: 'SSD / NVMe wählen',
      description: 'Cache-Laufwerke zuweisen',
      canProceed: effectiveDevices.length > 0,
      content: (
        <div className="space-y-4">
          {candidateSsds.length > 0 ? (
            <div className="space-y-2">
              {candidateSsds.map((ssd) => {
                const checked = selectedDevices.includes(ssd.devicePath);
                return (
                  <label
                    key={ssd.devicePath}
                    className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer ${
                      checked
                        ? 'border-[#0067C0] bg-[#0067C0]/10 dark:border-[#4CC2FF]'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedDevices((prev) =>
                            checked ? prev.filter((x) => x !== ssd.devicePath) : [...prev, ssd.devicePath]
                          )
                        }
                      />
                      <div>
                        <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {ssd.devicePath} · {ssd.model}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ssd.sizeGb} GB · {ssd.transport} · Verschleiß {ssd.wearPct}%
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Keine freien NVMe/SSD-Geräte automatisch gelistet — Pfad manuell angeben:
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Manueller SSD-/NVMe-Gerätepfad (Fallback)
            </label>
            <input
              type="text"
              value={manualDevice}
              onChange={(e) => setManualDevice(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              placeholder="/dev/nvme0n1"
            />
          </div>
        </div>
      ),
    },
    {
      id: 'policy',
      title: 'Schreibmodus & Verschleiß-Schutz',
      description: 'TBW-Bypass & Auto-Tiering',
      canProceed: true,
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['read-only', 'Read-Only (Sicher)'],
                ['write-through', 'Write-Through'],
                ['write-back', 'Write-Back (Max IOPS)'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                disabled={mode === 'zfs-l2arc' && val !== 'read-only'}
                onClick={() => setWritePolicy(val)}
                className={`px-3 py-2 rounded-lg border text-xs font-medium ${
                  (mode === 'zfs-l2arc' ? 'read-only' : writePolicy) === val
                    ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:border-[#4CC2FF] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 disabled:opacity-40'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Automatischer SSD-Verschleiß-Bypass ab (% TBW-Verbrauch): {wearThreshold}%
            </label>
            <input
              type="range"
              min={60}
              max={95}
              value={wearThreshold}
              onChange={(e) => setWearThreshold(Number(e.target.value))}
              className="w-full"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Überschreitet die SSD diesen SMART-Verschleißwert, spült ArctisOS den Cache automatisch zurück und schaltet auf sicheren Durchgriff um.
            </p>
          </div>
          {mode === 'qtier-auto' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Qtier Auto-Tiering Zeitplan
              </label>
              <input
                type="text"
                value={qtierSchedule}
                onChange={(e) => setQtierSchedule(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Zusammenfassung',
      description: 'Konfiguration anwenden',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Profil', value: name },
            { label: 'Ziel-Pool', value: poolName },
            { label: 'Modus', value: MODE_LABELS[mode].title },
            { label: 'Cache-Geräte', value: effectiveDevices.join(', '), mono: true },
            { label: 'Schreibmodus', value: mode === 'zfs-l2arc' ? 'read-only' : writePolicy },
            { label: 'Verschleiß-Schutz', value: `Auto-Bypass ab ${wearThreshold}% TBW` },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="SSD-Cache & Auto-Tiering Studio"
        subtitle="ZFS L2ARC/SLOG/Special-VDEV, LVM-Cache, bcache und zeitgesteuertes Qtier Hot/Cold-Tiering mit SMART Wear-Guard."
        versionTag="v3.5.0 Arktika Paruo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-ssd-cache-tiering-pruefbericht.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — SSD-Cache & Auto-Tiering Prüfbericht',
            `Aktive Cache-Profile: ${profiles.length} · Erkannte SSD/NVMe-Kandidaten: ${candidateSsds.length}`,
            `Vorauswahl Modus: ${MODE_LABELS[mode].title} · Ziel-Pool: ${poolName}`,
            `SMART Wear-Guard Bypass-Schwelle: ${wearThreshold} % TBW`,
            ...profiles.map(
              (p) => `- ${p.name} (${p.mode}) auf Pool ${p.poolName}: Hitrate ${p.hitRatePct}%, Dirty ${p.dirtyRatioPct}%, Wear ${p.ssdWearPct}%`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktive Cache-Tiers',
            value: `${profiles.length}`,
            sublabel: profiles.length > 0 ? `${profiles[0].poolName}` : 'Noch nicht konfiguriert',
            tone: profiles.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'SSD/NVMe Kandidaten',
            value: `${candidateSsds.length}`,
            sublabel: candidateSsds[0]?.devicePath || 'Manuelle Pfadangabe',
          },
          {
            label: 'Ø Hitrate',
            value: profiles.length
              ? `${Math.round(profiles.reduce((a, b) => a + b.hitRatePct, 0) / profiles.length)} %`
              : '—',
            sublabel: MODE_LABELS[mode].title.split(' ')[0],
            tone: profiles.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'SMART Wear-Guard',
            value: `${wearThreshold} %`,
            sublabel: 'Auto-Flush & Bypass',
            tone: 'ok',
          },
        ]}
        templates={[
          {
            id: 'tier-l2arc',
            title: 'ZFS L2ARC Read-Cache',
            description: 'Öffnet den Assistenten vorkonfiguriert für risikofreies Read-Only L2ARC-Caching auf NVMe.',
            actionLabel: 'L2ARC Assistent öffnen',
            onApply: () => {
              setMode('zfs-l2arc');
              setWritePolicy('read-only');
              setName('NVMe-L2ARC-ReadCache');
              setStep(0);
              setShowWizard(true);
            },
          },
          {
            id: 'tier-slog',
            title: 'ZFS SLOG Sync-Write',
            description: 'Konfiguriert ein separates ZIL/SLOG-Gerät für schnelle synchrone NFS-, iSCSI- und VM-Writes.',
            actionLabel: 'SLOG Assistent öffnen',
            onApply: () => {
              setMode('zfs-slog');
              setWritePolicy('write-through');
              setName('NVMe-SLOG-Sync');
              setStep(0);
              setShowWizard(true);
            },
          },
          {
            id: 'tier-qtier',
            title: 'Qtier Auto-Tiering (Hot/Cold)',
            description: 'Richtet nächtliches Block-Tiering zwischen NVMe-Hot-Tier und HDD-Cold-Tier mit Wear-Schutz ein.',
            actionLabel: 'Qtier Assistent öffnen',
            onApply: () => {
              setMode('qtier-auto');
              setWritePolicy('write-through');
              setName('NVMe-Qtier-Auto');
              setStep(0);
              setShowWizard(true);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'tier-zpool',
            title: 'ZFS Cache-, Log- und Special-VDEVs prüfen',
            description: 'Zeigt IOPS und Durchsatz je VDEV inklusive L2ARC- und SLOG-Geräten.',
            command: 'zpool iostat -v 1 3',
          },
          {
            id: 'tier-arcstat',
            title: 'ARC & L2ARC Hitrate live überwachen',
            description: 'Zeigt Trefferquote, L2ARC-Größe und Leselatenzen aus dem ZFS-Kernelmodul.',
            command: 'arcstat -f time,read,hits,hit%,l2hits,l2hit%,l2size 1 5',
          },
          {
            id: 'tier-lvmcache',
            title: 'LVM-Cache Policy & Dirty-Blöcke prüfen',
            description: 'Listet alle LVM-Cache-Volumes mit aktiver Policy (smq/cleaner) und Geräten.',
            command: 'sudo lvs -a -o +devices,cache_policy,cache_settings',
          },
          {
            id: 'tier-wear',
            title: 'SSD TBW-Verschleißwert per NVMe-CLI prüfen',
            description: 'Verifiziert Percentage Used und Available Spare für den automatischen Wear-Guard.',
            command: 'sudo nvme smart-log /dev/nvme0n1 | grep -E "percentage_used|available_spare|temperature"',
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            SSD-Cache &amp; Auto-Tiering-Assistent (QNAP Qtier / Synology SSD-Cache)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Beschleunigt HDD-Speicherpools mit NVMe/SSD L2ARC, SLOG, Special-VDEV, LVM-Cache, bcache oder zeitgesteuertem Hot/Cold Auto-Tiering.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            SSD-Cache / Qtier-Assistent
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><Gauge className="w-3.5 h-3.5" /> Aktive Cache-Tiers</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">{profiles.length}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><HardDrive className="w-3.5 h-3.5" /> Erkannte SSD/NVMe</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">{candidateSsds.length}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><Flame className="w-3.5 h-3.5" /> Ø Cache-Trefferrate</div>
          <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
            {profiles.length ? `${Math.round(profiles.reduce((a, b) => a + b.hitRatePct, 0) / profiles.length)}%` : '—'}
          </div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5" /> SMART Wear-Guard</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">Aktiv</div>
        </div>
      </div>

      {profiles.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-white/50 dark:bg-[#0A0A0A] text-center">
          <Cpu className="w-7 h-7 mx-auto text-slate-400 mb-2" />
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Kein SSD-Cache oder Qtier-Profil aktiv
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Starte den Assistenten, um NVMe- oder SATA-SSDs als Read/Write-Cache oder Auto-Tiering-Schicht zuzuweisen.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {profiles.map((p) => (
            <div
              key={p.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{p.name}</span>
                  <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                    {MODE_LABELS[p.mode]?.title || p.mode}
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    Hitrate {p.hitRatePct}%
                  </span>
                </div>
                <div className="text-xs font-mono text-slate-600 dark:text-slate-400">
                  Pool: {p.poolName} · Geräte: {p.cacheDevices.join(', ')} · Modus: {p.writePolicy}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Dirty-Ratio: {p.dirtyRatioPct}% · SSD-Verschleiß: {p.ssdWearPct}% (Auto-Bypass ab {p.wearProtectThresholdPct}%)
                  {p.qtierSchedule ? ` · ${p.qtierSchedule}` : ''}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() => handleAction(p.id, 'flush')}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Flush
                </button>
                {p.mode === 'qtier-auto' && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleAction(p.id, 'rebalance')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
                  >
                    <Zap className="w-3.5 h-3.5" /> Rebalance
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() => handleAction(p.id, 'detach')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Trennen
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="SSD-Cache & Auto-Tiering-Assistent"
          subtitle="QNAP Qtier / Synology SSD-Cache Konfiguration"
          icon={<Layers className="w-4 h-4" />}
          steps={wizardSteps}
          currentStep={step}
          onStepChange={setStep}
          onCancel={() => setShowWizard(false)}
          onFinish={handleCreate}
          finishLabel="Cache aktivieren"
          isSubmitting={busyId === 'create'}
        />
      )}
    </div>
  );
};
