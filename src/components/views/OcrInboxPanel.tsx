import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileSearch,
  FolderOpen,
  Play,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import {
  fetchLiveOcrInboxStatus,
  LiveConnectionMode,
  OcrInboxRule,
  OcrInboxStatus,
  runLiveOcrInboxNow,
  saveLiveOcrInboxConfig,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface OcrInboxPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  onOpenFolder?: (dirPath: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_OCR_STATUS: OcrInboxStatus = {
  ok: true,
  config: {
    enabled: true,
    inboxDir: '/srv/daten/Posteingang',
    archiveDir: '/srv/daten/Dokumente-Archiv',
    languages: 'deu+eng',
    autoSortByRules: true,
    groupByYear: true,
    keepOriginals: false,
    scheduleMinutes: 15,
    notifyPush: true,
    rules: [
      {
        id: 'ocr-prev-1',
        name: 'Rechnungen & Strom/Internet',
        keywords: ['rechnung', 'strom', 'stadtwerke', 'telekom', 'iban'],
        targetSubdir: 'Rechnungen',
        enabled: true,
      },
      {
        id: 'ocr-prev-2',
        name: 'Finanzamt & Steuern',
        keywords: ['finanzamt', 'steuerbescheid', 'elster', 'lohnsteuer'],
        targetSubdir: 'Steuern',
        enabled: true,
      },
      {
        id: 'ocr-prev-3',
        name: 'Versicherungen & Verträge',
        keywords: ['versicherung', 'police', 'haftpflicht', 'kfz'],
        targetSubdir: 'Versicherungen',
        enabled: true,
      },
      {
        id: 'ocr-prev-4',
        name: 'Arzt, Apotheke & Krankenkasse',
        keywords: ['apotheke', 'arzt', 'rezept', 'krankenkasse'],
        targetSubdir: 'Gesundheit',
        enabled: true,
      },
    ],
    history: [
      {
        id: 'ocr-prev-1-run',
        sourceName: 'Scan_20261215_Stadtwerke.pdf',
        destPath: '/srv/daten/Dokumente-Archiv/Rechnungen/2026/Scan_20261215_Stadtwerke.pdf',
        matchedCategory: 'Rechnungen & Strom/Internet',
        detectedYear: '2026',
        engine: 'OCRmyPDF',
        status: 'OK',
        durationMs: 2840,
        snippet: 'Jahresabrechnung Strom 2026 · Abschlag ab Januar · Kundennummer 482910...',
        processedAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
      },
      {
        id: 'ocr-prev-2-run',
        sourceName: 'IMG_4921_Apotheke.jpg',
        destPath: '/srv/daten/Dokumente-Archiv/Gesundheit/2026/IMG_4921_Apotheke.pdf',
        matchedCategory: 'Arzt, Apotheke & Krankenkasse',
        detectedYear: '2026',
        engine: 'Tesseract-OCR',
        status: 'OK',
        durationMs: 1920,
        snippet: 'Quittung Nord-Apotheke · Rezeptgebühr 10,00 EUR · Datum 14.12.2026...',
        processedAt: new Date(Date.now() - 3600_000 * 18).toISOString(),
      },
    ],
    lastRunAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
  },
  inboxExists: true,
  archiveExists: true,
  pendingFiles: [
    {
      name: 'Finanzamt_Bescheid_Scan.pdf',
      path: '/srv/daten/Posteingang/Finanzamt_Bescheid_Scan.pdf',
      ext: '.pdf',
      sizeBytes: 1_240_000,
      mtimeIso: new Date(Date.now() - 1200_000).toISOString(),
    },
  ],
  tools: { ocrmypdf: true, tesseract: true, pdftotext: true },
  timerInstalled: true,
  timerActive: true,
  availableRoots: [{ path: '/srv/daten', label: 'daten' }],
};

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const OcrInboxPanel: React.FC<OcrInboxPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  onOpenFolder,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<OcrInboxStatus | null>(isLive ? null : PREVIEW_OCR_STATUS);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editable fields
  const [enabled, setEnabled] = useState(false);
  const [inboxDir, setInboxDir] = useState('/srv/Posteingang');
  const [archiveDir, setArchiveDir] = useState('/srv/Dokumente-Archiv');
  const [languages, setLanguages] = useState('deu+eng');
  const [autoSortByRules, setAutoSortByRules] = useState(true);
  const [groupByYear, setGroupByYear] = useState(true);
  const [keepOriginals, setKeepOriginals] = useState(false);
  const [scheduleMinutes, setScheduleMinutes] = useState(15);
  const [notifyPush, setNotifyPush] = useState(true);
  const [rules, setRules] = useState<OcrInboxRule[]>([]);

  // New rule inputs
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleKeywords, setNewRuleKeywords] = useState('');
  const [newRuleSubdir, setNewRuleSubdir] = useState('');

  const syncForm = useCallback((st: OcrInboxStatus) => {
    setEnabled(st.config.enabled);
    setInboxDir(st.config.inboxDir);
    setArchiveDir(st.config.archiveDir);
    setLanguages(st.config.languages);
    setAutoSortByRules(st.config.autoSortByRules);
    setGroupByYear(st.config.groupByYear);
    setKeepOriginals(st.config.keepOriginals);
    setScheduleMinutes(st.config.scheduleMinutes);
    setNotifyPush(st.config.notifyPush);
    setRules(st.config.rules);
  }, []);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_OCR_STATUS);
      syncForm(PREVIEW_OCR_STATUS);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveOcrInboxStatus(adminToken);
      setStatus(data);
      syncForm(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setError(err instanceof Error ? err.message : 'Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth, syncForm]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSave = async () => {
    if (!isLive) {
      const updated: OcrInboxStatus = {
        ...(status || PREVIEW_OCR_STATUS),
        config: {
          ...(status || PREVIEW_OCR_STATUS).config,
          enabled,
          inboxDir,
          archiveDir,
          languages,
          autoSortByRules,
          groupByYear,
          keepOriginals,
          scheduleMinutes,
          notifyPush,
          rules,
        },
      };
      setStatus(updated);
      onNotify('Belege-Sortierer-Einstellungen gespeichert (Vorschau).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveOcrInboxConfig(adminToken, {
        enabled,
        inboxDir,
        archiveDir,
        languages,
        autoSortByRules,
        groupByYear,
        keepOriginals,
        scheduleMinutes,
        notifyPush,
        rules,
      });
      setStatus(res.status);
      syncForm(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunNow = async () => {
    if (!isLive) {
      if (!status || status.pendingFiles.length === 0) {
        onNotify('Posteingang ist bereits leer (Vorschau).');
        return;
      }
      const moved = status.pendingFiles.map((f, i) => ({
        id: `ocr-prev-run-${Date.now()}-${i}`,
        sourceName: f.name,
        destPath: `${archiveDir}/Steuern/2026/${f.name}`,
        matchedCategory: 'Finanzamt & Steuern',
        detectedYear: '2026',
        engine: 'OCRmyPDF',
        status: 'OK' as const,
        durationMs: 2150,
        snippet: 'Einkommensteuerbescheid 2026 · Erkannt und automatisch einsortiert.',
        processedAt: new Date().toISOString(),
      }));
      setStatus({
        ...status,
        pendingFiles: [],
        config: {
          ...status.config,
          lastRunAt: new Date().toISOString(),
          history: [...moved, ...status.config.history],
        },
      });
      onNotify(`${moved.length} Beleg(e) per OCR verarbeitet und archiviert (Vorschau).`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveOcrInboxNow(adminToken);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setError(err instanceof Error ? err.message : 'OCR-Lauf fehlgeschlagen.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddRule = () => {
    const cleanName = newRuleName.trim();
    const cleanSubdir = newRuleSubdir.trim().replace(/^\/+|\/+$/g, '');
    const kws = newRuleKeywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length >= 2);
    if (!cleanName || !cleanSubdir || kws.length === 0) {
      setError('Bitte Regelname, Ziel-Unterordner und mindestens ein Schlüsselwort (kommagetrennt) angeben.');
      return;
    }
    setError(null);
    setRules((prev) => [
      ...prev,
      {
        id: `rule-${Date.now()}`,
        name: cleanName,
        keywords: kws,
        targetSubdir: cleanSubdir,
        enabled: true,
      },
    ]);
    setNewRuleName('');
    setNewRuleKeywords('');
    setNewRuleSubdir('');
  };

  const toolsMissing = status && !status.tools.ocrmypdf && !status.tools.tesseract;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="OCR-Dokumentenarchiv & PDF-Posteingang"
        subtitle="Lokale PDF/A-Texterkennung (OCRmyPDF + Tesseract), Schlagwort-Sortierung nach Jahr & Watch-Folder im Dual-View-Studio."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-ocr-inbox-audit-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — OCR-Posteingang Audit-Bericht',
            `Posteingang: ${inboxDir} → Archiv: ${archiveDir}`,
            `OCR-Sprachen: ${languages} · Intervall: alle ${scheduleMinutes} Min. · Jahr-Sortierung: ${groupByYear ? 'aktiv' : 'aus'}`,
            `Aktive Regeln: ${rules.filter((r) => r.enabled).length}/${rules.length} · Wartende Dateien: ${status?.pendingFiles.length ?? 0}`,
            `Werkzeuge: ocrmypdf=${Boolean(status?.tools.ocrmypdf)} tesseract=${Boolean(status?.tools.tesseract)} pdftotext=${Boolean(status?.tools.pdftotext)}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Wartende Scans',
            value: `${status?.pendingFiles.length ?? 0}`,
            sublabel: inboxDir,
            tone: (status?.pendingFiles.length ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'OCR-Sprachen',
            value: languages,
            sublabel: status?.tools.ocrmypdf ? 'OCRmyPDF bereit' : 'Tesseract Fallback',
            tone: 'ok',
          },
          {
            label: 'Sortier-Regeln',
            value: `${rules.filter((r) => r.enabled).length}/${rules.length}`,
            sublabel: groupByYear ? 'Mit Jahres-Ordnern' : 'Ohne Jahres-Ordner',
          },
          {
            label: 'Watch-Timer',
            value: `${scheduleMinutes} Min.`,
            sublabel: status?.timerActive ? 'systemd aktiv' : 'bereit',
            tone: status?.timerActive ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'ocr-de-en-standard',
            title: 'Büro-Standard (Deutsch + Englisch)',
            description: 'Aktiviert deu+eng OCR, automatische Regel-Sortierung nach Jahr und 15-Minuten-Watch-Timer.',
            actionLabel: 'Büro-Profil laden',
            onApply: () => {
              setEnabled(true);
              setLanguages('deu+eng');
              setAutoSortByRules(true);
              setGroupByYear(true);
              setScheduleMinutes(15);
              onNotify('Büro-OCR-Profil (deu+eng, Jahr-Sortierung, 15 Min.) voreingestellt.');
            },
          },
          {
            id: 'ocr-eu-multi',
            title: 'Mehrsprachig (DE + EN + FR + IT)',
            description: 'Erkennt internationale Rechnungen, Zollbelege und Verträge in vier europäischen Sprachen.',
            actionLabel: 'Multi-Lang laden',
            onApply: () => {
              setEnabled(true);
              setLanguages('deu+eng+fra+ita');
              setKeepOriginals(true);
              onNotify('Mehrsprachiges OCR-Profil (deu+eng+fra+ita + Original-Aufbewahrung) geladen.');
            },
          },
          {
            id: 'ocr-tax-vault',
            title: 'Steuer- & Beleg-Tresor (Originale behalten)',
            description: 'Bewahrt unbearbeitete Scan-Originale parallel zu den durchsuchbaren PDF/A-Dateien auf.',
            actionLabel: 'Steuer-Profil laden',
            onApply: () => {
              setEnabled(true);
              setKeepOriginals(true);
              setGroupByYear(true);
              setNotifyPush(true);
              onNotify('Steuer- & Beleg-Profil mit Original-Sicherung aktiviert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'ocr-langs',
            title: 'Installierte Tesseract-Sprachpakete prüfen',
            description: 'Listet alle auf dem Arch-Host verfügbaren OCR-Sprachmodelle auf.',
            command: 'tesseract --list-langs',
          },
          {
            id: 'ocr-test-run',
            title: 'Einzel-PDF mit OCRmyPDF (PDF/A) testen',
            description: 'Prüft lokale OCR-Konvertierung inkl. Deskew & Rotation auf einer Beispieldatei.',
            command: `ocrmypdf -l ${languages} --deskew --rotate-pages --skip-text "${inboxDir}/sample.pdf" "${archiveDir}/sample_ocr.pdf"`,
          },
          {
            id: 'ocr-timer',
            title: 'OCR-Watchdog Systemd-Timer kontrollieren',
            description: 'Zeigt aktiven Scan-Zeitplan und letzte Verarbeitungsprotokolle.',
            command: 'systemctl list-timers "*arctis*ocr*" --all',
          },
          {
            id: 'ocr-pdftotext',
            title: 'Volltext-Schicht einer archivierten PDF prüfen',
            description: 'Verifiziert, dass der erzeugte Text sauber durchsuchbar eingebettet wurde.',
            command: `find "${archiveDir}" -name "*.pdf" | head -n 1 | xargs -r pdftotext - - | head -n 20`,
          },
        ]}
      />

      {/* Header & Primary Action */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2">
            <FileSearch className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Papierloses Büro · Auto-OCR-Posteingang („Belege-Sortierer“)
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Lege gescannte Rechnungen, Briefe oder Handy-Fotos einfach in den Posteingangs-Ordner. Das NAS macht PDFs &amp; Bilder per lokaler Texterkennung (OCR) volltext-durchsuchbar und sortiert sie nach Schlagworten und Jahr automatisch ins Archiv — komplett ohne Cloud.
          </p>
          {status && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Wartend: {status.pendingFiles.length} Datei(en)</span>
              <span aria-hidden="true">·</span>
              <span>OCRmyPDF: {status.tools.ocrmypdf ? 'bereit' : 'fehlt'}</span>
              <span aria-hidden="true">·</span>
              <span>Tesseract: {status.tools.tesseract ? 'bereit' : 'fehlt'}</span>
              <span aria-hidden="true">·</span>
              <span>Automatik: {status.timerActive ? `alle ${status.config.scheduleMinutes} Min.` : 'manuell'}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading || busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => void handleRunNow()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white whitespace-nowrap disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {busy ? 'Verarbeite Belege...' : 'Posteingang jetzt sortieren'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {toolsMissing && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 space-y-1">
          <div className="font-semibold">Hinweis zur Texterkennung auf dem Arch-Host</div>
          <p>
            Aktuell sind weder <span className="font-mono">ocrmypdf</span> noch <span className="font-mono">tesseract</span> installiert. Belege werden trotzdem nach Dateiname sortiert; für vollständige PDF- &amp; Bild-Texterkennung installiere im Paketmanager die Pakete <span className="font-mono">ocrmypdf tesseract tesseract-data-deu poppler</span>.
          </p>
        </div>
      )}

      {/* Pending Inbox Queue */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Warteschlange im Posteingang ({status?.pendingFiles.length ?? 0})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {inboxDir}
            </p>
          </div>
          {onOpenFolder && status?.inboxExists && (
            <button
              type="button"
              onClick={() => onOpenFolder(inboxDir)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Ordner öffnen
            </button>
          )}
        </div>

        {!status || status.pendingFiles.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-white/[0.06]">
            Alles erledigt — aktuell liegen keine unbearbeiteten PDFs oder Bild-Scans im Posteingang.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border-t border-slate-100 dark:border-white/[0.06]">
            {status.pendingFiles.map((f) => (
              <div key={f.path} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{f.name}</div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {f.ext.toUpperCase().replace('.', '')} · {fmtSize(f.sizeBytes)} · {new Date(f.mtimeIso).toLocaleString('de-DE')}
                  </div>
                </div>
                <span className="text-amber-600 dark:text-amber-400 font-medium whitespace-nowrap">
                  Wartet auf OCR
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Configuration & Keyword Sorting Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Ordner, OCR-Sprache &amp; Zeitplan
          </h3>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Posteingangs-Ordner (Scanner- / Upload-Ziel)
              </label>
              <input
                type="text"
                value={inboxDir}
                onChange={(e) => setInboxDir(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Archiv-Ordner (fertig sortierte, durchsuchbare PDFs)
              </label>
              <input
                type="text"
                value={archiveDir}
                onChange={(e) => setArchiveDir(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Texterkennungs-Sprache
                </label>
                <select
                  value={languages}
                  onChange={(e) => setLanguages(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                >
                  <option value="deu+eng">Deutsch + Englisch (deu+eng)</option>
                  <option value="deu">Nur Deutsch (deu)</option>
                  <option value="eng">Nur Englisch (eng)</option>
                  <option value="deu+eng+fra">Deutsch + Englisch + Französisch</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Prüf-Intervall (Minuten)
                </label>
                <select
                  value={scheduleMinutes}
                  onChange={(e) => setScheduleMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                >
                  <option value={5}>Alle 5 Minuten</option>
                  <option value={15}>Alle 15 Minuten</option>
                  <option value={30}>Alle 30 Minuten</option>
                  <option value={60}>Stündlich</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Automatische Hintergrund-Verarbeitung aktivieren (systemd-Timer)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={autoSortByRules}
                  onChange={(e) => setAutoSortByRules(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Belege automatisch per Schlüsselwort-Regeln in Themenordner sortieren</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={groupByYear}
                  onChange={(e) => setGroupByYear(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Erkanntes Jahr automatisch als Unterordner anlegen (z. B. /Rechnungen/2026/)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={keepOriginals}
                  onChange={(e) => setKeepOriginals(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Original-Scan zusätzlich im Ordner „_Originale“ aufbewahren</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={notifyPush}
                  onChange={(e) => setNotifyPush(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Handy-Push-Meldung senden, wenn neue Dokumente archiviert wurden</span>
              </label>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Einstellungen &amp; Regeln speichern
              </button>
            </div>
          </div>
        </div>

        {/* Sorting Rules */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Sortier-Regeln ({rules.length})
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Erster Treffer gewinnt
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-64 overflow-y-auto">
            {rules.map((rule) => (
              <div key={rule.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) =>
                        setRules((prev) =>
                          prev.map((r) => (r.id === rule.id ? { ...r, enabled: e.target.checked } : r))
                        )
                      }
                    />
                    <span className="font-medium text-slate-900 dark:text-slate-100">{rule.name}</span>
                    <span className="text-slate-400">→</span>
                    <span className="font-mono text-[#0067C0] dark:text-[#4CC2FF]">/{rule.targetSubdir}</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 pl-5 truncate">
                    Stichwörter: {rule.keywords.join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRules((prev) => prev.filter((r) => r.id !== rule.id))}
                  className="p-1 text-slate-400 hover:text-rose-500"
                  title="Regel entfernen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Add new rule */}
          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2 text-xs">
            <div className="font-medium text-slate-700 dark:text-slate-300">Neue Sortier-Regel hinzufügen</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Name (z. B. Auto & Werkstatt)"
                value={newRuleName}
                onChange={(e) => setNewRuleName(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                placeholder="Ziel-Unterordner (z. B. Auto)"
                value={newRuleSubdir}
                onChange={(e) => setNewRuleSubdir(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Schlüsselwörter kommagetrennt (z. B. tüv, werkstatt, reifen)"
                value={newRuleKeywords}
                onChange={(e) => setNewRuleKeywords(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddRule}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Hinzufügen
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Processed History */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400" />
            Zuletzt verarbeitete Belege ({status?.config.history.length ?? 0})
          </h3>
          {onOpenFolder && status?.archiveExists && (
            <button
              type="button"
              onClick={() => onOpenFolder(archiveDir)}
              className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
            >
              Archiv im Dateimanager öffnen
            </button>
          )}
        </div>

        {!status || status.config.history.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            Noch keine Belege verarbeitet. Sobald Scans im Posteingang verarbeitet wurden, erscheinen sie hier samt erkanntem Textauszug.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status.config.history.map((item) => (
              <div key={item.id} className="py-3 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {item.status === 'OK' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{item.sourceName}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-[#0067C0] dark:text-[#4CC2FF] font-medium">
                      {item.matchedCategory} ({item.detectedYear})
                    </span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {item.engine} · {(item.durationMs / 1000).toFixed(1)}s · {new Date(item.processedAt).toLocaleString('de-DE')}
                  </div>
                </div>
                <div className="pl-6 text-slate-600 dark:text-slate-400 truncate">
                  {item.snippet}
                </div>
                <div className="pl-6 text-[11px] font-mono text-slate-400 truncate">
                  Ziel: {item.destPath}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
