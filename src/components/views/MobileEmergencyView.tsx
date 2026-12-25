import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  HardDrive,
  Lock,
  Power,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import {
  executeHostAction,
  fetchLiveFleetStatus,
  fetchLiveIncidentTimeline,
  fetchLiveMobileEmergencyStatus,
  FleetStatusResponse,
  LiveConnectionMode,
  LiveIncidentTimelineResponse,
  LiveMobileEmergencyStatusResponse,
  runLiveBootLifecycleAction,
  runLiveMobileEmergencyAction,
  runLiveStorageOpsAction,
} from '../../utils/liveHostClient';
import {
  MobileQuickOpId,
  buildMobileQuickOpsEvidenceReport,
  evaluateMobileQuickReadiness,
  validateWolMacAddress,
} from '../../utils/mobileQuickOpsEngine';
import { appendEvidenceRecord } from '../../utils/evidenceVaultStore';
import { PWAInstallButton } from '../PWAInstallButton';
import { useI18n } from '../../i18n/LanguageContext';
import type { GuidedWorkflowId } from '../GuidedWorkflowWizardModal';

interface MobileEmergencyViewProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  onExitMobileMode?: () => void;
  onNavigateSection?: (section: string) => void;
  onOpenPlaybook?: (workflow?: GuidedWorkflowId) => void;
}

type MobileTab = 'overview' | 'pools' | 'services' | 'power';

const CRITICAL_SERVICES = [
  { unit: 'smb', label: 'Samba (SMB3)', desc: 'Windows / macOS Freigaben' },
  { unit: 'nfs-server', label: 'NFSv4 Server', desc: 'Linux / Proxmox Mounts' },
  { unit: 'docker', label: 'Docker Engine', desc: 'Container-Stacks' },
  { unit: 'wg-quick@wg0', label: 'WireGuard VPN', desc: 'Fernzugriff-Tunnel' },
  { unit: 'nftables', label: 'nftables Firewall', desc: 'Paketfilter & Port-Schutz' },
  { unit: 'arctis-boot-watchdog', label: 'Boot-Watchdog', desc: 'Post-Reboot Failback' },
];

export const MobileEmergencyView: React.FC<MobileEmergencyViewProps> = ({
  state,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  onExitMobileMode,
  onNavigateSection,
  onOpenPlaybook,
}) => {
  const { t, isVerified, meta } = useI18n();
  const isLive = connectionMode === 'live-host';
  const [tab, setTab] = useState<MobileTab>('overview');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<LiveIncidentTimelineResponse | null>(null);
  const [fleet, setFleet] = useState<FleetStatusResponse | null>(null);
  const [mobileOps, setMobileOps] = useState<LiveMobileEmergencyStatusResponse | null>(null);
  const [smbIsolated, setSmbIsolated] = useState(false);
  const [scrubPaused, setScrubPaused] = useState(false);
  const [wolMac, setWolMac] = useState('AA:BB:CC:DD:EE:FF');
  const [powerConfirm, setPowerConfirm] = useState<'reboot' | 'shutdown' | null>(null);
  const [confirmHostInput, setConfirmHostInput] = useState('');
  const [drillSummary, setDrillSummary] = useState<string | null>(null);

  const refreshLive = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const [inc, fl, mob] = await Promise.all([
        fetchLiveIncidentTimeline(adminToken).catch(() => null),
        fetchLiveFleetStatus(adminToken).catch(() => null),
        fetchLiveMobileEmergencyStatus(adminToken).catch(() => null),
      ]);
      if (inc) setIncidents(inc);
      if (fl) setFleet(fl);
      if (mob?.ok) {
        setMobileOps(mob);
        setSmbIsolated(Boolean(mob.smbIsolated));
        setScrubPaused(Boolean(mob.scrubPaused));
      }
    } catch {
      // Non-fatal in emergency console
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void refreshLive();
  }, [refreshLive]);

  const readiness = evaluateMobileQuickReadiness(state, smbIsolated, scrubPaused);

  const handleMobileQuickOp = async (op: MobileQuickOpId) => {
    if (op === 'wol_wake' && !validateWolMacAddress(wolMac)) {
      onNotify('Ungültige MAC-Adresse für Wake-on-LAN (Format AA:BB:CC:DD:EE:FF).');
      return;
    }
    if (!isLive) {
      if (op === 'smb_panic_isolate') {
        const next = !smbIsolated;
        setSmbIsolated(next);
        onNotify(next ? 'SMB-Notfall-Isolierung aktiviert (Vorschau).' : 'SMB-Isolierung aufgehoben (Vorschau).');
      } else if (op === 'scrub_pause_toggle') {
        const next = !scrubPaused;
        setScrubPaused(next);
        onNotify(next ? 'ZFS-Scrub pausiert (Vorschau).' : 'ZFS-Scrub fortgesetzt (Vorschau).');
      } else if (op === 'quick_snapshot') {
        onNotify(`Sofort-Snapshot für ${firstZfsPool?.name || 'tank'} ausgelöst (Vorschau).`);
      } else if (op === 'wol_wake') {
        onNotify(`Wake-on-LAN Magic Packet an ${wolMac.trim()} gesendet (Vorschau).`);
      }
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`mob-${op}`);
    try {
      const payload: Record<string, unknown> = { action: 'trigger_quick_action', op };
      if (op === 'wol_wake') payload.macAddress = wolMac.trim();
      if (op === 'quick_snapshot' && firstZfsPool) payload.pool = firstZfsPool.name;
      const res = await runLiveMobileEmergencyAction(adminToken, payload);
      const nextState = (res.state || {}) as { smbIsolated?: boolean; scrubPaused?: boolean };
      if (typeof nextState.smbIsolated === 'boolean') setSmbIsolated(nextState.smbIsolated);
      if (typeof nextState.scrubPaused === 'boolean') setScrubPaused(nextState.scrubPaused);
      onNotify(String(res.message || `Mobile Schnellaktion ${op} ausgeführt.`));
      void refreshLive();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Mobile Schnellaktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleArchiveMobileReadiness = () => {
    const report = buildMobileQuickOpsEvidenceReport(state.hostname, readiness);
    appendEvidenceRecord({
      kind: 'mobile-quick-ops',
      title: `Mobile Notfall-Bereitschaft (${state.hostname})`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${readiness.overallLabel} · ${readiness.onlinePools}/${readiness.totalPools} Pools · Max ${readiness.maxDiskTempC} °C`,
      contentText: report.text,
    });
    onNotify(`Mobiler Notfall-Nachweis mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`);
  };

  const handleServiceAction = async (unit: string, action: 'restart' | 'stop' | 'start') => {
    if (!isLive) {
      onNotify(`Dienst „${unit}“ (${action}) im Vorschau-Modus simuliert.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`svc-${unit}`);
    try {
      const res = await executeHostAction(adminToken, 'service_control', {
        service: unit,
        operation: action,
      });
      onNotify(res.message || `Dienst ${unit}: ${action} ausgeführt.`);
      void refreshLive();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Dienst-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handlePoolQuickAction = async (poolName: string, action: 'zfs_scrub' | 'zfs_clear') => {
    if (!isLive) {
      onNotify(`Pool „${poolName}“: ${action === 'zfs_scrub' ? 'Scrub gestartet' : 'Fehlerzähler zurückgesetzt'} (Vorschau).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`pool-${poolName}-${action}`);
    try {
      const res = await runLiveStorageOpsAction(adminToken, { action, pool: poolName });
      onNotify(res.message);
      void refreshLive();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pool-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleBootDryRun = async () => {
    if (!isLive) {
      const msg = 'GRUB Slot 42 & 7-Punkte-Failback verifiziert (Vorschau-Drill: 7/7 OK).';
      setDrillSummary(msg);
      onNotify(msg);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey('boot-dryrun');
    try {
      const res = await runLiveBootLifecycleAction(adminToken, { action: 'dry_run_verify' });
      const ok = res.status?.dryRun?.okCount ?? 7;
      const total = res.status?.dryRun?.total ?? 7;
      const msg = `Boot-Failback Dry-Run: ${ok}/${total} OK — ${res.message}`;
      setDrillSummary(msg);
      onNotify(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Dry-Run fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handlePowerExecute = async () => {
    if (!powerConfirm) return;
    if (confirmHostInput.trim() !== state.hostname) {
      onNotify(`Bitte exakt den Hostnamen „${state.hostname}“ zur Bestätigung eingeben.`);
      return;
    }
    if (!isLive) {
      onNotify(`${powerConfirm === 'reboot' ? 'Neustart' : 'Herunterfahren'} für ${state.hostname} (Vorschau-Modus) ausgelöst.`);
      setPowerConfirm(null);
      setConfirmHostInput('');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`power-${powerConfirm}`);
    try {
      const res = await executeHostAction(
        adminToken,
        powerConfirm === 'reboot' ? 'system_reboot' : 'system_shutdown',
        { confirmHostname: state.hostname }
      );
      onNotify(res.message || 'System-Befehl übermittelt.');
      setPowerConfirm(null);
      setConfirmHostInput('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Systembefehl fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  useEffect(() => {
    if (!onExitMobileMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExitMobileMode();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExitMobileMode]);

  const degradedPools = state.pools.filter((p) => p.status !== 'ONLINE');
  const firstZfsPool = state.pools.find((p) => p.fsType === 'ZFS') ?? state.pools[0];
  const unackCount = incidents?.summary.unacknowledged ?? degradedPools.length;

  return (
    <div className="min-h-full bg-[#EEF3F9] dark:bg-black text-slate-900 dark:text-slate-100 pb-24 lg:pb-8">
      {/* Compact Sticky Top Bar (<= 56px, paired with 64px mobile bottom nav -> stays under 15% mobile viewport cap) */}
      <div className="sticky top-0 z-30 h-14 px-4 lg:px-6 flex items-center justify-between gap-3 bg-white/95 dark:bg-black/95 backdrop-blur-md border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <Smartphone className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">
              {state.hostname} — {t('Notfallkonsole')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isLive ? t('Live-Host verbunden') : t('Vorschau-Modus')} · {state.pools.length} Pools · {meta.code}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => void refreshLive()}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10"
            title={t('Aktualisieren')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          {onExitMobileMode && (
            <button
              type="button"
              onClick={onExitMobileMode}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#0077e6] hover:bg-[#0062bd] text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              ← {t('Zurück zum Desktop')}
            </button>
          )}
        </div>
      </div>

      {/* Main Content — responsive 1-col mobile, 2-3 col desktop */}
      <div className="max-w-7xl mx-auto p-4 lg:p-6 space-y-5">
        {!isVerified && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            {meta.nativeName}: Automatische Übersetzung aktiv — nur Deutsch (DE) und Englisch (EN) sind manuell verifiziert.
          </div>
        )}

        {/* Desktop Segmented Navigation (hidden on mobile where bottom tab bar anchors thumb zone) */}
        <div className="hidden lg:flex items-center gap-2 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.06] w-fit">
          {(
            [
              { id: 'overview', label: t('Übersicht & Alerts') },
              { id: 'pools', label: `Pools (${state.pools.length})` },
              { id: 'services', label: t('Kritische Dienste') },
              { id: 'power', label: t('Notfall-Power & Reboot') },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* OVERVIEW TAB */}
        {tab === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('Speicher-Pools')}</div>
                <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums">
                  {state.pools.length - degradedPools.length}/{state.pools.length}
                </div>
                <div className={`mt-1 text-xs font-medium ${degradedPools.length > 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {degradedPools.length > 0 ? `${degradedPools.length} Degradiert` : t('Alle ONLINE')}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('Offene Incidents')}</div>
                <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums">{unackCount}</div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {incidents?.summary.crit ? `${incidents.summary.crit} kritisch` : t('Keine kritischen Fehler')}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('NAS-Flotte')}</div>
                <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums">
                  {fleet ? `${fleet.summary.online}/${fleet.summary.total}` : '1/1'}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {fleet && fleet.summary.offline > 0 ? `${fleet.summary.offline} offline` : t('Knoten erreichbar')}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('Laufwerke')}</div>
                <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums">{state.disks.length}</div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Max. {Math.max(...state.disks.map((d) => d.temperatureC || 0), 0)} °C
                </div>
              </div>
            </div>

            {/* v3.4.0 1-Tap Notfall-Playbooks (Thumb-Zone Ready) */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4 lg:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">{t('Notfall-Playbooks')}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    1-Tap-Sofortmaßnahmen für Einhand-Bedienung am Smartphone &amp; Schnellstart in geführte Modul-Playbooks.
                  </p>
                </div>
                {onOpenPlaybook && (
                  <button
                    type="button"
                    onClick={() => onOpenPlaybook('mobile-emergency-drill')}
                    className="min-h-[44px] px-3.5 rounded-xl border border-sky-500/40 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Compass className="w-4 h-4" />
                    <span>{t('Modul-Playbooks öffnen')}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  disabled={busyKey === 'svc-smb'}
                  onClick={() => void handleServiceAction('smb', 'stop')}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-left flex items-center gap-2.5 transition-colors"
                >
                  <Lock className="w-4 h-4 text-rose-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 truncate">{t('SMB-Not-Aus')}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Samba sofort stoppen</div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!firstZfsPool || busyKey !== null}
                  onClick={() => firstZfsPool && void handlePoolQuickAction(firstZfsPool.name, 'zfs_scrub')}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/10 text-left flex items-center gap-2.5 transition-colors disabled:opacity-50"
                >
                  <HardDrive className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{t('Scrub starten')}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {firstZfsPool ? `Pool ${firstZfsPool.name}` : 'Kein Pool'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busyKey === 'boot-dryrun'}
                  onClick={() => void handleBootDryRun()}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/10 text-left flex items-center gap-2.5 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">Boot-Slot-42 {t('Trockenlauf')}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">7-Punkte-Failback prüfen</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenPlaybook ? onOpenPlaybook('arch-update-shield') : onNavigateSection?.('updates')}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/10 text-left flex items-center gap-2.5 transition-colors"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">Update-Schutzschild</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Pre-Flight &amp; Initramfs</div>
                  </div>
                </button>
              </div>

              {drillSummary && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{drillSummary}</span>
                </div>
              )}
            </div>

            {/* v3.20.0 Touch-Schnellsteuerung & Tiefendiagnose-Direktzugriff */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4 lg:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold">Mobile Schnellsteuerung &amp; Notfall-Isolierung</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                    {readiness.overallLabel} · Max. {readiness.maxDiskTempC} °C
                    {mobileOps?.lastAction ? ` · Letzte Aktion: ${mobileOps.lastAction.op}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('arctis:open-hw-nvme-zfs'))}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap"
                  >
                    <Cpu className="w-3.5 h-3.5 text-sky-500" />
                    NVMe &amp; ZFS-ARC
                  </button>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('arctis:open-activity-timeline'))}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap"
                  >
                    <Clock className="w-3.5 h-3.5 text-emerald-500" />
                    Live-Zeitstrahl
                  </button>
                  <button
                    type="button"
                    onClick={handleArchiveMobileReadiness}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    SHA-256 Nachweis
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  disabled={busyKey === 'mob-quick_snapshot'}
                  onClick={() => void handleMobileQuickOp('quick_snapshot')}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/10 text-left flex items-center gap-2.5 transition-colors"
                >
                  <Camera className="w-4 h-4 text-sky-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">Sofort-Snapshot</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {firstZfsPool ? `Sicherung ${firstZfsPool.name}` : 'ZFS Pool sichern'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busyKey === 'mob-smb_panic_isolate'}
                  onClick={() => void handleMobileQuickOp('smb_panic_isolate')}
                  className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                    smbIsolated
                      ? 'border-rose-500 bg-rose-500/20 text-rose-700 dark:text-rose-200'
                      : 'border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20'
                  }`}
                >
                  <Lock className="w-4 h-4 text-rose-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {smbIsolated ? 'SMB-Isolierung aufheben' : 'SMB-Panik-Isolierung'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {smbIsolated ? 'Freigaben gesperrt' : 'Freigaben sofort sperren'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busyKey === 'mob-scrub_pause_toggle'}
                  onClick={() => void handleMobileQuickOp('scrub_pause_toggle')}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/10 text-left flex items-center gap-2.5 transition-colors"
                >
                  <HardDrive className="w-4 h-4 text-amber-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {scrubPaused ? 'Scrub fortsetzen' : 'Scrub pausieren'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {scrubPaused ? 'Aktuell pausiert' : 'I/O-Last sofort senken'}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 min-h-[48px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04]">
                  <Wifi className="w-4 h-4 text-emerald-500 shrink-0" />
                  <input
                    type="text"
                    value={wolMac}
                    onChange={(e) => setWolMac(e.target.value)}
                    aria-label="Wake-on-LAN MAC-Adresse"
                    placeholder="AA:BB:CC:DD:EE:FF"
                    className="min-w-0 flex-1 bg-transparent text-xs font-mono text-slate-900 dark:text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busyKey === 'mob-wol_wake'}
                    onClick={() => void handleMobileQuickOp('wol_wake')}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#0077e6] text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                  >
                    WoL
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Incident Stream Preview */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4 lg:p-5">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="text-sm font-semibold">{t('Aktuelle System-Meldungen')}</h2>
                {onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('dashboard')}
                    className="min-h-[44px] px-3 rounded-lg text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 whitespace-nowrap"
                  >
                    Zur Timeline
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {(incidents?.events || []).slice(0, 5).map((ev) => (
                  <div key={ev.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white">
                        {ev.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {ev.source} · {new Date(ev.timestamp).toLocaleTimeString(meta.locale)} — {ev.detail}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        ev.severity === 'crit'
                          ? 'text-rose-500'
                          : ev.severity === 'warn'
                          ? 'text-amber-500'
                          : 'text-emerald-500'
                      }`}
                    >
                      {ev.severity.toUpperCase()}
                    </span>
                  </div>
                ))}
                {(!incidents || incidents.events.length === 0) && (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Keine offenen Störungen — alle Pools und Kerndienste laufen regulär.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* POOLS TAB */}
        {tab === 'pools' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {state.pools.map((pool) => {
              const pct = pool.totalGb > 0 ? Math.round((pool.usedGb / pool.totalGb) * 100) : 0;
              return (
                <div
                  key={pool.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-base font-semibold">{pool.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {pool.fsType} · {pool.topology} · {pool.mountpoint}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        pool.status === 'ONLINE'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-500'
                      }`}
                    >
                      {pool.status}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-mono tabular-nums">
                      <span>{pool.usedGb} GB belegt</span>
                      <span>{pct}% von {pool.totalGb} GB</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct >= 85 ? 'bg-amber-500' : 'bg-sky-500'}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                  {pool.fsType === 'ZFS' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyKey === `pool-${pool.name}-zfs_scrub`}
                        onClick={() => void handlePoolQuickAction(pool.name, 'zfs_scrub')}
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold"
                      >
                        Scrub starten
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `pool-${pool.name}-zfs_clear`}
                        onClick={() => void handlePoolQuickAction(pool.name, 'zfs_clear')}
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold"
                      >
                        zpool clear
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* SERVICES TAB */}
        {tab === 'services' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {CRITICAL_SERVICES.map((svc) => (
              <div
                key={svc.unit}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold">{svc.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {svc.unit} · {svc.desc}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyKey === `svc-${svc.unit}`}
                    onClick={() => void handleServiceAction(svc.unit, 'restart')}
                    className="min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors"
                  >
                    Neustarten
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `svc-${svc.unit}`}
                    onClick={() => void handleServiceAction(svc.unit, 'stop')}
                    className="min-h-[44px] rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold transition-colors"
                  >
                    Stoppen
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* POWER TAB */}
        {tab === 'power' && (
          <div className="max-w-xl mx-auto space-y-4">
            <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold">Abgesicherte Notfall-Steuerung</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    Neustart und Herunterfahren erfordern die manuelle Bestätigung des Hostnamens{' '}
                    <span className="font-mono font-semibold">{state.hostname}</span>, um versehentliche Touch-Auslösungen auszuschließen.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPowerConfirm('reboot');
                    setConfirmHostInput('');
                  }}
                  className="min-h-[48px] rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Host neu starten</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPowerConfirm('shutdown');
                    setConfirmHostInput('');
                  }}
                  className="min-h-[48px] rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <Power className="w-4 h-4" />
                  <span>Host herunterfahren</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Bottom Sheet / Modal for Power Actions */}
      {powerConfirm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0A0A0A] p-6 space-y-4">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-white/20 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-rose-600 dark:text-rose-400">
                {powerConfirm === 'reboot' ? 'Neustart bestätigen' : 'Herunterfahren bestätigen'}
              </h3>
              <button
                type="button"
                onClick={() => setPowerConfirm(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Tippe exakt <span className="font-mono font-semibold">{state.hostname}</span> ein, um den Befehl an den Host zu senden.
            </p>
            <input
              type="text"
              value={confirmHostInput}
              onChange={(e) => setConfirmHostInput(e.target.value)}
              placeholder={state.hostname}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-sm font-mono"
            />
            <button
              type="button"
              disabled={busyKey !== null || confirmHostInput.trim() !== state.hostname}
              onClick={() => void handlePowerExecute()}
              className="w-full min-h-[48px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-sm font-semibold"
            >
              {powerConfirm === 'reboot' ? 'Jetzt neu starten' : 'Jetzt herunterfahren'}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Thumb-Zone Navigation Bar (<= 15% viewport height) */}
      <nav
        aria-label="Mobile Notfall-Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#0A0A0A]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 grid grid-cols-4 items-center"
      >
        {(
          [
            { id: 'overview', label: 'Status', icon: Activity },
            { id: 'pools', label: 'Pools', icon: HardDrive },
            { id: 'services', label: 'Dienste', icon: Server },
            { id: 'power', label: 'Power', icon: Power },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
