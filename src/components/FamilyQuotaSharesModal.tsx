import React, { useEffect, useMemo, useState } from 'react';
import { Users, ShieldCheck, X, Plus, AlertTriangle } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_FAMILY_QUOTA_MEMBERS,
  FamilyQuotaMember,
  QuotaMemberRole,
  buildFamilyQuotasEvidenceReport,
  evaluateFamilyQuotas,
  generateQuotaEnforcementScript,
} from '../utils/familyQuotaSharesEngine';
import { fetchLiveFamilyQuotasStatus, runLiveFamilyQuotasAction } from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface FamilyQuotaSharesModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const FamilyQuotaSharesModal: React.FC<FamilyQuotaSharesModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [members, setMembers] = useState<FamilyQuotaMember[]>(DEFAULT_FAMILY_QUOTA_MEMBERS);
  const [username, setUsername] = useState('lukas');
  const [role, setRole] = useState<QuotaMemberRole>('family');
  const [dataset, setDataset] = useState('tank/home/lukas');
  const [quotaGb, setQuotaGb] = useState(1500);
  const [softLimitPct, setSoftLimitPct] = useState(85);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveFamilyQuotasStatus(adminToken)
      .then((res) => {
        if (active && res?.ok && Array.isArray(res.members) && res.members.length > 0) {
          setMembers(res.members);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const summary = useMemo(() => evaluateFamilyQuotas(members), [members]);
  const scriptPreview = useMemo(() => generateQuotaEnforcementScript(members), [members]);

  if (!open) return null;

  const handleSaveMember = async () => {
    const cleanUser = username.trim().toLowerCase();
    if (!/^[a-z][a-z0-9._-]{1,31}$/.test(cleanUser)) {
      setFeedback('Benutzername muss mit einem Kleinbuchstaben beginnen (2–32 Zeichen).');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveFamilyQuotasAction(adminToken, {
          action: 'save_member_quota',
          username: cleanUser,
          role,
          dataset: dataset.trim(),
          quotaGb,
          softLimitPct,
          smbEnabled: true,
        });
        const savedMember = res.member as FamilyQuotaMember | undefined;
        if (savedMember) {
          setMembers((prev) => [savedMember, ...prev.filter((m) => m.username !== savedMember.username)]);
        }
        const msg = String(res.message || `Kontingent für ${cleanUser} gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const next: FamilyQuotaMember = {
          id: `q-${Date.now().toString(36)}`,
          username: cleanUser,
          role,
          dataset: dataset.trim() || `tank/home/${cleanUser}`,
          quotaGb,
          usedGb: 0,
          softLimitPct,
          smbEnabled: true,
        };
        setMembers((prev) => [next, ...prev.filter((m) => m.username !== cleanUser)]);
        const msg = `Kontingent für „${cleanUser}“ (${quotaGb} GiB) lokal eingetragen.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildFamilyQuotasEvidenceReport(nasState.hostname, members);
    appendEvidenceRecord({
      kind: 'family-quota-shares',
      title: `Familien- & Team-Kontingente (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${summary.totalMembers} Profile · ${summary.totalUsedGb}/${summary.totalAllocatedGb} GiB (${summary.utilizationPct} %)`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveFamilyQuotasAction(adminToken, { action: 'quota_report' }).catch(() => {});
    }
    const msg = `Kontingent-Bericht im SHA-256 Tresor gesichert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Familien- und Team-Freigaben mit Speicherkontingenten"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Familien- &amp; Team-Freigaben mit Speicher-Kontingenten
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {summary.totalUsedGb} / {summary.totalAllocatedGb} GiB ({summary.utilizationPct} %) · {summary.warningCount} Warnung(en)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          {/* Quota Table */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-[#0B0B0E] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Benutzer &amp; Rolle</th>
                  <th className="px-4 py-2.5 font-medium">Dataset</th>
                  <th className="px-4 py-2.5 font-medium text-right">Auslastung</th>
                  <th className="px-4 py-2.5 font-medium text-right">Soft-Warnung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {members.map((m) => {
                  const pct = m.quotaGb > 0 ? Math.min(100, Math.round((m.usedGb / m.quotaGb) * 100)) : 0;
                  const warn = pct >= m.softLimitPct;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{m.username}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Rolle: {m.role} · SMB {m.smbEnabled ? 'aktiv' : 'aus'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{m.dataset}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-mono tabular-nums text-slate-900 dark:text-white">
                          {m.usedGb} / {m.quotaGb} GiB ({pct} %)
                        </div>
                        <div className="w-32 ml-auto h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.1] mt-1 overflow-hidden">
                          <div
                            className={`h-full ${warn ? 'bg-amber-500' : 'bg-sky-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className={warn ? 'text-amber-600 dark:text-amber-400 inline-flex items-center gap-1' : 'text-slate-500 dark:text-slate-400'}>
                          {warn && <AlertTriangle className="w-3.5 h-3.5" />}
                          ab {m.softLimitPct} %
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Add/Edit Quota Member + ZFS/Btrfs Script */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium">
                <Users className="w-4 h-4 text-sky-500" />
                Mitglied / Team-Kontingent anlegen oder anpassen
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <label>
                  <span className="text-slate-500 dark:text-slate-400">Benutzername</span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setDataset(`tank/home/${e.target.value.trim().toLowerCase() || 'user'}`);
                    }}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>
                <label>
                  <span className="text-slate-500 dark:text-slate-400">Rolle</span>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as QuotaMemberRole)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="family">family (Familie)</option>
                    <option value="team">team (Arbeitsgruppe)</option>
                    <option value="guest">guest (Gast-Upload)</option>
                    <option value="admin">admin (Administrator)</option>
                  </select>
                </label>
                <label className="col-span-2">
                  <span className="text-slate-500 dark:text-slate-400">ZFS / Btrfs Dataset</span>
                  <input
                    type="text"
                    value={dataset}
                    onChange={(e) => setDataset(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>
                <label>
                  <span className="text-slate-500 dark:text-slate-400">Hard-Kontingent (GiB)</span>
                  <input
                    type="number"
                    min={10}
                    max={100000}
                    value={quotaGb}
                    onChange={(e) => setQuotaGb(Number(e.target.value) || 100)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
                <label>
                  <span className="text-slate-500 dark:text-slate-400">Warnschwelle (%)</span>
                  <input
                    type="number"
                    min={50}
                    max={99}
                    value={softLimitPct}
                    onChange={(e) => setSoftLimitPct(Number(e.target.value) || 85)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveMember}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-medium whitespace-nowrap disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Kontingent speichern
              </button>
            </div>

            <pre className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-900 dark:bg-[#020204] text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
              {scriptPreview}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
