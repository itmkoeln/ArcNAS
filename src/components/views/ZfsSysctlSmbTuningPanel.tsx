import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Cpu,
  HardDrive,
  Network,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  SystemTuningStatusResponse,
  ZfsTuningDatasetItem,
  fetchLiveSystemTuningStatus,
  runLiveSystemTuningAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ZfsSysctlSmbTuningPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_TUNING: SystemTuningStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  datasets: [
    { name: 'tank/daten', recordsize: '128K', compression: 'zstd', atime: 'off', sync: 'standard', dedup: 'off', quota: 'none', used: '1.42T', compressratio: '1.38x' },
    { name: 'tank/medien', recordsize: '1M', compression: 'lz4', atime: 'off', sync: 'standard', dedup: 'off', quota: 'none', used: '4.18T', compressratio: '1.02x' },
    { name: 'tank/vms', recordsize: '16K', compression: 'lz4', atime: 'off', sync: 'standard', dedup: 'off', quota: '500G', used: '164G', compressratio: '1.61x' },
  ],
  currentSysctl: {
    'net.ipv4.tcp_congestion_control': 'bbr',
    'net.core.default_qdisc': 'fq',
    'net.core.rmem_max': '16777216',
    'net.core.wmem_max': '16777216',
    'vm.swappiness': '10',
    'vm.dirty_background_ratio': '5',
    'vm.dirty_ratio': '15',
  },
  customSysctlPresent: true,
  profiles: [
    {
      id: '10g-lan-bbr',
      label: '10G-LAN & TCP-BBR Durchsatz',
      description: 'Erhöht Socket-Puffer (16 MB), aktiviert TCP BBR & fq-Qdisc für maximale 10GbE/2.5GbE SMB/NFS-Raten.',
      params: { 'net.core.default_qdisc': 'fq', 'net.ipv4.tcp_congestion_control': 'bbr', 'net.core.rmem_max': '16777216', 'net.core.wmem_max': '16777216' },
    },
    {
      id: 'low-latency-nvme',
      label: 'NVMe & ZFS-VM Niedrige Latenz',
      description: 'Begrenzt Dirty-Pages für gleichmäßige IOPS bei KVM-VMs, Datenbanken und Docker-Volumes.',
      params: { 'vm.swappiness': '1', 'vm.dirty_background_ratio': '5', 'vm.dirty_ratio': '15', 'vm.vfs_cache_pressure': '50' },
    },
    {
      id: 'balanced-nas',
      label: 'Ausgewogener NAS-Alltag',
      description: 'Konservative, stabile Arch-NAS-Werte für gemischte Dateifreigaben und Container.',
      params: { 'vm.swappiness': '10', 'vm.dirty_background_ratio': '10', 'vm.dirty_ratio': '20', 'net.core.rmem_max': '4194304' },
    },
  ],
  sambaTuningPresent: true,
  sambaPreview: 'server multi channel support = yes\naio read size = 1\naio write size = 1\nserver min protocol = SMB3\nvfs objects = fruit streams_xattr',
};

export const ZfsSysctlSmbTuningPanel: React.FC<ZfsSysctlSmbTuningPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [tab, setTab] = useState<'zfs' | 'sysctl' | 'smb'>('zfs');
  const [data, setData] = useLiveDataState<SystemTuningStatusResponse>(liveConnected, PREVIEW_TUNING);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // ZFS inline edit
  const [editDs, setEditDs] = useState<ZfsTuningDatasetItem | null>(null);

  // SMB flags
  const [smbMulti, setSmbMulti] = useState(true);
  const [smbMacFruit, setSmbMacFruit] = useState(true);
  const [smbFastSign, setSmbFastSign] = useState(true);

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setData(PREVIEW_TUNING);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveSystemTuningStatus(liveAuthToken);
      setData(res);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Tuning-Status konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runAction = async (key: string, payload: Record<string, unknown>, previewFn: () => string) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const msg = previewFn();
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'System-Tuning', msg);
        return;
      }
      const res = await runLiveSystemTuningAction(liveAuthToken, payload);
      setData(res.status);
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'System-Tuning', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tuning-Aktion fehlgeschlagen.';
      setFeedback({ tone: 'err', text: msg });
      onAddLog?.('error', 'System-Tuning', msg);
    } finally {
      setBusyKey(null);
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  const activeTcpCc = data.currentSysctl['net.ipv4.tcp_congestion_control'] || 'cubic';

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="ZFS-, Kernel-Sysctl- & SMB3-Tuning-Studio"
        subtitle="Recordsize & Kompression je Dataset, 10GbE TCP-BBR Kernel-Profile sowie SMB3 Multichannel und macOS VFS Fruit."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={(msg) => {
          setFeedback({ tone: 'ok', text: msg });
          onAddLog?.('info', 'System-Tuning', msg);
        }}
        reportFilename="arctis-zfs-sysctl-smb-tuning-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — ZFS / Sysctl / SMB Tuning-Prüfbericht',
            `ZFS-Datasets: ${data.datasets.length}`,
            `TCP Congestion Control: ${activeTcpCc} · Custom Sysctl: ${data.customSysctlPresent ? 'Aktiv' : 'Standard'}`,
            `Samba Tuning: ${data.sambaTuningPresent ? 'Aktiv' : 'Standard'} (Multichannel=${smbMulti}, Fruit=${smbMacFruit})`,
            ...data.datasets.map(
              (ds) => `- ${ds.name}: recordsize=${ds.recordsize} compression=${ds.compression} atime=${ds.atime} sync=${ds.sync} ratio=${ds.compressratio}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'ZFS-Datasets',
            value: String(data.datasets.length),
            sublabel: 'Live-Tuning bereit',
          },
          {
            label: 'TCP-Algorithmus',
            value: activeTcpCc.toUpperCase(),
            sublabel: data.currentSysctl['net.core.default_qdisc'] || 'fq_codel',
            tone: activeTcpCc === 'bbr' ? 'ok' : 'default',
          },
          {
            label: 'Kernel-Sysctl',
            value: data.customSysctlPresent ? 'Optimiert' : 'Arch-Standard',
            sublabel: '99-arctis-tuning.conf',
            tone: data.customSysctlPresent ? 'ok' : 'default',
          },
          {
            label: 'SMB3-Tuning',
            value: data.sambaTuningPresent ? 'Multichannel' : 'Basis',
            sublabel: smbMacFruit ? 'macOS VFS Fruit an' : 'Standard-VFS',
            tone: data.sambaTuningPresent ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-tune-10g',
            title: '10G-LAN & TCP-BBR aktivieren',
            description: 'Schaltet auf den Kernel-Tab und aktiviert 16-MB-Socket-Puffer samt TCP BBR + fq.',
            actionLabel: '10G-BBR anwenden',
            onApply: () => {
              setTab('sysctl');
              const prof = data.profiles[0];
              if (prof) {
                void runAction(
                  prof.id,
                  { action: 'apply_sysctl_profile', profileId: prof.id },
                  () => {
                    setData((prev) => ({
                      ...prev,
                      customSysctlPresent: true,
                      currentSysctl: { ...prev.currentSysctl, ...prof.params },
                    }));
                    return `Sysctl-Profil „${prof.label}“ aktiviert (Vorschau).`;
                  }
                );
              }
            },
          },
          {
            id: 'tpl-tune-nvme',
            title: 'NVMe & KVM Niedrige Latenz',
            description: 'Reduziert Swappiness und Dirty-Pages für konstante VM- und Datenbank-IOPS.',
            actionLabel: 'Low-Latency setzen',
            onApply: () => {
              setTab('sysctl');
              const prof = data.profiles[1];
              if (prof) {
                void runAction(
                  prof.id,
                  { action: 'apply_sysctl_profile', profileId: prof.id },
                  () => {
                    setData((prev) => ({
                      ...prev,
                      customSysctlPresent: true,
                      currentSysctl: { ...prev.currentSysctl, ...prof.params },
                    }));
                    return `Sysctl-Profil „${prof.label}“ aktiviert (Vorschau).`;
                  }
                );
              }
            },
          },
          {
            id: 'tpl-tune-smb',
            title: 'SMB3 Multichannel + macOS Fruit',
            description: 'Wechselt zum SMB-Assistenten und wendet das kombinierte Windows/macOS High-Speed-Profil an.',
            actionLabel: 'SMB-Profil anwenden',
            onApply: () => {
              setTab('smb');
              setSmbMulti(true);
              setSmbMacFruit(true);
              setSmbFastSign(true);
              void runAction(
                'smb',
                { action: 'apply_smb_profile', multichannel: true, macosFruit: true, fastSigning: true },
                () => 'SMB-Performance-Profil (Multichannel + macOS Fruit) aktiviert (Vorschau).'
              );
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-tune-zfs',
            title: 'ZFS Dataset-Eigenschaften inspizieren',
            description: 'Liest recordsize, compression, atime und sync aller Pools und Datasets.',
            command: 'zfs get recordsize,compression,atime,sync',
          },
          {
            id: 'chk-tune-sysctl',
            title: 'ArctisOS Sysctl-Profil neu laden',
            description: 'Wendet alle Kernel-Tuning-Werte aus 99-arctis-tuning.conf direkt an.',
            command: 'sysctl -p /etc/sysctl.d/99-arctis-tuning.conf',
          },
          {
            id: 'chk-tune-smb',
            title: 'Samba-Konfiguration mit testparm prüfen',
            description: 'Validiert Syntax und wirksame SMB3-Tuning-Optionen ohne Dienst-Unterbrechung.',
            command: 'testparm -s /etc/samba/smb.conf',
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            ZFS-Dataset-Feintuning, Kernel-Sysctl-Profile &amp; SMB-Performance
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {data.datasets.length} ZFS-Datasets · TCP {data.currentSysctl['net.ipv4.tcp_congestion_control'] || 'n/a'} ·{' '}
            {data.customSysctlPresent ? 'Sysctl-Profil aktiv' : 'Arch-Standardwerte'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
            <button
              type="button"
              onClick={() => setTab('zfs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'zfs' ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              ZFS-Datasets
            </button>
            <button
              type="button"
              onClick={() => setTab('sysctl')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'sysctl' ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Kernel &amp; Sysctl
            </button>
            <button
              type="button"
              onClick={() => setTab('smb')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'smb' ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              SMB-Assistent
            </button>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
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

      {/* TAB 1: ZFS DATASET PROPERTIES */}
      {tab === 'zfs' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02]">
                  <th className="py-2.5 px-4 font-medium">Dataset</th>
                  <th className="py-2.5 px-3 font-medium">Recordsize</th>
                  <th className="py-2.5 px-3 font-medium">Kompression</th>
                  <th className="py-2.5 px-3 font-medium">atime / sync</th>
                  <th className="py-2.5 px-3 font-medium text-right">Belegt · Ratio</th>
                  <th className="py-2.5 px-4 font-medium text-right">Anpassen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.datasets.map((ds) => (
                  <React.Fragment key={ds.name}>
                    <tr className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white">{ds.name}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">{ds.recordsize}</td>
                      <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300">{ds.compression}</td>
                      <td className="py-3 px-3 font-mono text-slate-500">
                        atime={ds.atime} · sync={ds.sync}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {ds.used} · {ds.compressratio}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setEditDs(editDs?.name === ds.name ? null : { ...ds })}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        >
                          Bearbeiten
                        </button>
                      </td>
                    </tr>
                    {editDs?.name === ds.name && (
                      <tr className="bg-slate-50/80 dark:bg-[#0D0D0D]">
                        <td colSpan={6} className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <label className="inline-flex items-center gap-1.5">
                              <span className="text-slate-500">Recordsize:</span>
                              <select
                                value={editDs.recordsize}
                                onChange={(e) => setEditDs({ ...editDs, recordsize: e.target.value })}
                                className="px-2 py-1 font-mono rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414]"
                              >
                                {['4K', '8K', '16K', '32K', '64K', '128K', '256K', '512K', '1M'].map((v) => (
                                  <option key={v} value={v}>{v}</option>
                                ))}
                              </select>
                            </label>
                            <label className="inline-flex items-center gap-1.5">
                              <span className="text-slate-500">Kompression:</span>
                              <select
                                value={editDs.compression}
                                onChange={(e) => setEditDs({ ...editDs, compression: e.target.value })}
                                className="px-2 py-1 font-mono rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414]"
                              >
                                {['off', 'lz4', 'zstd', 'zstd-3', 'zstd-6', 'gzip'].map((v) => (
                                  <option key={v} value={v}>{v}</option>
                                ))}
                              </select>
                            </label>
                            <label className="inline-flex items-center gap-1.5">
                              <span className="text-slate-500">atime:</span>
                              <select
                                value={editDs.atime}
                                onChange={(e) => setEditDs({ ...editDs, atime: e.target.value })}
                                className="px-2 py-1 font-mono rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414]"
                              >
                                <option value="off">off</option>
                                <option value="on">on</option>
                              </select>
                            </label>
                            <label className="inline-flex items-center gap-1.5">
                              <span className="text-slate-500">sync:</span>
                              <select
                                value={editDs.sync}
                                onChange={(e) => setEditDs({ ...editDs, sync: e.target.value })}
                                className="px-2 py-1 font-mono rounded border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414]"
                              >
                                <option value="standard">standard</option>
                                <option value="always">always</option>
                                <option value="disabled">disabled</option>
                              </select>
                            </label>
                            <button
                              type="button"
                              disabled={busyKey === `zfs-${ds.name}`}
                              onClick={() => {
                                const target = editDs;
                                void runAction(
                                  `zfs-${ds.name}`,
                                  {
                                    action: 'set_zfs_props',
                                    dataset: target.name,
                                    recordsize: target.recordsize,
                                    compression: target.compression,
                                    atime: target.atime,
                                    sync: target.sync,
                                  },
                                  () => {
                                    setData((prev) => ({
                                      ...prev,
                                      datasets: prev.datasets.map((item) => (item.name === target.name ? target : item)),
                                    }));
                                    return `ZFS-Eigenschaften für „${target.name}“ gespeichert (Vorschau).`;
                                  }
                                );
                                setEditDs(null);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                            >
                              <Save className="w-3 h-3" />
                              Speichern
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: KERNEL / SYSCTL PROFILES */}
      {tab === 'sysctl' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.profiles.map((prof) => (
              <div
                key={prof.id}
                className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{prof.label}</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{prof.description}</p>
                  <div className="pt-2 border-t border-slate-100 dark:border-white/[0.07] space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {Object.entries(prof.params).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2">
                        <span className="truncate text-slate-500">{k}</span>
                        <span className="tabular-nums font-medium">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyKey === prof.id}
                  onClick={() =>
                    void runAction(
                      prof.id,
                      { action: 'apply_sysctl_profile', profileId: prof.id },
                      () => {
                        setData((prev) => ({
                          ...prev,
                          customSysctlPresent: true,
                          currentSysctl: { ...prev.currentSysctl, ...prof.params },
                        }));
                        return `Sysctl-Profil „${prof.label}“ aktiviert (Vorschau).`;
                      }
                    )
                  }
                  className="w-full py-2 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white disabled:opacity-50"
                >
                  Profil aktivieren
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Aktive Kernel-Parameter (/etc/sysctl.d/99-arctis-tuning.conf)
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-1">
                {Object.entries(data.currentSysctl)
                  .map(([k, v]) => `${k}=${v}`)
                  .join(' · ')}
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey === 'reset-sysctl'}
              onClick={() =>
                void runAction(
                  'reset-sysctl',
                  { action: 'reset_sysctl_defaults' },
                  () => {
                    setData((prev) => ({ ...prev, customSysctlPresent: false }));
                    return 'Arch-Linux Sysctl-Standardwerte wiederhergestellt (Vorschau).';
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Auf Arch-Standard zurücksetzen
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: SMB PERFORMANCE ASSISTANT */}
      {tab === 'smb' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <label className="flex items-start gap-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer">
              <input
                type="checkbox"
                checked={smbMulti}
                onChange={(e) => setSmbMulti(e.target.checked)}
                className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>
                <strong className="block text-slate-900 dark:text-white">SMB3 Multichannel</strong>
                <span className="text-slate-500">Parallele TCP-Streams für Windows 11 &amp; 10GbE-NICs</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer">
              <input
                type="checkbox"
                checked={smbMacFruit}
                onChange={(e) => setSmbMacFruit(e.target.checked)}
                className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>
                <strong className="block text-slate-900 dark:text-white">macOS VFS Fruit &amp; Time Machine</strong>
                <span className="text-slate-500">Beschleunigt Finder-Ordnerlisten &amp; AppleDouble-Metadaten</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer">
              <input
                type="checkbox"
                checked={smbFastSign}
                onChange={(e) => setSmbFastSign(e.target.checked)}
                className="mt-0.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>
                <strong className="block text-slate-900 dark:text-white">Optimiertes SMB3-Signing</strong>
                <span className="text-slate-500">Signierung aktiv (desired) ohne unnötigen CPU-Overhead</span>
              </span>
            </label>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-slate-500">
              Zieldatei: /etc/samba/arctis-tuning.conf · Prüfung via testparm -s
            </span>
            <button
              type="button"
              disabled={busyKey === 'smb'}
              onClick={() =>
                void runAction(
                  'smb',
                  { action: 'apply_smb_profile', multichannel: smbMulti, macosFruit: smbMacFruit, fastSigning: smbFastSign },
                  () => 'SMB-Performance-Profil geschrieben & Samba neu geladen (Vorschau).'
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white"
            >
              <Save className="w-3.5 h-3.5" />
              SMB-Profil anwenden
            </button>
          </div>
          {data.sambaPreview && (
            <pre className="p-3.5 bg-slate-950 text-slate-200 font-mono text-[11px] rounded-lg border border-white/[0.08] overflow-x-auto">
              {data.sambaPreview}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
