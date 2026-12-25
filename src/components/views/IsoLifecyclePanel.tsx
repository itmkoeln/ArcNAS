import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Disc,
  FileCheck2,
  FolderSync,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  Usb,
  Play,
  Terminal,
} from 'lucide-react';
import {
  fetchLiveIsoDriftAndUsb,
  fetchLiveIsoJobStatus,
  fetchLiveIsoLifecycleStatus,
  IsoBackgroundJobStatus,
  IsoDriftAndUsbStatus,
  IsoLifecycleStatus,
  LiveConnectionMode,
  runLiveIsoLifecycleAction,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface IsoLifecyclePanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_ISO_LIFECYCLE: IsoLifecycleStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  apiVersion: '3.10.0',
  codename: 'Norda Tetrao',
  freeSpaceGb: { varLib: 142.8, tmp: 15.6 },
  tools: [
    { pkg: 'archiso', installed: true, version: '82-1' },
    { pkg: 'squashfs-tools', installed: true, version: '4.6.1-2' },
    { pkg: 'kexec-tools', installed: true, version: '2.0.29-1' },
    { pkg: 'grub', installed: true, version: '2:2.12-3' },
    { pkg: 'dosfstools', installed: true, version: '4.2-5' },
  ],
  allPrereqsReady: true,
  rootFs: { supported: true, fsType: 'btrfs', source: '/dev/nvme0n1p2[/@]' },
  latestStableFailbackBe: 'arctis-pre-pacman-20261218-031500',
  failbackArmed: false,
  stagedManifest: {
    generatedAt: new Date().toISOString(),
    arctisVersion: '2.76.0',
    codename: 'Polusa Albatroso',
    runningKernel: '6.12.7-arch1-1',
    rootFsType: 'btrfs',
    rootUuid: 'eb7fa663-d2df-4767-92d9-a442d61651f0',
    latestStableFailbackBe: 'arctis-pre-pacman-20261218-031500',
    grubSlot42Armed: false,
  },
  staleWorkDirs: [],
  staleWorkMb: 0,
  artifacts: [
    {
      dir: '/var/lib/arctisos/iso',
      name: 'arctisos-2.76.0-x86_64.iso',
      sizeMb: 1482.4,
      modifiedAt: new Date().toISOString(),
      hasSha256Sidecar: true,
      expectedSha256: '4f9b7e21d8c3a5019f6a0b42c1129f7e3c4a91b2d8e4f1a0c2b3d4e5f6a7b8c9',
    },
  ],
};

const PREVIEW_ISO_DRIFT: IsoDriftAndUsbStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  hostVersion: '2.76.0',
  hostKernel: '6.12.7-arch1-1',
  zfsVersion: 'zfs-2.2.7-1',
  manifestVersion: '2.75.0',
  manifestKernel: '6.12.4-arch1-1',
  manifestGeneratedAt: new Date(Date.now() - 12 * 86400000).toISOString(),
  drifted: true,
  reasons: [
    'ArctisOS-Version abweichend (Host v2.76.0 vs. Manifest v2.75.0).',
    'Kernel-Drift erkannt (Host 6.12.7-arch1-1 vs. Manifest 6.12.4-arch1-1).',
  ],
  usbTargets: [
    {
      device: '/dev/sdc',
      name: 'sdc',
      model: 'SanDisk Ultra Fit 64GB',
      size: '58.4G',
      transport: 'usb',
      mountedAt: '/run/media/ventoy',
    },
  ],
};

export const IsoLifecyclePanel: React.FC<IsoLifecyclePanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<IsoLifecycleStatus | null>(() =>
    isLive ? null : PREVIEW_ISO_LIFECYCLE
  );
  const [drift, setDrift] = useState<IsoDriftAndUsbStatus | null>(() =>
    isLive ? null : PREVIEW_ISO_DRIFT
  );
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isoJob, setIsoJob] = useState<IsoBackgroundJobStatus | null>(null);
  const [flashTargetDev, setFlashTargetDev] = useState<string>('');
  const [flashIsoKey, setFlashIsoKey] = useState<string>('');
  const [flashConfirmText, setFlashConfirmText] = useState<string>('');
  const [lastHashResult, setLastHashResult] = useState<{
    filename: string;
    computedSha256: string;
    matched: boolean;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_ISO_LIFECYCLE);
      setDrift(PREVIEW_ISO_DRIFT);
      return;
    }
    if (!adminToken) {
      setError('Admin-Anmeldung erforderlich, um den Live ISO-Lifecycle vom Host abzurufen.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, driftData, jobData] = await Promise.all([
        fetchLiveIsoLifecycleStatus(adminToken),
        fetchLiveIsoDriftAndUsb(adminToken).catch(() => null),
        fetchLiveIsoJobStatus(adminToken).catch(() => null),
      ]);
      setStatus(data);
      if (driftData) setDrift(driftData);
      if (jobData) setIsoJob(jobData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ISO-Lifecycle konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!isLive || !adminToken || !isoJob?.running) return;
    const timer = window.setInterval(async () => {
      try {
        const next = await fetchLiveIsoJobStatus(adminToken);
        setIsoJob(next);
        if (!next.running) {
          void loadStatus();
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isLive, adminToken, isoJob?.running, loadStatus]);

  const executeAction = async (
    actionKey: string,
    payload: Record<string, unknown>,
    previewMessage: string
  ) => {
    if (!isLive) {
      if (payload.action === 'start_iso_build') {
        setIsoJob({
          ok: true,
          running: false,
          kind: 'build_iso',
          target: '/var/lib/arctisos/iso',
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
          exitCode: 0,
          message: 'Live Rescue-ISO erfolgreich gebaut & SHA-256 signiert (Vorschau).',
          logLines: [
            '[ArctisOS] Starte mkarchiso mit Profil /var/lib/arctisos/iso/archiso-profile → /var/lib/arctisos/iso',
            '[mkarchiso] Erzeuge SquashFS Root-Image (zstd)...',
            '[SHA-256] 4f9b7e21d8c3a501...  arctisos-2.76.0-x86_64.iso',
          ],
        });
      } else if (payload.action === 'flash_iso_to_usb') {
        setIsoJob({
          ok: true,
          running: false,
          kind: 'flash_usb',
          target: `${payload.name} → ${payload.device}`,
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
          exitCode: 0,
          message: `Rescue-ISO "${payload.name}" sicher auf ${payload.device} geschrieben (Vorschau).`,
          logLines: [
            `[USB-Guard] Verifiziert: ${payload.device} (rm=1, tran=usb, kein System-Mount)`,
            `[dd] Schreibe ${payload.name} → ${payload.device} (bs=4M, conv=fsync)...`,
            '[OK] USB-Rescue-Stick ist bootbereit.',
          ],
        });
        setFlashConfirmText('');
      }
      onNotify(previewMessage);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction(actionKey);
    setError(null);
    try {
      const res = await runLiveIsoLifecycleAction(adminToken, payload);
      if (res.status) setStatus(res.status);
      if (res.job) setIsoJob(res.job);
      if (res.verification) {
        setLastHashResult({
          filename: res.verification.filename,
          computedSha256: res.verification.computedSha256,
          matched: res.verification.matched,
        });
      }
      if (payload.action === 'flash_iso_to_usb') setFlashConfirmText('');
      onNotify(res.message || previewMessage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aktion fehlgeschlagen.';
      setError(msg);
      onNotify(msg);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-100 dark:border-white/[0.08]">
        <DualViewStudioBanner
          title="Live ISO-Lifecycle, Rescue-Manifest & USB-Flash Studio"
          subtitle="Archiso-Build-Werkzeuge, Kernel-/Version-Drift-Erkennung, SHA-256-Verifikation & sicherer USB-Rescue-Stick"
          versionTag="v3.10.0 Norda Tetrao"
          mode={viewMode}
          onModeChange={setViewMode}
          kpis={[
            {
              label: 'ISO-Artefakte',
              value: String(status?.artifacts.length ?? 0),
              sublabel:
                status && status.freeSpaceGb.varLib !== null
                  ? `${status.freeSpaceGb.varLib.toFixed(0)} GB frei`
                  : '—',
            },
            {
              label: 'Manifest-Drift',
              value: drift?.drifted ? 'Drift erkannt' : 'Synchron',
              sublabel: drift?.hostKernel ?? 'Arch Kernel',
              tone: drift?.drifted ? 'warn' : 'ok',
            },
            {
              label: 'Build-Pakete',
              value: status?.allPrereqsReady ? 'Komplett' : 'Prüfen',
              sublabel: `${status?.tools.filter((t) => t.installed).length ?? 0}/${status?.tools.length ?? 0} Tools`,
              tone: status?.allPrereqsReady ? 'ok' : 'warn',
            },
            {
              label: 'USB-Ziele',
              value: String(drift?.usbTargets.length ?? 0),
              sublabel: isLive ? 'Live-Host' : 'Vorschau',
            },
          ]}
          templates={[
            {
              id: 'tpl-iso-manifest',
              title: 'Live-Failback-Manifest neu schreiben',
              description: 'Synchronisiert Kernel-Version, Root-UUID und GRUB Slot 42 im Manifest.',
              actionLabel: 'Manifest schreiben',
              onApply: () =>
                void executeAction(
                  'stage_manifest',
                  { action: 'stage_manifest' },
                  'Live-Failback-Manifest aktualisiert (Vorschau).'
                ),
            },
            {
              id: 'tpl-iso-build',
              title: 'Aktuelles Rescue-ISO bauen',
              description: 'Startet mkarchiso im Hintergrund mit automatischer SHA-256-Signatur.',
              actionLabel: 'ISO-Build starten',
              onApply: () =>
                void executeAction(
                  'start_iso_build',
                  { action: 'start_iso_build' },
                  'Live Rescue-ISO-Build gestartet (Vorschau).'
                ),
            },
            {
              id: 'tpl-iso-cleanup',
              title: 'Verwaiste Build-Ordner prüfen',
              description: 'Aktualisiert freien Platz unter /var/lib/arctisos/iso und /tmp.',
              actionLabel: 'Status laden',
              onApply: () => {
                void loadStatus();
                onNotify('ISO-Lifecycle- & Drift-Status aktualisiert.');
              },
            },
          ]}
          expertChecks={[
            {
              id: 'cli-iso-sha',
              title: 'ISO-Artefakte & SHA-256-Sidecars prüfen',
              description: 'Verifiziert vorhandene Rescue-ISOs gegen ihre .sha256-Prüfsummen.',
              command: 'cd /var/lib/arctisos/iso && sha256sum -c *.sha256 2>/dev/null || ls -lh',
            },
            {
              id: 'cli-iso-usb',
              title: 'Wechseldatenträger (USB) sicher identifizieren',
              description: 'Listet ausschließlich entfernbare USB-Medien (RM=1) vor einem dd-Flash.',
              command: 'lsblk -o NAME,RM,TRAN,SIZE,MODEL,MOUNTPOINTS | grep -E "NAME|usb"',
            },
            {
              id: 'cli-iso-archiso',
              title: 'Archiso-, SquashFS- & kexec-Version prüfen',
              description: 'Stellt sicher, dass alle ISO-Build-Abhängigkeiten installiert sind.',
              command: 'pacman -Q archiso squashfs-tools kexec-tools grub dosfstools 2>/dev/null || true',
            },
          ]}
          reportFilename="arctisos-iso-lifecycle-audit.txt"
          buildReportText={() =>
            [
              'ArctisOS v3.10.0 Norda Tetrao — Live ISO Lifecycle & Drift Audit',
              `Artefakte: ${status?.artifacts.length ?? 0} | Drift: ${drift?.drifted ? 'JA' : 'NEIN'} | USB-Ziele: ${drift?.usbTargets.length ?? 0}`,
              ...(drift?.reasons || []),
            ].join('\n')
          }
          onNotify={onNotify}
        />
      </div>
      <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Disc className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Live ISO-Lifecycle &amp; Rescue-Manifest-Studio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isLive
              ? 'Prüft Host-Build-Pakete, SHA-256-Prüfsummen bestehender ISOs und schreibt das Live-Failback-Manifest für In-Place-Updates.'
              : 'Vorschau-Ansicht — im Live-Betrieb direkt mit /var/lib/arctisos/iso und pacman-Build-Werkzeugen gekoppelt.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null || Boolean(isoJob?.running)}
            onClick={() =>
              executeAction(
                'start_iso_build',
                { action: 'start_iso_build' },
                'Live Rescue-ISO-Build (mkarchiso) gestartet (Vorschau).'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] hover:opacity-95 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {isoJob?.running && isoJob.kind === 'build_iso' ? 'ISO-Build läuft...' : 'Live Rescue-ISO bauen'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              executeAction(
                'stage_rescue_manifest',
                { action: 'stage_rescue_manifest' },
                'Rescue- & In-Place-Manifest lokal simuliert aktualisiert.'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FolderSync className="w-3.5 h-3.5" />
            Rescue-Manifest schreiben
          </button>
          {status && status.staleWorkDirs.length > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                executeAction(
                  'cleanup_old_iso_work',
                  { action: 'cleanup_old_iso_work' },
                  'Archiso-Temp-Verzeichnisse bereinigt.'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Temp bereinigen ({status.staleWorkMb} MB)
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={loadStatus}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {error && (
        <div className="px-6 py-3 bg-red-50/70 dark:bg-red-950/30 border-b border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          {!adminToken && isLive && onRequireAuth && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-2.5 py-1 font-semibold bg-red-600 text-white rounded-md whitespace-nowrap shrink-0"
            >
              Anmelden
            </button>
          )}
        </div>
      )}

      {status && (
        <div className="p-6 space-y-5">
          {/* 4-column metric strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Build-Werkzeuge</div>
              <div className="text-sm font-semibold mt-0.5 flex items-center gap-1.5 text-slate-900 dark:text-white">
                {status.allPrereqsReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span className="font-mono tabular-nums">
                  {status.tools.filter((t) => t.installed).length}/{status.tools.length} bereit
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                {status.tools.map((t) => `${t.pkg}${t.installed ? '' : ' (fehlt)'}`).join(' · ')}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Freier Build-Speicher</div>
              <div className="text-sm font-mono tabular-nums font-semibold mt-0.5 text-slate-900 dark:text-white flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-slate-400 shrink-0" />
                {status.freeSpaceGb.varLib !== null ? `${status.freeSpaceGb.varLib} GB` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                /tmp: {status.freeSpaceGb.tmp !== null ? `${status.freeSpaceGb.tmp} GB frei` : '—'}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Auto-Detect Failback-BE</div>
              <div className="text-sm font-mono font-semibold mt-0.5 text-slate-900 dark:text-white truncate">
                {status.latestStableFailbackBe || 'Noch kein Snapshot'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Root-FS: {status.rootFs.fsType.toUpperCase()} · Slot 42:{' '}
                {status.failbackArmed ? 'Scharf' : 'Standby'}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Staged Rescue-Manifest</div>
              <div className="text-sm font-semibold mt-0.5 text-slate-900 dark:text-white flex items-center gap-1.5">
                {status.stagedManifest ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-mono">v{status.stagedManifest.arctisVersion || status.apiVersion}</span>
                  </>
                ) : (
                  <span className="text-slate-500">Nicht erzeugt</span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                {status.stagedManifest?.rootUuid
                  ? `UUID ${status.stagedManifest.rootUuid.slice(0, 14)}…`
                  : 'Klick auf „Rescue-Manifest schreiben“'}
              </div>
            </div>
          </div>

          {lastHashResult && (
            <div
              className={`px-4 py-2.5 rounded-lg border text-xs font-mono flex flex-wrap items-center justify-between gap-2 ${
                lastHashResult.matched
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                  : 'border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 text-red-800 dark:text-red-300'
              }`}
            >
              <span>
                {lastHashResult.matched ? 'SHA-256 OK' : 'SHA-256 ABWEICHUNG'} · {lastHashResult.filename}
              </span>
              <span className="truncate">{lastHashResult.computedSha256}</span>
            </div>
          )}

          {/* Host ISO artifacts table */}
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
              Erkannte ISO- &amp; Bundle-Artefakte auf dem Host ({status.artifacts.length})
            </div>
            {status.artifacts.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 border-t border-slate-100 dark:border-white/[0.08]">
                Keine ISO- oder Archiv-Dateien in <span className="font-mono">/var/lib/arctisos/iso</span> oder{' '}
                <span className="font-mono">/opt/arctisos-iso</span> gefunden. Erstelle ein Paket über den Builder unten.
              </div>
            ) : (
              <div className="overflow-x-auto border-t border-slate-100 dark:border-white/[0.08]">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500 border-b border-slate-100 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Datei &amp; Pfad</th>
                      <th className="py-2 px-4 font-medium text-right">Größe</th>
                      <th className="py-2 px-4 font-medium">SHA-256 Sidecar</th>
                      <th className="py-2 pl-4 font-medium text-right">Integrität</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                    {status.artifacts.map((art) => (
                      <tr key={`${art.dir}/${art.name}`} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-4">
                          <div className="font-mono font-medium text-slate-900 dark:text-white">{art.name}</div>
                          <div className="text-[11px] font-mono text-slate-500">{art.dir}</div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {art.sizeMb >= 1024 ? `${(art.sizeMb / 1024).toFixed(2)} GB` : `${art.sizeMb} MB`}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {art.hasSha256Sidecar && art.expectedSha256
                            ? `${art.expectedSha256.slice(0, 16)}…`
                            : 'Noch nicht erzeugt'}
                        </td>
                        <td className="py-2.5 pl-4 text-right">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              executeAction(
                                `sha:${art.name}`,
                                { action: 'verify_iso_checksum', dir: art.dir, name: art.name },
                                `SHA-256 für ${art.name} verifiziert.`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            SHA-256 prüfen
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* v2.75.0 ISO-Drift-Wächter & Erkannte Rescue-USB-Ziele */}
          {drift && (
            <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  {drift.drifted ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  Rescue-ISO Drift-Wächter
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Host: v{drift.hostVersion} · Kernel {drift.hostKernel}
                  {drift.zfsVersion ? ` · ${drift.zfsVersion}` : ''}
                </div>
                {drift.drifted ? (
                  <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-300 mt-1">
                    {drift.reasons.map((r) => (
                      <li key={r}>· {r}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">
                    Rescue-ISO-Manifest ist synchron mit dem laufenden Host-Kernel &amp; Systemstand.
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Usb className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Erkannte USB-Rescue-Datenträger &amp; Guarded Flasher ({drift.usbTargets.length})
                </div>
                {drift.usbTargets.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    Kein Wechseldatenträger (USB/Ventoy) am Host angeschlossen.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border-t border-slate-100 dark:border-white/[0.07]">
                      {drift.usbTargets.map((u) => (
                        <div key={u.device} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-slate-900 dark:text-white">
                              {u.device}
                            </span>{' '}
                            <span className="text-slate-500 dark:text-slate-400">{u.model}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] tabular-nums text-slate-500">
                              {u.size} {u.mountedAt ? `· ${u.mountedAt}` : '· frei'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setFlashTargetDev(u.device);
                                const firstIso = status.artifacts.find((a) => a.name.endsWith('.iso'));
                                if (firstIso && !flashIsoKey) {
                                  setFlashIsoKey(`${firstIso.dir}::${firstIso.name}`);
                                }
                              }}
                              className="px-2 py-0.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                            >
                              Als Ziel wählen
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {flashTargetDev && (
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-amber-300/60 dark:border-amber-700/50 space-y-2">
                        <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          USB-Rescue-Stick beschreiben ({flashTargetDev}) — System- &amp; RAID-Platten sind hardwareseitig gesperrt
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={flashIsoKey}
                            onChange={(e) => setFlashIsoKey(e.target.value)}
                            className="flex-1 min-w-[160px] px-2 py-1 text-xs font-mono rounded bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
                          >
                            <option value="">ISO-Datei wählen...</option>
                            {status.artifacts
                              .filter((a) => a.name.endsWith('.iso'))
                              .map((a) => (
                                <option key={`${a.dir}::${a.name}`} value={`${a.dir}::${a.name}`}>
                                  {a.name}
                                </option>
                              ))}
                          </select>
                          <input
                            type="text"
                            value={flashConfirmText}
                            onChange={(e) => setFlashConfirmText(e.target.value)}
                            placeholder={`Zur Freigabe "${flashTargetDev}" tippen`}
                            className="w-44 px-2 py-1 text-xs font-mono rounded bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={
                              busyAction !== null ||
                              Boolean(isoJob?.running) ||
                              !flashIsoKey ||
                              flashConfirmText.trim() !== flashTargetDev
                            }
                            onClick={() => {
                              const [dir, name] = flashIsoKey.split('::');
                              void executeAction(
                                'flash_iso_to_usb',
                                {
                                  action: 'flash_iso_to_usb',
                                  dir,
                                  name,
                                  device: flashTargetDev,
                                  confirmDevice: flashConfirmText.trim(),
                                },
                                `Rescue-ISO "${name}" sicher auf ${flashTargetDev} geschrieben (Vorschau).`
                              );
                            }}
                            className="px-3 py-1 text-xs font-semibold rounded bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40 whitespace-nowrap"
                          >
                            Auf USB flashen
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* v2.76.0 Live ISO-Build / USB-Flash Background Job Console */}
          {isoJob && (isoJob.running || isoJob.logLines.length > 0) && (
            <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  {isoJob.kind === 'flash_usb' ? 'USB-Flash-Protokoll' : 'Live mkarchiso Build-Protokoll'}
                  {isoJob.running && (
                    <span className="font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">· läuft</span>
                  )}
                </span>
                <span className="font-mono text-[11px] text-slate-500">{isoJob.message}</span>
              </div>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-44 whitespace-pre-wrap">
                {isoJob.logLines.join('\n')}
              </pre>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
