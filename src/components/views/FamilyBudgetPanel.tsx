import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Plus,
  Trash2,
  RefreshCw,
  AlertTriangle,
  HardDrive,
  ShieldCheck,
} from 'lucide-react';
import {
  FamilyBudgetEntry,
  FamilyBudgetStatus,
  fetchLiveFamilyBudgetStatus,
  LiveConnectionMode,
  saveLiveFamilyBudgetEntry,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface FamilyBudgetPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_BUDGET_STATUS: FamilyBudgetStatus = {
  ok: true,
  counts: {
    total: 3,
    warning: 1,
    critical: 0,
    totalBudgetGb: 2500,
    totalUsedGb: 1348.5,
  },
  zfsDatasets: [
    { name: 'tank/thomas', mountpoint: '/srv/tank/thomas', usedGb: 612.4, quotaGb: 1000 },
    { name: 'tank/anna', mountpoint: '/srv/tank/anna', usedGb: 438.1, quotaGb: 500 },
    { name: 'tank/medien', mountpoint: '/srv/tank/medien', usedGb: 298.0, quotaGb: 1000 },
  ],
  availableRoots: [{ path: '/srv/tank', label: 'tank (/srv/tank)' }],
  tools: { zfs: true, btrfs: true },
  entries: [
    {
      id: 'fbudget-prev-1',
      memberName: 'Thomas',
      label: 'Privat & Fotos',
      targetPath: '/srv/tank/thomas',
      zfsDataset: 'tank/thomas',
      limitGb: 1000,
      warnPercent: 80,
      hardEnforce: true,
      updatedAt: new Date().toISOString(),
      usedGb: 612.4,
      effectiveQuotaGb: 1000,
      percentUsed: 61.2,
      level: 'OK',
      enforcement: 'zfs-quota',
    },
    {
      id: 'fbudget-prev-2',
      memberName: 'Anna',
      label: 'Studium & Handy-Backup',
      targetPath: '/srv/tank/anna',
      zfsDataset: 'tank/anna',
      limitGb: 500,
      warnPercent: 80,
      hardEnforce: true,
      updatedAt: new Date().toISOString(),
      usedGb: 438.1,
      effectiveQuotaGb: 500,
      percentUsed: 87.6,
      level: 'WARNUNG',
      enforcement: 'zfs-quota',
    },
    {
      id: 'fbudget-prev-3',
      memberName: 'Familie (Medien)',
      label: 'Urlaubs-Videos & Archiv',
      targetPath: '/srv/tank/medien',
      zfsDataset: '',
      limitGb: 1000,
      warnPercent: 85,
      hardEnforce: false,
      updatedAt: new Date().toISOString(),
      usedGb: 298.0,
      effectiveQuotaGb: 1000,
      percentUsed: 29.8,
      level: 'OK',
      enforcement: 'soft-monitor',
    },
  ],
};

export const FamilyBudgetPanel: React.FC<FamilyBudgetPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<FamilyBudgetStatus | null>(isLive ? null : PREVIEW_BUDGET_STATUS);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form
  const [memberName, setMemberName] = useState('');
  const [label, setLabel] = useState('');
  const [zfsDataset, setZfsDataset] = useState('');
  const [targetPath, setTargetPath] = useState('/srv/tank/familie');
  const [limitGb, setLimitGb] = useState('500');
  const [warnPercent, setWarnPercent] = useState('80');
  const [hardEnforce, setHardEnforce] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveFamilyBudgetStatus(adminToken);
      setStatus(data);
      if (data.availableRoots[0]?.path) {
        setTargetPath((prev) => (prev === '/srv/tank/familie' ? `${data.availableRoots[0].path}/familie` : prev));
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich für das Familien-Speicher-Budget.');
      } else {
        setError(err instanceof Error ? err.message : 'Speicher-Budget konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
  }, [isLive, loadStatus]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const gb = Number(limitGb);
    if (!memberName.trim() || !Number.isFinite(gb) || gb < 1) {
      onNotify('Bitte Familienmitglied und gültiges Speicherlimit (GB) angeben.');
      return;
    }

    if (!isLive) {
      const entry: FamilyBudgetEntry = {
        id: `fbudget-prev-${Date.now()}`,
        memberName: memberName.trim(),
        label: label.trim() || memberName.trim(),
        targetPath: zfsDataset ? '' : targetPath.trim(),
        zfsDataset: zfsDataset.trim(),
        limitGb: gb,
        warnPercent: Number(warnPercent) || 80,
        hardEnforce,
        updatedAt: new Date().toISOString(),
        usedGb: 0,
        effectiveQuotaGb: gb,
        percentUsed: 0,
        level: 'OK',
        enforcement: hardEnforce && zfsDataset ? 'zfs-quota' : 'soft-monitor',
      };
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              entries: [...prev.entries, entry],
              counts: {
                ...prev.counts,
                total: prev.entries.length + 1,
                totalBudgetGb: prev.counts.totalBudgetGb + gb,
              },
            }
          : prev
      );
      setMemberName('');
      setLabel('');
      onNotify(`Vorschau: Speicher-Budget für "${entry.memberName}" (${gb} GB) angelegt.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveFamilyBudgetEntry(adminToken, {
        memberName: memberName.trim(),
        label: label.trim() || memberName.trim(),
        zfsDataset: zfsDataset.trim(),
        targetPath: zfsDataset.trim() ? '' : targetPath.trim(),
        limitGb: gb,
        warnPercent: Number(warnPercent) || 80,
        hardEnforce,
      });
      setStatus(res.status);
      setMemberName('');
      setLabel('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Speicher-Budget konnte nicht gespeichert werden.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (entry: FamilyBudgetEntry) => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, entries: prev.entries.filter((e) => e.id !== entry.id) } : prev));
      onNotify(`Vorschau: Budget "${entry.memberName}" entfernt.`);
      return;
    }
    setBusy(true);
    try {
      const res = await saveLiveFamilyBudgetEntry(adminToken, {
        deleteId: entry.id,
        clearKernelQuota: Boolean(entry.zfsDataset),
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const entries = status?.entries || [];

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Familien-Speicher-Budget & Kontingent-Studio"
        subtitle="ZFS-/Btrfs-Kontingente je Haushaltsmitglied mit 80 %-/95 %-Frühwarnungen & transparenter Verbrauchsbilanz."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Aktive Kontingente',
            value: String(status?.counts.total ?? entries.length),
            sublabel: status?.tools.zfs ? 'ZFS-Quota bereit' : 'Soft-Monitor',
          },
          {
            label: 'Belegt / Budget',
            value: `${(status?.counts.totalUsedGb ?? 0).toFixed(0)} / ${status?.counts.totalBudgetGb ?? 0} GB`,
            sublabel: `${status?.counts.totalBudgetGb ? Math.round(((status?.counts.totalUsedGb ?? 0) / status.counts.totalBudgetGb) * 100) : 0} % ausgeschöpft`,
          },
          {
            label: 'Warnungen (≥80 %)',
            value: String(status?.counts.warning ?? 0),
            sublabel: 'Frühwarnschwelle',
            tone: (status?.counts.warning ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Kritisch (≥95 %)',
            value: String(status?.counts.critical ?? 0),
            sublabel: 'Sofort-Handlungsbedarf',
            tone: (status?.counts.critical ?? 0) > 0 ? 'crit' : 'ok',
          },
        ]}
        templates={[
          {
            id: 'fbudget-tpl-500',
            title: 'Standard-Mitglied (500 GB ZFS-Quota)',
            description: 'Belegt ein hartes 500-GB-Budget mit 80 %-Warnschwelle im Formular vor.',
            actionLabel: '500 GB vorbelegen',
            onApply: () => {
              setMemberName('Lukas');
              setLabel('Privat & Handy-Backup');
              setLimitGb('500');
              setWarnPercent('80');
              setHardEnforce(true);
              onNotify('Budget-Vorlage „500 GB ZFS-Quota“ ins Formular übernommen.');
            },
          },
          {
            id: 'fbudget-tpl-media',
            title: 'Familien-Medienarchiv (2 TB)',
            description: 'Konfiguriert ein 2000-GB-Kontingent für gemeinsame Fotos & Urlaubs-Videos.',
            actionLabel: '2 TB vorbelegen',
            onApply: () => {
              setMemberName('Familie-Medien');
              setLabel('Gemeinsames Foto- & Videoarchiv');
              setLimitGb('2000');
              setWarnPercent('85');
              setHardEnforce(true);
              onNotify('Budget-Vorlage „2 TB Medienarchiv“ ins Formular übernommen.');
            },
          },
          {
            id: 'fbudget-tpl-refresh',
            title: 'Belegung live neu vermessen',
            description: 'Aktualisiert ZFS-Datasets und Ordnergrößen aller konfigurierten Kontingente.',
            actionLabel: 'Neu messen',
            onApply: () => {
              if (isLive) void loadStatus();
              else onNotify('Vorschau: Live-Messung wird im Live-Host-Modus über zfs list / du ausgeführt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'fbudget-zfs-list',
            title: 'ZFS-Dataset-Quotas & Belegung prüfen',
            description: 'Zeigt effektive Quotas, Refquotas und verfügbaren Speicher aller Datasets.',
            command: 'zfs list -o name,used,avail,quota,refquota',
          },
          {
            id: 'fbudget-btrfs-qgroup',
            title: 'Btrfs-Quota-Gruppen auslesen (falls Btrfs aktiv)',
            description: 'Prüft exklusive und referenzierte Subvolume-Belegungen unter /srv.',
            command: 'btrfs qgroup show -re /srv 2>/dev/null || echo "Kein Btrfs-Qgroup aktiv"',
          },
          {
            id: 'fbudget-du-top',
            title: 'Größte Freigabe-Verzeichnisse nach Verbrauch sortieren',
            description: 'Identifiziert unerwartete Speicherfresser in den NAS-Freigaben.',
            command: 'du -sh /srv/* 2>/dev/null | sort -hr | head -n 15',
          },
        ]}
        reportFilename="arctis-family-budget-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Familien-Speicher-Budget Prüfbericht',
            `Kontingente: ${status?.counts.total ?? entries.length} · Belegt: ${(status?.counts.totalUsedGb ?? 0).toFixed(1)} GB / ${status?.counts.totalBudgetGb ?? 0} GB`,
            `Warnungen (>=80%): ${status?.counts.warning ?? 0} · Kritisch (>=95%): ${status?.counts.critical ?? 0}`,
            ...entries.map(
              (e) =>
                `- ${e.memberName} (${e.label}) | ${e.usedGb.toFixed(1)} / ${e.effectiveQuotaGb} GB (${e.percentUsed.toFixed(1)} %) | ${e.level} | ${e.enforcement}`
            ),
          ].join('\n')
        }
        onNotify={onNotify}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Familien-Speicherlimits &amp; Kontingente („Speicher-Budget“)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Behalten Sie im Blick, wer wie viel NAS-Speicher belegt, setzen Sie harte ZFS-/Btrfs-Obergrenzen durch und erhalten Sie frühzeitige Warnungen ab 80 % oder 95 % Auslastung.
            </p>
          </div>
          {isLive && (
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Neu messen
            </button>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktive Kontingente</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {status?.counts.total ?? 0}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Gesamt belegt / Budget</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {(status?.counts.totalUsedGb ?? 0).toFixed(1)} / {status?.counts.totalBudgetGb ?? 0} GB
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Warnungen (&ge;80 %)</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {status?.counts.warning ?? 0}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Kritisch (&ge;95 %)</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
              {status?.counts.critical ?? 0}
            </div>
          </div>
        </div>
      </section>

      {/* Live Usage Bars */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Verbrauch je Familienmitglied &amp; Ordner
        </h3>

        {entries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
            Noch keine Speicher-Budgets festgelegt. Tragen Sie unten ein Familienmitglied oder einen Ordner mit Limit ein.
          </div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => {
              const barPct = Math.min(100, Math.max(2, entry.percentUsed));
              const barColor =
                entry.level === 'KRITISCH'
                  ? 'bg-rose-500'
                  : entry.level === 'WARNUNG'
                    ? 'bg-amber-500'
                    : 'bg-[#0067C0] dark:bg-[#4CC2FF]';
              return (
                <div
                  key={entry.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {entry.memberName}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">· {entry.label}</span>
                        <span
                          className={`text-[11px] font-semibold ${
                            entry.level === 'KRITISCH'
                              ? 'text-rose-600 dark:text-rose-400'
                              : entry.level === 'WARNUNG'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          · {entry.level}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2 mt-0.5">
                        <span>{entry.zfsDataset || entry.targetPath}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          {entry.enforcement === 'zfs-quota' ? 'Harte ZFS-Quota' : 'Überwachtes Limit'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {entry.usedGb.toFixed(1)} GB / {entry.effectiveQuotaGb} GB
                        </div>
                        <div className="text-[11px] text-slate-400">{entry.percentUsed.toFixed(1)} %</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(entry)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                        title="Budget entfernen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.07] overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${barPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* New Budget Form */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Neues Speicher-Budget anlegen</h3>
        </div>

        <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Familienmitglied / Bereich</span>
            <input
              type="text"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="z. B. Lukas"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Beschreibung (optional)</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="z. B. Handy-Fotos & Spiele"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">ZFS-Dataset (optional, für harte Quota)</span>
            <input
              type="text"
              list="arctis-fbudget-zfs"
              value={zfsDataset}
              onChange={(e) => setZfsDataset(e.target.value)}
              placeholder="leer lassen für normalen Ordner"
              className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            />
            <datalist id="arctis-fbudget-zfs">
              {(status?.zfsDatasets || []).map((z) => (
                <option key={z.name} value={z.name} />
              ))}
            </datalist>
          </label>

          {!zfsDataset && (
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">NAS-Ordnerpfad</span>
              <input
                type="text"
                value={targetPath}
                onChange={(e) => setTargetPath(e.target.value)}
                placeholder="/srv/tank/lukas"
                className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                required={!zfsDataset}
              />
            </label>
          )}

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Speicherlimit (GB)</span>
            <input
              type="number"
              min={1}
              max={1000000}
              value={limitGb}
              onChange={(e) => setLimitGb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              required
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Warnung ab (%)</span>
            <input
              type="number"
              min={50}
              max={94}
              value={warnPercent}
              onChange={(e) => setWarnPercent(e.target.value)}
              className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
            />
          </label>

          <div className="flex items-end justify-between gap-3 md:col-span-2 lg:col-span-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={hardEnforce} onChange={(e) => setHardEnforce(e.target.checked)} />
              Hart als ZFS-/Btrfs-Dateisystem-Quota durchsetzen (Root-Kontext)
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {busy ? 'Speichere...' : 'Budget speichern'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
