import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileWarning,
  Play,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Terminal,
} from 'lucide-react';
import {
  BackupVerifyStatusResponse,
  EmergencyRecoveryCard,
  fetchLiveBackupVerifyStatus,
  runLiveBackupVerifyAction,
} from '../../utils/liveHostClient';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../../data/releaseHistory';

interface BackupVerify321PanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_VERIFY: BackupVerifyStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  hostname: 'arctis-nas01',
  tools: { restic: true, borg: true, zfs: true },
  matrix: [
    {
      dataset: 'tank/daten',
      mountpoint: '/tank/daten',
      copies: 3,
      mediaTypes: 2,
      hasLocalSnapshot: true,
      hasOffsite: true,
      compliant321: true,
      lastDrillAt: '2026-12-19T03:15:00Z',
      lastDrillOk: true,
      lastDrillSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    },
    {
      dataset: 'tank/fotos',
      mountpoint: '/tank/fotos',
      copies: 3,
      mediaTypes: 2,
      hasLocalSnapshot: true,
      hasOffsite: true,
      compliant321: true,
      lastDrillAt: '2026-12-18T03:10:00Z',
      lastDrillOk: true,
      lastDrillSha256: '4f3c89a21b7e004f8c9a1d23b45e67f890123456789abcdef0123456789abcde',
    },
    {
      dataset: 'tank/vms',
      mountpoint: '/tank/vms',
      copies: 2,
      mediaTypes: 1,
      hasLocalSnapshot: true,
      hasOffsite: false,
      compliant321: false,
      lastDrillAt: null,
      lastDrillOk: null,
      lastDrillSha256: null,
    },
  ],
  drills: [
    {
      id: 'drill-preview-1',
      dataset: 'tank/daten',
      mountpoint: '/tank/daten',
      snapshotUsed: 'autosnap_2026-12-19_03:00:00_hourly',
      sampleFile: 'Buchhaltung/2026_Belege.csv',
      bytesVerified: 48290,
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      durationMs: 42,
      passed: true,
      completedAt: '2026-12-19T03:15:00Z',
    },
  ],
};

const VERIFY_EXPERT_CHECKLIST = [
  '3-2-1-1-0 Regel einhalten: 3 Kopien · 2 unterschiedliche Medien · 1 Offsite/Air-Gap · 0 ungeprüfte Backups',
  'Mindestens einmal monatlich automatisierte SHA-256 Restore-Stichproben in einer isolierten Sandbox verifizieren',
  'ZFS-Scrub mit Restic-Datenprüfung (restic check --read-data-subset=5%) kombinieren, um stillen Bit-Rot früh zu stoppen',
  'Offline-Notfallkarte nach jedem Pool- oder Hardware-Umbau neu ausdrucken und getrennt vom NAS verwahren',
  'Verschlüsselungs-Keys und Passphrasen niemals im selben Verzeichnis wie das Backup-Repository ablegen',
];

const VERIFY_CLI_COMMANDS = [
  { label: 'Restic 5%-Daten-Integritätsprüfung', cmd: 'restic check --read-data-subset=5%' },
  { label: 'ZFS Pool-Scrub starten & Status prüfen', cmd: 'sudo zpool scrub tank && zpool status -v' },
  { label: 'Aktuelle ZFS-Snapshots prüfen', cmd: 'zfs list -t snapshot -o name,creation,used -S creation' },
  { label: 'Borg Repository-Daten verifizieren', cmd: 'borg check --verify-data /mnt/backup/repo' },
];

export const BackupVerify321Panel: React.FC<BackupVerify321PanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<BackupVerifyStatusResponse>(liveConnected, PREVIEW_VERIFY);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [emergencyCard, setEmergencyCard] = useState<EmergencyRecoveryCard | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setData(PREVIEW_VERIFY);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveBackupVerifyStatus(liveAuthToken);
      setData(res);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : '3-2-1-Status konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleRunDrill = async (mountpoint: string, dataset: string) => {
    setBusyKey(mountpoint);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const fakeSha = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
        const rec = {
          id: `drill-${Date.now()}`,
          dataset,
          mountpoint,
          snapshotUsed: 'autosnap_latest',
          sampleFile: 'Stichprobe_Dokument.pdf',
          bytesVerified: 184320,
          sha256: fakeSha,
          durationMs: 38,
          passed: true,
          completedAt: new Date().toISOString(),
        };
        setData((prev) => ({
          ...prev,
          drills: [rec, ...prev.drills],
          matrix: prev.matrix.map((m) =>
            m.mountpoint === mountpoint
              ? { ...m, lastDrillAt: rec.completedAt, lastDrillOk: true, lastDrillSha256: fakeSha }
              : m
          ),
        }));
        const msg = `Restore-Stichprobe für „${dataset}“ bestanden (SHA-256 verifiziert, Vorschau).`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'Backup-Drill', msg);
        return;
      }
      const res = await runLiveBackupVerifyAction(liveAuthToken, {
        action: 'run_restore_drill',
        mountpoint,
      });
      if (res.status) setData(res.status);
      setFeedback({ tone: res.drill?.passed === false ? 'err' : 'ok', text: res.message });
      onAddLog?.(res.drill?.passed === false ? 'error' : 'success', 'Backup-Drill', res.message);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Restore-Stichprobe fehlgeschlagen.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunAllDrills = async () => {
    if (!data?.matrix.length) return;
    setBusyKey('all-drills');
    for (const row of data.matrix) {
      await handleRunDrill(row.mountpoint, row.dataset);
    }
    setBusyKey(null);
  };

  const handleGenerateCard = async () => {
    setBusyKey('card');
    setFeedback(null);
    try {
      if (!liveConnected) {
        setEmergencyCard({
          generatedAt: new Date().toISOString(),
          hostname: data?.hostname || 'arctis-nas',
          arctisVersion: ARCTIS_CURRENT_VERSION,
          codename: ARCTIS_CURRENT_CODENAME,
          datasets: (data?.matrix || []).map((m) => ({ dataset: m.dataset, mountpoint: m.mountpoint })),
          recoverySteps: [
            '1. ArctisOS Archiso Rescue-Stick booten oder GRUB Slot 42 Boot-Failback wählen.',
            '2. ZFS-Pools sicher schreibgeschützt prüfen: zpool import -f -o readonly=on -N <pool>',
            '3. Verschlüsselte Datasets entsperren: zfs load-key -a (Passphrase oder Offline-Keyfile aus Tresor).',
            '4. Letztes AES-256-GCM Config-Bundle unter /var/lib/arctisos/config-bundles wiederherstellen.',
          ],
          note: 'Aus Sicherheitsgründen enthält diese Notfallkarte keine Klartext-Passwörter oder privaten Schlüssel.',
        });
        return;
      }
      const res = await runLiveBackupVerifyAction(liveAuthToken, { action: 'generate_emergency_card' });
      if (res.card) setEmergencyCard(res.card);
      setFeedback({ tone: 'ok', text: res.message });
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Notfallkarte fehlgeschlagen.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportComplianceReport = () => {
    if (!data) return;
    const compliant = data.matrix.filter((m) => m.compliant321).length;
    const lines = [
      `ArctisOS NAS — 3-2-1 Backup-Prüfstand & Integritäts-Audit`,
      `=========================================================`,
      `Host       : ${data.hostname} (v${ARCTIS_CURRENT_VERSION} „${ARCTIS_CURRENT_CODENAME}“)`,
      `Zeitpunkt  : ${new Date().toISOString()}`,
      `3-2-1 Quote: ${compliant}/${data.matrix.length} Datasets vollständig konform`,
      `Drills     : ${data.drills.length} geprüfte Restore-Stichproben`,
      ``,
      `Dataset-Matrix:`,
      ...data.matrix.map(
        (m) =>
          `  - ${m.dataset} (${m.mountpoint}) | ${m.compliant321 ? '3-2-1 OK' : 'OFFSITE FEHLT'} | ${m.copies} Kopien / ${m.mediaTypes} Medien | Drill: ${m.lastDrillOk ? 'SHA-256 OK' : 'offen'}`
      ),
      ``,
      `Letzte SHA-256 Stichproben:`,
      ...data.drills.slice(0, 8).map(
        (d) => `  - ${d.completedAt} | ${d.dataset} | ${d.sampleFile} | ${d.passed ? 'OK' : 'FEHLER'} | SHA-256 ${d.sha256}`
      ),
    ];
    if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `arctis-321-audit-${data.hostname}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
    setFeedback({ tone: 'ok', text: '3-2-1 Compliance-Bericht (.txt) heruntergeladen.' });
  };

  const handleCopyCli = (cmd: string) => {
    try {
      void navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore
    }
    setCopiedCmd(cmd);
    window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1800);
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  const compliantCount = data.matrix.filter((m) => m.compliant321).length;
  const enginesLabel = [data.tools.zfs && 'ZFS', data.tools.restic && 'Restic', data.tools.borg && 'Borg']
    .filter(Boolean)
    .join(' · ') || 'ZFS';
  const latestDrill = data.drills[0] || null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            3-2-1 Backup-Prüfstand &amp; Integritäts-Audit
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {compliantCount}/{data.matrix.length} Datasets erfüllen 3-2-1 · {data.drills.length} geprüfte Restore-Drills ·{' '}
            {enginesLabel} bereit
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">3-2-1 Quote</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {compliantCount}/{data.matrix.length} Konform
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Geprüfte Restore-Drills</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {data.drills.length} SHA-256 Audits
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Letzte SHA-256-Prüfung</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white truncate">
                {latestDrill ? latestDrill.dataset : 'Ausstehend'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Backup-Engines</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
                {enginesLabel}
              </div>
            </div>
          </div>

          {/* 1-Klick Prüfstand-Aktionen */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleRunAllDrills()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              Alle Datasets Stichproben-Audit
            </button>
            <button
              type="button"
              disabled={busyKey === 'card'}
              onClick={() => void handleGenerateCard()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <Printer className="w-3.5 h-3.5" />
              Offline-Notfallkarte
            </button>
            <button
              type="button"
              onClick={handleExportComplianceReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <Download className="w-3.5 h-3.5" />
              3-2-1 Compliance-Bericht (.txt)
            </button>
          </div>

          {feedback && (
            <div
              className={`px-4 py-2.5 rounded-lg border text-xs ${
                feedback.tone === 'ok'
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* 3-2-1 Matrix */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02]">
                    <th className="py-2.5 px-4 font-medium">Dataset &amp; Pfad</th>
                    <th className="py-2.5 px-3 font-medium">3-2-1-Status</th>
                    <th className="py-2.5 px-3 font-medium">Kopien · Medien · Offsite</th>
                    <th className="py-2.5 px-3 font-medium">Letzte Stichprobe</th>
                    <th className="py-2.5 px-4 font-medium text-right">Drill starten</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {data.matrix.map((row) => (
                    <tr key={row.dataset} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">{row.dataset}</div>
                        <div className="text-[11px] font-mono text-slate-500">{row.mountpoint}</div>
                      </td>
                      <td className="py-3 px-3">
                        {row.compliant321 ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            3-2-1 erfüllt
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                            <FileWarning className="w-3.5 h-3.5" />
                            Offsite fehlt
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.copies} Kopien · {row.mediaTypes} Medien · {row.hasOffsite ? 'Offsite OK' : 'nur lokal'}
                      </td>
                      <td className="py-3 px-3">
                        {row.lastDrillAt ? (
                          <div className="font-mono text-[11px]">
                            <span className={row.lastDrillOk ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 font-semibold'}>
                              {row.lastDrillOk ? 'SHA-256 OK' : 'FEHLER'}
                            </span>{' '}
                            · {new Date(row.lastDrillAt).toLocaleString('de-DE')}
                          </div>
                        ) : (
                          <span className="text-slate-400">Noch nie geprüft</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={busyKey === row.mountpoint}
                          onClick={() => void handleRunDrill(row.mountpoint, row.dataset)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" />
                          Stichprobe testen
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Emergency Recovery Card */}
          {emergencyCard && (
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.08] pb-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    ArctisOS Offline-Notfallkarte — {emergencyCard.hostname}
                  </h4>
                  <p className="text-[11px] font-mono text-slate-500">
                    v{emergencyCard.arctisVersion} ({emergencyCard.codename}) · Erstellt {new Date(emergencyCard.generatedAt).toLocaleString('de-DE')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Drucken / PDF
                </button>
              </div>
              <ol className="space-y-1.5 text-xs font-mono text-slate-700 dark:text-slate-300">
                {emergencyCard.recoverySteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
              <p className="text-[11px] text-slate-500">{emergencyCard.note}</p>
            </div>
          )}

          {/* Recent Drill Audit Log */}
          {data.drills.length > 0 && (
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Verlauf geprüfter Restore-Stichproben (Sandbox-SHA-256)
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.drills.slice(0, 8).map((d) => (
                  <div key={d.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                        <CheckCircle2 className={`w-3.5 h-3.5 ${d.passed ? 'text-emerald-500' : 'text-rose-500'}`} />
                        {d.dataset} · {d.sampleFile}
                      </span>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        Snapshot: {d.snapshotUsed} · SHA-256: {d.sha256.slice(0, 24)}…
                      </div>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      {d.bytesVerified} B · {d.durationMs} ms · {new Date(d.completedAt).toLocaleString('de-DE')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: 3-2-1 Backup-Prüfstand &amp; Restore-Drills
            </div>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {VERIFY_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Verifikationsbefehle (restic · zpool · borg)
            </div>
            <div className="space-y-2">
              {VERIFY_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.cmd}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {entry.label}
                    </div>
                    <code className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                      {entry.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCli(entry.cmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                  >
                    {copiedCmd === entry.cmd ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
