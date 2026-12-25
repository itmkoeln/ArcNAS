import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  Bell,
} from 'lucide-react';
import { NavSectionId } from '../../types/nas';
import {
  fetchLivePreFlightAlertConfig,
  fetchLivePreFlightHistory,
  fetchLivePreFlightReport,
  LiveConnectionMode,
  PreFlightAlertConfig,
  PreFlightCheckItem,
  PreFlightCheckReport,
  PreFlightHistoryEntry,
  PreFlightScope,
  runLivePreFlightSelfHeal,
  saveLivePreFlightAlertConfig,
  triggerLivePreFlightAlertTest,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface PreFlightGuardPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  hostname?: string;
  defaultScope?: PreFlightScope;
  compact?: boolean;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  onRefreshLiveHost?: () => void;
  onNavigate?: (section: NavSectionId) => void;
  initialViewMode?: DualViewMode;
}

const SCOPE_LABELS: Array<{ id: PreFlightScope; label: string }> = [
  { id: 'all', label: 'Alle Prüfungen' },
  { id: 'update_boot', label: 'Boot & Updates' },
  { id: 'storage', label: 'Storage & Pools' },
  { id: 'virtualization', label: 'Docker / K3s / KVM' },
];

function buildPreviewReport(scope: PreFlightScope, hostname: string, healedIds: Set<string>): PreFlightCheckReport {
  const allChecks: PreFlightCheckItem[] = [
    {
      id: 'pacman_lock',
      category: 'update_boot',
      title: 'Pacman Datenbank-Sperre',
      status: 'ok',
      detail: 'Kein blockierendes /var/lib/pacman/db.lck vorhanden.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'boot_space',
      category: 'update_boot',
      title: 'Freier Speicher auf /boot',
      status: 'ok',
      detail: '312 MB frei von 512 MB (39% belegt). Ausreichend für Kernel, Initramfs & Failback.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'legacy_grub_failback',
      category: 'update_boot',
      title: healedIds.has('heal_legacy_grub_failback')
        ? 'GRUB Failback Slot-42 Struktur'
        : 'Veraltetes GRUB-Skript 09_arctis_boot_failback (Vorschau-Beispiel)',
      status: healedIds.has('heal_legacy_grub_failback') ? 'ok' : 'warn',
      detail: healedIds.has('heal_legacy_grub_failback')
        ? 'Slot-42-Konfiguration sauber — kein veraltetes 09_arctis_boot_failback vorhanden.'
        : 'Erkennt veraltete GRUB-Skripte aus v2.73.0 vor einem Update und migriert sie per 1-Klick sauber auf Slot 42.',
      autoFixId: healedIds.has('heal_legacy_grub_failback') ? null : 'heal_legacy_grub_failback',
      autoFixLabel: 'Auf Slot 42 migrieren',
      safeAutoFix: !healedIds.has('heal_legacy_grub_failback'),
    },
    {
      id: 'failback_guard',
      category: 'update_boot',
      title: 'GRUB Failback-Wächter & Boot-Bestätigung',
      status: 'ok',
      detail: '08_arctis_failback_guard aktiv & arctis-boot-confirm.service aktiviert.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'resolv_conf',
      category: 'update_boot',
      title: 'DNS-Auflösung (/etc/resolv.conf)',
      status: 'ok',
      detail: 'Mindestens ein aktiver Nameserver konfiguriert.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'zfs_pools',
      category: 'storage',
      title: 'OpenZFS Pool-Integrität (zpool status -x)',
      status: 'ok',
      detail: 'Alle konfigurierten Pools im Status ONLINE.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'failed_mounts',
      category: 'storage',
      title: 'Systemd Mount-Units',
      status: 'ok',
      detail: 'Alle Dateisystem-Mounts fehlerfrei eingebunden.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'failed_virt_units',
      category: 'virtualization',
      title: 'Docker, K3s, KVM & Core-Dienste',
      status: 'ok',
      detail: 'Keine fehlgeschlagenen Container-, KVM- oder WebUI-Dienste.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'kvm_iommu',
      category: 'virtualization',
      title: 'KVM-Hardwarebeschleunigung & IOMMU/VFIO',
      status: 'ok',
      detail: '/dev/kvm aktiv · IOMMU-Gruppen & vfio-pci für PCIe/GPU-Passthrough bereit.',
      autoFixId: null,
      safeAutoFix: false,
    },
    {
      id: 'gpu_render_nodes',
      category: 'virtualization',
      title: 'GPU-Transcoding Devices (/dev/dri & NVIDIA)',
      status: 'ok',
      detail: 'Hardware-Transcoding bereit: /dev/dri/renderD128 (VAAPI / QuickSync).',
      autoFixId: null,
      safeAutoFix: false,
    },
  ];

  const checks = scope === 'all' ? allChecks : allChecks.filter((c) => c.category === scope);
  return {
    ok: true,
    scope,
    checkedAt: new Date().toISOString(),
    hostname,
    summary: {
      total: checks.length,
      ok: checks.filter((c) => c.status === 'ok').length,
      warn: checks.filter((c) => c.status === 'warn').length,
      crit: checks.filter((c) => c.status === 'crit').length,
      safeFixable: checks.filter((c) => c.status !== 'ok' && c.safeAutoFix && c.autoFixId).length,
    },
    checks,
  };
}

export const PreFlightGuardPanel: React.FC<PreFlightGuardPanelProps> = ({
  connectionMode,
  adminToken,
  hostname = 'arctis-nas',
  defaultScope = 'all',
  compact = false,
  onRequireAuth,
  onNotify,
  onRefreshLiveHost,
  onNavigate,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [scope, setScope] = useState<PreFlightScope>(defaultScope);
  const [report, setReport] = useState<PreFlightCheckReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [healingId, setHealingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(!compact);
  const [previewHealedIds, setPreviewHealedIds] = useState<Set<string>>(() => new Set());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<PreFlightHistoryEntry[]>([]);

  const loadHistory = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLivePreFlightHistory(adminToken);
      if (Array.isArray(res.entries)) setHistoryEntries(res.entries.slice(0, 12));
    } catch {
      // Non-fatal
    }
  }, [adminToken, isLive]);

  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertCfg, setAlertCfg] = useState<PreFlightAlertConfig>({
    enabled: false,
    notifyOnWarn: true,
    notifyOnCrit: true,
    webhookUrl: '',
    emailRecipient: '',
    lastAlertAt: null,
    lastAlertStatus: null,
  });

  const loadAlertConfig = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLivePreFlightAlertConfig(adminToken);
      if (res.config) setAlertCfg(res.config);
    } catch {
      // non-fatal
    }
  }, [adminToken, isLive]);

  const handleSaveAlertConfig = async () => {
    if (!isLive) {
      onNotify?.('Pre-Flight-Alarmierung gespeichert (Vorschau-Modus).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setAlertBusy(true);
    try {
      const res = await saveLivePreFlightAlertConfig(adminToken, alertCfg);
      if (res.config) setAlertCfg(res.config);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setAlertBusy(false);
    }
  };

  const handleTestAlert = async () => {
    if (!isLive) {
      setAlertCfg((prev) => ({
        ...prev,
        lastAlertAt: new Date().toISOString(),
        lastAlertStatus: 'Gesendet (Audit-Log · Vorschau)',
      }));
      onNotify?.('Pre-Flight-Testalarm ausgelöst (Vorschau-Modus).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setAlertBusy(true);
    try {
      const res = await triggerLivePreFlightAlertTest(adminToken);
      if (res.config) setAlertCfg(res.config);
      onNotify?.(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Testalarm fehlgeschlagen.');
    } finally {
      setAlertBusy(false);
    }
  };

  const runChecks = useCallback(
    async (targetScope: PreFlightScope = scope) => {
      if (!isLive) {
        setErrorMsg(null);
        setReport(buildPreviewReport(targetScope, hostname, previewHealedIds));
        return;
      }
      if (!adminToken) {
        setReport(null);
        setErrorMsg(null);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchLivePreFlightReport(adminToken, targetScope);
        setReport(res);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Pre-Flight-Prüfung fehlgeschlagen.';
        if (msg === 'AUTH_REQUIRED') {
          setErrorMsg('Admin-Sitzung abgelaufen — bitte erneut anmelden.');
        } else {
          setErrorMsg(msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [adminToken, hostname, isLive, previewHealedIds, scope]
  );

  useEffect(() => {
    void runChecks(scope);
  }, [runChecks, scope]);

  const handleHeal = async (fixId: string) => {
    if (!isLive) {
      const next = new Set(previewHealedIds);
      if (fixId === 'all_safe') {
        next.add('heal_legacy_grub_failback');
      } else {
        next.add(fixId);
      }
      setPreviewHealedIds(next);
      setReport(buildPreviewReport(scope, hostname, next));
      onNotify?.('Vorschau-Selbstheilung simuliert — auf dem Arch-Host wird der echte System-Fix ausgeführt.');
      return;
    }

    if (!adminToken) {
      onRequireAuth?.();
      return;
    }

    setHealingId(fixId);
    setErrorMsg(null);
    try {
      const res = await runLivePreFlightSelfHeal(adminToken, fixId, scope);
      if (res.report) setReport(res.report);
      void loadHistory();
      onNotify?.(res.message);
      onRefreshLiveHost?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Selbstheilung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') {
        onRequireAuth?.();
        onNotify?.(
          msg === 'ROOT_CONTEXT_REQUIRED'
            ? 'Selbstheilung erfordert den Root-Kontext (sudo -i) im Login-Dialog.'
            : 'Bitte zuerst als Administrator anmelden.'
        );
      } else {
        setErrorMsg(msg);
        onNotify?.(`Selbstheilung fehlgeschlagen: ${msg}`);
      }
    } finally {
      setHealingId(null);
    }
  };

  const visibleChecks = useMemo(() => {
    if (!report) return [];
    if (!compact || expanded) return report.checks;
    const issues = report.checks.filter((c) => c.status !== 'ok');
    return issues.length > 0 ? issues : report.checks.slice(0, 3);
  }, [compact, expanded, report]);

  const statusTone = useMemo(() => {
    if (!report) return 'neutral';
    if (report.summary.crit > 0) return 'crit';
    if (report.summary.warn > 0) return 'warn';
    return 'ok';
  }, [report]);

  return (
    <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
      {!compact && (
        <div className="p-4 border-b border-slate-100 dark:border-white/[0.08]">
          <DualViewStudioBanner
            title="Arch Pre-Flight-Guard & Self-Heal Studio"
            subtitle="Vorab-Systemprüfung für Boot, GRUB Slot 42, ZFS-Pools, Mounts & Virtualisierung mit 1-Klick-Selbstheilung"
            versionTag="v3.10.0 Norda Tetrao"
            mode={viewMode}
            onModeChange={setViewMode}
            kpis={[
              {
                label: 'Prüfungen OK',
                value: `${report?.summary.ok ?? 0}/${report?.summary.total ?? 0}`,
                sublabel: `Scope: ${scope}`,
                tone: (report?.summary.crit ?? 0) > 0 ? 'crit' : (report?.summary.warn ?? 0) > 0 ? 'warn' : 'ok',
              },
              {
                label: 'Warnungen',
                value: String(report?.summary.warn ?? 0),
                sublabel: `${report?.summary.crit ?? 0} kritisch`,
                tone: (report?.summary.warn ?? 0) > 0 ? 'warn' : 'ok',
              },
              {
                label: 'Auto-Fix bereit',
                value: String(report?.summary.safeFixable ?? 0),
                sublabel: 'Sichere Selbstheilung',
              },
              {
                label: 'Host',
                value: hostname,
                sublabel: isLive ? 'Live-Host' : 'Vorschau',
              },
            ]}
            templates={[
              {
                id: 'tpl-pf-boot',
                title: 'Boot & Kernel-Update prüfen',
                description: 'Prüft /boot-Speicher, Pacman-Lock, GRUB Slot 42 und DNS.',
                actionLabel: 'Boot-Scope',
                onApply: () => {
                  setScope('update_boot');
                  onNotify?.('Pre-Flight-Scope auf Boot & Updates gestellt.');
                },
              },
              {
                id: 'tpl-pf-storage',
                title: 'Storage & Mounts prüfen',
                description: 'Validiert OpenZFS-Pools und systemd Mount-Units.',
                actionLabel: 'Storage-Scope',
                onApply: () => {
                  setScope('storage');
                  onNotify?.('Pre-Flight-Scope auf Storage & Pools gestellt.');
                },
              },
              {
                id: 'tpl-pf-virt',
                title: 'Docker, KVM & IOMMU prüfen',
                description: 'Kontrolliert /dev/kvm, GPU-Render-Nodes und Container-Dienste.',
                actionLabel: 'Virt-Scope',
                onApply: () => {
                  setScope('virtualization');
                  onNotify?.('Pre-Flight-Scope auf Docker / K3s / KVM gestellt.');
                },
              },
            ]}
            expertChecks={[
              {
                id: 'cli-pf-boot',
                title: '/boot-Belegung & Pacman-Lock prüfen',
                description: 'Stellt sicher, dass ausreichend Platz für Kernel & Initramfs vorhanden ist.',
                command: 'df -h /boot && ls -la /var/lib/pacman/db.lck 2>/dev/null || echo "Kein Lock"',
              },
              {
                id: 'cli-pf-failed',
                title: 'Fehlgeschlagene Systemd-Units auflisten',
                description: 'Erkennt hängende Dienste und fehlgeschlagene Dateisystem-Mounts.',
                command: 'systemctl --failed --no-pager',
              },
              {
                id: 'cli-pf-grub',
                title: 'GRUB Failback-Wächter (Slot 42) verifizieren',
                description: 'Prüft aktive Failback-Skripte und Boot-Bestätigungsdienst.',
                command: 'ls -la /etc/grub.d/*arctis* 2>/dev/null && systemctl is-enabled arctis-boot-confirm.service 2>/dev/null || true',
              },
            ]}
            reportFilename="arctisos-preflight-guard.txt"
            buildReportText={() =>
              [
                'ArctisOS v3.10.0 Norda Tetrao — Pre-Flight-Guard Audit',
                `Host: ${hostname} | Scope: ${scope} | OK: ${report?.summary.ok ?? 0}/${report?.summary.total ?? 0} | Warn: ${report?.summary.warn ?? 0} | Crit: ${report?.summary.crit ?? 0}`,
              ].join('\n')
            }
            onNotify={onNotify}
          />
        </div>
      )}
      <div className="px-4 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              statusTone === 'crit'
                ? 'bg-red-500/12 text-red-600 dark:text-red-400'
                : statusTone === 'warn'
                ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {statusTone === 'crit' ? (
              <ShieldAlert className="w-4 h-4" />
            ) : statusTone === 'warn' ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                Pre-Flight-Check &amp; 1-Klick Selbstheilung
              </h3>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  isLive
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300 dark:border-white/[0.14] bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300'
                }`}
              >
                {isLive ? 'Live-Host' : 'Vorschau-Diagnose'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {report
                ? `${report.summary.ok}/${report.summary.total} OK${
                    report.summary.warn > 0 ? ` · ${report.summary.warn} Warnung(en)` : ''
                  }${report.summary.crit > 0 ? ` · ${report.summary.crit} Kritisch` : ''}`
                : isLive && !adminToken
                ? 'Prüft Pacman-Locks, /boot, GRUB Slot 42, DNS, ZFS/Btrfs und Docker/K3s/KVM-Dienste.'
                : 'System-Vorabprüfung wird geladen…'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {report && report.summary.safeFixable > 0 && (
            <button
              type="button"
              disabled={healingId !== null}
              onClick={() => void handleHeal('all_safe')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white disabled:opacity-50 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {healingId === 'all_safe'
                ? 'Heilung läuft…'
                : `Alle sicheren Fixes (${report.summary.safeFixable})`}
            </button>
          )}
          <button
            type="button"
            disabled={loading || (isLive && !adminToken)}
            onClick={() => void runChecks(scope)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Neu prüfen
          </button>
          {compact && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              {expanded ? (
                <>
                  Kompakt <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Alle ({report?.summary.total ?? 0}) <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Scope Filter Bar */}
      <div className="px-4 py-2 bg-slate-50/80 dark:bg-white/[0.02] border-b border-slate-100 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {SCOPE_LABELS.map((tab) => {
            const active = scope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[#0077e6] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              const next = !alertsOpen;
              setAlertsOpen(next);
              if (next) void loadAlertConfig();
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#0077e6] dark:hover:text-[#4CC2FF] whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Alarmierung</span>
          </button>
          {isLive && adminToken && (
            <button
              type="button"
              onClick={() => {
                const next = !historyOpen;
                setHistoryOpen(next);
                if (next) void loadHistory();
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#0077e6] dark:hover:text-[#4CC2FF] whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              <span>Verlauf{historyEntries.length > 0 ? ` (${historyEntries.length})` : ''}</span>
            </button>
          )}
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('updates')}
              className="text-[11px] font-medium text-[#0077e6] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
            >
              Zu Pacman Updates &amp; Failback →
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4">
        {isLive && !adminToken ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] text-xs">
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <Lock className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
              <span>
                Admin-Anmeldung erforderlich, um Live-Pre-Flight-Checks und Selbstheilung auf{' '}
                <span className="font-mono font-semibold">{hostname}</span> auszuführen.
              </span>
            </div>
            {onRequireAuth && (
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0077e6] hover:bg-[#0062bd] text-white transition-colors"
              >
                Jetzt anmelden
              </button>
            )}
          </div>
        ) : errorMsg ? (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
            {visibleChecks.map((check) => (
              <div
                key={check.id}
                className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {check.status === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : check.status === 'warn' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                      <span>{check.title}</span>
                      <span
                        className={`text-[10px] font-mono uppercase ${
                          check.status === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : check.status === 'warn'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {check.status === 'ok' ? 'OK' : check.status === 'warn' ? 'Warnung' : 'Kritisch'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {check.detail}
                    </p>
                  </div>
                </div>

                {check.autoFixId && check.status !== 'ok' && (
                  <button
                    type="button"
                    disabled={healingId !== null}
                    onClick={() => void handleHeal(check.autoFixId!)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <Wrench className="w-3 h-3" />
                    {healingId === check.autoFixId
                      ? 'Repariere…'
                      : check.autoFixLabel || 'Jetzt beheben'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {alertsOpen && (
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                Tägliche Pre-Flight-Alarmierung (Webhook / E-Mail / Audit-Log)
              </span>
              {alertCfg.lastAlertStatus && (
                <span className="font-mono text-[11px] text-slate-500">
                  Letzter Versand: {alertCfg.lastAlertStatus}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="url"
                value={alertCfg.webhookUrl}
                onChange={(e) => setAlertCfg((p) => ({ ...p, webhookUrl: e.target.value }))}
                placeholder="Webhook-URL (z. B. Gotify / Discord / Ntfy)"
                className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
              <input
                type="email"
                value={alertCfg.emailRecipient}
                onChange={(e) => setAlertCfg((p) => ({ ...p, emailRecipient: e.target.value }))}
                placeholder="E-Mail-Empfänger (optional)"
                className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertCfg.enabled}
                    onChange={(e) => setAlertCfg((p) => ({ ...p, enabled: e.target.checked }))}
                    className="accent-[#0077e6]"
                  />
                  Aktiv
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertCfg.notifyOnWarn}
                    onChange={(e) => setAlertCfg((p) => ({ ...p, notifyOnWarn: e.target.checked }))}
                    className="accent-[#0077e6]"
                  />
                  Bei Warnungen
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertCfg.notifyOnCrit}
                    onChange={(e) => setAlertCfg((p) => ({ ...p, notifyOnCrit: e.target.checked }))}
                    className="accent-[#0077e6]"
                  />
                  Bei kritischen Fehlern
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={alertBusy}
                  onClick={() => void handleTestAlert()}
                  className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0077e6] disabled:opacity-50"
                >
                  Testalarm senden
                </button>
                <button
                  type="button"
                  disabled={alertBusy}
                  onClick={() => void handleSaveAlertConfig()}
                  className="px-3 py-1 text-[11px] font-semibold rounded-md bg-[#0077e6] hover:bg-[#0062bd] text-white disabled:opacity-50"
                >
                  Speichern
                </button>
              </div>
            </div>
          </div>
        )}

        {historyOpen && isLive && adminToken && (
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-2">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Letzte Selbstheilungen &amp; Pre-Flight-Läufe</span>
              <span className="font-mono text-slate-400 tabular-nums">{historyEntries.length} Einträge</span>
            </div>
            {historyEntries.length === 0 ? (
              <div className="text-[11px] text-slate-500">
                Noch keine Selbstheilungen protokolliert.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {historyEntries.slice(0, 6).map((item) => (
                  <div key={item.id} className="py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-700 dark:text-slate-300 truncate max-w-xl">
                      {item.message}
                    </span>
                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                      {new Date(item.timestamp).toLocaleString('de-DE')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
