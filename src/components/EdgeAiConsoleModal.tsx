import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Cpu, Download, FileSearch, Mic, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveEdgeAiConsoleStatus,
  runLiveEdgeAiConsoleAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildEdgeAiEvidenceReport,
  DEFAULT_EDGE_AI_MODELS,
  DEFAULT_WHISPER_OCR_JOBS,
  evaluateEdgeAiBudget,
  generateEdgeAiComposeAndSystemd,
  isAllowedEdgeOcrPath,
  type EdgeAiAccelBackend,
  type LocalOllamaModelSlot,
  type WhisperOcrJobSlot,
} from '../utils/edgeAiConsoleEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface EdgeAiConsoleModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const EdgeAiConsoleModal: React.FC<EdgeAiConsoleModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [backend, setBackend] = useState<EdgeAiAccelBackend>('intel-vulkan');
  const [budgetGb, setBudgetGb] = useState(16);
  const [models, setModels] = useState<LocalOllamaModelSlot[]>(DEFAULT_EDGE_AI_MODELS);
  const [jobs, setJobs] = useState<WhisperOcrJobSlot[]>(DEFAULT_WHISPER_OCR_JOBS);
  const [jobKind, setJobKind] = useState<'ocr-index' | 'whisper-audio'>('ocr-index');
  const [sourcePath, setSourcePath] = useState('/mnt/storage/documents/contracts-2026');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveEdgeAiConsoleStatus(adminToken)
      .then((res) => {
        if (!active || !res.ok) return;
        if (typeof res.backend === 'string') setBackend(res.backend as EdgeAiAccelBackend);
        if (typeof res.budgetGb === 'number') setBudgetGb(res.budgetGb);
        if (Array.isArray(res.models)) setModels(res.models as LocalOllamaModelSlot[]);
        if (Array.isArray(res.jobs)) setJobs(res.jobs as WhisperOcrJobSlot[]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const budget = useMemo(() => evaluateEdgeAiBudget(models, budgetGb), [models, budgetGb]);
  const systemdScript = useMemo(
    () => generateEdgeAiComposeAndSystemd(backend, models, sourcePath),
    [backend, models, sourcePath]
  );

  if (!open) return null;

  const handleToggleModel = async (tag: string) => {
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveEdgeAiConsoleAction(adminToken, { action: 'toggle_model', tag });
        if (Array.isArray(res.models)) setModels(res.models as LocalOllamaModelSlot[]);
        onNotify?.(String(res.message || 'Modellstatus aktualisiert.'), 'success');
      } else {
        setModels((prev) => prev.map((m) => (m.tag === tag ? { ...m, loaded: !m.loaded } : m)));
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Modell-Umschaltung fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQueueJob = async () => {
    if (!isAllowedEdgeOcrPath(sourcePath)) {
      onNotify?.('Nur freigegebene lokale NAS-Pfade unter /mnt/storage/* sind zulässig.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveEdgeAiConsoleAction(adminToken, {
          action: 'queue_ocr_whisper',
          kind: jobKind,
          sourcePath: sourcePath.trim(),
          language: 'de',
        });
        if (Array.isArray(res.jobs)) setJobs(res.jobs as WhisperOcrJobSlot[]);
        onNotify?.(String(res.message || 'Job eingereiht.'), 'success');
      } else {
        const entry: WhisperOcrJobSlot = {
          id: `job-${Date.now().toString(36)}`,
          kind: jobKind,
          sourcePath: sourcePath.trim(),
          language: 'de',
          status: 'queued',
          processedItems: 0,
        };
        setJobs((prev) => [entry, ...prev]);
        onNotify?.(`${jobKind === 'whisper-audio' ? 'Whisper-Transkription' : 'OCR-Suchindex'} für „${entry.sourcePath}“ eingereiht.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Job-Einreihung fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportAudit = () => {
    const report = buildEdgeAiEvidenceReport(nasState.hostname, backend, budgetGb, models, jobs);
    appendEvidenceRecord({
      kind: 'local-media-ocr',
      title: 'Lokale Edge-KI-Konsole (Ollama, Whisper & OCR) Audit',
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${budget.loadedCount} Modelle · ${budget.usedVramGb}/${budgetGb} GB · Backend ${backend}`,
      contentText: report.text,
    });
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(report.text);
    }
    onNotify?.(`Edge-KI-Nachweis gesichert (${report.sha256.slice(0, 12)}…) und kopiert.`, 'success');
  };

  return (
    <div className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="arctis-surface-modal w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border overflow-hidden text-slate-900 dark:text-zinc-100">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full flex items-center justify-center border border-slate-900/12 dark:border-white/15 bg-white/75 dark:bg-zinc-900/80 text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">Lokale Edge-KI-Konsole für Ollama, Whisper &amp; OCR-Suche</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate font-mono tabular-nums">
                100 % lokal auf dem NAS · VRAM/RAM {budget.usedVramGb} / {budgetGb} GB ({budget.utilizationPct}%) · {budget.loadedCount} Modelle aktiv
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
              aria-label="Edge-KI-Konsole schließen"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="arctis-surface-card rounded-xl border p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-slate-900/5 dark:bg-white/5 border border-slate-900/10 dark:border-white/10">
                {(['intel-vulkan', 'nvidia-cuda', 'amd-rocm', 'cpu-avx2'] as EdgeAiAccelBackend[]).map((be) => (
                  <button
                    key={be}
                    type="button"
                    onClick={() => setBackend(be)}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                      backend === be
                        ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {be}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                VRAM/RAM-Budget (GB):
                <input
                  type="number"
                  min={4}
                  max={128}
                  value={budgetGb}
                  onChange={(e) => setBudgetGb(Number(e.target.value) || 16)}
                  className="w-16 px-2 py-1 rounded-md border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs tabular-nums"
                />
              </label>
            </div>
            <div className="h-2 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
              <div
                className={`h-full transition-all ${budget.overBudget ? 'bg-rose-500' : 'bg-[#0067C0] dark:bg-[#4CC2FF]'}`}
                style={{ width: `${Math.min(100, budget.utilizationPct)}%` }}
              />
            </div>
          </div>

          <div className="arctis-surface-card rounded-xl border divide-y divide-slate-900/10 dark:divide-white/10">
            {models.map((m) => (
              <div key={m.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold font-mono">{m.tag}</div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {m.family} · {m.quantization} · {m.purpose}
                  </div>
                </div>
                <div className="font-mono tabular-nums text-slate-600 dark:text-zinc-300">{m.vramGb} GB</div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleModel(m.tag)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    m.loaded
                      ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white'
                      : 'border border-slate-900/15 dark:border-white/15 text-slate-600 dark:text-zinc-300'
                  }`}
                >
                  {m.loaded ? 'Geladen' : 'Laden'}
                </button>
              </div>
            ))}
          </div>

          <div className="arctis-surface-card rounded-xl border p-4 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              {jobKind === 'whisper-audio' ? (
                <Mic className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              ) : (
                <FileSearch className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              )}
              Whisper-Audio- &amp; lokale OCR-Such-Warteschlange
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select
                value={jobKind}
                onChange={(e) => setJobKind(e.target.value as 'ocr-index' | 'whisper-audio')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 text-xs"
              >
                <option value="ocr-index">Lokaler OCR-Suchindex</option>
                <option value="whisper-audio">Whisper Audio-Transkription</option>
              </select>
              <input
                type="text"
                value={sourcePath}
                onChange={(e) => setSourcePath(e.target.value)}
                placeholder="/mnt/storage/..."
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleQueueJob}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] text-white"
              >
                Job starten
              </button>
            </div>
            <div className="divide-y divide-slate-900/10 dark:divide-white/10">
              {jobs.map((j) => (
                <div key={j.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-mono">{j.sourcePath}</div>
                  <div className="text-slate-500 dark:text-zinc-400">
                    {j.kind === 'whisper-audio' ? 'Whisper Audio' : 'OCR-Index'} · {j.language.toUpperCase()} · {j.processedItems} Dateien
                  </div>
                  <span className="font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                    {j.status === 'completed' ? 'Fertig' : 'Warteschlange'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="arctis-surface-card rounded-xl border p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Lokales systemd-/CLI-Profil (Ollama + Whisper + OCRmyPDF)</span>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard.writeText(systemdScript);
                  }
                  onNotify?.('Edge-KI-Konfiguration kopiert.', 'info');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-slate-900/12 dark:border-white/15 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
              >
                <Copy className="w-3 h-3" />
                Kopieren
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto max-h-40">
              {systemdScript}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
