import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { NasState, NavSectionId } from '../../types/nas';
import {
  DailyFocusTaskCard,
  buildDailyFocusEvidenceReport,
  evaluateDailyFocusTasks,
  loadLocalDailyFocusIds,
  saveLocalDailyFocusIds,
} from '../../utils/dailyFocusEngine';
import {
  fetchLiveDailyFocusStatus,
  runLiveDailyFocusAction,
} from '../../utils/liveHostClient';
import { appendEvidenceRecord } from '../../utils/evidenceVaultStore';

export interface DailyFocusDeckPanelProps {
  nasState: NasState;
  connectionMode: string;
  adminToken: string | null;
  showAllExpertWidgets: boolean;
  onToggleShowAllExpertWidgets: () => void;
  onNavigate: (section: NavSectionId) => void;
  onNotify?: (msg: string) => void;
}

export const DailyFocusDeckPanel: React.FC<DailyFocusDeckPanelProps> = ({
  nasState,
  connectionMode,
  adminToken,
  showAllExpertWidgets,
  onToggleShowAllExpertWidgets,
  onNavigate,
  onNotify,
}) => {
  const [completedIds, setCompletedIds] = useState<string[]>(() => loadLocalDailyFocusIds());
  const [filterMode, setFilterMode] = useState<'all' | 'open' | 'attention'>('all');
  const [busyTask, setBusyTask] = useState<string | null>(null);

  useEffect(() => {
    if (connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveDailyFocusStatus(adminToken)
      .then((res) => {
        if (active && res?.ok && Array.isArray(res.completedTaskIds)) {
          setCompletedIds(res.completedTaskIds);
          saveLocalDailyFocusIds(res.completedTaskIds);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [connectionMode, adminToken]);

  const tasks = useMemo(
    () => evaluateDailyFocusTasks(nasState, completedIds),
    [nasState, completedIds]
  );

  const visibleTasks = useMemo(() => {
    if (filterMode === 'open') return tasks.filter((t) => !t.completed);
    if (filterMode === 'attention') return tasks.filter((t) => t.severity !== 'ready');
    return tasks;
  }, [tasks, filterMode]);

  const completedCount = tasks.filter((t) => t.completed).length;

  const handleToggleTask = async (task: DailyFocusTaskCard) => {
    const nextCompleted = !task.completed;
    const optimistic = nextCompleted
      ? Array.from(new Set([...completedIds, task.id]))
      : completedIds.filter((id) => id !== task.id);
    setCompletedIds(optimistic);
    saveLocalDailyFocusIds(optimistic);

    if (connectionMode === 'live-host' && adminToken) {
      setBusyTask(task.id);
      try {
        const res = await runLiveDailyFocusAction(adminToken, {
          action: 'toggle_task',
          taskId: task.id,
          completed: nextCompleted,
        });
        if (Array.isArray(res?.completedTaskIds)) {
          const synced = res.completedTaskIds.map(String);
          setCompletedIds(synced);
          saveLocalDailyFocusIds(synced);
        }
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Alltags-Status konnte nicht am Host gesichert werden.'
        );
      } finally {
        setBusyTask(null);
      }
    }
  };

  const handleResetTasks = async () => {
    setCompletedIds([]);
    saveLocalDailyFocusIds([]);
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveDailyFocusAction(adminToken, { action: 'reset_daily_tasks' });
      } catch {
        // local reset already succeeded
      }
    }
    onNotify?.('Alltags-Checkliste zurückgesetzt.');
  };

  const handleArchiveReport = () => {
    const report = buildDailyFocusEvidenceReport(nasState.hostname, tasks);
    appendEvidenceRecord({
      kind: 'daily-focus',
      title: `Alltags-Fokus Bereitschaft (${completedCount}/${tasks.length})`,
      hostname: nasState.hostname,
      filename: `arctisos-daily-focus-${nasState.hostname}.txt`,
      summary: `${completedCount} von ${tasks.length} Aufgaben geprüft · SHA-256 Nachweis`,
      contentText: report.text,
    });
    onNotify?.(`Alltags-Bereitschaftsbericht mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`);
  };

  const handleLaunchTask = (task: DailyFocusTaskCard) => {
    if (task.launchEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(task.launchEvent));
      return;
    }
    if (task.targetSection) {
      onNavigate(task.targetSection);
    }
  };

  const severityTone = (sev: DailyFocusTaskCard['severity']) =>
    sev === 'action'
      ? 'text-red-600 dark:text-red-400'
      : sev === 'review'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-emerald-600 dark:text-emerald-400';

  return (
    <section
      aria-label="Alltags-Fokus Deck"
      className="rounded-2xl bg-white/86 dark:bg-[#08080A]/82 border border-slate-900/12 dark:border-white/[0.12] p-5 space-y-4 arctis-surface-card"
    >
      {/* Clean Single-Elevation Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-900/10 dark:border-white/[0.09]">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">
            Alltags-Fokus — Geführte Aufgabenkarten
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
            {completedCount}/{tasks.length} erledigt · {nasState.hostname} · Aufgeräumte Tagesansicht
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/[0.12]">
            {(
              [
                { id: 'all', label: 'Alle (6)' },
                { id: 'open', label: 'Offen' },
                { id: 'attention', label: 'Prüfung' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterMode(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  filterMode === opt.id
                    ? 'bg-white dark:bg-white/[0.14] text-[#0067C0] dark:text-[#4CC2FF] font-semibold shadow-2xs border border-slate-900/10 dark:border-[#4CC2FF]/35'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleArchiveReport}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-900/12 dark:border-white/[0.15] bg-white/70 dark:bg-white/[0.05] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Nachweis sichern
          </button>

          <button
            type="button"
            onClick={handleResetTasks}
            disabled={completedCount === 0}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-900/12 dark:border-white/[0.15] bg-white/70 dark:bg-white/[0.05] text-xs font-medium text-slate-600 dark:text-zinc-300 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Zurücksetzen
          </button>

          <button
            type="button"
            onClick={onToggleShowAllExpertWidgets}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] dark:hover:bg-[#1688f5] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showAllExpertWidgets ? 'Kompakt-Fokus' : 'Experten-Widgets zeigen'}
          </button>
        </div>
      </div>

      {/* v3.19.0 Arktika Limozo: Embedded Intelligence, Autopilot, Energy/PV & WireGuard-Mesh Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          {
            id: 'v319-snapshot-diff',
            title: 'Snapshot-Diff & Dateisuche',
            metric: '3 gelöscht · 34,2 % Reflink',
            cta: 'Dateien prüfen',
            eventName: 'arctis:open-snapshot-diff',
          },
          {
            id: 'v319-autopilot',
            title: 'Wartungs-Autopilot',
            metric: 'Ruhezeit 22:00–06:30',
            cta: 'Zeitplan & Heal',
            eventName: 'arctis:open-maintenance-autopilot',
          },
          {
            id: 'v319-energy-pv',
            title: 'Energie, Spindown & PV',
            metric: '20 min Spindown · 620 W PV',
            cta: 'Last steuern',
            eventName: 'arctis:open-energy-pv',
          },
          {
            id: 'v319-fleet-mesh',
            title: 'WireGuard-Mesh Flotte',
            metric: '3 Knoten · Rollout bereit',
            cta: 'Flotte öffnen',
            eventName: 'arctis:open-fleet-mesh',
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(item.eventName))}
            className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0B0B0E] hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.title}</div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.metric}
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {item.cta}
              <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        ))}
      </div>

      {/* v3.20.0 Norda Podicepo: Embedded Hardware-Diagnostics, Fulltext-Search, Quotas & Activity-Timeline Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          {
            id: 'v320-hw-nvme-zfs',
            title: 'NVMe, PCIe & ZFS-ARC',
            metric: 'SMART-Wear · ARC-Hitrate',
            cta: 'Diagnose',
            eventName: 'arctis:open-hw-nvme-zfs',
          },
          {
            id: 'v320-local-search',
            title: 'Lokale Volltextsuche',
            metric: 'Fotos, PDFs & Freigaben',
            cta: 'Durchsuchen',
            eventName: 'arctis:open-local-search',
          },
          {
            id: 'v320-family-quotas',
            title: 'Familien- & Team-Kontingente',
            metric: 'ZFS/Btrfs-Limits & Rollen',
            cta: 'Kontingente',
            eventName: 'arctis:open-family-quotas',
          },
          {
            id: 'v320-activity-timeline',
            title: 'Live-Aktivitäts-Zeitstrahl',
            metric: 'Audit-Spur & Ereignisse',
            cta: 'Zeitstrahl',
            eventName: 'arctis:open-activity-timeline',
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(item.eventName))}
            className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0B0B0E] hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.title}</div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.metric}
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {item.cta}
              <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        ))}
      </div>

      {/* v3.21.0 Glacia Sterkorario: Embedded Capacity/RAID, GPU-Transcoding, Compose/Auto-TLS, Dual-NAS Failover & Webhook Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {[
          {
            id: 'v321-capacity-raid',
            title: 'Kapazitäts- & RAID-Planer',
            metric: 'Ausbau, 3J-TCO & Reichweite',
            cta: 'Planen',
            eventName: 'arctis:open-capacity-raid-planner',
          },
          {
            id: 'v321-gpu-passthrough',
            title: 'GPU & Passthrough',
            metric: 'VA-API, NVENC & VFIO-KVM',
            cta: 'Zuweisen',
            eventName: 'arctis:open-gpu-passthrough',
          },
          {
            id: 'v321-compose-proxy',
            title: 'Compose & Auto-TLS',
            metric: 'Caddy/Nginx Reverse-Proxy',
            cta: 'Routen',
            eventName: 'arctis:open-compose-proxy-tls',
          },
          {
            id: 'v321-dual-nas-failover',
            title: 'Dual-NAS Failover',
            metric: 'VIP, Quorum & DR-Übung',
            cta: 'Failover',
            eventName: 'arctis:open-dual-nas-failover',
          },
          {
            id: 'v321-webhook-router',
            title: 'Webhook- & Alarm-Router',
            metric: 'ntfy, Matrix, Telegram',
            cta: 'Kanäle',
            eventName: 'arctis:open-webhook-router',
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(item.eventName))}
            className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0B0B0E] hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors flex items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.title}</div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.metric}
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {item.cta}
              <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        ))}
      </div>

      {/* v3.22.0 Polusa Enanto: Embedded Security Hardening, 3-2-1 Air-Gap Vault, Disk/Migration, Perf Bottleneck & Media/OCR Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {[
          {
            id: 'v322-security-hardening',
            title: 'Sicherheits-Härtung',
            metric: 'SSH, nftables & Intrusion-Ban',
            cta: 'Prüfen',
            eventName: 'arctis:open-security-hardening',
          },
          {
            id: 'v322-airgap-vault',
            title: '3-2-1 Air-Gap-Tresor',
            metric: 'LUKS2-USB & Offsite-Rotation',
            cta: 'Tresor',
            eventName: 'arctis:open-airgap-vault',
          },
          {
            id: 'v322-disk-migration',
            title: 'Disk-Tausch & Migration',
            metric: 'ZFS-Replace & NAS-Import',
            cta: 'Starten',
            eventName: 'arctis:open-disk-migration',
          },
          {
            id: 'v322-live-perf',
            title: 'Performance-Engpass',
            metric: 'MTU, SMB3 & RAM-Guard',
            cta: 'Messen',
            eventName: 'arctis:open-live-perf',
          },
          {
            id: 'v322-local-media-ocr',
            title: 'Foto- & OCR-Pipeline',
            metric: '100 % lokal · EXIF & PDF-OCR',
            cta: 'Regeln',
            eventName: 'arctis:open-local-media-ocr',
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(item.eventName))}
            className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0B0B0E] hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors flex items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.title}</div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.metric}
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {item.cta}
              <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        ))}
      </div>

      {/* v3.23.0 Arktika Pluvio: Embedded ZFS-TPM2 Key-Escrow, Client Backup Hub, LAN DNS/Adblock, Local Registry/Cache & KVM Cloud-Init Sandbox Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {[
          {
            id: 'v323-zfs-tpm-keyescrow',
            title: 'ZFS-TPM2 & Key-Escrow',
            metric: 'AES-256-GCM · PCR 7 · Escrow',
            cta: 'Tresor',
            eventName: 'arctis:open-zfs-tpm-keyescrow',
          },
          {
            id: 'v323-client-backup-hub',
            title: 'Client-Backup-Hub',
            metric: 'Time Machine · Borg · Restic',
            cta: 'Clients',
            eventName: 'arctis:open-client-backup-hub',
          },
          {
            id: 'v323-lan-dns-adblock',
            title: 'Heimnetz-DNS & Adblock',
            metric: 'Split-Horizon · DoT · DHCP',
            cta: 'DNS',
            eventName: 'arctis:open-lan-dns-adblock',
          },
          {
            id: 'v323-local-registry-mirror',
            title: 'OCI-Registry & Cache',
            metric: 'Docker · Pacman · Git-Spiegel',
            cta: 'Spiegel',
            eventName: 'arctis:open-local-registry-mirror',
          },
          {
            id: 'v323-kvm-cloudinit-sandbox',
            title: 'KVM-Cloud-Init-Labor',
            metric: 'ZFS-Klone · Sandboxes · YAML',
            cta: 'Labor',
            eventName: 'arctis:open-kvm-cloudinit-sandbox',
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(item.eventName))}
            className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0B0B0E] hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors flex items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.title}</div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.metric}
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {item.cta}
              <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        ))}
      </div>

      {/* v3.24.0 Glacia Kalcario: Embedded Bare-Metal-PXE/Burn-In, NVR/Frigate, Smart-Home MQTT/Matter, Edge AI Console & Tiling/Shortcut-HUD Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {[
          {
            id: 'v324-pxe-baremetal',
            title: 'Bare-Metal-PXE & Burn-In',
            metric: 'iPXE · Secure Boot · SMART',
            cta: 'PXE-Lab',
            eventName: 'arctis:open-pxe-baremetal',
          },
          {
            id: 'v324-nvr-frigate',
            title: 'NVR & Frigate-Studio',
            metric: 'RTSP · OpenVINO · ZFS',
            cta: 'Kameras',
            eventName: 'arctis:open-nvr-frigate',
          },
          {
            id: 'v324-smarthome-gateway',
            title: 'Smart-Home & Matter',
            metric: 'MQTT · Zigbee · OTBR',
            cta: 'Gateway',
            eventName: 'arctis:open-smarthome-gateway',
          },
          {
            id: 'v324-edge-ai-console',
            title: 'Lokale Edge-KI-Konsole',
            metric: 'Ollama · Whisper · OCR',
            cta: 'Edge-KI',
            eventName: 'arctis:open-edge-ai-console',
          },
          {
            id: 'v324-tiling-shortcut-hud',
            title: 'Tiling & Shortcut-HUD',
            metric: '4 Workspaces · 65/35 · ?',
            cta: 'HUD',
            eventName: 'arctis:open-shortcut-hud',
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(item.eventName))}
            className="arctis-surface-card text-left p-3.5 rounded-xl border hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors flex items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.title}</div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.metric}
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {item.cta}
              <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        ))}
      </div>

      {/* 6 Guided Actionable Task Cards */}
      {visibleTasks.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            Keine offenen Aufgaben in dieser Filteransicht.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Alle Systeme laufen im grünen Bereich — wähle „Alle (6)“, um jede Aufgabenkarte anzuzeigen.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleTasks.map((task) => (
            <article
              key={task.id}
              className={`flex flex-col justify-between gap-4 p-4 rounded-xl border transition-colors duration-150 ${
                task.completed
                  ? 'border-emerald-500/30 bg-emerald-500/[0.03] dark:bg-emerald-500/[0.04]'
                  : 'border-slate-200 dark:border-white/[0.09] bg-slate-50/40 dark:bg-[#0D0D10]'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-medium ${severityTone(task.severity)}`}>
                    {task.statusLabel}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                    {task.metricValue}
                  </span>
                </div>

                <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {task.title}
                </h3>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {task.summary}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-white/[0.07]">
                <button
                  type="button"
                  disabled={busyTask === task.id}
                  onClick={() => handleToggleTask(task)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    task.completed
                      ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10'
                      : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  {task.completed ? 'Erledigt' : 'Abhaken'}
                </button>

                <button
                  type="button"
                  onClick={() => handleLaunchTask(task)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                >
                  <span>{task.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
