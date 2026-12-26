import React, { useEffect, useMemo, useState } from 'react';
import { FileSearch, Image, ShieldCheck, Plus, X, FolderCheck } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_MEDIA_OCR_RULES,
  MediaOcrPipelineMode,
  MediaOcrPipelineRule,
  buildLocalMediaOcrEvidenceReport,
  evaluateMediaPipelineSummary,
  generateMediaOcrTimerScript,
  isAllowedMediaWatchPath,
} from '../utils/localMediaOcrPipelineEngine';
import {
  fetchLiveLocalMediaOcrStatus,
  runLiveLocalMediaOcrAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface LocalMediaOcrPipelineModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

const MODE_LABELS: Record<MediaOcrPipelineMode, string> = {
  'photo-dedupe': 'Foto-Duplikate & EXIF-Sortierung',
  'raw-preview': 'RAW/HEIC-Vorschaubilder',
  'paperless-ocr': 'PDF- & Beleg-OCR (Tesseract)',
  'media-healthcheck': 'Video-/Audio-Integritätsprüfung',
};

export const LocalMediaOcrPipelineModal: React.FC<LocalMediaOcrPipelineModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [rules, setRules] = useState<MediaOcrPipelineRule[]>(DEFAULT_MEDIA_OCR_RULES);
  const [newName, setNewName] = useState('Steuerbelege Auto-OCR');
  const [newMode, setNewMode] = useState<MediaOcrPipelineMode>('paperless-ocr');
  const [newWatchPath, setNewWatchPath] = useState('/tank/documents/steuer');
  const [newSchedule, setNewSchedule] = useState('Alle 30 Minuten');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveLocalMediaOcrStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.rules) && res.rules.length > 0) setRules(res.rules);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const summary = useMemo(() => evaluateMediaPipelineSummary(rules), [rules]);
  const timerScript = useMemo(() => generateMediaOcrTimerScript(rules), [rules]);

  if (!open) return null;

  const handleToggleRule = async (rule: MediaOcrPipelineRule) => {
    const nextEnabled = !rule.enabled;
    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: nextEnabled } : r)));
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveLocalMediaOcrAction(adminToken, {
          action: 'save_pipeline_rule',
          id: rule.id,
          name: rule.name,
          mode: rule.mode,
          watchPath: rule.watchPath,
          schedule: rule.schedule,
          enabled: nextEnabled,
        });
        const msg = String(res.message || `Pipeline-Regel "${rule.name}" aktualisiert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `Regel "${rule.name}" lokal ${nextEnabled ? 'aktiviert' : 'pausiert'}.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: rule.enabled } : r)));
      setFeedback(err instanceof Error ? err.message : 'Regel konnte nicht aktualisiert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAllowedMediaWatchPath(newWatchPath)) {
      setFeedback('Ungültiger Eingangsordner: Nur Pfade unter /tank, /mnt, /srv, /home oder /data ohne Pfadtraversal zulässig.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    const created: MediaOcrPipelineRule = {
      id: `pipe-${Date.now()}`,
      name: newName.trim() || 'Lokale Eingangs-Regel',
      mode: newMode,
      watchPath: newWatchPath.trim(),
      schedule: newSchedule.trim() || 'Täglich 03:00',
      processedCount: 0,
      savedGb: 0,
      enabled: true,
    };
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveLocalMediaOcrAction(adminToken, {
          action: 'save_pipeline_rule',
          ...created,
        });
        const msg = String(res.message || `Eingangs-Regel "${created.name}" gespeichert.`);
        setRules((prev) => [...prev, created]);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        setRules((prev) => [...prev, created]);
        const msg = `Eingangs-Regel "${created.name}" lokal angelegt.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Regel konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildLocalMediaOcrEvidenceReport(nasState.hostname, rules);
    appendEvidenceRecord({
      kind: 'local-media-ocr',
      title: `Lokale Foto-, Medien- & OCR-Pipeline (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${summary.enabledRules}/${summary.totalRules} Regeln aktiv · ${summary.totalProcessed} Dateien · ${summary.totalSavedGb} GB gespart`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveLocalMediaOcrAction(adminToken, { action: 'pipeline_report' }).catch(() => {});
    }
    const msg = `Medien- & OCR-Pipeline-Nachweis mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Lokale Foto-, Medien- und OCR-Eingangs-Pipeline"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Lokale Foto-, Medien- &amp; OCR-Eingangs-Pipeline
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · 100 % lokale Foto-Deduplizierung, RAW-Previews &amp; PDF-OCR
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Aktive Pipelines</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                {summary.enabledRules} / {summary.totalRules}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Ohne Cloud-Upload</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Verarbeitete Dateien</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {summary.totalProcessed.toLocaleString('de-DE')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Fotos, RAWs &amp; PDFs</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Eingesparter Speicher</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-sky-600 dark:text-sky-400">
                {summary.totalSavedGb} GB
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Durch Deduplizierung</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Datenschutz-Modus</div>
              <div className="text-xl font-semibold font-mono mt-1 text-slate-900 dark:text-white">
                100 % Lokal
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Tesseract + ExifTool + FFmpeg</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Rules List + Add Rule */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <FolderCheck className="w-4 h-4 text-sky-500" />
                Überwachte Eingangs-Ordner
              </div>
              <div className="space-y-2">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {rule.mode === 'paperless-ocr' ? (
                          <FileSearch className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        ) : (
                          <Image className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        )}
                        <span className="truncate">{rule.name}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {rule.watchPath} · {rule.schedule}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {MODE_LABELS[rule.mode]} · {rule.processedCount} Dateien · {rule.savedGb} GB gespart
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleRule(rule)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold border whitespace-nowrap ${
                        rule.enabled
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-300 dark:border-white/[0.14] text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {rule.enabled ? 'Aktiv' : 'Pausiert'}
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddRule} className="pt-2 border-t border-slate-200 dark:border-white/[0.08] space-y-2.5 text-xs">
                <div className="font-medium text-slate-700 dark:text-slate-300">Neue Eingangs-Regel anlegen</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Regelname"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  />
                  <select
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as MediaOcrPipelineMode)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="paperless-ocr">PDF- &amp; Beleg-OCR</option>
                    <option value="photo-dedupe">Foto-Duplikate &amp; EXIF</option>
                    <option value="raw-preview">RAW/HEIC-Vorschau</option>
                    <option value="media-healthcheck">Medien-Healthcheck</option>
                  </select>
                  <input
                    type="text"
                    value={newWatchPath}
                    onChange={(e) => setNewWatchPath(e.target.value)}
                    placeholder="/tank/documents/inbox"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={newSchedule}
                    onChange={(e) => setNewSchedule(e.target.value)}
                    placeholder="Alle 30 Minuten"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Eingangs-Regel speichern
                </button>
              </form>
            </div>

            {/* Generated Local Timer Script */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="text-sm font-medium">Lokales Verarbeitungs- &amp; Timer-Skript</div>
                <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {timerScript}
                </pre>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Alle Foto-, Medien- und OCR-Läufe bleiben vollständig auf dem eigenen NAS und nutzen lokale Systemd-Timer während konfigurierter Ruhezeiten.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
