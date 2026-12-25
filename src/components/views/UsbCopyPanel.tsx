import React, { useEffect, useState } from 'react';
import {
  Usb,
  RefreshCw,
  Play,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Camera,
  FileText,
  FolderSync,
  HardDrive,
  AlertTriangle,
} from 'lucide-react';
import { NasState, UsbCopyConfig, UsbCopyRule } from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface UsbCopyPanelProps {
  state: NasState;
  onUpdateUsbCopy: (cfg: UsbCopyConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

interface DetectedUsbDevice {
  devicePath: string;
  name: string;
  label: string;
  uuid: string;
  model: string;
  bus: string;
  fsType: string;
  sizeGb: number;
  mountpoint: string | null;
}

const DEFAULT_USB_COPY: UsbCopyConfig = {
  enabled: false,
  autoStartOnPlug: true,
  autoEjectAfterCopy: true,
  rules: [],
  history: [],
};

const PREVIEW_DEVICES: DetectedUsbDevice[] = [
  {
    devicePath: '/dev/sde1',
    name: 'sde1',
    label: 'EOS_DIGITAL',
    uuid: 'A1B2-C3D4',
    model: 'SanDisk Extreme PRO SDXC',
    bus: 'SD-Karte',
    fsType: 'exfat',
    sizeGb: 128,
    mountpoint: null,
  },
];

export const UsbCopyPanel: React.FC<UsbCopyPanelProps> = ({
  state,
  onUpdateUsbCopy,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [draft, setDraft] = useState<UsbCopyConfig>(state.usbCopy || DEFAULT_USB_COPY);
  const [devices, setDevices] = useState<DetectedUsbDevice[]>(
    connectionMode === 'live-host' ? [] : PREVIEW_DEVICES
  );
  const [udevInstalled, setUdevInstalled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [runningDev, setRunningDev] = useState<string | null>(null);

  // Quick copy options for manual 1-click copy
  const [quickTarget, setQuickTarget] = useState('/srv/fotos/usb-import');
  const [quickSortYm, setQuickSortYm] = useState(true);
  const [quickFilter, setQuickFilter] = useState<'all' | 'photos-videos' | 'documents'>('photos-videos');
  const [quickSha, setQuickSha] = useState(true);
  const [quickEject, setQuickEject] = useState(true);

  useEffect(() => {
    if (state.usbCopy) {
      setDraft(state.usbCopy);
      if (state.usbCopy.rules?.[0]?.targetDir) {
        setQuickTarget(state.usbCopy.rules[0].targetDir);
      }
    }
  }, [state.usbCopy]);

  const refreshStatus = async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await executeLiveAction(adminToken, 'usb_copy_action', { subAction: 'status' });
      const d = res.data;
      if (d) {
        setDevices(Array.isArray(d.devices) ? d.devices : []);
        setUdevInstalled(Boolean(d.udevRuleInstalled));
        if (d.config) {
          setDraft(d.config);
          onUpdateUsbCopy(d.config);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'USB-Status konnte nicht gelesen werden.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode]);

  const saveConfig = async (nextCfg: UsbCopyConfig) => {
    setDraft(nextCfg);
    if (connectionMode !== 'live-host') {
      onUpdateUsbCopy(nextCfg);
      onNotify('USB- & SD-Karten-Sofortkopie (Vorschau) gespeichert.');
      return;
    }
    setSaving(true);
    try {
      const res = await executeLiveAction(adminToken, 'usb_copy_action', {
        subAction: 'save_config',
        config: nextCfg,
      });
      if (res.data?.config) {
        setDraft(res.data.config);
        onUpdateUsbCopy(res.data.config);
      }
      setUdevInstalled(Boolean(res.data?.udevRuleInstalled));
      onNotify(res.message || 'USB-Sofortkopie gespeichert.');
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      }
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = (preset: 'camera' | 'docs' | 'full') => {
    const newRule: UsbCopyRule =
      preset === 'camera'
        ? {
            id: `usb-cam-${Date.now()}`,
            label: 'Kamera-SD -> Fotoarchiv',
            deviceMatch: 'ANY_USB',
            targetDir: '/srv/fotos/usb-import',
            sortByYearMonth: true,
            fileFilter: 'photos-videos',
            verifySha256: true,
            autoEject: true,
            enabled: true,
          }
        : preset === 'docs'
        ? {
            id: `usb-doc-${Date.now()}`,
            label: 'USB-Stick -> Dokumente',
            deviceMatch: 'ANY_USB',
            targetDir: '/srv/dokumente/usb-import',
            sortByYearMonth: false,
            fileFilter: 'documents',
            verifySha256: true,
            autoEject: true,
            enabled: true,
          }
        : {
            id: `usb-all-${Date.now()}`,
            label: 'Komplette USB-Sicherung',
            deviceMatch: 'ANY_USB',
            targetDir: '/srv/usb-import',
            sortByYearMonth: false,
            fileFilter: 'all',
            verifySha256: true,
            autoEject: true,
            enabled: true,
          };

    const nextCfg: UsbCopyConfig = {
      ...draft,
      enabled: true,
      autoStartOnPlug: true,
      rules: [...draft.rules, newRule],
    };
    void saveConfig(nextCfg);
  };

  const handleRunNow = async (dev: DetectedUsbDevice) => {
    setRunningDev(dev.devicePath);
    if (connectionMode !== 'live-host') {
      const mockLog = {
        id: `usb-run-${Date.now()}`,
        timestamp: new Date().toLocaleString('de-DE'),
        deviceLabel: dev.label,
        devicePath: dev.devicePath,
        targetDir: quickTarget,
        copiedFiles: 42,
        copiedBytes: 512 * 1024 * 1024,
        verified: quickSha,
        status: 'OK' as const,
        message: `42 Dateien nach ${quickTarget} kopiert (Vorschau).`,
      };
      const next = { ...draft, history: [mockLog, ...draft.history].slice(0, 20) };
      setDraft(next);
      onUpdateUsbCopy(next);
      setRunningDev(null);
      onNotify(mockLog.message);
      return;
    }

    try {
      const res = await executeLiveAction(adminToken, 'usb_copy_action', {
        subAction: 'run_now',
        devicePath: dev.devicePath,
        targetDir: quickTarget,
        sortByYearMonth: quickSortYm,
        fileFilter: quickFilter,
        verifySha256: quickSha,
        autoEject: quickEject,
      });
      if (Array.isArray(res.data?.history)) {
        const next = { ...draft, history: res.data.history };
        setDraft(next);
        onUpdateUsbCopy(next);
      }
      onNotify(res.message || 'USB-Kopie abgeschlossen.');
      await refreshStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'USB-Kopie fehlgeschlagen.');
      }
    } finally {
      setRunningDev(null);
    }
  };

  const removeRule = (id: string) => {
    setDraft((prev) => ({ ...prev, rules: prev.rules.filter((r) => r.id !== id) }));
  };

  const updateRule = (id: string, patch: Partial<UsbCopyRule>) => {
    setDraft((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="USB- & SD-Karten-Sofortkopie-Studio"
        subtitle="Automatischer udev-Ingest mit Jahr/Monat-Sortierung, SHA-256-Verifikation & sicherem Auswerfen."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Erkannte Medien',
            value: String(devices.length),
            sublabel: devices[0] ? `${devices[0].label} (${devices[0].sizeGb} GB)` : 'Kein Wechselmedium',
            tone: devices.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'Kopier-Regeln',
            value: String(draft.rules.length),
            sublabel: draft.enabled ? 'Auto-Kopie aktiv' : 'Manueller Betrieb',
            tone: draft.enabled ? 'ok' : 'default',
          },
          {
            label: 'udev-Automatik',
            value: udevInstalled || draft.enabled ? 'Aktiv' : 'Standby',
            sublabel: 'System-Disks geschützt',
            tone: udevInstalled || draft.enabled ? 'ok' : 'default',
          },
          {
            label: 'Kopier-Verlauf',
            value: String(draft.history.length),
            sublabel: quickSha ? 'SHA-256 Check aktiv' : 'Schnellkopie',
          },
        ]}
        templates={[
          {
            id: 'usb-tpl-camera',
            title: 'Kamera-SD -> Fotoarchiv (Jahr/Monat)',
            description: 'Erstellt eine Auto-Regel für Fotos & Videos mit SHA-256-Prüfung und Auto-Eject.',
            actionLabel: 'Kamera-Regel anlegen',
            onApply: () => applyPreset('camera'),
          },
          {
            id: 'usb-tpl-docs',
            title: 'USB-Stick -> Dokumenten-Tresor',
            description: 'Importiert PDF- & Office-Dateien verifiziert nach /srv/dokumente/usb-import.',
            actionLabel: 'Dokumente-Regel',
            onApply: () => applyPreset('docs'),
          },
          {
            id: 'usb-tpl-full',
            title: 'Vollständige USB-Sicherung',
            description: 'Sichert alle Dateien jedes angesteckten USB-Datenträgers unter /srv/usb-import.',
            actionLabel: 'Voll-Regel anlegen',
            onApply: () => applyPreset('full'),
          },
        ]}
        expertChecks={[
          {
            id: 'usb-lsblk',
            title: 'Angeschlossene USB-/SD-Blockgeräte prüfen',
            description: 'Listet Transporttyp, Dateisystem, Label und Einhängepunkte aller Datenträger.',
            command: 'lsblk -o NAME,LABEL,FSTYPE,SIZE,TRAN,MOUNTPOINT',
          },
          {
            id: 'usb-udev-rule',
            title: 'Installierte udev-Automatik-Regel inspizieren',
            description: 'Prüft die ArctisOS Hotplug-Regel für sichere Wechselmedien-Erkennung.',
            command: 'cat /etc/udev/rules.d/99-arctis-usb-copy.rules 2>/dev/null || echo "Keine udev-Regel aktiv"',
          },
          {
            id: 'usb-journal',
            title: 'USB-Copy-Protokoll im Systemd-Journal lesen',
            description: 'Zeigt SHA-256-Verifikationen und Auswurf-Ereignisse der letzten USB-Läufe.',
            command: 'journalctl -t arctis-usb-copy -n 30 --no-pager',
          },
        ]}
        reportFilename="arctis-usb-copy-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — USB- & SD-Karten-Sofortkopie Prüfbericht',
            `Auto-Kopie: ${draft.enabled} · udev installiert: ${udevInstalled} · Erkannte Medien: ${devices.length}`,
            `Regeln: ${draft.rules.length} · Protokollierte Läufe: ${draft.history.length}`,
            ...draft.rules.map(
              (r) =>
                `- Regel: ${r.label} -> ${r.targetDir} | Filter=${r.fileFilter} | SHA256=${r.verifySha256} | Eject=${r.autoEject}`
            ),
          ].join('\n')
        }
        onNotify={onNotify}
      />

      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/25 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Usb className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">USB- & SD-Karten-Sofortkopie</h2>
              <p className="text-sm text-slate-400 mt-0.5">
                Stick oder Kamera-SD einstecken — Fotos & Dokumente werden automatisch nach Jahr/Monat sortiert, geprüft und sicher ausgeworfen.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="rounded border-slate-600 bg-slate-900 text-emerald-500"
              />
              <span>Auto-Kopie aktiv</span>
            </label>
            {connectionMode === 'live-host' && (
              <button
                onClick={() => void refreshStatus()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Neu scannen
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${
              devices.length > 0
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-slate-800/70 border-slate-700 text-slate-300'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            {devices.length > 0
              ? `${devices.length} Wechselmedium erkannt`
              : 'Kein USB-Stick / keine SD-Karte eingesteckt'}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/70 border border-slate-700 text-slate-300">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            System-Festplatten sind automatisch geschützt · udev-Automatik: {udevInstalled || draft.enabled ? 'aktiv' : 'aus'}
          </span>
        </div>
      </div>

      {/* Live Detected USB / SD Devices */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Angeschlossene USB-Sticks & SD-Karten</h3>
          <span className="text-xs text-slate-400">Direkt per 1-Klick aufs NAS kopieren</span>
        </div>

        {/* Quick target options */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Zielordner auf NAS</label>
            <input
              type="text"
              value={quickTarget}
              onChange={(e) => setQuickTarget(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Welche Dateien?</label>
            <select
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value as 'all' | 'photos-videos' | 'documents')}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value="photos-videos">Nur Fotos & Videos</option>
              <option value="documents">Nur Dokumente (PDF, Office)</option>
              <option value="all">Alle Dateien</option>
            </select>
          </div>
          <div className="flex flex-col justify-center gap-1.5 text-xs text-slate-300 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={quickSortYm} onChange={(e) => setQuickSortYm(e.target.checked)} className="rounded" />
              <span>Nach Jahr/Monat sortieren (2026/12)</span>
            </label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={quickSha} onChange={(e) => setQuickSha(e.target.checked)} className="rounded" />
                <span>SHA-256 prüfen</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={quickEject} onChange={(e) => setQuickEject(e.target.checked)} className="rounded" />
                <span>Auswerfen</span>
              </label>
            </div>
          </div>
        </div>

        {devices.length === 0 ? (
          <div className="text-center py-6 px-4 rounded-xl border border-dashed border-slate-800 text-xs text-slate-400">
            Stecke einfach einen USB-Stick oder eine Kamera-SD-Karte ins NAS und klicke auf „Neu scannen“.
          </div>
        ) : (
          <div className="space-y-2.5">
            {devices.map((dev) => (
              <div
                key={dev.devicePath}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-emerald-500/15 text-emerald-400">
                    <Usb className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-white">
                      {dev.label} <span className="text-xs text-slate-400">({dev.bus} · {dev.sizeGb} GB)</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {dev.model} · Dateisystem: {dev.fsType.toUpperCase()} · {dev.devicePath}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => void handleRunNow(dev)}
                  disabled={runningDev === dev.devicePath}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {runningDev === dev.devicePath ? 'Kopiert & prüft...' : 'Jetzt kopieren'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 1-Click Presets */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="w-4 h-4 text-cyan-400" />
          <span>1-Klick Vorlagen für automatisches Einstecken</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            onClick={() => applyPreset('camera')}
            className="text-left p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/40 transition"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Camera className="w-4 h-4 text-cyan-400" />
              Kamera-SD -&gt; Fotoarchiv
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Kopiert Fotos & Videos nach /srv/fotos/usb-import/Jahr/Monat & wirft sicher aus.
            </p>
          </button>
          <button
            onClick={() => applyPreset('docs')}
            className="text-left p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-emerald-500/40 transition"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <FileText className="w-4 h-4 text-emerald-400" />
              USB-Stick -&gt; Dokumente
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Sichert PDF- und Office-Dateien automatisch mit SHA-256 Prüfsummen.
            </p>
          </button>
          <button
            onClick={() => applyPreset('full')}
            className="text-left p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-500/40 transition"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <FolderSync className="w-4 h-4 text-amber-400" />
              Komplette USB-Sicherung
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Sichert den gesamten Inhalt jedes angesteckten USB-Sticks unter /srv/usb-import.
            </p>
          </button>
        </div>
      </div>

      {/* Automatic Rules Editor */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Automatische Kopier-Regeln (beim Einstecken)</h3>
            <p className="text-xs text-slate-400">
              Startet im Hintergrund sobald du deinen Stick oder deine SD-Karte einsteckst.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  enabled: true,
                  rules: [
                    ...prev.rules,
                    {
                      id: `usb-rule-${Date.now()}`,
                      label: 'Neue USB-Regel',
                      deviceMatch: 'ANY_USB',
                      targetDir: '/srv/usb-import',
                      sortByYearMonth: true,
                      fileFilter: 'all',
                      verifySha256: true,
                      autoEject: true,
                      enabled: true,
                    },
                  ],
                }))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200"
            >
              <Plus className="w-3.5 h-3.5" />
              Regel hinzufügen
            </button>
            <button
              onClick={() => void saveConfig(draft)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Speichert...' : 'Speichern & aktivieren'}
            </button>
          </div>
        </div>

        {draft.rules.length === 0 ? (
          <div className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-800 rounded-xl">
            Noch keine automatische Regel — wähle oben einfach eine 1-Klick Vorlage aus.
          </div>
        ) : (
          <div className="space-y-3">
            {draft.rules.map((rule) => (
              <div
                key={rule.id}
                className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-3">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Name</label>
                  <input
                    type="text"
                    value={rule.label}
                    onChange={(e) => updateRule(rule.id, { label: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Zielordner</label>
                  <input
                    type="text"
                    value={rule.targetDir}
                    onChange={(e) => updateRule(rule.id, { targetDir: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Filter</label>
                  <select
                    value={rule.fileFilter}
                    onChange={(e) =>
                      updateRule(rule.id, {
                        fileFilter: e.target.value as UsbCopyRule['fileFilter'],
                      })
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option value="photos-videos">Fotos & Videos</option>
                    <option value="documents">Dokumente</option>
                    <option value="all">Alle Dateien</option>
                  </select>
                </div>
                <div className="md:col-span-3 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-300 pt-3">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.sortByYearMonth}
                      onChange={(e) => updateRule(rule.id, { sortByYearMonth: e.target.checked })}
                    />
                    <span>Jahr/Monat</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.verifySha256}
                      onChange={(e) => updateRule(rule.id, { verifySha256: e.target.checked })}
                    />
                    <span>SHA-256</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.autoEject}
                      onChange={(e) => updateRule(rule.id, { autoEject: e.target.checked })}
                    />
                    <span>Auswerfen</span>
                  </label>
                </div>
                <div className="md:col-span-1 flex justify-end pt-3">
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40"
                    title="Regel löschen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* History */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Letzte Kopiervorgänge</h3>
        {draft.history.length === 0 ? (
          <p className="text-xs text-slate-400">Noch keine USB-/SD-Kopien protokolliert.</p>
        ) : (
          <div className="space-y-2">
            {draft.history.slice(0, 10).map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  {run.status === 'OK' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <div>
                    <div className="font-medium text-slate-200">
                      {run.deviceLabel} -&gt; {run.targetDir}
                    </div>
                    <div className="text-[11px] text-slate-400">{run.message}</div>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-400">
                  <div>{run.copiedFiles} Dateien · {(run.copiedBytes / (1024 * 1024)).toFixed(1)} MB</div>
                  <div>{run.timestamp}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
