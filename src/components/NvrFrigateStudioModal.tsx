import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Copy, Download, Shield, Video, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveNvrFrigateStatus,
  runLiveNvrFrigateAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildNvrFrigateEvidenceReport,
  DEFAULT_NVR_CAMERAS,
  estimateNvrStorageFootprint,
  generateFrigateYamlConfig,
  isAllowedLanRtspUrl,
  isSafeNvrDatasetPath,
  type NvrCameraSlot,
  type NvrDetectorType,
  type NvrRecordMode,
} from '../utils/nvrFrigateStudioEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface NvrFrigateStudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const NvrFrigateStudioModal: React.FC<NvrFrigateStudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [detector, setDetector] = useState<NvrDetectorType>('intel-openvino');
  const [cameras, setCameras] = useState<NvrCameraSlot[]>(DEFAULT_NVR_CAMERAS);
  const [camName, setCamName] = useState('Terrasse West');
  const [rtspUrl, setRtspUrl] = useState('rtsp://192.168.10.84:554/stream1');
  const [zfsDataset, setZfsDataset] = useState('tank/nvr-recordings/terrace');
  const [retentionDays, setRetentionDays] = useState(14);
  const [recordMode, setRecordMode] = useState<NvrRecordMode>('motion-and-objects');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveNvrFrigateStatus(adminToken)
      .then((res) => {
        if (!active || !res.ok) return;
        if (typeof res.detector === 'string') setDetector(res.detector as NvrDetectorType);
        if (Array.isArray(res.cameras)) setCameras(res.cameras as NvrCameraSlot[]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const stats = useMemo(() => estimateNvrStorageFootprint(cameras), [cameras]);
  const frigateYaml = useMemo(() => generateFrigateYamlConfig(cameras, detector), [cameras, detector]);

  if (!open) return null;

  const handleAddCamera = async () => {
    if (!camName.trim() || !isAllowedLanRtspUrl(rtspUrl) || !isSafeNvrDatasetPath(zfsDataset)) {
      onNotify?.('Nur lokale Heimnetz-RTSP-URLs (rtsp://192.168.x.x / 10.x.x.x) und gültige ZFS-Datasets erlaubt.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveNvrFrigateAction(adminToken, {
          action: 'upsert_camera',
          name: camName.trim(),
          rtspUrl: rtspUrl.trim(),
          zfsDataset: zfsDataset.trim(),
          retentionDays,
          recordMode,
          privacyZoneEnabled: true,
        });
        if (Array.isArray(res.cameras)) setCameras(res.cameras as NvrCameraSlot[]);
        onNotify?.(String(res.message || 'Kamera gespeichert.'), 'success');
      } else {
        const entry: NvrCameraSlot = {
          id: `cam-${Date.now().toString(36)}`,
          name: camName.trim(),
          rtspUrl: rtspUrl.trim(),
          resolution: '1440p',
          fps: 15,
          bitrateMbps: 3.8,
          recordMode,
          retentionDays,
          zfsDataset: zfsDataset.trim(),
          privacyZoneEnabled: true,
          enabled: true,
        };
        setCameras((prev) => [entry, ...prev.filter((c) => c.name !== entry.name)]);
        onNotify?.(`Kamera „${entry.name}“ (${retentionDays} Tage ZFS-Retention) gespeichert.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Kamera-Speicherung fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeDetector = async (next: NvrDetectorType) => {
    setDetector(next);
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveNvrFrigateAction(adminToken, { action: 'set_detector', detector: next });
        onNotify?.(`Hardware-Detektor auf „${next}“ umgestellt.`, 'success');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Detektor-Wechsel fehlgeschlagen.', 'error');
      }
    }
  };

  const handleExportAudit = () => {
    const report = buildNvrFrigateEvidenceReport(nasState.hostname, cameras, detector);
    appendEvidenceRecord({
      kind: 'local-media-ocr',
      title: 'Lokales NVR- & Frigate-Aufnahme-Audit',
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${stats.activeCount} Kameras · ~${stats.estimatedGbPerDay} GB/Tag · Detektor ${detector}`,
      contentText: report.text,
    });
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(report.text);
    }
    onNotify?.(`NVR-Audit gesichert (${report.sha256.slice(0, 12)}…) und kopiert.`, 'success');
  };

  return (
    <div className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="arctis-surface-modal w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border overflow-hidden text-slate-900 dark:text-zinc-100">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full flex items-center justify-center border border-slate-900/12 dark:border-white/15 bg-white/75 dark:bg-zinc-900/80 text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">Lokales NVR-Kamera- &amp; Frigate-Aufnahme-Studio</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate font-mono tabular-nums">
                {stats.activeCount} Kameras aktiv · {stats.totalBitrateMbps} Mbit/s · ~{stats.estimatedGbPerDay} GB/Tag · Budget ~{stats.estimatedTotalQuotaGb} GB
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportAudit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] text-white"
            >
              <Download className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="NVR-Studio schließen"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="arctis-surface-card rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span className="text-xs font-bold">Lokaler Objekterkennungs-Beschleuniger</span>
            </div>
            <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-slate-900/5 dark:bg-white/5 border border-slate-900/10 dark:border-white/10">
              {(['intel-openvino', 'coral-usb', 'nvidia-tensorrt', 'cpu-fallback'] as NvrDetectorType[]).map((det) => (
                <button
                  key={det}
                  type="button"
                  onClick={() => handleChangeDetector(det)}
                  className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    detector === det
                      ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {det}
                </button>
              ))}
            </div>
          </div>

          <div className="arctis-surface-card rounded-xl border p-4 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Lokale RTSP-/ONVIF-Kamera hinzufügen
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input
                type="text"
                value={camName}
                onChange={(e) => setCamName(e.target.value)}
                placeholder="Kameraname"
                className="px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 text-xs"
              />
              <input
                type="text"
                value={rtspUrl}
                onChange={(e) => setRtspUrl(e.target.value)}
                placeholder="rtsp://192.168.x.x:554/..."
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs"
              />
              <input
                type="text"
                value={zfsDataset}
                onChange={(e) => setZfsDataset(e.target.value)}
                placeholder="tank/nvr-recordings/..."
                className="px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleAddCamera}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] text-white"
              >
                Speichern
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-zinc-400">
              <label className="flex items-center gap-2">
                Modus:
                <select
                  value={recordMode}
                  onChange={(e) => setRecordMode(e.target.value as NvrRecordMode)}
                  className="px-2 py-1 rounded-md border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 text-xs"
                >
                  <option value="motion-and-objects">Objekte &amp; Bewegung</option>
                  <option value="continuous-24x7">24/7 Daueraufnahme</option>
                  <option value="alerts-only">Nur Alarme</option>
                </select>
              </label>
              <label className="flex items-center gap-2">
                Retention (Tage):
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value) || 14)}
                  className="w-16 px-2 py-1 rounded-md border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs tabular-nums"
                />
              </label>
            </div>
          </div>

          <div className="arctis-surface-card rounded-xl border divide-y divide-slate-900/10 dark:divide-white/10">
            {cameras.map((cam) => (
              <div key={cam.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold">{cam.name}</div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                    {cam.rtspUrl} · {cam.zfsDataset}
                  </div>
                </div>
                <div className="font-mono tabular-nums text-slate-600 dark:text-zinc-300">
                  {cam.resolution} @ {cam.fps}fps · {cam.bitrateMbps} Mbit/s · {cam.retentionDays}d
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCameras((prev) =>
                      prev.map((c) => (c.id === cam.id ? { ...c, enabled: !c.enabled } : c))
                    )
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    cam.enabled
                      ? 'bg-[#0067C0]/15 text-[#0067C0] dark:bg-[#4CC2FF]/20 dark:text-[#4CC2FF]'
                      : 'bg-slate-900/10 text-slate-500 dark:bg-white/10 dark:text-zinc-400'
                  }`}
                >
                  {cam.enabled ? 'Aktiv' : 'Pausiert'}
                </button>
              </div>
            ))}
          </div>

          <div className="arctis-surface-card rounded-xl border p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Generierte frigate.yml (100 % lokal)</span>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard.writeText(frigateYaml);
                  }
                  onNotify?.('frigate.yml in Zwischenablage kopiert.', 'info');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-slate-900/12 dark:border-white/15 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
              >
                <Copy className="w-3 h-3" />
                Kopieren
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto max-h-48">
              {frigateYaml}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
