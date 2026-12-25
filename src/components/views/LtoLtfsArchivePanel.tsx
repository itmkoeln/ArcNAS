import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Disc,
  FolderOpen,
  HardDriveUpload,
  Lock,
  Plus,
  RefreshCw,
  Rewind,
  Trash2,
  Upload,
} from 'lucide-react';
import { LtoCartridgeRecord, LtoLtfsStatus, NasState } from '../../types/nas';
import {
  fetchLiveLtoLtfsStatus,
  LiveConnectionMode,
  runLiveLtoLtfsAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LtoLtfsArchivePanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const LtoLtfsArchivePanel: React.FC<LtoLtfsArchivePanelProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<LtoLtfsStatus | null>(null);
  const [previewCartridges, setPreviewCartridges] = useState<LtoCartridgeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [wizardMode, setWizardMode] = useState<'cartridge' | 'archive'>('cartridge');
  const [step, setStep] = useState(0);

  // Wizard fields
  const [barcode, setBarcode] = useState('LTO8001L8');
  const [label, setLabel] = useState('Jahresarchiv-2026');
  const [generation, setGeneration] = useState<LtoCartridgeRecord['generation']>('LTO-8');
  const [worm, setWorm] = useState(false);
  const [sourcePath, setSourcePath] = useState(
    state.smbShares[0]?.path || state.pools.find((p) => p.mountpoint !== '/')?.mountpoint || '/mnt/tank/daten'
  );
  const [driveMountBarcode, setDriveMountBarcode] = useState('LTO8001L8');

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await fetchLiveLtoLtfsStatus(adminToken);
      setStatus(res);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  }, [adminToken, connectionMode, onRequireAuth]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const drives = status?.drives || [];
  const cartridges = connectionMode === 'live-host' ? status?.cartridges || [] : previewCartridges;

  const execAction = async (params: Parameters<typeof runLiveLtoLtfsAction>[1]) => {
    if (connectionMode !== 'live-host') {
      if (params.action === 'register-cartridge') {
        const capMap: Record<string, number> = { 'LTO-5': 1.5, 'LTO-6': 2.5, 'LTO-7': 6, 'LTO-8': 12, 'LTO-9': 18 };
        setPreviewCartridges((prev) => [
          {
            id: `lto-${Date.now().toString(36)}`,
            barcode: (params.barcode || 'LTO8001L8').toUpperCase(),
            label: params.label || 'LTO-Archiv',
            generation: (params.generation as LtoCartridgeRecord['generation']) || 'LTO-8',
            worm: Boolean(params.worm),
            capacityTb: capMap[params.generation || 'LTO-8'] || 12,
            usedGb: 0,
            location: 'vault-offline',
            lastArchiveAt: null,
            sha256ManifestCount: 0,
          },
          ...prev,
        ]);
      } else if (params.action === 'delete-cartridge') {
        setPreviewCartridges((prev) => prev.filter((c) => c.id !== params.id));
      } else if (params.action === 'archive-job') {
        setPreviewCartridges((prev) =>
          prev.map((c) =>
            c.barcode === params.barcode
              ? { ...c, lastArchiveAt: new Date().toISOString(), lastSourcePath: params.sourcePath, sha256ManifestCount: c.sha256ManifestCount + 1 }
              : c
          )
        );
      }
      setShowWizard(false);
      onNotify(`LTO/LTFS Aktion "${params.action}" ausgeführt.`);
      return;
    }

    setBusy(true);
    try {
      const res = await runLiveLtoLtfsAction(adminToken, params);
      onNotify(res.message);
      setShowWizard(false);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'LTO/LTFS-Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const cartridgeSteps = [
    {
      id: 'id',
      title: 'Band-Barcode & Generation',
      description: 'LTO-5 bis LTO-9 Inventar',
      canProceed: /^[A-Za-z0-9_-]{2,32}$/.test(barcode.trim()),
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Barcode / Band-ID</label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Bezeichnung</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {(['LTO-5', 'LTO-6', 'LTO-7', 'LTO-8', 'LTO-9'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGeneration(g)}
                className={`py-2 rounded-lg border text-xs font-semibold ${
                  generation === g
                    ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:border-[#4CC2FF] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer">
            <input type="checkbox" checked={worm} onChange={(e) => setWorm(e.target.checked)} className="mt-0.5" />
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">WORM-Medium (Write Once Read Many)</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Markiert die Kassette als physisch unveränderliches Langzeit-Archivband.
              </div>
            </div>
          </label>
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Katalog-Eintrag prüfen',
      description: 'In Band-Inventar aufnehmen',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Barcode', value: barcode, mono: true },
            { label: 'Archiv-Label', value: label },
            { label: 'Generation', value: generation },
            { label: 'WORM-Schutz', value: worm ? 'Ja (Unveränderlich)' : 'Nein (RW LTFS)' },
          ]}
        />
      ),
    },
  ];

  const archiveSteps = [
    {
      id: 'target-tape',
      title: 'Ziel-Band wählen',
      description: 'LTFS-Kassette aus Katalog',
      canProceed: Boolean(barcode.trim()),
      content: (
        <div className="space-y-3">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Ziel-Barcode</label>
          {cartridges.length > 0 ? (
            <select
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            >
              {cartridges.map((c) => (
                <option key={c.id} value={c.barcode}>
                  {c.barcode} — {c.label} ({c.generation})
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          )}
        </div>
      ),
    },
    {
      id: 'source',
      title: 'Quell-Ordner & Verifikation',
      description: 'Freigabe + SHA-256-Manifest',
      canProceed: sourcePath.trim().startsWith('/'),
      content: (
        <div className="space-y-3">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Zu archivierender NAS-Ordner
          </label>
          <input
            type="text"
            value={sourcePath}
            onChange={(e) => setSourcePath(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
          />
          {state.smbShares.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {state.smbShares.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSourcePath(s.path)}
                  className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300"
                >
                  {s.name} ({s.path})
                </button>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'confirm',
      title: 'Zusammenfassung',
      description: 'LTFS-Archivjob starten',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Ziel-Kassette', value: barcode, mono: true },
            { label: 'Quellpfad', value: sourcePath, mono: true },
            { label: 'Dateisystem', value: 'LTFS (POSIX /mnt/ltfs)' },
            { label: 'Integrität', value: 'SHA-256 Prüfsummen-Manifest' },
          ]}
        />
      ),
    },
  ];

  const ltoWormCount = cartridges.filter((c) => c.worm).length;
  const ltoTotalTb = cartridges.reduce((sum, c) => sum + c.capacityTb, 0);

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="LTO-Bandarchiv & LTFS-Langzeit-Studio"
        subtitle="SAS/FC LTO-5 bis LTO-9 Bandlaufwerke, POSIX-LTFS-Mount (/mnt/ltfs), WORM-Inventar und SHA-256-Archivmanifeste."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-lto-ltfs-archive-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — LTO/LTFS Bandarchiv Prüfbericht',
            `Erkannte Laufwerke: ${drives.length}`,
            `Registrierte Kassetten: ${cartridges.length} (${ltoWormCount} WORM, ${ltoTotalTb.toFixed(1)} TB Nennkapazität)`,
            ...cartridges.map(
              (c) => `- ${c.barcode} (${c.generation}, ${c.capacityTb} TB${c.worm ? ', WORM' : ''}): ${c.label} · Manifeste: ${c.sha256ManifestCount}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'LTO-Laufwerke',
            value: String(drives.length),
            sublabel: drives.some((d) => d.ltfsMounted) ? 'LTFS gemountet' : 'SAS/FC bereit',
            tone: drives.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'Band-Inventar',
            value: `${cartridges.length} Bänder`,
            sublabel: `${ltoTotalTb.toFixed(1)} TB Nennkapazität`,
          },
          {
            label: 'WORM-Schutz',
            value: String(ltoWormCount),
            sublabel: 'Write-Once Medien',
            tone: ltoWormCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'Standard-Band',
            value: generation,
            sublabel: driveMountBarcode,
          },
        ]}
        templates={[
          {
            id: 'tpl-lto-worm',
            title: 'LTO-8 WORM-Jahresarchiv registrieren',
            description: 'Öffnet den Kassetten-Assistenten vorkonfiguriert für ein unveränderliches 12-TB-Jahresarchiv.',
            actionLabel: 'WORM-Band anlegen',
            onApply: () => {
              setBarcode('LTO8W01L8');
              setLabel('WORM-Jahresarchiv-2026');
              setGeneration('LTO-8');
              setWorm(true);
              setWizardMode('cartridge');
              setStep(0);
              setShowWizard(true);
            },
          },
          {
            id: 'tpl-lto-9',
            title: 'LTO-9 18 TB Medien-Archiv',
            description: 'Registriert eine LTO-9-Kassette (18 TB nativ) für Rohdaten, Fotos und Video-Master.',
            actionLabel: 'LTO-9 anlegen',
            onApply: () => {
              setBarcode('LTO9M01L9');
              setLabel('Medien-Master-Archiv');
              setGeneration('LTO-9');
              setWorm(false);
              setWizardMode('cartridge');
              setStep(0);
              setShowWizard(true);
            },
          },
          {
            id: 'tpl-lto-archive-job',
            title: 'LTFS-Archivjob mit SHA-256-Manifest',
            description: 'Startet den geführten Archiv-Job zur verifizierten Sicherung eines NAS-Ordners auf Band.',
            actionLabel: 'Archivjob öffnen',
            onApply: () => {
              setWizardMode('archive');
              setStep(0);
              setShowWizard(true);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-lto-lsscsi',
            title: 'SAS/FC Bandlaufwerke erkennen',
            description: 'Listet angeschlossene SCSI-Tape-Laufwerke samt /dev/nst* und /dev/sg* Geräten.',
            command: 'lsscsi -g | grep -i tape',
          },
          {
            id: 'chk-lto-mt',
            title: 'Bandlaufwerk-Status abfragen',
            description: 'Prüft eingelegte Kassette, Schreibschutz und Bandposition über mt-st.',
            command: 'mt -f /dev/nst0 status',
          },
          {
            id: 'chk-lto-mount',
            title: 'LTFS-Dateisystem einhängen',
            description: 'Mountet das eingelegte LTFS-Band als POSIX-Verzeichnis unter /mnt/ltfs.',
            command: 'ltfs -o devname=/dev/nst0 /mnt/ltfs',
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            LTO-Band- &amp; LTFS-Archiv-Manager
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Direktes Einbinden von LTO-5+ Bändern per Linear Tape File System (/mnt/ltfs), Bandlaufwerks-Steuerung (mt) und Offline-/WORM-Barcode-Inventar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Scan
          </button>
          <button
            type="button"
            onClick={() => {
              setWizardMode('archive');
              setStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10"
          >
            <HardDriveUpload className="w-3.5 h-3.5" />
            Archiv-Job-Assistent
          </button>
          <button
            type="button"
            onClick={() => {
              setWizardMode('cartridge');
              setStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Band registrieren
          </button>
        </div>
      </div>

      {/* Detected LTO Drives */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Disc className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Angeschlossene SAS/FC LTO-Laufwerke ({drives.length})
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span>LTFS-Mount-Barcode:</span>
            <input
              type="text"
              value={driveMountBarcode}
              onChange={(e) => setDriveMountBarcode(e.target.value.toUpperCase())}
              className="w-28 px-2 py-0.5 font-mono rounded border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
        {drives.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
            Aktuell kein physisches SAS/FC LTO-Laufwerk (`/dev/nst*`) angeschlossen. Du kannst dennoch dein Offline-Band-Inventar und Archiv-Vorlagen verwalten.
          </div>
        ) : (
          <div className="space-y-2.5">
            {drives.map((d) => (
              <div
                key={d.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {d.vendor} {d.model} ({d.generation})
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {d.devicePath} · {d.genericScsiPath}
                    {d.ltfsMounted && d.mountpoint ? ` · LTFS: ${d.mountpoint}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {d.ltfsMounted ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => execAction({ action: 'unmount-ltfs', devicePath: d.devicePath })}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-amber-500/40 text-amber-600 dark:text-amber-300"
                    >
                      LTFS Aushängen
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        execAction({ action: 'mount-ltfs', devicePath: d.devicePath, barcode: driveMountBarcode })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#0067C0] text-white"
                    >
                      <FolderOpen className="w-3.5 h-3.5" /> LTFS Einhängen
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => execAction({ action: 'rewind', devicePath: d.devicePath })}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
                  >
                    <Rewind className="w-3 h-3" /> Spulen
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => execAction({ action: 'eject', devicePath: d.devicePath })}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
                  >
                    <Upload className="w-3 h-3" /> Auswerfen
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cartridge Catalog */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          LTO-Band-Inventar &amp; Air-Gapped Tresor ({cartridges.length})
        </div>
        {cartridges.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            Noch keine LTO-Kassetten im Katalog registriert.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {cartridges.map((c) => (
              <div
                key={c.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10 flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">{c.barcode}</span>
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      {c.generation} ({c.capacityTb} TB)
                    </span>
                    {c.worm && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        <Lock className="w-2.5 h-2.5" /> WORM
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300">{c.label}</div>
                  <div className="text-[11px] text-slate-500">
                    SHA-256-Manifeste: {c.sha256ManifestCount}
                    {c.lastSourcePath ? ` · Quelle: ${c.lastSourcePath}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => execAction({ action: 'delete-cartridge', id: c.id })}
                  className="p-1.5 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title={wizardMode === 'cartridge' ? 'LTO-Band-Registrierungs-Assistent' : 'LTFS-Archiv-Job-Assistent'}
          subtitle="Linear Tape File System & Offline-Archivierung"
          icon={<Archive className="w-4 h-4" />}
          steps={wizardMode === 'cartridge' ? cartridgeSteps : archiveSteps}
          currentStep={step}
          onStepChange={setStep}
          onCancel={() => setShowWizard(false)}
          onFinish={() =>
            wizardMode === 'cartridge'
              ? execAction({ action: 'register-cartridge', barcode, label, generation, worm })
              : execAction({ action: 'archive-job', barcode, sourcePath })
          }
          finishLabel={wizardMode === 'cartridge' ? 'Band registrieren' : 'Archiv-Job starten'}
          isSubmitting={busy}
        />
      )}
    </div>
  );
};
