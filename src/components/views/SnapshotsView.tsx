import React, { useEffect, useState } from 'react';
import { Camera, Clock, RotateCcw, Trash2, Plus, Copy, Check, X, Shield, Lock, Unlock, Edit3 } from 'lucide-react';
import {
  BootEnvironment,
  FilesystemType,
  NasState,
  RansomwareGuardConfig,
  SnapshotSchedule,
  StorageSnapshot,
  WormSnapshotLock,
} from '../../types/nas';
import { generateSanoidConf } from '../../utils/archConfigGenerators';
import { WormRansomwarePanel } from './WormRansomwarePanel';
import { BootLifecyclePanel } from './BootLifecyclePanel';
import { SnapshotFileBrowserPanel } from './SnapshotFileBrowserPanel';
import { LiveConnectionMode } from '../../utils/liveHostClient';

interface SnapshotsViewProps {
  state: NasState;
  onCreateSnapshot: (snap: StorageSnapshot) => void;
  onDeleteSnapshot: (snapId: string) => void;
  onRollbackSnapshot: (snap: StorageSnapshot) => void;
  onToggleSchedule: (scheduleId: string) => void;
  onAddSchedule: (schedule: SnapshotSchedule) => void;
  onUpdateSchedule?: (schedule: SnapshotSchedule) => void;
  onDeleteSchedule?: (scheduleId: string) => void;
  onUpdateBootEnvironments: (envs: BootEnvironment[]) => void;
  onUpdateWormLocks: (locks: WormSnapshotLock[]) => void;
  onUpdateRansomwareGuard: (cfg: RansomwareGuardConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialSubTab?: string | null;
}

const VALID_SNAPSHOT_TABS = new Set(['snapshots', 'browser', 'worm', 'bootenvs', 'schedules', 'config']);

export const SnapshotsView: React.FC<SnapshotsViewProps> = ({
  state,
  onCreateSnapshot,
  onDeleteSnapshot,
  onRollbackSnapshot,
  onToggleSchedule,
  onAddSchedule,
  onUpdateSchedule,
  onDeleteSchedule,
  onUpdateBootEnvironments,
  onUpdateWormLocks,
  onUpdateRansomwareGuard,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialSubTab = null,
}) => {
  const defaultPool = state.pools[0];
  const defaultDataset = defaultPool
    ? defaultPool.fsType === 'ZFS'
      ? defaultPool.name
      : defaultPool.mountpoint
    : '/';
  const defaultFs: FilesystemType = defaultPool?.fsType || 'Btrfs';

  const [activeTab, setActiveTab] = useState<'snapshots' | 'browser' | 'worm' | 'bootenvs' | 'schedules' | 'config'>(() =>
    initialSubTab && VALID_SNAPSHOT_TABS.has(initialSubTab)
      ? (initialSubTab as 'snapshots' | 'browser' | 'worm' | 'bootenvs' | 'schedules' | 'config')
      : 'snapshots'
  );

  useEffect(() => {
    if (initialSubTab && VALID_SNAPSHOT_TABS.has(initialSubTab)) {
      setActiveTab(initialSubTab as 'snapshots' | 'browser' | 'worm' | 'bootenvs' | 'schedules' | 'config');
    }
  }, [initialSubTab]);
  const [bootEnvLabel, setBootEnvLabel] = useState('');
  const [showSnapModal, setShowSnapModal] = useState(false);
  const [showSchedModal, setShowSchedModal] = useState(false);
  const [editingSchedId, setEditingSchedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Instant snapshot form
  const [snapDataset, setSnapDataset] = useState(defaultDataset);
  const [snapLabel, setSnapLabel] = useState('manuell-sicherung');
  const [snapFs, setSnapFs] = useState<FilesystemType>(defaultFs);

  // Schedule form
  const [schedName, setSchedName] = useState('');
  const [schedDataset, setSchedDataset] = useState(defaultDataset);
  const [schedFs, setSchedFs] = useState<FilesystemType>(defaultFs);
  const [schedRecursive, setSchedRecursive] = useState(true);
  const [schedEnabled, setSchedEnabled] = useState(true);
  const [hourly, setHourly] = useState(24);
  const [daily, setDaily] = useState(14);
  const [weekly, setWeekly] = useState(4);
  const [monthly, setMonthly] = useState(12);

  const sanoidText = generateSanoidConf(state);

  const openNewScheduleModal = () => {
    setEditingSchedId(null);
    setSchedName('');
    setSchedDataset(defaultDataset);
    setSchedFs(defaultFs);
    setSchedRecursive(true);
    setSchedEnabled(true);
    setHourly(24);
    setDaily(14);
    setWeekly(4);
    setMonthly(12);
    setShowSchedModal(true);
  };

  const openEditScheduleModal = (sched: SnapshotSchedule) => {
    setEditingSchedId(sched.id);
    setSchedName(sched.name);
    setSchedDataset(sched.dataset);
    setSchedFs(sched.fsType);
    setSchedRecursive(sched.recursive);
    setSchedEnabled(sched.enabled);
    setHourly(sched.hourly);
    setDaily(sched.daily);
    setWeekly(sched.weekly);
    setMonthly(sched.monthly);
    setShowSchedModal(true);
  };

  const handleInstantSnap = (e: React.FormEvent) => {
    e.preventDefault();
    const targetDs = snapDataset.trim() || defaultDataset;
    const pool = targetDs.replace(/^\//, '').split('/')[0] || defaultPool?.name || 'root';
    const nowLabel = new Date().toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const fullName =
      snapFs === 'ZFS'
        ? `${targetDs}@${snapLabel.trim() || 'manual'}_${Date.now().toString().slice(-4)}`
        : `${targetDs === '/' ? '' : targetDs}/.snapshots/${snapLabel.trim() || 'manual'}`;

    onCreateSnapshot({
      id: `snap-${Date.now()}`,
      name: fullName,
      poolName: pool,
      dataset: targetDs,
      fsType: snapFs,
      createdAt: nowLabel,
      usedMb: 0,
      referencedGb: 0,
      readonly: true,
      origin: 'Manuell',
    });
    setShowSnapModal(false);
  };

  const handleSaveSched = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedName.trim() || !schedDataset.trim()) return;
    const payload: SnapshotSchedule = {
      id: editingSchedId || `sched-${Date.now()}`,
      name: schedName.trim(),
      dataset: schedDataset.trim(),
      fsType: schedFs,
      engine: schedFs === 'ZFS' ? 'sanoid' : schedFs === 'Btrfs' ? 'snapper' : 'lvm-thin',
      enabled: schedEnabled,
      recursive: schedRecursive,
      hourly,
      daily,
      weekly,
      monthly,
      nextRun: schedEnabled ? 'Automatisch (systemd)' : 'Pausiert',
      lastRun: editingSchedId
        ? state.snapshotSchedules.find((s) => s.id === editingSchedId)?.lastRun || 'systemd Timer'
        : 'Noch nicht ausgeführt',
      preScript: 'sync',
    };
    if (editingSchedId && onUpdateSchedule) {
      onUpdateSchedule(payload);
    } else {
      onAddSchedule(payload);
    }
    setSchedName('');
    setEditingSchedId(null);
    setShowSchedModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('snapshots')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'snapshots'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Snapshots ({state.snapshots.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('browser')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'browser'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Dateibrowser &amp; Einzel-Restore
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('worm')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'worm'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            WORM &amp; Ransomware-Alarm ({state.wormLocks.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bootenvs')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'bootenvs'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Boot-Snapshots ({state.bootEnvironments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('schedules')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'schedules'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Automatisierung ({state.snapshotSchedules.length})
          </button>
          {connectionMode !== 'live-host' && (
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'config'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              sanoid.conf Vorschau
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNewScheduleModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5" />
            Zeitplan anlegen
          </button>
          <button
            type="button"
            onClick={() => setShowSnapModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            Sofort-Snapshot
          </button>
        </div>
      </div>

      {activeTab === 'browser' && (
        <SnapshotFileBrowserPanel
          liveConnected={connectionMode === 'live-host'}
          liveAuthToken={adminToken}
          onAddLog={(_type, _source, msg) => onNotify(msg)}
        />
      )}

      {activeTab === 'snapshots' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Snapshot-Name</th>
                  <th className="py-2.5 px-4 font-medium">Typ &amp; Herkunft</th>
                  <th className="py-2.5 px-4 font-medium text-right">Delta-Größe</th>
                  <th className="py-2.5 px-4 font-medium text-right">Referenziert</th>
                  <th className="py-2.5 px-4 font-medium text-right">Erstellt</th>
                  <th className="py-2.5 px-6 font-medium text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.snapshots.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      Noch keine ZFS- oder Btrfs-Snapshots auf diesem Host vorhanden. Nutze „Sofort-Snapshot“ oder richte eine Automatisierung ein.
                    </td>
                  </tr>
                ) : (
                  state.snapshots.map((snap) => (
                    <tr
                      key={snap.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <td className="py-3 px-6">
                        <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {snap.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Dataset: {snap.dataset}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-[#0067C0] dark:text-[#4CC2FF]">{snap.fsType}</span>
                        <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                        <span>{snap.origin}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {snap.usedMb >= 1024
                          ? `${(snap.usedMb / 1024).toFixed(2)} GB`
                          : `${snap.usedMb} MB`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {snap.referencedGb >= 1000
                          ? `${(snap.referencedGb / 1000).toFixed(2)} TB`
                          : `${snap.referencedGb} GB`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {snap.createdAt}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onRollbackSnapshot(snap)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-md"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Rollback
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSnapshot(snap.id)}
                            aria-label={`Snapshot ${snap.name} löschen`}
                            className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'bootenvs' && (
        <div className="space-y-5">
          <BootLifecyclePanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          {connectionMode !== 'live-host' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Boot-Snapshots / Boot Environments (ZFSBootMenu &amp; Snapper GRUB-Btrfs)
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Vor jedem <span className="font-mono">pacman -Syu</span> Kernel-Update wird ein bootfähiger Root-Snapshot angelegt.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean =
                  bootEnvLabel.trim().replace(/[^a-zA-Z0-9._-]/g, '-') ||
                  `arctis-pre-update-${Date.now().toString().slice(-4)}`;
                onUpdateBootEnvironments([
                  {
                    id: `be-${Date.now()}`,
                    name: clean,
                    datasetOrSubvol: defaultFs === 'ZFS' ? `zroot/ROOT/${clean}` : `/.snapshots/${clean}`,
                    fsType: defaultFs === 'ZFS' ? 'ZFS' : 'Btrfs',
                    kernelVersion: state.archKernel,
                    createdAt: new Date().toLocaleString('de-DE'),
                    sizeMb: 0,
                    activeNow: false,
                    activeNextBoot: false,
                    protected: false,
                    note: 'Manueller Boot-Snapshot über WebGUI',
                  },
                  ...state.bootEnvironments,
                ]);
                setBootEnvLabel('');
                onNotify(`Boot-Environment "${clean}" erstellt (zfs clone / grub-btrfs).`);
              }}
              className="flex items-center gap-2 text-xs"
            >
              <input
                type="text"
                value={bootEnvLabel}
                onChange={(e) => setBootEnvLabel(e.target.value)}
                placeholder="Name (z. B. pre-kernel-6.13)"
                className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg w-52"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Boot-Snapshot
              </button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Boot Environment &amp; Dataset</th>
                  <th className="py-2.5 px-4 font-medium">Kernel &amp; Typ</th>
                  <th className="py-2.5 px-4 font-medium">Boot-Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Größe / Erstellt</th>
                  <th className="py-2.5 px-6 font-medium text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.bootEnvironments.map((be) => (
                  <tr key={be.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                    <td className="py-3.5 px-6">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {be.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {be.datasetOrSubvol} · {be.note}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                      <div>{be.kernelVersion}</div>
                      <div className="text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">{be.fsType}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {be.activeNow && (
                        <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          Aktiv (Jetzt)
                        </div>
                      )}
                      {be.activeNextBoot && (
                        <div className="text-[#0067C0] dark:text-[#4CC2FF] font-semibold">
                          Nächster Neustart
                        </div>
                      )}
                      {!be.activeNow && !be.activeNextBoot && (
                        <span className="text-slate-400">Standby</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      <div>{be.sizeMb >= 1024 ? `${(be.sizeMb / 1024).toFixed(2)} GB` : `${be.sizeMb} MB`}</div>
                      <div className="text-[11px]">{be.createdAt}</div>
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <div className="inline-flex items-center gap-2">
                        {!be.activeNextBoot && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateBootEnvironments(
                                state.bootEnvironments.map((item) => ({
                                  ...item,
                                  activeNextBoot: item.id === be.id,
                                }))
                              );
                              onNotify(
                                `Boot Environment "${be.name}" für den nächsten Neustart aktiviert (zpool set bootfs).`
                              );
                            }}
                            className="px-2.5 py-1 font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                          >
                            Beim Boot aktivieren
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateBootEnvironments(
                              state.bootEnvironments.map((item) =>
                                item.id === be.id ? { ...item, protected: !item.protected } : item
                              )
                            );
                            onNotify(
                              be.protected
                                ? `Schutz für "${be.name}" aufgehoben.`
                                : `Boot Environment "${be.name}" gegen Löschen geschützt.`
                            );
                          }}
                          title={be.protected ? 'Geschützt (Keep)' : 'Schützen'}
                          className={`p-1.5 border rounded-md ${
                            be.protected
                              ? 'border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-400'
                              : 'border-slate-200 dark:border-white/[0.14] text-slate-400'
                          }`}
                        >
                          {be.protected ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          disabled={be.activeNow || be.protected}
                          onClick={() => {
                            onUpdateBootEnvironments(
                              state.bootEnvironments.filter((item) => item.id !== be.id)
                            );
                            onNotify(`Boot Environment "${be.name}" entfernt.`);
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-500 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
            </section>
          )}
        </div>
      )}

      {activeTab === 'schedules' && (
        <div className="space-y-4">
          {state.snapshotSchedules.length === 0 ? (
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-8 text-center space-y-3">
              <Clock className="w-7 h-7 mx-auto text-slate-400" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Noch keine Snapshot-Zeitpläne konfiguriert
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Erstelle eine Sanoid- (ZFS) oder Snapper-Richtlinie (Btrfs), um stündliche, tägliche, wöchentliche und monatliche Snapshots automatisch via systemd-Timer zu steuern.
              </p>
              <button
                type="button"
                onClick={openNewScheduleModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Ersten Zeitplan anlegen
              </button>
            </div>
          ) : (
            state.snapshotSchedules.map((sched) => (
              <div
                key={sched.id}
                className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        {sched.name}
                      </h3>
                      <span className="text-xs font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                        {sched.fsType} ({sched.engine})
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                      Dataset: {sched.dataset} · Rekursiv: {sched.recursive ? 'Ja' : 'Nein'}
                      {sched.preScript ? ` · Pre-Hook: ${sched.preScript}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditScheduleModal(sched)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Bearbeiten
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleSchedule(sched.id)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        sched.enabled
                          ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-white/[0.14] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {sched.enabled ? 'Aktiviert (systemd-timer)' : 'Pausiert'}
                    </button>
                    {onDeleteSchedule && (
                      <button
                        type="button"
                        onClick={() => onDeleteSchedule(sched.id)}
                        title="Zeitplan entfernen"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/[0.09] grid grid-cols-2 sm:grid-cols-6 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Stündlich</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                      {sched.hourly} behalten
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Täglich</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                      {sched.daily} behalten
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Wöchentlich</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                      {sched.weekly} behalten
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Monatlich</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                      {sched.monthly} behalten
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Letzter Lauf</div>
                    <div className="font-mono text-slate-700 dark:text-slate-300 tabular-nums mt-0.5">
                      {sched.lastRun}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Nächster Lauf</div>
                    <div className="font-mono text-[#0067C0] dark:text-[#4CC2FF] tabular-nums mt-0.5">
                      {sched.nextRun}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {connectionMode !== 'live-host' && activeTab === 'config' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                /etc/sanoid/sanoid.conf (Live generiert)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Synchronisiert mit <span className="font-mono">sanoid.timer</span> und Samba <span className="font-mono">vfs_shadow_copy2</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(sanoidText);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Kopiert' : 'Kopieren'}
            </button>
          </div>
          <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1]">
            {sanoidText}
          </pre>
        </section>
      )}

      {activeTab === 'worm' && (
        <WormRansomwarePanel
          state={state}
          onUpdateWormLocks={onUpdateWormLocks}
          onUpdateRansomwareGuard={onUpdateRansomwareGuard}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* Instant Snapshot Modal */}
      {showSnapModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Sofort-Snapshot erstellen
              </h3>
              <button
                type="button"
                onClick={() => setShowSnapModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleInstantSnap} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ziel-Dataset / Subvolume
                </label>
                <input
                  type="text"
                  required
                  value={snapDataset}
                  onChange={(e) => setSnapDataset(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Snapshot-Bezeichnung
                </label>
                <input
                  type="text"
                  required
                  value={snapLabel}
                  onChange={(e) => setSnapLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Dateisystem
                </label>
                <select
                  value={snapFs}
                  onChange={(e) => setSnapFs(e.target.value as FilesystemType)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="ZFS">ZFS (zfs snapshot)</option>
                  <option value="Btrfs">Btrfs (btrfs subvolume snapshot -r)</option>
                  <option value="XFS">XFS LVM Thin (lvcreate -s)</option>
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSnapModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  Snapshot auslösen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Schedule Modal (Create & Edit) */}
      {showSchedModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  {editingSchedId ? 'Snapshot-Zeitplan bearbeiten' : 'Neue Snapshot-Automatisierung'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSchedModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSched} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Richtlinien-Name
                </label>
                <input
                  type="text"
                  required
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="z. B. Datenpool Stündlich"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dataset / Mountpoint
                  </label>
                  <input
                    type="text"
                    required
                    list="arctis-pool-datasets"
                    value={schedDataset}
                    onChange={(e) => setSchedDataset(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <datalist id="arctis-pool-datasets">
                    {state.pools.map((p) => (
                      <option key={p.id} value={p.fsType === 'ZFS' ? p.name : p.mountpoint} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dateisystem
                  </label>
                  <select
                    value={schedFs}
                    onChange={(e) => setSchedFs(e.target.value as FilesystemType)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="ZFS">ZFS (sanoid)</option>
                    <option value="Btrfs">Btrfs (snapper)</option>
                    <option value="XFS">XFS (lvm-thin)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Stündl.</label>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={hourly}
                    onChange={(e) => setHourly(Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Tägl.</label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={daily}
                    onChange={(e) => setDaily(Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Wöchentl.</label>
                  <input
                    type="number"
                    min={0}
                    max={52}
                    value={weekly}
                    onChange={(e) => setWeekly(Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Monatl.</label>
                  <input
                    type="number"
                    min={0}
                    max={36}
                    value={monthly}
                    onChange={(e) => setMonthly(Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schedRecursive}
                    onChange={(e) => setSchedRecursive(e.target.checked)}
                    className="accent-[#0067C0]"
                  />
                  Rekursiv
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schedEnabled}
                    onChange={(e) => setSchedEnabled(e.target.checked)}
                    className="accent-[#0067C0]"
                  />
                  Sofort aktivieren (systemd-Timer)
                </label>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSchedModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  {editingSchedId ? 'Änderungen anwenden' : 'Richtlinie speichern'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
