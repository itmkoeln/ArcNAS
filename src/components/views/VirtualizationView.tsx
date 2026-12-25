import React, { useState } from 'react';
import { Server, CheckCircle2, RefreshCw, ShieldCheck, ArrowRightLeft, Film } from 'lucide-react';
import { HypervisorPlatform, NasState } from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { VmMigrationV2vPanel } from './VmMigrationV2vPanel';
import { GpuTranscodingCenterPanel } from './GpuTranscodingCenterPanel';
import { LiveHostPlatformPanel } from './LiveHostPlatformPanel';

interface VirtualizationViewProps {
  state: NasState;
  onSelectHypervisor: (platform: HypervisorPlatform) => void;
  onToggleHypervisorDaemon: (platform: HypervisorPlatform, serviceName: string) => void;
  onToggleHypervisorOption: (
    platform: HypervisorPlatform,
    key: 'quiesceFsFreeze' | 'timeSync' | 'memoryBallooning'
  ) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
}

const PLATFORMS: Array<{
  id: HypervisorPlatform;
  subtitle: string;
  stack: string;
}> = [
  {
    id: 'ESXi 7/8+',
    subtitle: 'VMware vSphere / ESXi ab Version 7.0',
    stack: 'open-vm-tools · vmxnet3 · vmw_pvscsi',
  },
  {
    id: 'Hyper-V',
    subtitle: 'Microsoft Hyper-V Gen 2 (WS 2022/2025)',
    stack: 'hyperv · hv_vss_daemon · hv_netvsc',
  },
  {
    id: 'KVM / Proxmox',
    subtitle: 'Proxmox VE 8.x & QEMU/KVM Cluster',
    stack: 'qemu-guest-agent · virtio_scsi · virtio_net',
  },
];

export const VirtualizationView: React.FC<VirtualizationViewProps> = ({
  state,
  onSelectHypervisor,
  onToggleHypervisorDaemon,
  onToggleHypervisorOption,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
}) => {
  const active = state.hypervisorProfiles[state.activeHypervisor];
  const [viewTab, setViewTab] = useState<'guest-agents' | 'v2v-migration' | 'gpu-center'>('guest-agents');
  const [testingHeartbeat, setTestingHeartbeat] = useState(false);
  const [liveHeartbeatText, setLiveHeartbeatText] = useState<string | null>(null);

  const handleTestHeartbeat = async () => {
    if (connectionMode !== 'live-host') {
      onNotify(
        `Quiesce- & Heartbeat-Test für ${active.platform} erfolgreich (Vorschau · fsfreeze Hook OK).`
      );
      return;
    }
    setTestingHeartbeat(true);
    try {
      const res = await executeLiveAction(adminToken, 'hypervisor_heartbeat_test', {
        platform: active.platform,
      });
      if (res.output) {
        try {
          const parsed = JSON.parse(res.output) as {
            virt?: string;
            service?: string;
            serviceState?: string;
            fsfreezeAvailable?: boolean;
          };
          setLiveHeartbeatText(
            `Live-Prüfung: virt=${parsed.virt || 'none'} · ${parsed.service || 'agent'}=${parsed.serviceState || 'unknown'} · fsfreeze=${parsed.fsfreezeAvailable ? 'bereit' : 'fehlt'}`
          );
        } catch {
          setLiveHeartbeatText(res.message);
        }
      } else {
        setLiveHeartbeatText(res.message);
      }
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Heartbeat-Prüfung fehlgeschlagen.');
      }
    } finally {
      setTestingHeartbeat(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Virtualisierungs-Client-Software, Gast-Agenten &amp; V2V-Migration
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Native Arch Linux Gast-Treiber für ESXi/Hyper-V/Proxmox sowie direkter Disk-Konverter (VHDX/VMDK/QCOW2/RAW) &amp; KVM-Import.
          </p>
        </div>
        <div className="inline-flex bg-slate-100 dark:bg-white/[0.06] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setViewTab('guest-agents')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewTab === 'guest-agents'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            Gast-Agenten &amp; Passthrough
          </button>
          <button
            type="button"
            onClick={() => setViewTab('v2v-migration')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewTab === 'v2v-migration'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            VM-Migration &amp; V2V-Konverter
          </button>
          <button
            type="button"
            onClick={() => setViewTab('gpu-center')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewTab === 'gpu-center'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Film className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            GPU &amp; Transcoding
          </button>
        </div>
      </div>

      {viewTab === 'gpu-center' ? (
        <GpuTranscodingCenterPanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={onRequireAuth}
        />
      ) : viewTab === 'v2v-migration' ? (
        <VmMigrationV2vPanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      ) : connectionMode === 'live-host' ? (
        <LiveHostPlatformPanel
          mode="guest-agents"
          connectionMode={connectionMode}
          authToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      ) : (
        <>
      {/* Platform Selector Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {PLATFORMS.map((p) => {
          const isCurrent = state.activeHypervisor === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectHypervisor(p.id)}
              className={`text-left p-5 rounded-xl border transition-colors ${
                isCurrent
                  ? 'bg-white dark:bg-[#0A0A0A] border-[#0067C0] dark:border-[#4CC2FF] ring-1 ring-[#1793D1]/30'
                  : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {p.id}
                </span>
                {isCurrent && (
                  <span className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">Aktives Profil</span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{p.subtitle}</p>
              <p className="mt-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {p.stack}
              </p>
            </button>
          );
        })}
      </div>

      {/* Active Hypervisor Detailed Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
            <div>
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  {active.hostVersion}
                </h3>
              </div>
              <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                {liveHeartbeatText ?? active.lastHeartbeat}
              </p>
            </div>
            <button
              type="button"
              disabled={testingHeartbeat}
              onClick={() => void handleTestHeartbeat()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingHeartbeat ? 'animate-spin' : ''}`} />
              {testingHeartbeat ? 'Prüfe Gast-Agent...' : 'Agent-Heartbeat & Freeze testen'}
            </button>
          </div>

          {/* Systemd Daemons */}
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
              Systemd Gast-Daemons
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
              {active.daemons.map((daemon) => (
                <div
                  key={daemon.serviceName}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {daemon.serviceName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {daemon.description}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleHypervisorDaemon(active.platform, daemon.serviceName)}
                    className={`px-3 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 ${
                      daemon.enabled
                        ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                    }`}
                  >
                    {daemon.enabled ? 'Aktiv (enabled)' : 'Deaktiviert'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Feature Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <button
              type="button"
              onClick={() => onToggleHypervisorOption(active.platform, 'quiesceFsFreeze')}
              className={`p-3.5 rounded-lg border text-left transition-colors ${
                active.quiesceFsFreeze
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                  : 'border-slate-200 dark:border-white/[0.09]'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Snapshot Quiescing (fsfreeze)
              </div>
              <div className="mt-1 text-slate-500">
                {active.quiesceFsFreeze ? 'Aktiv bei VM-Snapshots' : 'Deaktiviert'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onToggleHypervisorOption(active.platform, 'timeSync')}
              className={`p-3.5 rounded-lg border text-left transition-colors ${
                active.timeSync
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                  : 'border-slate-200 dark:border-white/[0.09]'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Host-Zeitsynchronisation
              </div>
              <div className="mt-1 text-slate-500">
                {active.timeSync ? 'Aktiv (Chrony + Host)' : 'Nur NTP/Chrony'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onToggleHypervisorOption(active.platform, 'memoryBallooning')}
              className={`p-3.5 rounded-lg border text-left transition-colors ${
                active.memoryBallooning
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                  : 'border-slate-200 dark:border-white/[0.09]'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Memory Ballooning
              </div>
              <div className="mt-1 text-slate-500">
                {active.memoryBallooning ? 'Aktiv (ZFS ARC limitiert)' : 'Deaktiviert (Fix-RAM)'}
              </div>
            </button>
          </div>
        </section>

        {/* Arch Packages & Kernel Modules */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Arch Linux Pakete &amp; Initramfs
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Automatisch im <span className="font-mono">archvault-bootstrap.sh</span> und{' '}
              <span className="font-mono">mkinitcpio.conf</span> verankert.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-medium text-slate-600 dark:text-slate-400">Pacman Pakete</div>
            <div className="p-3 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg font-mono text-slate-800 dark:text-slate-200">
              pacman -S --needed {active.archPackages.join(' ')}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-medium text-slate-600 dark:text-slate-400">
              Paravirt Kernel-Module
            </div>
            <ul className="space-y-1.5 font-mono text-slate-700 dark:text-slate-300">
              {active.kernelModules.map((mod) => (
                <li key={mod} className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{mod}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.09] text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              PCIe HBA / NVMe Passthrough bereit
            </div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              IOMMU / DirectPath I/O / DDA kompatibel für direkten ZFS &amp; SmartCtl Zugriff ohne Virtualisierungsschicht.
            </p>
          </div>
        </section>
      </div>
        </>
      )}
    </div>
  );
};
