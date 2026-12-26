import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  FileCheck2,
  GitBranch,
  GitCompareArrows,
  HardDrive,
  LifeBuoy,
  Network,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  ArrowRightLeft,
  Box,
  FlaskConical,
  Database,
  Globe,
  Thermometer,
  Trash2,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type { NasState, NavSectionId } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  EVIDENCE_KIND_LABELS,
  EVIDENCE_VAULT_UPDATED_EVENT,
  appendEvidenceRecord,
  buildEvidenceVaultBundle,
  loadLocalEvidenceVault,
  saveLocalEvidenceVault,
  verifyEvidenceRecordIntegrity,
  type EvidenceVaultKind,
  type EvidenceVaultRecord,
} from '../utils/evidenceVaultStore';
import {
  buildSlaLedgerReport,
  evaluateSlaAnomalyLedger,
  type SlaTargetPct,
  type SlaWindowDays,
} from '../utils/slaAnomalyLedger';
import {
  RAID_MEDIA_PROFILES,
  RAID_TOPOLOGY_CATALOG,
  buildRaidPlanReport,
  calculateRaidPlan,
  type RaidFilesystem,
  type RaidMediaType,
  type RaidTopologyId,
} from '../utils/raidCapacityPlanner';
import {
  fetchLiveEvidenceVault,
  runLiveEvidenceVaultAction,
} from '../utils/liveHostClient';

export type SreCommandCenterTab =
  | 'evidence-vault'
  | 'sla-ledger'
  | 'raid-planner'
  | 'governance'
  | 'audit-ops';

export interface SreCommandCenterModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  initialTab?: SreCommandCenterTab;
  onNavigate: (section: NavSectionId, subTab?: string) => void;
  onLaunchTool: (
    tool:
      | 'dr-simulator'
      | 'config-diff'
      | 'fleet-compliance'
      | 'compliance-drift'
      | 'preflight-gate'
      | 'incident-runbooks'
      | 'handover-passport'
      | 'dataset-tree'
      | 'pacman-cve'
      | 'net-composer'
      | 'zfs-replication'
      | 'compose-studio'
      | 'backup-drill'
      | 'thermal-ups'
      | 'rule-engine'
      | 'proxy-acme'
      | 'protocol-s3'
      | 'rbac-sftp'
      | 'boot-journal'
      | 'power-burnin'
      | 'selfhosted-catalog'
      | 'vfio-studio'
      | 'block-target'
      | 'ha-failover'
      | 'canary-freeze'
      | 'github-ota'
      | 'rclone-cloud'
      | 'kvm-snapshots'
      | 'observability-stack'
      | 'zero-trust-siem'
      | 'live-topology'
      | 'snapshot-diff'
      | 'maintenance-autopilot'
      | 'energy-pv'
      | 'fleet-mesh'
      | 'hw-nvme-zfs'
      | 'local-search'
      | 'family-quotas'
      | 'activity-timeline'
      | 'capacity-raid-planner'
      | 'gpu-passthrough'
      | 'compose-proxy-tls'
      | 'dual-nas-failover'
      | 'webhook-router'
      | 'security-hardening'
      | 'airgap-vault'
      | 'disk-migration'
      | 'live-perf'
      | 'local-media-ocr'
      | 'zfs-tpm-keyescrow'
      | 'client-backup-hub'
      | 'lan-dns-adblock'
      | 'local-registry-mirror'
      | 'kvm-cloudinit-sandbox'
  ) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  connectionMode?: string;
  adminToken?: string | null;
}

const DRIVE_SIZE_OPTIONS_TB = [2, 4, 6, 8, 12, 16, 18, 20, 24];

function downloadTextFile(filename: string, text: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const SreCommandCenterModal: React.FC<SreCommandCenterModalProps> = ({
  open,
  onClose,
  state,
  initialTab = 'evidence-vault',
  onNavigate,
  onLaunchTool,
  onNotify,
  connectionMode = 'simulation',
  adminToken = null,
}) => {
  const [activeTab, setActiveTab] = useState<SreCommandCenterTab>(initialTab);

  // Evidence Vault state
  const [vaultRecords, setVaultRecords] = useState<EvidenceVaultRecord[]>(() =>
    loadLocalEvidenceVault(state.hostname)
  );
  const [vaultQuery, setVaultQuery] = useState('');
  const [vaultKindFilter, setVaultKindFilter] = useState<EvidenceVaultKind | 'all'>('all');
  const [vaultSyncing, setVaultSyncing] = useState(false);
  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});

  // SLA Ledger state
  const [slaWindow, setSlaWindow] = useState<SlaWindowDays>(30);
  const [slaTarget, setSlaTarget] = useState<SlaTargetPct>(99.9);
  const [lastSlaHash, setLastSlaHash] = useState<string | null>(null);

  // RAID Planner state
  const [raidFs, setRaidFs] = useState<RaidFilesystem>('zfs');
  const [raidTopology, setRaidTopology] = useState<RaidTopologyId>('zfs-raidz2');
  const [raidDrives, setRaidDrives] = useState<number>(6);
  const [raidDriveSizeTb, setRaidDriveSizeTb] = useState<number>(12);
  const [raidMedia, setRaidMedia] = useState<RaidMediaType>('hdd-7200');
  const [raidDedup, setRaidDedup] = useState<boolean>(false);
  const [raidCompRatio, setRaidCompRatio] = useState<number>(1.25);
  const [lastRaidHash, setLastRaidHash] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  const syncEvidenceVault = async () => {
    const local = loadLocalEvidenceVault(state.hostname);
    if (connectionMode !== 'live-host') {
      setVaultRecords(local);
      return;
    }
    setVaultSyncing(true);
    try {
      const res = await fetchLiveEvidenceVault(adminToken);
      const liveMapped: EvidenceVaultRecord[] = (res.entries || []).map((entry) => ({
        id: entry.id,
        kind: (entry.kind in EVIDENCE_KIND_LABELS ? entry.kind : 'custom') as EvidenceVaultKind,
        title: entry.title,
        hostname: entry.hostname || state.hostname,
        version: entry.version || ARCTIS_CURRENT_VERSION,
        codename: entry.codename || ARCTIS_CURRENT_CODENAME,
        actor: entry.actor || 'admin',
        createdAtIso: entry.createdAtIso,
        filename: entry.filename,
        summary: entry.summary,
        sha256: entry.sha256,
        contentText: entry.contentText,
        source: 'live-host',
      }));
      const seen = new Set(liveMapped.map((r) => `${r.kind}:${r.sha256}`));
      const merged = [
        ...liveMapped,
        ...local.filter((l) => !seen.has(`${l.kind}:${l.sha256}`)),
      ].slice(0, 80);
      setVaultRecords(merged);
    } catch {
      setVaultRecords(local);
    } finally {
      setVaultSyncing(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void syncEvidenceVault();
    const onVaultUpdated = () => setVaultRecords(loadLocalEvidenceVault(state.hostname));
    if (typeof window !== 'undefined') {
      window.addEventListener(EVIDENCE_VAULT_UPDATED_EVENT, onVaultUpdated);
      return () => window.removeEventListener(EVIDENCE_VAULT_UPDATED_EVENT, onVaultUpdated);
    }
  }, [open, connectionMode, state.hostname]);

  const slaAssessment = useMemo(
    () => evaluateSlaAnomalyLedger(state, slaWindow, slaTarget),
    [state, slaWindow, slaTarget]
  );

  const compatibleTopologies = useMemo(
    () => RAID_TOPOLOGY_CATALOG.filter((t) => t.filesystem === raidFs),
    [raidFs]
  );

  const raidPlan = useMemo(
    () =>
      calculateRaidPlan({
        filesystem: raidFs,
        topology: raidTopology,
        driveCount: raidDrives,
        driveSizeTb: raidDriveSizeTb,
        mediaType: raidMedia,
        dedupEnabled: raidDedup,
        compressionRatio: raidCompRatio,
      }),
    [raidFs, raidTopology, raidDrives, raidDriveSizeTb, raidMedia, raidDedup, raidCompRatio]
  );

  const raidComparisonRows = useMemo(
    () =>
      compatibleTopologies.map((spec) =>
        calculateRaidPlan({
          filesystem: raidFs,
          topology: spec.id,
          driveCount: raidDrives,
          driveSizeTb: raidDriveSizeTb,
          mediaType: raidMedia,
          dedupEnabled: raidDedup,
          compressionRatio: raidCompRatio,
        })
      ),
    [compatibleTopologies, raidFs, raidDrives, raidDriveSizeTb, raidMedia, raidDedup, raidCompRatio]
  );

  const filteredVaultRecords = useMemo(() => {
    const q = vaultQuery.trim().toLowerCase();
    return vaultRecords.filter((rec) => {
      if (vaultKindFilter !== 'all' && rec.kind !== vaultKindFilter) return false;
      if (!q) return true;
      return (
        rec.title.toLowerCase().includes(q) ||
        rec.filename.toLowerCase().includes(q) ||
        rec.sha256.toLowerCase().includes(q) ||
        rec.summary.toLowerCase().includes(q)
      );
    });
  }, [vaultRecords, vaultQuery, vaultKindFilter]);

  if (!open) return null;

  const handleVerifyRecord = async (record: EvidenceVaultRecord) => {
    const localCheck = verifyEvidenceRecordIntegrity(record);
    setVerifiedMap((prev) => ({ ...prev, [record.id]: localCheck.valid }));
    if (connectionMode === 'live-host' && record.source === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, { action: 'verify', id: record.id });
      } catch {
        // local SHA-256 verification already computed
      }
    }
    onNotify?.(
      localCheck.valid
        ? `Integrität bestätigt: SHA-256 von „${record.title}“ ist unverändert gültig.`
        : `Integritäts-Warnung: Inhalt von „${record.title}“ weicht vom SHA-256-Siegel ab!`,
      localCheck.valid ? 'success' : 'error'
    );
  };

  const handleDeleteRecord = async (record: EvidenceVaultRecord) => {
    if (connectionMode === 'live-host' && record.source === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, { action: 'delete', id: record.id });
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Löschen auf dem Arch-Host erfordert Root-Kontext.',
          'warning'
        );
        return;
      }
    }
    const next = vaultRecords.filter((r) => r.id !== record.id);
    setVaultRecords(next);
    saveLocalEvidenceVault(next.filter((r) => r.source === 'local'));
    onNotify?.(`Nachweis „${record.title}“ aus dem Tresor entfernt.`, 'info');
  };

  const handleExportVaultBundle = async () => {
    const bundle = buildEvidenceVaultBundle(filteredVaultRecords, state.hostname);
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, { action: 'export_bundle' });
      } catch {
        // proceed with client-side bundle download
      }
    }
    downloadTextFile(bundle.filename, bundle.text);
    onNotify?.(
      `SHA-256 Nachweis-Bundle (${bundle.verifiedCount}/${bundle.recordCount} verifiziert) exportiert.`,
      'success'
    );
  };

  const handleExportSlaReport = async (downloadFile: boolean) => {
    const report = buildSlaLedgerReport(slaAssessment, state);
    setLastSlaHash(report.sha256);
    const { records } = appendEvidenceRecord({
      kind: 'sla-ledger',
      title: `SLA-Ledger (${slaWindow}T · Ziel ${slaTarget}%)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${slaAssessment.availabilityPct.toFixed(3)}% Verfügbarkeit · Note ${slaAssessment.grade} · ${slaAssessment.anomalies.length} Anomalien`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    setVaultRecords(records);
    if (connectionMode === 'live-host') {
      await runLiveEvidenceVaultAction(adminToken, {
        action: 'record',
        kind: 'sla-ledger',
        title: `SLA-Ledger (${slaWindow}T · Ziel ${slaTarget}%)`,
        filename: report.filename,
        summary: `${slaAssessment.availabilityPct.toFixed(3)}% · Note ${slaAssessment.grade}`,
        contentText: report.text,
      });
    }
    if (downloadFile) {
      downloadTextFile(report.filename, report.text);
    }
    onNotify?.(
      downloadFile
        ? `SHA-256 SLA-Bericht (${report.filename}) exportiert & im Nachweis-Tresor gesichert.`
        : 'SLA-Ledger-Nachweis im zentralen SHA-256 Nachweis-Tresor abgelegt.',
      'success'
    );
  };

  const handleExportRaidPlan = async (downloadFile: boolean) => {
    const report = buildRaidPlanReport(
      {
        filesystem: raidFs,
        topology: raidTopology,
        driveCount: raidDrives,
        driveSizeTb: raidDriveSizeTb,
        mediaType: raidMedia,
        dedupEnabled: raidDedup,
        compressionRatio: raidCompRatio,
      },
      raidPlan,
      state.hostname
    );
    setLastRaidHash(report.sha256);
    const { records } = appendEvidenceRecord({
      kind: 'raid-planner',
      title: `RAID-Plan: ${raidPlan.topologySpec.label} (${raidDrives}×${raidDriveSizeTb} TB)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${raidPlan.usableTib.toFixed(2)} TiB nutzbar (${raidPlan.efficiencyPct}%) · ${raidPlan.randomReadIops.toLocaleString('de-DE')} IOPS`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    setVaultRecords(records);
    if (connectionMode === 'live-host') {
      await runLiveEvidenceVaultAction(adminToken, {
        action: 'record',
        kind: 'raid-planner',
        title: `RAID-Plan: ${raidPlan.topologySpec.label}`,
        filename: report.filename,
        summary: `${raidPlan.usableTib.toFixed(2)} TiB nutzbar`,
        contentText: report.text,
      });
    }
    if (downloadFile) {
      downloadTextFile(report.filename, report.text);
    }
    onNotify?.(
      downloadFile
        ? `SHA-256 RAID-Kapazitätsplan (${report.filename}) exportiert & im Tresor gesichert.`
        : 'RAID-Kapazitätsplan im SHA-256 Nachweis-Tresor archiviert.',
      'success'
    );
  };

  const handleSwitchFs = (nextFs: RaidFilesystem) => {
    setRaidFs(nextFs);
    setRaidTopology(nextFs === 'zfs' ? 'zfs-raidz2' : 'btrfs-raid1');
  };

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="ArctisOS SRE-Kommandozentrale"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                  SRE-Kommandozentrale
                </h2>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  v{ARCTIS_CURRENT_VERSION} {ARCTIS_CURRENT_CODENAME}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                SHA-256 Nachweis-Tresor · Uptime- &amp; SLA-Ledger · ZFS/Btrfs RAID- &amp; IOPS-Planer · DR, /etc-Diff &amp; Flotten-Governance
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex items-center gap-1.5 overflow-x-auto">
          {([
            ['evidence-vault', 'Nachweis-Tresor', FileCheck2],
            ['sla-ledger', 'Uptime & SLA', Activity],
            ['raid-planner', 'RAID- & IOPS-Planer', Calculator],
            ['governance', 'DR, /etc & Flotte', LifeBuoy],
            ['audit-ops', 'Compliance & Runbooks', ShieldCheck],
          ] as const).map(([id, label, Icon]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0067C0] text-white dark:bg-[#0078D4]'
                    : 'bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/[0.10] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* TAB 1: CENTRAL SHA-256 EVIDENCE VAULT */}
          {activeTab === 'evidence-vault' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2.5">
                  <span>Tresor-Einträge: {vaultRecords.length}</span>
                  <span aria-hidden="true">·</span>
                  <span>Host: {state.hostname}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Speicher: {connectionMode === 'live-host' ? 'Arch-Host + Browser' : 'Browser-Tresor'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void syncEvidenceVault()}
                    disabled={vaultSyncing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${vaultSyncing ? 'animate-spin' : ''}`} />
                    Aktualisieren
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportVaultBundle()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    SHA-256 Gesamt-Bundle (.txt)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={vaultQuery}
                    onChange={(e) => setVaultQuery(e.target.value)}
                    placeholder="Nach Titel, Datei oder SHA-256-Hash suchen..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white"
                  />
                </div>
                <select
                  value={vaultKindFilter}
                  onChange={(e) => setVaultKindFilter(e.target.value as EvidenceVaultKind | 'all')}
                  className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white"
                >
                  <option value="all">Alle Nachweis-Typen</option>
                  {Object.entries(EVIDENCE_KIND_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Nachweis / Quelle</th>
                      <th className="py-2.5 px-3 font-medium">Kategorie</th>
                      <th className="py-2.5 px-3 font-medium">SHA-256 Siegel</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Aktionen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {filteredVaultRecords.map((rec) => {
                      const verifiedState = verifiedMap[rec.id];
                      return (
                        <tr
                          key={rec.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {rec.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rec.summary} · {rec.createdAtIso.slice(0, 16).replace('T', ' ')}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                            {EVIDENCE_KIND_LABELS[rec.kind] || rec.kind}
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {rec.sha256.slice(0, 18)}…
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                            {verifiedState === false ? (
                              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                ABWEICHUNG
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                                {verifiedState === true ? 'GEPRÜFT OK' : 'SIGNIERT'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleVerifyRecord(rec)}
                                className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                              >
                                Prüfen
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadTextFile(rec.filename, rec.contentText)}
                                aria-label="Nachweis herunterladen"
                                className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                              >
                                <Download className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteRecord(rec)}
                                aria-label="Nachweis löschen"
                                className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredVaultRecords.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          Keine passenden SHA-256 Nachweise gefunden.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: UPTIME & SLA LEDGER WITH ANOMALY CORRELATION */}
          {activeTab === 'sla-ledger' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Zeitfenster:
                  </span>
                  {([7, 30, 90] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setSlaWindow(days)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium transition-colors ${
                        slaWindow === days
                          ? 'bg-[#0067C0] text-white'
                          : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {days}T
                    </button>
                  ))}
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400 ml-2">
                    SLA-Ziel:
                  </span>
                  {([99.5, 99.9, 99.95] as const).map((target) => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => setSlaTarget(target)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium transition-colors ${
                        slaTarget === target
                          ? 'bg-[#0067C0] text-white'
                          : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {target}%
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportSlaReport(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    Im Tresor sichern
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportSlaReport(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    SHA-256 SLA-Bericht (.txt)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Verfügbarkeit ({slaWindow}T)</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {slaAssessment.availabilityPct.toFixed(3)}%
                  </div>
                  <div
                    className={`text-[11px] font-mono mt-0.5 ${
                      slaAssessment.slaMet
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    Note {slaAssessment.grade} · {slaAssessment.slaMet ? 'SLA eingehalten' : 'SLA verletzt'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Downtime-Budget</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {slaAssessment.remainingBudgetMinutes} Min.
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    Verbraucht: {slaAssessment.estimatedDowntimeMinutes} / {slaAssessment.allowedDowntimeMinutes} Min.
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Korrelierte Anomalien</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {slaAssessment.anomalies.length}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Pool, SMART, USV, Backup &amp; IPS
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                  <div className="text-xs text-slate-500 dark:text-slate-400">MTBF / MTTR</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {slaAssessment.mtbfHours}h · {slaAssessment.mttrMinutes}m
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Mittlere Betriebsdauer / Heilung
                  </div>
                </div>
              </div>

              {/* Rolling 7-Bucket SLA Strip */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-white/[0.02]">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-3">
                  Verfügbarkeits-Zeitlinie ({slaWindow} Tage, 7 Intervalle)
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {slaAssessment.timeline.map((pt) => (
                    <div
                      key={pt.label}
                      className="p-2 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#111] text-center"
                    >
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {pt.label}
                      </div>
                      <div
                        className={`text-xs font-mono tabular-nums font-semibold mt-1 ${
                          pt.downtimeMinutes === 0
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {pt.availabilityPct.toFixed(2)}%
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {pt.downtimeMinutes}m
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Correlated Anomalies List */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Automatische Anomalie-Korrelation
                </h3>
                {slaAssessment.anomalies.length === 0 ? (
                  <div className="p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Alle Subsysteme (Pools, S.M.A.R.T., USV, Backup &amp; Zero-Trust) laufen anomaliefrei.</span>
                  </div>
                ) : (
                  slaAssessment.anomalies.map((anomaly) => (
                    <div
                      key={anomaly.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#111] flex flex-wrap items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          <span
                            className={
                              anomaly.severity === 'KRITISCH'
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : anomaly.severity === 'WARNUNG'
                                ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                : 'text-sky-700 dark:text-sky-300 font-semibold'
                            }
                          >
                            {anomaly.severity}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{anomaly.domain}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">−{anomaly.impactMinutes} Min. Budget</span>
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                          {anomaly.title}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {anomaly.correlation}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          Empfehlung: {anomaly.recommendedAction}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate(anomaly.targetSection, anomaly.targetSubTab);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                      >
                        Modul öffnen
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {lastSlaHash && (
                <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] text-[11px] font-mono text-emerald-800 dark:text-emerald-200 break-all">
                  SHA-256 SLA-Nachweis: {lastSlaHash}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: INTERACTIVE ZFS/BTRFS RAID CAPACITY & IOPS PLANNER */}
          {activeTab === 'raid-planner' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                {/* Controls */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Dateisystem
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['zfs', 'btrfs'] as const).map((fs) => (
                        <button
                          key={fs}
                          type="button"
                          onClick={() => handleSwitchFs(fs)}
                          className={`py-1.5 rounded-lg text-xs font-semibold uppercase transition-colors ${
                            raidFs === fs
                              ? 'bg-[#0067C0] text-white'
                              : 'bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/[0.10]'
                          }`}
                        >
                          {fs === 'zfs' ? 'OpenZFS' : 'Btrfs'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      RAID-Topologie
                    </label>
                    <select
                      value={raidTopology}
                      onChange={(e) => setRaidTopology(e.target.value as RaidTopologyId)}
                      className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white"
                    >
                      {compatibleTopologies.map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.label} (ab {spec.minDrives} LW)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Anzahl Laufwerke
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {raidDrives} × {raidDriveSizeTb} TB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={24}
                      value={raidDrives}
                      onChange={(e) => setRaidDrives(Number(e.target.value))}
                      className="w-full accent-[#0067C0]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Größe je LW (TB)
                      </label>
                      <select
                        value={raidDriveSizeTb}
                        onChange={(e) => setRaidDriveSizeTb(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-mono border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white"
                      >
                        {DRIVE_SIZE_OPTIONS_TB.map((tb) => (
                          <option key={tb} value={tb}>
                            {tb} TB
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Medium
                      </label>
                      <select
                        value={raidMedia}
                        onChange={(e) => setRaidMedia(e.target.value as RaidMediaType)}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white"
                      >
                        {Object.entries(RAID_MEDIA_PROFILES).map(([key, prof]) => (
                          <option key={key} value={key}>
                            {prof.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={raidDedup}
                        onChange={(e) => setRaidDedup(e.target.checked)}
                        className="rounded accent-[#0067C0]"
                      />
                      <span>Deduplizierung (hoher RAM)</span>
                    </label>
                    <select
                      value={raidCompRatio}
                      onChange={(e) => setRaidCompRatio(Number(e.target.value))}
                      className="px-2 py-1 rounded text-[11px] font-mono border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white"
                    >
                      <option value={1}>Aus (1.0×)</option>
                      <option value={1.25}>LZ4 (1.25×)</option>
                      <option value={1.45}>ZSTD (1.45×)</option>
                    </select>
                  </div>

                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleExportRaidPlan(true)}
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      SHA-256 RAID-Plan (.txt)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('storage', 'pools');
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Pool im Speicher-Studio anlegen
                    </button>
                  </div>
                </div>

                {/* Live Calculation Readouts & Comparison */}
                <div className="lg:col-span-2 space-y-4">
                  {!raidPlan.valid && raidPlan.validationMessage && (
                    <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{raidPlan.validationMessage}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Nutzbar (TiB)</div>
                      <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                        {raidPlan.usableTib.toFixed(1)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {raidPlan.efficiencyPct}% von {raidPlan.rawTib.toFixed(1)} TiB
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Ausfallschutz</div>
                      <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                        {raidPlan.maxFaultToleranceDrives} LW
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Resilver-Risiko: {raidPlan.resilverRiskLevel}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Durchsatz &amp; IOPS</div>
                      <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                        {raidPlan.seqReadMbPerSec} MB/s
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {raidPlan.randomReadIops.toLocaleString('de-DE')} 4K-IOPS (R)
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
                      <div className="text-xs text-slate-500 dark:text-slate-400">RAM &amp; Energie</div>
                      <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                        {raidPlan.recommendedArcRamGb} GiB RAM
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {raidPlan.idleWatts}–{raidPlan.loadWatts} W (~{raidPlan.estimatedAnnualKwh} kWh/J)
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {raidPlan.topologySpec.label}:
                    </span>{' '}
                    {raidPlan.topologySpec.summary} Ideal für: {raidPlan.topologySpec.recommendedUse}.
                  </p>

                  {/* Comparison Matrix */}
                  <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400">
                          <th className="py-2 px-3 font-medium">Topologie</th>
                          <th className="py-2 px-3 font-medium text-right">Nutzbar TiB</th>
                          <th className="py-2 px-3 font-medium text-right">Effizienz</th>
                          <th className="py-2 px-3 font-medium text-right">Toleranz</th>
                          <th className="py-2 px-3 font-medium text-right">Seq R/W</th>
                          <th className="py-2 px-3 font-medium text-right">ARC-RAM</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                        {raidComparisonRows.map((row) => {
                          const selected = row.topologySpec.id === raidTopology;
                          return (
                            <tr
                              key={row.topologySpec.id}
                              onClick={() => setRaidTopology(row.topologySpec.id)}
                              className={`cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12'
                                  : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                              }`}
                            >
                              <td className="py-2.5 px-3 font-sans font-medium text-slate-900 dark:text-white">
                                {row.topologySpec.label}
                                {!row.valid && (
                                  <span className="ml-1.5 text-[10px] font-mono text-amber-600 dark:text-amber-400">
                                    (min. {row.topologySpec.minDrives})
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-900 dark:text-white">
                                {row.usableTib.toFixed(1)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                                {row.efficiencyPct}%
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-900 dark:text-white">
                                {row.maxFaultToleranceDrives} LW
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                                {row.seqReadMbPerSec}/{row.seqWriteMbPerSec}
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                                {row.recommendedArcRamGb} GiB
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {lastRaidHash && (
                    <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] text-[11px] font-mono text-emerald-800 dark:text-emerald-200 break-all">
                      SHA-256 RAID-Plan: {lastRaidHash}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: DR, /etc DIFF & FLEET GOVERNANCE LAUNCHPAD */}
          {activeTab === 'governance' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <LifeBuoy className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Disaster-Recovery-Simulator</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    4 Katastrophen-Szenarien (Boot-NVMe, Pool-Verlust, Ransomware, Komplett-Host),
                    RPO/RTO-Simulation &amp; Live-Arch-Host API.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('dr-simulator')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  DR-Simulator öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <GitCompareArrows className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>/etc/arctisos Diff &amp; Rollback</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Unified-Diff für Host-JSON, Samba, nftables, Sanoid &amp; Timer inkl.
                    Dry-Run-Validierung und atomarem Rollback-Skript.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('config-diff')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  /etc Diff &amp; Rollback öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Multi-NAS Flotten-Drift</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Flottenweite Versions-, Kernel- &amp; Pacman-Patch-Matrix über WireGuard-Peers
                    inkl. SHA-256 Audit &amp; Batch-Sync.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('fleet-compliance')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Flotten-Matrix öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <GitBranch className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Dataset-Baum &amp; Zeitstrahl</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Interaktiver ZFS/Btrfs-Dataset-Baum mit Quotas, Kompressions-Gewinn,
                    Snapshot-Zeitstrahl &amp; 1-Klick-Snapshot.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('dataset-tree')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Dataset-Baum öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldAlert className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Pacman &amp; CVE-Sicherheits-Radar</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Arch-Security-Advisories (ASA/CVE), ZFS-DKMS- &amp; Reboot-Prüfung sowie
                    1-Klick Pre-Update-Snapshot vor <span className="font-mono">pacman -Syu</span>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('pacman-cve')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  CVE-Radar öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Wifi className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>WireGuard- &amp; nftables-Komposer</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Peer-Matrix mit SVG-QR-Code, visueller nftables-Regelbaukasten mit
                    WebGUI-Lockout-Schutz &amp; SHA-256 Policy-Archiv.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('net-composer')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Netz-Komposer öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ArrowRightLeft className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>ZFS-Replikation &amp; Offsite-Sync</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    SSH/Syncoid-Planer mit ZFS-Bookmarks, Bandbreitenlimit (mbuffer) und
                    systemd-Timer-Export.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('zfs-replication')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Replikations-Planer öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Box className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Docker-Compose-Studio &amp; Rollback</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Visueller YAML-Editor mit Port-Konflikt-Guard, Live-Container-Logs &amp;
                    1-Klick Revisions-Rollback.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('compose-studio')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Compose-Studio öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <FlaskConical className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Automatisierter Backup-Restore-Drill</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Sandboxed ZFS-Clone / Borg / Restic Wiederherstellungs-Tests mit
                    SHA-256 Prüfsummen &amp; Auto-Cleanup.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('backup-drill')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Restore-Drill starten
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Thermometer className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Thermik, PWM-Lüfter &amp; USV-Guard</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Interaktive SVG-Lüfterkurve &amp; NUT USV-Notabschaltungs-Sequenz mit
                    Docker-Stop und ZFS-Sync.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('thermal-ups')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Thermik &amp; USV öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Wenn-Dann-Regel-Engine</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Automatische NAS-Aktionen auf Pool-, Temperatur-, USV-, SMART- &amp;
                    Container-Ereignisse mit Live-Dry-Run.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('rule-engine')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Regel-Engine öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Reverse-Proxy &amp; ACME-TLS</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Caddy/Traefik/Nginx LAN- &amp; WAN-Routen, Wildcard-Zertifikate, mTLS &amp; Port-3000-Schutz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('proxy-acme')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Proxy &amp; ACME öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Database className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>SMB, NFSv4-ACL &amp; S3-Storage</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    SMB3-Multichannel, NFSv4-Rechtematrix sowie MinIO &amp; Garage WORM-Buckets.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('protocol-s3')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Protokoll &amp; S3 öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>RBAC, Zeit-Freigaben &amp; SFTP</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Mandanten-Rollen, ablaufende Share-Tokens &amp; isolierte sshd_config SFTP-Chroot-Jails.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('rbac-sftp')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  RBAC &amp; SFTP öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Systemd-Boot &amp; Journald</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Boot-Zeit-Wasserfall, Anomalie-Korrelation, journalctl-Filter &amp; Unit-Neustarts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('boot-journal')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Boot &amp; Journald öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Energie &amp; SMART-Burn-In</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Stromkosten-Rechner, HDD-Spindown, Wear-Prognose &amp; badblocks/SMART Burn-In-Labor.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('power-burnin')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Energie-Labor öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Box className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Self-Hosted App-Katalog &amp; GPU</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    One-Click Immich, Jellyfin, Ollama, Nextcloud &amp; Vaultwarden mit ZFS, QuickSync/VAAPI/NVENC &amp; Proxy.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('selfhosted-catalog')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  App-Katalog öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <FlaskConical className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>IOMMU &amp; VFIO-Passthrough</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    PCIe-Gruppen-Isolation für GPU/HBA, Container-Shared vs. Exklusiv-VFIO &amp; Boot-Schutz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('vfio-studio')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  VFIO-Studio öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Database className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>iSCSI &amp; NVMe-oF Block-Targets</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    ZVOL-LUNs, IQN/NQN-Subsysteme, CHAP-Auth &amp; Initiator-ACLs für Proxmox, ESXi &amp; Workstations.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('block-target')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Block-Target-Studio öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ArrowRightLeft className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Keepalived-VIP &amp; HA-Failover</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    2-Knoten VRRP-VIP, Split-Brain-Quorum-Schutz, keepalived.conf &amp; kontrollierter Failover-Drill.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('ha-failover')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  HA-Cockpit öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldAlert className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Ransomware-Canary &amp; Freeze</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Köderdateien, Entropie- &amp; Massen-Rename-Schwelle sowie automatischer ZFS readonly-Snapshot-Freeze.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('canary-freeze')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Canary-Wächter öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <GitBranch className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>GitHub-OTA-Updater &amp; Offline-ISO</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Mainline-/Stable-Check gegen itmkoeln/ArcNAS mit SHA-256-Prüfung, Offline-ISO-Link &amp; 1-Klick-Rollback.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('github-ota')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  OTA-Updater öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Rclone &amp; S3 Multi-Cloud-Sync</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Zero-Knowledge Crypt, Tag/Nacht-Bandbreiten-Zeitplan, Dry-Run &amp; systemd-Timer für S3/WebDAV/SFTP.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('rclone-cloud')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Multi-Cloud-Studio öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Box className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>KVM-Snapshots, Cloud-Init &amp; Kloning</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    FS-Quiesce/RAM-Snapshots, ZFS Thin-Clone &amp; gehärtetes Cloud-Init-YAML mit Ed25519/FIDO2-Key-Pflicht.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('kvm-snapshots')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  KVM-Snapshot-Studio öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Prometheus, Alertmanager &amp; OTel</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Scrape-Targets, prometheus.yml &amp; OTLP-Collector-YAML sowie HTTPS-Alertmanager-Testalarm-Drill.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('observability-stack')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Observability-Studio öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>FIDO2, OpenSSH-CA &amp; SIEM-Syslog</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    YubiKey/Nitrokey mit Aussperrschutz, Kurzzeit-SSH-Zertifikate (1–720h) &amp; RFC-5424 TLS/CEF SIEM-Export.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('zero-trust-siem')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Zero-Trust-Studio öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Interaktive Live-Topologie</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Laufwerke, Pools, Netzwerk, Docker &amp; KVM-VMs als klickbare Abhängigkeitskarte mit Impact-Trace &amp; SHA-256 Nachweis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('live-topology')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Live-Topologie öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Snapshot-Diff &amp; Dateisuche</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    ZFS/Btrfs Snapshot-Unterschiede durchsuchen und gelöschte Dateien sicher mit SHA-256 Nachweis wiederherstellen.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('snapshot-diff')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Snapshot-Diff öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Wartungs-Autopilot &amp; Ruhezeiten</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Autonome Scrubs, SMART-Tests und Selbstheilung mit Ruhezeiten-Planer und SMB/KVM I/O-Schutz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('maintenance-autopilot')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Autopilot öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Energie, Spindown &amp; PV-Last</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    HDD-Spindown, NVMe APST, CPU-Governor und Solar-PV-Überschuss-Steuerung für stromsparenden NAS-Betrieb.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('energy-pv')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Energie/PV öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Multi-NAS WireGuard-Mesh</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Mehrere ArctisOS-Hosts über WireGuard-Mesh prüfen und zentral per Canary-/Rolling-Update aktualisieren.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('fleet-mesh')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Flotten-Mesh öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>NVMe-SMART, PCIe &amp; ZFS-ARC</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    NVMe-Wear/TBW-Prognose, PCIe-Lane-Engpass-Audit und ZFS-ARC-/L2ARC-Feintuning mit modprobe-Export.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('hw-nvme-zfs')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  NVMe &amp; ZFS-ARC öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Search className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Lokale Volltextsuche (OCR/EXIF)</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    100 % lokale Offline-Suche für Fotos, PDFs und Freigaben mit sicherem Bereichs-Reindex.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('local-search')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Volltextsuche öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Familien- &amp; Team-Kontingente</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Rollenbasierte ZFS/Btrfs-Speicherlimits mit Soft-Limit-Warnungen und Schutz vor Admin-Aussperrung.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('family-quotas')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Kontingente öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Live-Aktivitäts-Zeitstrahl</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Globaler Live-Audit-Stream über Hardware-, Speicher-, Sicherheits- und Kontingent-Ereignisse.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('activity-timeline')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Zeitstrahl öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Kapazitäts-, Kosten- &amp; RAID-Planer</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Nettokapazität, 85-%-Reichweite, Stromkosten und 3-Jahres-TCO für ZFS-, Btrfs- &amp; mdadm-Ausbau.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('capacity-raid-planner')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Ausbau-Planer öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>GPU-Transcoding &amp; Passthrough</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    VA-API, NVIDIA NVENC, exklusives VFIO-KVM-Passthrough und SR-IOV vGPU-Zuweisungen steuern.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('gpu-passthrough')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  GPU-Studio öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Compose &amp; Reverse-Proxy Auto-TLS</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Caddy- und Nginx-HTTPS-Routen mit Let’s Encrypt, interner CA und sicherer LAN-Upstream-Prüfung.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('compose-proxy-tls')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Proxy-Studio öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Dual-NAS Failover &amp; Quorum</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Keepalived VIP, QDevice-/WireGuard-Quorum, Split-Brain-Fencing und bestätigte DR-Übungen.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('dual-nas-failover')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Failover-Studio öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Benachrichtigungs- &amp; Webhook-Router</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    ntfy, Matrix, Telegram, HTTPS-Webhooks und E-Mail mit Ruhezeiten-Regeln und HTTPS-Zielschutz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('webhook-router')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Webhook-Router öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldAlert className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Sicherheits-Härtung &amp; Intrusion-Wächter</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    SSH/SMB3-Härtung, Port-Prüfung, Fail2ban-Sperrliste mit Loopback-Schutz und SHA-256 Nachweis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('security-hardening')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Härtungs-Wächter öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>3-2-1-Backup &amp; Air-Gap-USB-Tresor</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    3-2-1-1-0 Backup-Matrix, verschlüsselte LUKS2-USB-Wechselplatten und Offsite-Prüfsummen-Rotation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('airgap-vault')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Air-Gap-Tresor öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ArrowRightLeft className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Festplattentausch &amp; NAS-Migration</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Geführter ZFS-Replace mit Boot-Disk-Schutz sowie Synology-, QNAP- und TrueNAS-Import.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('disk-migration')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Migrations-Assistent öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Performance- &amp; Netzwerk-Engpass</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    2.5/10GbE-Durchsatz, MTU, SMB3-Multichannel, ZFS-I/O-Wait und Container-RAM-Schutzgrenze.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('live-perf')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Engpass-Detektor öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Search className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Lokale Foto-, Medien- &amp; OCR-Pipeline</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    100 % lokale Foto-Deduplizierung, RAW-Vorschaubilder, PDF-OCR und FFmpeg-Integritätsprüfung.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('local-media-ocr')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Medien-Pipeline öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>ZFS-Verschlüsselung, TPM2 &amp; Key-Escrow</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Native ZFS AES-256-GCM Datasets, TPM2-PCR-Autounlock, Sperrsteuerung und Notfall-Key-Escrow.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('zfs-tpm-keyescrow')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  ZFS-TPM2-Studio öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Time-Machine-, Borg- &amp; Restic-Hub</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Endgeräte-Backups mit ZFS-Quotas, Client-Setup-Befehlen und Prüfsummen-Verifikation zentral steuern.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('client-backup-hub')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Client-Backup-Hub öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Heimnetz-DNS, Ad-Blocker &amp; DHCP</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Split-Horizon-DNS für .lan-Dienste, DNS-Blocklisten, DoT/DoH-Resolver und statische DHCP-Leases.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('lan-dns-adblock')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Heimnetz-DNS öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Box className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Lokale Registry, Pacman-Cache &amp; Git</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Lokale OCI-Container-Registry, Arch Pacman-LAN-Cache und Offline-Git-Spiegel mit SSRF-Schutz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('local-registry-mirror')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Registry &amp; Spiegel öffnen
                </button>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>KVM-Cloud-Init-Vorlagen &amp; Labor-Sandboxes</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    ZFS-Copy-on-Write Test-Klone, gehärtetes Cloud-Init-YAML, Rollback und Produktiv-VM-Schutz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('kvm-cloudinit-sandbox')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  KVM-Labor öffnen
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: COMPLIANCE, PRE-FLIGHT, RUNBOOKS & PASSPORT */}
          {activeTab === 'audit-ops' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Baseline-Compliance- &amp; Drift-Auditor</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                    Prüft 14 Kontrollen gegen Home-NAS, Studio-Produktion oder Zero-Trust-Audit mit SHA-256 Bericht.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('compliance-drift')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Compliance-Auditor starten
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <AlertTriangle className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Wartungsfenster- &amp; Pre-Flight-Gate</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                    8-Punkte-Risiko-Gate vor Kernel-Updates, ZFS-Upgrades oder Pool-Wartungen mit signierter Freigabe.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('preflight-gate')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Pre-Flight-Gate öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <BookOpen className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>Interaktive Notfall-Runbooks</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                    Geführte Störfall-Checklisten mit Arch-CLI-Befehlen für Pool-Degraded, USV-Notfall und Ransomware.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('incident-runbooks')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Notfall-Runbooks öffnen
                </button>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
                    <FileCheck2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>System-Übergabe-Pass (HTML / A4)</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                    Druckfähiger Familien- oder Admin-Notfallpass mit Datenschutz-Schwärzung und SHA-256 Siegel.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchTool('handover-passport')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                >
                  Übergabe-Pass erstellen
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
