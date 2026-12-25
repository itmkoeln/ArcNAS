import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Activity,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  Download,
  FileText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import {
  fetchLiveHardwareAuditStatus,
  generateLiveDiagnosticBundle,
  generateLiveHardwareAuditReport,
  HardwareAuditSignedReport,
  HardwareKernelAuditResponse,
} from '../../utils/liveHostClient';

interface HardwareKernelAuditPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_AUDIT: HardwareKernelAuditResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  hostname: 'arctis-nas-01',
  kernelRelease: '6.12.6-arch1-1',
  eccSupported: true,
  totalCorrectedEcc: 0,
  totalUncorrectedEcc: 0,
  edacControllers: [
    { id: 'mc0', name: 'AMD Ryzen/EPYC ECC Memory Controller 0', sizeMb: 32768, correctedErrors: 0, uncorrectedErrors: 0 },
    { id: 'mc1', name: 'AMD Ryzen/EPYC ECC Memory Controller 1', sizeMb: 32768, correctedErrors: 0, uncorrectedErrors: 0 },
  ],
  counts: {
    eccLog: 0,
    pcieAer: 0,
    mceThermal: 0,
    storageIo: 0,
    totalErrors: 0,
  },
  health: 'healthy',
  events: [],
};

const EXPERT_CHECKLIST_ITEMS = [
  'Vor jedem Kernel- oder ZFS-Update einen GRUB-Slot-42 Boot-Failback-Snapshot anlegen und mit grub-editenv prüfen.',
  'Immer einen zweiten stabilen Fallback-Kernel (linux-lts) gepinnt vorhalten, damit ZFS-DKMS-Module auch bei Kernel-Sprüngen booten.',
  'Unkorrigierbare ECC-Fehler (UE > 0) erfordern sofortigen Modultausch und anschließenden ZFS-/Btrfs-Scrub zur Datenprüfung.',
  'Wiederkehrende PCIe-AER-Meldungen an NVMe- oder 10G-NICs lassen sich häufig durch pcie_aspm=off in GRUB sauber beheben.',
  'Vor jedem produktiven Reboot dkms status prüfen — alle ZFS- und NIC-Treiber müssen als installed für den Ziel-Kernel gelistet sein.',
];

const EXPERT_CLI_COMMANDS = [
  {
    id: 'grub-slot42',
    label: 'GRUB Slot 42 Failback & Boot-Umgebung prüfen',
    cmd: 'sudo grub-editenv list && ls -la /etc/grub.d/42_*',
  },
  {
    id: 'dkms-kernel',
    label: 'Kernel-Version & ZFS/NIC DKMS-Module verifizieren',
    cmd: 'uname -r && dkms status',
  },
  {
    id: 'dmesg-err',
    label: 'Kritische Kernel-, PCIe-AER- & I/O-Fehler filtern',
    cmd: 'sudo dmesg -T --level=err,crit,alert,emerg | tail -n 40',
  },
  {
    id: 'edac-ecc',
    label: 'ECC-RAM EDAC-Zähler & PCIe-Fehlerstatus auslesen',
    cmd: 'edac-util -v 2>/dev/null || grep -H . /sys/devices/system/edac/mc/mc*/ue_count',
  },
];

export const HardwareKernelAuditPanel: React.FC<HardwareKernelAuditPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [audit, setAudit] = useLiveDataState<HardwareKernelAuditResponse>(liveConnected, PREVIEW_AUDIT);
  const [catFilter, setCatFilter] = useState<'all' | 'ecc' | 'pcie-aer' | 'mce-thermal' | 'storage-io' | 'kernel'>('all');
  const [redactIps, setRedactIps] = useState(true);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingReport, setExportingReport] = useState(false);
  const [lastSignedReport, setLastSignedReport] = useState<HardwareAuditSignedReport | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadAudit = useCallback(async () => {
    if (!liveConnected) return;
    setLoading(true);
    try {
      const resp = await fetchLiveHardwareAuditStatus(liveAuthToken);
      setAudit(resp);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Hardware-Audit konnte nicht geladen werden.',
      });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const filteredEvents = useMemo(
    () => (!audit ? [] : catFilter === 'all' ? audit.events : audit.events.filter((e) => e.category === catFilter)),
    [audit, catFilter]
  );

  const triggerDownload = (filename: string, content: string, mimeType = 'application/json') => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyCli = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedId(id);
    setFeedback({ tone: 'ok', text: 'CLI-Befehl in die Zwischenablage kopiert.' });
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleDownloadBundle = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const fname = `arctis-diagnostic-preview-${new Date().toISOString().slice(0, 10)}.json`;
        triggerDownload(fname, JSON.stringify({ meta: { mode: 'preview', redactIps }, hardwareAudit: audit }, null, 2));
        const msg = `Vorschau: Anonymisiertes Diagnose-Bundle (${fname}) heruntergeladen.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'Hardware-Audit', msg);
        return;
      }
      const resp = await generateLiveDiagnosticBundle(liveAuthToken, redactIps);
      triggerDownload(resp.filename, JSON.stringify(resp.bundle, null, 2));
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'Hardware-Audit', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Diagnose-Bundle fehlgeschlagen.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleSignedHardwareReport = async () => {
    setExportingReport(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const generatedAt = new Date().toISOString();
        const reportId = `HWAUDIT-${generatedAt.slice(0, 10).replace(/-/g, '')}-PREVIEW`;
        const text = [
          '========================================================================',
          'ArctisOS NAS v3.3.0 (Glacia Bombicilo) — Hardware- & Kernel-Audit-Bericht',
          '========================================================================',
          `Berichts-ID  : ${reportId}`,
          `Erzeugt am   : ${generatedAt}`,
          `Host         : ${audit?.hostname || 'arctis-nas-01'}`,
          `Kernel       : ${audit?.kernelRelease || '6.12.6-arch1-1'}`,
          `Gesamtzustand: ${(audit?.health || 'healthy').toUpperCase()}`,
          `ECC-RAM      : CE=${audit?.totalCorrectedEcc ?? 0} · UE=${audit?.totalUncorrectedEcc ?? 0}`,
          `Fehlerzähler : PCIe-AER=${audit?.counts.pcieAer ?? 0} · MCE/Thermal=${audit?.counts.mceThermal ?? 0} · Storage-IO=${audit?.counts.storageIo ?? 0}`,
          '========================================================================',
        ].join('\n');
        const previewReport: HardwareAuditSignedReport = {
          reportId,
          generatedAt,
          version: '3.3.0',
          codename: 'Glacia Bombicilo',
          hostname: audit?.hostname || 'arctis-nas-01',
          kernelRelease: audit?.kernelRelease || '6.12.6-arch1-1',
          health: audit?.health || 'healthy',
          eccSupported: audit?.eccSupported ?? true,
          totalCorrectedEcc: audit?.totalCorrectedEcc ?? 0,
          totalUncorrectedEcc: audit?.totalUncorrectedEcc ?? 0,
          counts: audit?.counts || PREVIEW_AUDIT.counts,
          edacControllers: audit?.edacControllers || PREVIEW_AUDIT.edacControllers,
          reportText: text,
          sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        };
        setLastSignedReport(previewReport);
        triggerDownload(`${reportId}.txt`, `${text}\nSHA-256: ${previewReport.sha256}\n`, 'text/plain;charset=utf-8');
        const msg = `Vorschau: Signierter Hardware-Auditbericht ${reportId} als .txt heruntergeladen.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'Hardware-Audit', msg);
        return;
      }
      const resp = await generateLiveHardwareAuditReport(liveAuthToken, redactIps);
      setLastSignedReport(resp.hardwareReport);
      triggerDownload(
        `${resp.hardwareReport.reportId}.txt`,
        `${resp.hardwareReport.reportText}SHA-256: ${resp.hardwareReport.sha256}\n`,
        'text/plain;charset=utf-8'
      );
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'Hardware-Audit', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Signierter Hardware-Auditbericht fehlgeschlagen.',
      });
    } finally {
      setExportingReport(false);
    }
  };

  if (!audit) {
    return <LiveHostPendingCard loading={loading} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Boot-Failback (GRUB Slot 42), ECC-RAM &amp; Hardware-/Kernel-Audit
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
            Host: {audit.hostname} · Kernel {audit.kernelRelease} · EDAC/PCIe-AER/dmesg Echtzeit-Prüfung
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={redactIps}
              onChange={(e) => setRedactIps(e.target.checked)}
            />
            IPs anonymisieren
          </label>
          <button
            type="button"
            disabled={exportingReport}
            onClick={() => void handleSignedHardwareReport()}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            {exportingReport ? 'Signiere...' : 'SHA-256 Bericht (.txt)'}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadBundle()}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Erstelle Bundle...' : 'Diagnose-Bundle (.json)'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAudit()}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-600 dark:text-zinc-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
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

      {/* Flat Hardware Audit KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-zinc-800 bg-white dark:bg-[#0A0A0A]">
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">Gesamtzustand</div>
          <div
            className={`text-sm font-semibold font-mono mt-1 inline-flex items-center gap-1.5 ${
              audit.health === 'healthy'
                ? 'text-emerald-600 dark:text-emerald-400'
                : audit.health === 'warn'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {audit.health === 'healthy' ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
            {audit.health === 'healthy' ? 'UNAUFFÄLLIG' : audit.health === 'warn' ? 'WARNUNG' : 'KRITISCH'}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">ECC korrigiert / unkorr.</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
            {audit.totalCorrectedEcc} / <span className={audit.totalUncorrectedEcc > 0 ? 'text-rose-500' : ''}>{audit.totalUncorrectedEcc}</span>
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">PCIe-AER Fehler</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
            {audit.counts.pcieAer}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">MCE / Thermal</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
            {audit.counts.mceThermal}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">Storage I/O Fehler</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
            {audit.counts.storageIo}
          </div>
        </div>
      </div>

      {lastSignedReport && (
        <div className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <span className="text-slate-700 dark:text-zinc-300">
            Nachweis: <strong className="text-slate-900 dark:text-white">{lastSignedReport.reportId}</strong> · v{lastSignedReport.version} ({lastSignedReport.codename})
          </span>
          <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
            SHA-256: {lastSignedReport.sha256.slice(0, 24)}…
          </span>
        </div>
      )}

      {viewMode === 'expert' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Boot-Failback, Kernel-Pinning &amp; Hardware-Audit
            </div>
            <ul className="space-y-2.5 text-xs text-slate-700 dark:text-zinc-300">
              {EXPERT_CHECKLIST_ITEMS.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Referenz (`grub-editenv`, `dkms`, `dmesg`, `edac-util`)
            </div>
            <div className="space-y-2.5">
              {EXPERT_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#050505] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">{entry.label}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyCli(entry.id, entry.cmd)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-zinc-700 text-[11px] text-slate-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-white/10"
                    >
                      {copiedId === entry.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === entry.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-slate-900 dark:text-zinc-100 break-all">
                    {entry.cmd}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 1-Klick Hardware & Boot Schnellprofile */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-zinc-100">
                1-Klick Hardware- &amp; Kernel-Prüfprofile
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                Fokusfilter auf kritische Subsysteme anwenden oder direkt einen signierten Prüfbericht exportieren.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCatFilter('ecc');
                  setFeedback({ tone: 'ok', text: 'Fokus-Filter auf ECC-/EDAC-Speicherfehler gesetzt.' });
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
              >
                ECC / EDAC prüfen
              </button>
              <button
                type="button"
                onClick={() => {
                  setCatFilter('pcie-aer');
                  setFeedback({ tone: 'ok', text: 'Fokus-Filter auf PCIe-AER Bus-Fehler gesetzt.' });
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
              >
                PCIe-AER Fokus
              </button>
              <button
                type="button"
                onClick={() => {
                  setCatFilter('storage-io');
                  setFeedback({ tone: 'ok', text: 'Fokus-Filter auf Storage I/O Kernel-Meldungen gesetzt.' });
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
              >
                Storage I/O Fokus
              </button>
            </div>
          </div>

          {/* EDAC Memory Controllers */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-3.5 space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-sky-500" />
              EDAC ECC-Speichercontroller ({audit.edacControllers.length})
            </div>
            {audit.edacControllers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-zinc-500">
                Kein EDAC/ECC-Controller im Kernel-Sysfs erkannt (Non-ECC RAM oder EDAC-Treiber inaktiv).
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-900">
                {audit.edacControllers.map((mc) => (
                  <div key={mc.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-slate-900 dark:text-zinc-100">
                      {mc.id} · {mc.name} · {(mc.sizeMb / 1024).toFixed(0)} GiB
                    </span>
                    <span className="tabular-nums text-slate-600 dark:text-zinc-400">
                      CE: <strong className="text-slate-900 dark:text-zinc-100">{mc.correctedErrors}</strong> · UE:{' '}
                      <strong className={mc.uncorrectedErrors > 0 ? 'text-rose-500' : 'text-emerald-500'}>
                        {mc.uncorrectedErrors}
                      </strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Kernel dmesg Error Feed */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                Kernel-Fehlerprotokoll (dmesg err..emerg)
              </span>
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {(
                  [
                    { id: 'all', label: 'Alle' },
                    { id: 'ecc', label: 'ECC' },
                    { id: 'pcie-aer', label: 'PCIe-AER' },
                    { id: 'mce-thermal', label: 'MCE/Thermal' },
                    { id: 'storage-io', label: 'Storage I/O' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatFilter(c.id)}
                    className={`px-2 py-0.5 rounded border ${
                      catFilter === c.id
                        ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-3 max-h-64 overflow-y-auto space-y-1.5 font-mono text-[11px]">
              {filteredEvents.length === 0 ? (
                <div className="py-6 text-center text-emerald-600 dark:text-emerald-400">
                  Keine kritischen Kernel-, PCIe- oder ECC-Meldungen in dieser Kategorie.
                </div>
              ) : (
                filteredEvents.map((ev, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded border ${
                      ev.severity === 'crit'
                        ? 'border-rose-500/30 bg-rose-500/5 text-rose-800 dark:text-rose-200'
                        : 'border-amber-500/30 bg-amber-500/5 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <span className="uppercase font-semibold mr-2">[{ev.category}]</span>
                    {ev.line}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
