import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  CheckCircle2,
  HardDrive,
  RefreshCw,
  Save,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  fetchLiveUserQuotasStatus,
  setLiveUserQuota,
  UserStorageQuotasResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface UserStorageQuotasPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_QUOTAS: UserStorageQuotasResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  zfsAvailable: true,
  datasets: ['tank/home/thomas', 'tank/home/anna', 'tank/home/gast'],
  quotas: [
    { username: 'thomas', uid: 1000, dataset: 'tank/home/thomas', usedGb: 642.4, quotaGb: 2000, backend: 'zfs' },
    { username: 'anna', uid: 1001, dataset: 'tank/home/anna', usedGb: 438.2, quotaGb: 500, backend: 'zfs' },
    { username: 'gast', uid: 1002, dataset: 'tank/home/gast', usedGb: 12.1, quotaGb: 50, backend: 'zfs' },
  ],
};

export const UserStorageQuotasPanel: React.FC<UserStorageQuotasPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [data, setData] = useLiveDataState<UserStorageQuotasResponse>(liveConnected, PREVIEW_QUOTAS);
  const [drafts, setDrafts] = useState<Record<string, { quotaGb: string; dataset: string }>>({});
  const [loading, setLoading] = useState(false);
  const [savingUser, setSavingUser] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadQuotas = useCallback(async () => {
    if (!liveConnected) return;
    setLoading(true);
    try {
      const resp = await fetchLiveUserQuotasStatus(liveAuthToken);
      setData(resp);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Benutzer-Quotas konnten nicht geladen werden.',
      });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadQuotas();
  }, [loadQuotas]);

  const handleSave = async (username: string, fallbackQuota: number, fallbackDataset: string | null) => {
    const draft = drafts[username];
    const quotaGb = Math.max(0, Number(draft?.quotaGb ?? fallbackQuota) || 0);
    const dataset = draft?.dataset ?? fallbackDataset ?? '';
    setSavingUser(username);
    setFeedback(null);
    try {
      if (!liveConnected) {
        setData((prev) => ({
          ...prev,
          quotas: prev.quotas.map((q) =>
            q.username === username ? { ...q, quotaGb, dataset: dataset || null } : q
          ),
        }));
        const msg =
          quotaGb > 0
            ? `Vorschau: Speicher-Quota für „${username}“ auf ${quotaGb} GB gesetzt.`
            : `Vorschau: Speicher-Quota für „${username}“ aufgehoben.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'Benutzer-Quotas', msg);
        return;
      }
      const resp = await setLiveUserQuota(liveAuthToken, {
        username,
        quotaGb,
        dataset: dataset || undefined,
      });
      setData(resp.status);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'Benutzer-Quotas', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Quota konnte nicht gespeichert werden.',
      });
    } finally {
      setSavingUser(null);
    }
  };

  const quotasList = data?.quotas || [];
  const totalUsedGb = quotasList.reduce((sum, q) => sum + q.usedGb, 0);
  const totalQuotaGb = quotasList.reduce((sum, q) => sum + (q.quotaGb || 0), 0);
  const warnUsers = quotasList.filter((q) => q.quotaGb > 0 && (q.usedGb / q.quotaGb) * 100 >= 85).length;

  const studioBanner = (
    <DualViewStudioBanner
      title="Benutzer-Speicher-Quotas & ZFS-Governance-Studio"
      subtitle="Kontingentierung je Linux-Benutzer (UID ≥ 1000) über ZFS-Datasets oder Richtlinien — 0 GB entspricht unbegrenzt."
      versionTag="v3.9.0 Glacia Pandiono"
      mode={studioMode}
      onModeChange={setStudioMode}
      kpis={[
        {
          label: 'Erfasste Konten',
          value: String(quotasList.length),
          sublabel: liveConnected ? 'Live-Host UID ≥ 1000' : 'Vorschau-Bestand',
        },
        {
          label: 'Belegt / Kontingent',
          value: `${totalUsedGb.toFixed(0)} / ${totalQuotaGb} GB`,
          sublabel: `${data?.datasets.length ?? 0} ZFS-Datasets`,
        },
        {
          label: 'Warnungen (≥85 %)',
          value: String(warnUsers),
          sublabel: warnUsers > 0 ? 'Limit fast erreicht' : 'Alle im grünen Bereich',
          tone: warnUsers > 0 ? 'warn' : 'ok',
        },
        {
          label: 'Quota-Backend',
          value: data?.zfsAvailable ? 'ZFS-Native' : 'Richtlinie',
          sublabel: 'Harte Durchsetzung',
          tone: data?.zfsAvailable ? 'ok' : 'default',
        },
      ]}
      templates={[
        {
          id: 'uquota-std-500',
          title: 'Standard-Entwurf: 500 GB für alle Konten',
          description: 'Belegt für jedes sichtbare Benutzerkonto 500 GB im Entwurfsfeld vor (pro Zeile speicherbar).',
          actionLabel: '500 GB vorbereiten',
          onApply: () => {
            const nextDrafts: Record<string, { quotaGb: string; dataset: string }> = {};
            quotasList.forEach((q) => {
              nextDrafts[q.username] = { quotaGb: '500', dataset: q.dataset || '' };
            });
            setDrafts(nextDrafts);
            setFeedback({ tone: 'ok', text: 'Entwurf: 500 GB für alle Benutzerkonten vorbelegt.' });
          },
        },
        {
          id: 'uquota-guest-cap',
          title: 'Gast-Konto strikt auf 50 GB deckeln',
          description: 'Setzt für Gast-/Testkonten ein sicheres 50-GB-Limit im Entwurfsfeld.',
          actionLabel: 'Gast 50 GB',
          onApply: () => {
            const target = quotasList.find((q) => /gast|guest/i.test(q.username)) || quotasList[quotasList.length - 1];
            if (target) {
              setDrafts((p) => ({
                ...p,
                [target.username]: { quotaGb: '50', dataset: target.dataset || '' },
              }));
              setFeedback({ tone: 'ok', text: `Entwurf: Limit für „${target.username}“ auf 50 GB vorbelegt.` });
            }
          },
        },
        {
          id: 'uquota-sync',
          title: 'ZFS-Quotas frisch abrufen',
          description: 'Synchronisiert aktuelle Belegung und Dataset-Zuordnungen vom Host.',
          actionLabel: 'Aktualisieren',
          onApply: () => {
            if (liveConnected) void loadQuotas();
            else setFeedback({ tone: 'ok', text: 'Vorschau: Quota-Abgleich im Live-Host-Modus aktiv.' });
          },
        },
      ]}
      expertChecks={[
        {
          id: 'uquota-zfs-ds',
          title: 'ZFS-Dateisystem-Quotas je Home-Dataset prüfen',
          description: 'Listet Name, Belegung, Quota und Refquota aller Home-Datasets.',
          command: 'zfs list -t filesystem -o name,used,quota,refquota',
        },
        {
          id: 'uquota-zfs-userspace',
          title: 'ZFS-Userspace-Abrechnung anzeigen',
          description: 'Zeigt die direkte Benutzer-Speicherzuordnung auf Pool-Ebene.',
          command: 'zfs userspace tank/home 2>/dev/null || repquota -as 2>/dev/null',
        },
        {
          id: 'uquota-passwd',
          title: 'Lokale Benutzer-UIDs & Home-Pfade verifizieren',
          description: 'Stellt sicher, dass Quota-Einträge existierenden UIDs ≥ 1000 entsprechen.',
          command: "awk -F: '$3>=1000 && $1!=\"nobody\" {print $1,$3,$6}' /etc/passwd",
        },
      ]}
      reportFilename="arctis-user-quotas-audit.txt"
      buildReportText={() =>
        [
          'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Benutzer-Speicher-Quotas Audit',
          `Benutzerkonten: ${quotasList.length} · Belegt: ${totalUsedGb.toFixed(1)} GB / ${totalQuotaGb} GB · Warnungen (>=85%): ${warnUsers}`,
          ...quotasList.map(
            (q) =>
              `- ${q.username} (UID ${q.uid}) | ${q.usedGb.toFixed(1)} / ${q.quotaGb > 0 ? `${q.quotaGb} GB` : 'Unbegrenzt'} | Dataset=${q.dataset || 'Richtlinie'}`
          ),
        ].join('\n')
      }
      onNotify={(msg) => onAddLog?.('info', 'Benutzer-Quotas', msg)}
    />
  );

  if (!data) {
    return (
      <div className="space-y-4">
        {studioBanner}
        <LiveHostPendingCard loading={loading} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {studioBanner}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Benutzer-Speicher-Quotas (ZFS &amp; Richtlinien)
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Speicher-Obergrenzen je Benutzer verwalten · 0 GB bedeutet unbegrenzt
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadQuotas()}
          className="p-1.5 rounded border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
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

      <div className="divide-y divide-slate-200 dark:divide-zinc-800">
        {data.quotas.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-500 dark:text-zinc-500">
            Keine lokalen Benutzerkonten (UID ≥ 1000) erkannt.
          </div>
        ) : (
          data.quotas.map((row) => {
            const pct = row.quotaGb > 0 ? Math.min(100, Math.round((row.usedGb / row.quotaGb) * 100)) : 0;
            const warn = row.quotaGb > 0 && pct >= 85;
            const draft = drafts[row.username];
            return (
              <div key={row.username} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-[200px] flex-1 space-y-1">
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-semibold text-slate-900 dark:text-zinc-100">{row.username}</span>
                    <span className="text-[11px] text-slate-500">UID {row.uid}</span>
                    <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                      <HardDrive className="w-3 h-3" />
                      {row.dataset || 'Nur Richtlinie'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-40 h-1.5 rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                      <div
                        className={warn ? 'h-full bg-amber-500' : 'h-full bg-sky-500'}
                        style={{ width: `${row.quotaGb > 0 ? Math.max(3, pct) : 0}%` }}
                      />
                    </div>
                    <span className={`font-mono tabular-nums text-[11px] ${warn ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-500'}`}>
                      {row.usedGb.toFixed(1)} GB / {row.quotaGb > 0 ? `${row.quotaGb} GB (${pct}%)` : 'Unbegrenzt'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {data.datasets.length > 0 && (
                    <select
                      value={draft?.dataset ?? row.dataset ?? ''}
                      onChange={(e) =>
                        setDrafts((p) => ({
                          ...p,
                          [row.username]: {
                            quotaGb: p[row.username]?.quotaGb ?? String(row.quotaGb),
                            dataset: e.target.value,
                          },
                        }))
                      }
                      className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                    >
                      <option value="">Kein ZFS-Dataset</option>
                      {data.datasets.map((ds) => (
                        <option key={ds} value={ds}>
                          {ds}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={draft?.quotaGb ?? String(row.quotaGb)}
                    onChange={(e) =>
                      setDrafts((p) => ({
                        ...p,
                        [row.username]: {
                          quotaGb: e.target.value,
                          dataset: p[row.username]?.dataset ?? row.dataset ?? '',
                        },
                      }))
                    }
                    className="w-24 px-2 py-1 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                  />
                  <span className="text-[11px] text-slate-500">GB</span>
                  <button
                    type="button"
                    disabled={savingUser === row.username}
                    onClick={() => void handleSave(row.username, row.quotaGb, row.dataset)}
                    className="px-2.5 py-1 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-black font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Save className="w-3 h-3" />
                    Speichern
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      </div>
    </div>
  );
};
