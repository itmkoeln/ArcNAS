import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Wrench,
} from 'lucide-react';
import {
  DiskDoctorStatus,
  executeLiveDiskReplacement,
  fetchLiveDiskDoctorStatus,
  LiveConnectionMode,
  saveLiveDiskDoctorSchedule,
  startLiveDiskDoctorSmartTest,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface DiskDoctorWizardPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_DISK_DOCTOR: DiskDoctorStatus = {
  ok: true,
  config: {
    shortTestEnabled: true,
    shortTestCadence: 'weekly',
    longTestEnabled: true,
    longTestCadence: 'monthly',
    pushOnWarning: true,
    history: [
      {
        id: 'doc-prev-1',
        action: 'SMART Kurztest',
        devicePath: '/dev/sda',
        detail: 'Seagate IronWolf Pro 8TB (/dev/sda) — ohne Fehler bestanden',
        status: 'OK',
        createdAt: new Date(Date.now() - 86400_000 * 2).toISOString(),
      },
    ],
  },
  disks: [
    {
      id: 'disk-nvme0n1',
      devicePath: '/dev/nvme0n1',
      model: 'Samsung 990 PRO 1TB',
      serial: 'S73UNJ0W104921',
      capacityGb: 1000,
      interfaceType: 'NVMe PCIe 4.0 x4',
      poolName: 'System (/)',
      isBootDisk: true,
      temperatureC: 37,
      powerOnHours: 4120,
      healthStatus: 'PASSED',
      diagnosisLevel: 'ok',
      diagnosisSummary: 'Gesund — keine auffälligen SMART-Werte.',
      recommendation: 'Kein Handlungsbedarf. Systemlaufwerk ist gegen Tausch geschützt.',
      lastSelfTestStatus: '# 1 Short offline Completed without error',
      selfTestInProgress: false,
      eligibleSpare: false,
    },
    {
      id: 'disk-sda',
      devicePath: '/dev/sda',
      model: 'Seagate IronWolf Pro 8TB',
      serial: 'ZA19K20M',
      capacityGb: 8000,
      interfaceType: 'SATA III 6Gb/s',
      poolName: 'tank',
      isBootDisk: false,
      temperatureC: 34,
      powerOnHours: 14820,
      healthStatus: 'PASSED',
      diagnosisLevel: 'ok',
      diagnosisSummary: 'Gesund — keine auffälligen SMART-Werte.',
      recommendation: 'Kein Handlungsbedarf. Regelmäßige Kurztests genügen.',
      lastSelfTestStatus: '# 1 Short offline Completed without error',
      selfTestInProgress: false,
      eligibleSpare: false,
    },
    {
      id: 'disk-sdb',
      devicePath: '/dev/sdb',
      model: 'Seagate IronWolf Pro 8TB',
      serial: 'ZA19K88Q',
      capacityGb: 8000,
      interfaceType: 'SATA III 6Gb/s',
      poolName: 'tank',
      isBootDisk: false,
      temperatureC: 41,
      powerOnHours: 29110,
      healthStatus: 'WARNING',
      diagnosisLevel: 'critical',
      diagnosisSummary: 'Defekte Sektoren / Medienfehler erkannt (Reallocated_Sector_Ct: 12).',
      recommendation: 'Festplatte zeitnah mit dem Tausch-Assistenten ersetzen und vorher Backup prüfen.',
      lastSelfTestStatus: '# 1 Extended offline Completed: read failure',
      selfTestInProgress: false,
      eligibleSpare: false,
    },
    {
      id: 'disk-sdc',
      devicePath: '/dev/sdc',
      model: 'Seagate IronWolf Pro 8TB (Neu)',
      serial: 'ZA22NEW1',
      capacityGb: 8000,
      interfaceType: 'SATA III 6Gb/s',
      poolName: null,
      isBootDisk: false,
      temperatureC: 29,
      powerOnHours: 14,
      healthStatus: 'PASSED',
      diagnosisLevel: 'ok',
      diagnosisSummary: 'Gesund — freies Ersatzlaufwerk bereit.',
      recommendation: 'Kann im Tausch-Assistenten direkt als Ersatzplatte ausgewählt werden.',
      lastSelfTestStatus: 'Noch kein Selbsttest',
      selfTestInProgress: false,
      eligibleSpare: true,
    },
  ],
  pools: [
    {
      type: 'zfs',
      name: 'tank',
      state: 'DEGRADED',
      scanSummary: 'scrub repaired 0B in 02:14:11 · 1 Laufwerk mit Warnung',
      resilverActive: false,
      resilverPercent: null,
      members: [
        { device: '/dev/sda', state: 'ONLINE', readErrors: 0, writeErrors: 0, checksumErrors: 0 },
        { device: '/dev/sdb', state: 'DEGRADED', readErrors: 4, writeErrors: 0, checksumErrors: 2 },
      ],
    },
  ],
  spareCandidates: [
    {
      id: 'disk-sdc',
      devicePath: '/dev/sdc',
      model: 'Seagate IronWolf Pro 8TB (Neu)',
      serial: 'ZA22NEW1',
      capacityGb: 8000,
      interfaceType: 'SATA III 6Gb/s',
      poolName: null,
      isBootDisk: false,
      temperatureC: 29,
      powerOnHours: 14,
      healthStatus: 'PASSED',
      diagnosisLevel: 'ok',
      diagnosisSummary: 'Gesund — freies Ersatzlaufwerk bereit.',
      recommendation: 'Bereit als Ersatzplatte.',
      lastSelfTestStatus: 'Noch kein Selbsttest',
      selfTestInProgress: false,
      eligibleSpare: true,
    },
  ],
  smartctlAvailable: true,
  zpoolAvailable: true,
  mdadmAvailable: true,
  timerInstalled: true,
  timerActive: true,
};

export const DiskDoctorWizardPanel: React.FC<DiskDoctorWizardPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<DiskDoctorStatus | null>(isLive ? null : PREVIEW_DISK_DOCTOR);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Schedule state
  const [shortEnabled, setShortEnabled] = useState(true);
  const [shortCadence, setShortCadence] = useState<'daily' | 'weekly' | 'biweekly'>('weekly');
  const [longEnabled, setLongEnabled] = useState(true);
  const [longCadence, setLongCadence] = useState<'monthly' | 'quarterly'>('monthly');
  const [pushOnWarning, setPushOnWarning] = useState(true);

  // Guided replacement wizard state
  const [selectedPoolKey, setSelectedPoolKey] = useState('');
  const [oldDevice, setOldDevice] = useState('');
  const [newDevice, setNewDevice] = useState('');
  const [confirmPhrase, setConfirmPhrase] = useState('');

  const syncFromStatus = useCallback((st: DiskDoctorStatus) => {
    setShortEnabled(st.config.shortTestEnabled);
    setShortCadence(st.config.shortTestCadence);
    setLongEnabled(st.config.longTestEnabled);
    setLongCadence(st.config.longTestCadence);
    setPushOnWarning(st.config.pushOnWarning);
    if (st.pools.length > 0 && !selectedPoolKey) {
      const preferred = st.pools.find((p) => p.state !== 'ONLINE') || st.pools[0];
      setSelectedPoolKey(`${preferred.type}:${preferred.name}`);
      const degradedMem = preferred.members.find((m) => m.state !== 'ONLINE') || preferred.members[0];
      if (degradedMem) setOldDevice(degradedMem.device);
    }
    if (st.spareCandidates.length > 0 && !newDevice) {
      setNewDevice(st.spareCandidates[0].devicePath);
    }
  }, [selectedPoolKey, newDevice]);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_DISK_DOCTOR);
      syncFromStatus(PREVIEW_DISK_DOCTOR);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveDiskDoctorStatus(adminToken);
      setStatus(data);
      syncFromStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setError(err instanceof Error ? err.message : 'Laufwerks-Doktor konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth, syncFromStatus]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSmartTest = async (devicePath: string, testType: 'short' | 'long') => {
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              disks: prev.disks.map((d) =>
                d.devicePath === devicePath
                  ? { ...d, selfTestInProgress: true, lastSelfTestStatus: 'Selbsttest läuft gerade...' }
                  : d
              ),
            }
          : prev
      );
      onNotify(`S.M.A.R.T.-${testType === 'short' ? 'Kurztest' : 'Langtest'} für ${devicePath} gestartet (Vorschau).`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await startLiveDiskDoctorSmartTest(adminToken, devicePath, testType);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setError(err instanceof Error ? err.message : 'SMART-Test fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (!isLive) {
      onNotify('S.M.A.R.T.-Zeitplan gespeichert (Vorschau).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveDiskDoctorSchedule(adminToken, {
        shortTestEnabled: shortEnabled,
        shortTestCadence: shortCadence,
        longTestEnabled: longEnabled,
        longTestCadence: longCadence,
        pushOnWarning,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setError(err instanceof Error ? err.message : 'Zeitplan konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const selectedPool = status?.pools.find((p) => `${p.type}:${p.name}` === selectedPoolKey) || null;

  const handleExecuteReplace = async () => {
    if (!selectedPool || !oldDevice || !newDevice) {
      setError('Bitte zuerst Speicher-Pool, defekte Platte und freie Ersatzplatte auswählen.');
      return;
    }
    if (confirmPhrase.trim().toUpperCase() !== 'TAUSCHEN') {
      setError('Bitte zur Bestätigung genau das Wort TAUSCHEN eingeben.');
      return;
    }
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              pools: prev.pools.map((p) =>
                p.name === selectedPool.name
                  ? {
                      ...p,
                      resilverActive: true,
                      resilverPercent: 18.4,
                      scanSummary: `Resilver läuft: ${oldDevice} → ${newDevice} (18,4 % erledigt)`,
                    }
                  : p
              ),
            }
          : prev
      );
      setConfirmPhrase('');
      onNotify(`Festplattentausch in ${selectedPool.name} (${oldDevice} → ${newDevice}) gestartet (Vorschau).`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await executeLiveDiskReplacement(adminToken, {
        poolType: selectedPool.type,
        poolName: selectedPool.name,
        oldDevice,
        newDevice,
        confirmPhrase: confirmPhrase.trim().toUpperCase(),
      });
      setStatus(res.status);
      setConfirmPhrase('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setError(err instanceof Error ? err.message : 'Festplattentausch fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const criticalCount = status?.disks.filter((d) => d.diagnosisLevel === 'critical').length ?? 0;
  const warnCount = status?.disks.filter((d) => d.diagnosisLevel === 'warn').length ?? 0;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Laufwerks-Doktor & Tausch-Assistent Studio"
        subtitle="Klartext-SMART-Forensik, automatische Prüfpläne und geführter ZFS-/mdadm-Laufwerkstausch mit Live-Resilver."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={viewMode}
        onModeChange={setViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-disk-doctor-report.txt"
        buildReportText={() =>
          [
            `ArctisOS v3.9.0 Glacia Pandiono — Laufwerks-Doktor & Tausch-Bericht`,
            `Laufwerke: ${status?.disks.length ?? 0} · Kritisch: ${criticalCount} · Warnungen: ${warnCount}`,
            `Freie Ersatzplatten: ${status?.spareCandidates.length ?? 0} · Pools: ${status?.pools.length ?? 0}`,
            `SMART-Prüfplan: Kurz=${shortEnabled ? shortCadence : 'aus'} · Lang=${longEnabled ? longCadence : 'aus'}`,
          ].join('\n')
        }
        kpis={[
          { label: 'Geprüfte Laufwerke', value: `${status?.disks.length ?? 0}`, sublabel: 'NVMe / SATA / SAS' },
          {
            label: 'Diagnose-Status',
            value: criticalCount > 0 ? `${criticalCount} Kritisch` : warnCount > 0 ? `${warnCount} Hinweis` : 'Alle Gesund',
            tone: criticalCount > 0 ? 'crit' : warnCount > 0 ? 'warn' : 'ok',
          },
          { label: 'Freie Ersatzplatten', value: `${status?.spareCandidates.length ?? 0}`, sublabel: 'Hot-Swap bereit' },
          { label: 'SMART-Timer', value: status?.timerActive ? 'Aktiv' : 'Bereit', tone: status?.timerActive ? 'ok' : 'default' },
        ]}
        templates={[
          {
            id: 'dd-smart-weekly',
            title: '24/7 NAS-Prüfplan (Kurz wöchentlich / Lang monatlich)',
            description: 'Aktiviert automatische Nacht-Selbsttests samt sofortiger Push-Warnung bei Medienfehlern.',
            actionLabel: 'Prüfplan setzen',
            onApply: () => {
              setShortEnabled(true);
              setShortCadence('weekly');
              setLongEnabled(true);
              setLongCadence('monthly');
              setPushOnWarning(true);
              onNotify('24/7 SMART-Prüfplan (wöchentlich/monatlich) vorausgewählt.');
            },
          },
          {
            id: 'dd-quick-scan',
            title: 'Alle Laufwerke frisch diagnostizieren',
            description: 'Liest aktuelle SMART-Zähler, Temperaturen und Pool-Resilver-Stände neu ein.',
            actionLabel: 'Jetzt scannen',
            onApply: () => {
              void loadStatus();
              onNotify('Laufwerks-Diagnose aktualisiert.');
            },
          },
          {
            id: 'dd-short-first',
            title: 'SMART-Kurztest auf erstem Datenlaufwerk starten',
            description: 'Führt einen 2-minütigen Offline-Selbsttest ohne Pool-Unterbrechung durch.',
            actionLabel: 'Kurztest starten',
            onApply: () => {
              const target = status?.disks.find((d) => !d.isBootDisk) || status?.disks[0];
              if (target) void handleSmartTest(target.devicePath, 'short');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'dd-smart-scan',
            title: 'Alle SMART-fähigen Laufwerke auflisten',
            command: 'smartctl --scan && lsblk -o NAME,MODEL,SERIAL,SIZE,TRAN',
            description: 'Verifiziert Seriennummern und Transportpfade vor jedem physischen Laufwerkstausch.',
          },
          {
            id: 'dd-zpool-status',
            title: 'ZFS Pool-Fehler & Resilver-Fortschritt prüfen',
            command: 'zpool status -v',
            description: 'Zeigt READ/WRITE/CKSUM-Zähler und laufende Resilver-Geschwindigkeiten direkt vom Kernel.',
          },
          {
            id: 'dd-mdadm-detail',
            title: 'mdadm RAID-Zustand & Rebuild-Status prüfen',
            command: 'cat /proc/mdstat && mdadm --detail --scan',
            description: 'Kontrolliert Software-RAID-Arrays und laufende Synchronisationen auf Arch Linux.',
          },
        ]}
      />

      {/* Header Summary */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Laufwerks-Doktor &amp; geführter Festplatten-Tausch-Assistent
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Überwacht alle Festplatten und NVMe-SSDs automatisch per S.M.A.R.T.-Zeitplan, übersetzt technische Fehlerwerte in verständliche Handlungsempfehlungen und führt dich bei einer defekten Platte sicher Schritt für Schritt durch den ZFS-/RAID-Tausch samt Live-Resilver-Fortschritt.
          </p>
          {status && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>{status.disks.length} Laufwerke</span>
              <span aria-hidden="true">·</span>
              <span className={criticalCount > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400'}>
                {criticalCount > 0 ? `${criticalCount} kritisch` : warnCount > 0 ? `${warnCount} Warnung(en)` : 'Alle gesund'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Freie Ersatzplatten: {status.spareCandidates.length}</span>
              <span aria-hidden="true">·</span>
              <span>Zeitplan-Timer: {status.timerActive ? 'aktiv' : 'bereit'}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading || busy}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Laufwerke neu prüfen
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Disk Health Diagnosis Cards */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Klartext-Diagnose aller Laufwerke
        </h3>
        {!status || status.disks.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            Keine physischen Blockgeräte gefunden.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status.disks.map((d) => (
              <div key={d.devicePath} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {d.diagnosisLevel === 'critical' ? (
                      <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0" />
                    ) : d.diagnosisLevel === 'warn' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-900 dark:text-white">{d.model}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">{d.devicePath}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {d.capacityGb} GB · {d.temperatureC > 0 ? `${d.temperatureC} °C` : '— °C'} · {d.powerOnHours.toLocaleString('de-DE')} Std.
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {d.isBootDisk ? 'Systemlaufwerk (geschützt)' : d.poolName ? `Pool: ${d.poolName}` : 'Freie Ersatzplatte'}
                    </span>
                  </div>
                  <p className={`text-xs pl-6 ${
                    d.diagnosisLevel === 'critical'
                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                      : d.diagnosisLevel === 'warn'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}>
                    {d.diagnosisSummary} — {d.recommendation}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 pl-6">
                    Letzter Test: {d.lastSelfTestStatus}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy || d.selfTestInProgress}
                    onClick={() => void handleSmartTest(d.devicePath, 'short')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap disabled:opacity-50"
                  >
                    <Play className="w-3 h-3" />
                    Kurztest
                  </button>
                  <button
                    type="button"
                    disabled={busy || d.selfTestInProgress}
                    onClick={() => void handleSmartTest(d.devicePath, 'long')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap disabled:opacity-50"
                  >
                    <Activity className="w-3 h-3" />
                    Langtest
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Guided Disk Replacement Wizard + SMART Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Guided Replacement Wizard */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Geführter Festplatten-Tausch-Assistent (ZFS &amp; mdadm)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Stecke zuerst die neue, leere Ersatzfestplatte (mindestens gleich groß) ein und klicke oben auf „Laufwerke neu prüfen“. Systemlaufwerke sind automatisch gesperrt.
          </p>

          {!status || status.pools.length === 0 ? (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#111111] text-xs text-slate-500 dark:text-slate-400">
              Auf diesem Host sind derzeit keine ZFS-Pools oder mdadm-RAID-Arrays für einen Online-Tausch aktiv.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {/* Live Resilver Progress Banner if active */}
              {selectedPool?.resilverActive && (
                <div className="p-3.5 rounded-lg border border-blue-300 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 space-y-2">
                  <div className="flex items-center justify-between font-medium text-blue-800 dark:text-blue-300">
                    <span>Wiederaufbau (Resilver) läuft aktiv...</span>
                    <span className="font-mono tabular-nums">{selectedPool.resilverPercent ?? 0} %</span>
                  </div>
                  <div className="h-2 rounded-full bg-blue-200 dark:bg-blue-950 overflow-hidden">
                    <div
                      className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all"
                      style={{ width: `${Math.min(100, selectedPool.resilverPercent ?? 5)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-blue-700 dark:text-blue-300">{selectedPool.scanSummary}</p>
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  1. Speicher-Pool auswählen
                </label>
                <select
                  value={selectedPoolKey}
                  onChange={(e) => {
                    setSelectedPoolKey(e.target.value);
                    const p = status.pools.find((x) => `${x.type}:${x.name}` === e.target.value);
                    if (p && p.members[0]) setOldDevice(p.members[0].device);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                >
                  {status.pools.map((p) => (
                    <option key={`${p.type}:${p.name}`} value={`${p.type}:${p.name}`}>
                      {p.name} ({p.type.toUpperCase()} · Status: {p.state})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    2. Defekte / alte Platte
                  </label>
                  <select
                    value={oldDevice}
                    onChange={(e) => setOldDevice(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
                  >
                    {(selectedPool?.members || []).map((m) => (
                      <option key={m.device} value={m.device}>
                        {m.device} ({m.state})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    3. Neue, freie Ersatzplatte
                  </label>
                  <select
                    value={newDevice}
                    onChange={(e) => setNewDevice(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
                  >
                    {status.spareCandidates.length === 0 ? (
                      <option value="">Keine freie Ersatzplatte erkannt</option>
                    ) : (
                      status.spareCandidates.map((s) => (
                        <option key={s.devicePath} value={s.devicePath}>
                          {s.devicePath} · {s.model} ({s.capacityGb} GB)
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  4. Sicherheitsbestätigung (Wort <span className="font-mono font-bold">TAUSCHEN</span> eintippen)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={confirmPhrase}
                    onChange={(e) => setConfirmPhrase(e.target.value)}
                    placeholder="TAUSCHEN"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
                  />
                  <button
                    type="button"
                    disabled={busy || !newDevice || confirmPhrase.trim().toUpperCase() !== 'TAUSCHEN'}
                    onClick={() => void handleExecuteReplace()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white whitespace-nowrap disabled:opacity-40"
                  >
                    Tausch starten
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Automatic SMART Schedule */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Automatischer S.M.A.R.T.-Prüfplan
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Führt nachts um 03:30 Uhr automatisch Selbsttests auf allen Laufwerken durch und warnt dich sofort per Handy-Push bei ersten Verschleißzeichen.
          </p>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={shortEnabled}
                  onChange={(e) => setShortEnabled(e.target.checked)}
                />
                <span>S.M.A.R.T.-Kurztest (ca. 2 Min.)</span>
              </label>
              <select
                value={shortCadence}
                onChange={(e) => setShortCadence(e.target.value as 'daily' | 'weekly' | 'biweekly')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              >
                <option value="daily">Täglich</option>
                <option value="weekly">Wöchentlich (Sonntags)</option>
                <option value="biweekly">Alle 14 Tage</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={longEnabled}
                  onChange={(e) => setLongEnabled(e.target.checked)}
                />
                <span>S.M.A.R.T.-Langtest (Tiefenprüfung)</span>
              </label>
              <select
                value={longCadence}
                onChange={(e) => setLongCadence(e.target.value as 'monthly' | 'quarterly')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              >
                <option value="monthly">Monatlich (1. Sonntag)</option>
                <option value="quarterly">Vierteljährlich</option>
              </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={pushOnWarning}
                onChange={(e) => setPushOnWarning(e.target.checked)}
              />
              <span>Sofortige Handy-Push-Warnung bei defekten Sektoren oder Überhitzung</span>
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveSchedule()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Prüfplan speichern (systemd-Timer)
            </button>
          </div>

          {status && status.config.history.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-1.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">Letzte Aktionen</div>
              {status.config.history.slice(0, 5).map((h) => (
                <div key={h.id} className="text-[11px] flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{h.action}:</span> {h.detail}
                  </span>
                  <span className="font-mono tabular-nums shrink-0">
                    {new Date(h.createdAt).toLocaleDateString('de-DE')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
