import React, { useState } from 'react';
import {
  Cpu,
  HardDrive,
  Lock,
  MemoryStick,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Square,
  Wrench,
} from 'lucide-react';
import { LiveConnectionMode, LiveHostInventory } from '../../utils/liveHostClient';

interface LiveHostControlCardProps {
  connectionMode: LiveConnectionMode;
  inventory: LiveHostInventory;
  isAuthenticated: boolean;
  onRefresh: () => void;
  onOpenAuthModal: () => void;
  onServiceAction: (service: string, action: 'start' | 'stop' | 'restart') => Promise<void>;
  onRepairK3s: () => Promise<void>;
}

const KEY_SERVICES: Array<{ id: string; label: string }> = [
  { id: 'smb', label: 'Samba (SMB)' },
  { id: 'nmb', label: 'Samba (NMB)' },
  { id: 'nfs-server', label: 'NFS Server' },
  { id: 'docker', label: 'Docker Engine' },
  { id: 'k3s', label: 'K3s Kubernetes' },
  { id: 'nginx', label: 'Nginx Proxy' },
  { id: 'smartd', label: 'SMART Daemon' },
  { id: 'sshd', label: 'OpenSSH' },
];

export const LiveHostControlCard: React.FC<LiveHostControlCardProps> = ({
  connectionMode,
  inventory,
  isAuthenticated,
  onRefresh,
  onOpenAuthModal,
  onServiceAction,
  onRepairK3s,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const runBusy = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey(null);
    }
  };

  const k3sStatus = inventory.services.k3s || 'inactive';
  const k3sNeedsRepair = k3sStatus !== 'active';

  return (
    <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#0077e6]/12 dark:bg-[#4CC2FF]/15 text-[#0077e6] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
            <Server className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                Arch Linux Live-System: {inventory.hostname}
              </h2>
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                {connectionMode === 'live-host' ? `Echtzeit-API v${inventory.apiVersion}` : 'Basis-Live-Modus'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
              Kernel {inventory.archKernel} · {inventory.activeHypervisor} · Uptime {inventory.uptimeText}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connectionMode === 'legacy-host' ? (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
            >
              <Wrench className="w-3.5 h-3.5" />
              Live-Server v2.23 aktivieren
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                isAuthenticated
                  ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/20'
                  : 'bg-[#0077e6] hover:bg-[#0062bd] text-white'
              }`}
            >
              {isAuthenticated ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin entsperrt
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  Admin-Verwaltung entsperren
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Einlesen
          </button>
        </div>
      </div>

      {/* Real Hardware Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Prozessor (Live)</span>
            <Cpu className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
            {inventory.cpu.usagePct}% · {inventory.cpu.cores} Kerne
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
            {inventory.cpu.model}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Load: {inventory.cpu.loadAvg.join(' · ')}
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Arbeitsspeicher (Live)</span>
            <MemoryStick className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
            {inventory.memory.usedGb.toFixed(1)} / {inventory.memory.totalGb.toFixed(1)} GB
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.1] overflow-hidden">
            <div
              className="h-full bg-[#0077e6] dark:bg-[#4CC2FF]"
              style={{ width: `${Math.min(100, inventory.memory.usedPct)}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {inventory.memory.usedPct}% belegt · Cache {inventory.memory.cachedGb.toFixed(1)} GB
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Erkannte Laufwerke</span>
            <HardDrive className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
            {inventory.disks.length} Disks · {inventory.pools.length} Volumes
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
            {inventory.disks.length > 0
              ? inventory.disks.map((d) => `${d.devicePath.replace('/dev/', '')} (${d.capacityGb}G)`).join(', ')
              : 'Keine Blockgeräte gemeldet'}
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Netzwerk (Live IPv4)</span>
            <Server className="w-3.5 h-3.5 text-cyan-500" />
          </div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-slate-950 dark:text-white truncate">
            {inventory.networkInterfaces.find((n) => n.linkUp && n.ipv4 !== 'Kein IPv4')?.ipv4.split('/')[0] || 'Kein Link'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
            {inventory.networkInterfaces.map((n) => `${n.name} (${n.driver})`).join(', ') || 'Keine NICs'}
          </div>
        </div>
      </div>

      {/* Live Systemd Service Control + 1-Click K3s Auto-Repair */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Systemd NAS-Dienste (Echtzeit-Steuerung)
          </div>
          {connectionMode === 'live-host' && k3sNeedsRepair && (
            <button
              type="button"
              disabled={busyKey === 'repair_k3s'}
              onClick={() => runBusy('repair_k3s', onRepairK3s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              <Wrench className="w-3.5 h-3.5" />
              {busyKey === 'repair_k3s' ? 'Repariere K3s...' : 'K3s reparieren & neu starten'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {KEY_SERVICES.map((svc) => {
            const st = inventory.services[svc.id] || 'inactive';
            const active = st === 'active';
            const failed = st === 'failed';
            return (
              <div
                key={svc.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {svc.label}
                  </div>
                  <div
                    className={`text-[11px] font-mono font-semibold ${
                      active
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : failed
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </div>
                </div>
                {connectionMode === 'live-host' && (
                  <div className="flex items-center gap-1 shrink-0">
                    {!active ? (
                      <button
                        type="button"
                        disabled={busyKey === `${svc.id}-start`}
                        onClick={() => runBusy(`${svc.id}-start`, () => onServiceAction(svc.id, 'start'))}
                        title={`${svc.id} starten`}
                        className="p-1.5 rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 disabled:opacity-40"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyKey === `${svc.id}-restart`}
                          onClick={() => runBusy(`${svc.id}-restart`, () => onServiceAction(svc.id, 'restart'))}
                          title={`${svc.id} neu starten`}
                          className="p-1.5 rounded-md text-[#0077e6] dark:text-[#4CC2FF] hover:bg-[#0077e6]/15 disabled:opacity-40"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        {svc.id !== 'nginx' && svc.id !== 'sshd' && (
                          <button
                            type="button"
                            disabled={busyKey === `${svc.id}-stop`}
                            onClick={() => runBusy(`${svc.id}-stop`, () => onServiceAction(svc.id, 'stop'))}
                            title={`${svc.id} stoppen`}
                            className="p-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/15 disabled:opacity-40"
                          >
                            <Square className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
