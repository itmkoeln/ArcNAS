import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Search,
  RefreshCw,
  Tag,
  Building2,
  Calendar,
  FolderOpen,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  Edit3,
  Sparkles,
  FileCheck2,
  X,
} from 'lucide-react';
import { ArchivedDocumentRecord, DocumentArchiveStatus } from '../../types/nas';
import { fetchLiveDocArchiveStatus, updateLiveDocArchiveMeta } from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface DocumentArchivePanelProps {
  token: string | null;
  onNotify?: (message: string) => void;
  initialViewMode?: DualViewMode;
}

const DOC_TYPES: Array<ArchivedDocumentRecord['documentType']> = [
  'Rechnung',
  'Vertrag',
  'Steuer',
  'Versicherung',
  'Behörde',
  'Kontoauszug',
  'Sonstiges',
];

const DOC_TYPE_COLORS: Record<ArchivedDocumentRecord['documentType'], string> = {
  Rechnung: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  Vertrag: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  Steuer: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
  Versicherung: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  Behörde: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
  Kontoauszug: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25',
  Sonstiges: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25',
};

export const DocumentArchivePanel: React.FC<DocumentArchivePanelProps> = ({
  token,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<DocumentArchiveStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [selectedCorrespondent, setSelectedCorrespondent] = useState<string>('ALL');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');

  // DSM/QNAP Root Setup Wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [rootInput, setRootInput] = useState('/mnt/storage/documents');

  // Inline Metadata Editor Modal
  const [editingDoc, setEditingDoc] = useState<ArchivedDocumentRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCorrespondent, setEditCorrespondent] = useState('');
  const [editType, setEditType] = useState<ArchivedDocumentRecord['documentType']>('Sonstiges');
  const [editTagsInput, setEditTagsInput] = useState('');

  const loadArchive = useCallback(
    async (customRoot?: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchLiveDocArchiveStatus(token, customRoot);
        setStatus(res);
        if (res.archiveRoot) setRootInput(res.archiveRoot);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Dokumenten-Archiv konnte nicht geladen werden.');
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    void loadArchive();
  }, [loadArchive]);

  const filteredDocs = useMemo(() => {
    const docs = status?.documents ?? [];
    const q = query.trim().toLowerCase();
    return docs.filter((doc) => {
      if (selectedType !== 'ALL' && doc.documentType !== selectedType) return false;
      if (selectedCorrespondent !== 'ALL' && doc.correspondent !== selectedCorrespondent) return false;
      if (selectedTag !== 'ALL' && !doc.tags.includes(selectedTag)) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.fileName.toLowerCase().includes(q) ||
        doc.correspondent.toLowerCase().includes(q) ||
        doc.excerpt.toLowerCase().includes(q) ||
        doc.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [status, query, selectedType, selectedCorrespondent, selectedTag]);

  const handleReindex = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateLiveDocArchiveMeta(token, { action: 'reindex' });
      setNotice(res.message);
      onNotify?.(res.message);
      await loadArchive();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Neu-Indizierung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoot = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateLiveDocArchiveMeta(token, {
        action: 'set-root',
        archiveRoot: rootInput.trim(),
      });
      setNotice(res.message);
      onNotify?.(res.message);
      setWizardOpen(false);
      setWizardStep(0);
      await loadArchive();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archivpfad konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (doc: ArchivedDocumentRecord) => {
    setEditingDoc(doc);
    setEditTitle(doc.title);
    setEditCorrespondent(doc.correspondent);
    setEditType(doc.documentType);
    setEditTagsInput(doc.tags.join(', '));
  };

  const handleSaveDocMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const tags = editTagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await updateLiveDocArchiveMeta(token, {
        action: 'tag-document',
        docId: editingDoc.id,
        title: editTitle.trim() || editingDoc.title,
        correspondent: editCorrespondent.trim() || 'Unbekannt',
        documentType: editType,
        tags,
      });
      setNotice(res.message);
      onNotify?.(res.message);
      setEditingDoc(null);
      await loadArchive();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Metadaten konnten nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const ocrCount = (status?.documents ?? []).filter((d) => d.ocrIndexed).length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="OCR-Dokumentenarchiv & PDF-Posteingang"
        subtitle="Durchsuchbares Paperless-Dokumentenarchiv mit Korrespondenten-, Typ- & Schlagwort-Filtern im Dual-View-Studio."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-document-archive-audit-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — Dokumenten-Archiv Integritäts- & Index-Bericht',
            `Archiv-Wurzel: ${status?.archiveRoot || rootInput}`,
            `Dokumente gesamt: ${status?.documents.length ?? 0} · OCR-indiziert: ${ocrCount}`,
            `Aktuelle Filter-Auswahl: ${filteredDocs.length} Treffer (Typ=${selectedType}, Korrespondent=${selectedCorrespondent}, Tag=${selectedTag})`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Archiv-Dokumente',
            value: `${status?.documents.length ?? 0}`,
            sublabel: `${filteredDocs.length} im aktuellen Filter`,
            tone: 'ok',
          },
          {
            label: 'OCR-Volltext-Quote',
            value: `${status?.documents.length ? Math.round((ocrCount / status.documents.length) * 100) : 100}%`,
            sublabel: `${ocrCount} indiziert`,
            tone: 'ok',
          },
          {
            label: 'Korrespondenten',
            value: `${status?.correspondents.length ?? 0}`,
            sublabel: `${status?.allTags.length ?? 0} Schlagworte`,
          },
          {
            label: 'Archiv-Wurzel',
            value: status?.archiveRoot || rootInput,
            sublabel: 'Lokales NAS-Archiv',
          },
        ]}
        templates={[
          {
            id: 'doc-filter-tax',
            title: 'Steuer- & Rechnungs-Ansicht',
            description: 'Filtert das Archiv sofort auf Steuer-Belege für schnelle Jahresabschluss-Prüfungen.',
            actionLabel: 'Steuer-Filter aktivieren',
            onApply: () => {
              setSelectedType('Steuer');
              setSelectedTag('ALL');
              onNotify?.('Archiv-Filter auf Dokumenttyp „Steuer“ gesetzt.');
            },
          },
          {
            id: 'doc-reindex-now',
            title: 'Volltext-Index neu aufbauen',
            description: 'Synchronisiert neu eingetroffene OCR-PDFs und Metadaten direkt aus dem Archiv-Ordner.',
            actionLabel: 'Neu indizieren',
            onApply: () => void handleReindex(),
          },
          {
            id: 'doc-reset-filters',
            title: 'Alle Filter zurücksetzen',
            description: 'Zeigt wieder alle archivierten Dokumente, Korrespondenten und Schlagworte an.',
            actionLabel: 'Gesamtansicht',
            onApply: () => {
              setQuery('');
              setSelectedType('ALL');
              setSelectedCorrespondent('ALL');
              setSelectedTag('ALL');
              onNotify?.('Alle Dokumenten-Filter zurückgesetzt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'doc-count',
            title: 'PDF-Bestand & Größe im Archiv-Pfad prüfen',
            description: 'Ermittelt Dateianzahl und Gesamtgröße des Dokumentenarchivs.',
            command: `find "${status?.archiveRoot || rootInput}" -type f -iname "*.pdf" | wc -l && du -sh "${status?.archiveRoot || rootInput}"`,
          },
          {
            id: 'doc-grep-fulltext',
            title: 'Volltext-Suche direkt per CLI (pdfgrep)',
            description: 'Durchsucht alle OCR-PDFs direkt im Terminal nach Rechnungsnummern oder IBANs.',
            command: `pdfgrep -rin "IBAN" "${status?.archiveRoot || rootInput}" | head -n 20`,
          },
          {
            id: 'doc-perms',
            title: 'Zugriffsrechte & Read-Only-Schutz prüfen',
            description: 'Kontrolliert Besitz- und ACL-Rechte auf dem Dokumenten-Dataset.',
            command: `ls -ld "${status?.archiveRoot || rootInput}" && getfacl "${status?.archiveRoot || rootInput}"`,
          },
          {
            id: 'doc-checksums',
            title: 'Revisionssichere SHA-256-Inventarliste erzeugen',
            description: 'Erstellt eine prüfbare Hash-Liste aller archivierten Dokumente.',
            command: `find "${status?.archiveRoot || rootInput}" -type f -iname "*.pdf" -exec sha256sum {} + > /tmp/arctis-doc-archive.sha256`,
          },
        ]}
      />

      {/* Header Bar */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF]">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Dokumenten-Archiv (Paperless-Ansicht)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatische Korrespondenten-, Typ- &amp; Volltext-Indizierung direkt auf Ihrem NAS-Speicher.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void handleReindex()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || busy ? 'animate-spin' : ''}`} />
            Neu indizieren
          </button>
          <button
            type="button"
            onClick={() => {
              setWizardStep(0);
              setWizardOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Archiv-Assistent
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Dokumente</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {status?.documents.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate font-mono">
            {status?.archiveRoot || '—'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">OCR-indiziert</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {ocrCount} / {status?.documents.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            pdftotext {status?.tools.pdftotext ? 'aktiv' : 'n.v.'} · OCR {status?.tools.ocrmypdf || status?.tools.tesseract ? 'aktiv' : 'n.v.'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Korrespondenten</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {status?.correspondents.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Automatisch erkannt</div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Aktive Schlagwörter</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {status?.allTags.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Filterbar nach Tag</div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Search & Facet Filter Toolbar */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Volltext, Titel, Korrespondent oder Schlagwort durchsuchen…"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white focus:outline-none focus:border-[#0067C0]"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
            >
              <option value="ALL">Alle Dokumenttypen</option>
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={selectedCorrespondent}
              onChange={(e) => setSelectedCorrespondent(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
            >
              <option value="ALL">Alle Korrespondenten</option>
              {(status?.correspondents ?? []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(status?.allTags?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1 flex items-center gap-1">
              <Tag className="w-3 h-3" /> Tags:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTag('ALL')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                selectedTag === 'ALL'
                  ? 'bg-[#0067C0] text-white border-[#0067C0]'
                  : 'bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.1]'
              }`}
            >
              Alle
            </button>
            {status?.allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(selectedTag === tag ? 'ALL' : tag)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                  selectedTag === tag
                    ? 'bg-[#0067C0] text-white border-[#0067C0]'
                    : 'bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.1] hover:border-[#0067C0]/50'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Document Cards Grid */}
      {loading && !status ? (
        <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl">
          Dokumenten-Archiv wird gescannt…
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl space-y-2">
          <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Keine Dokumente gefunden
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Legen Sie PDF-, TXT- oder Scan-Dateien im konfigurierten Archiv-Verzeichnis ab oder passen Sie die aktiven Filter an.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredDocs.map((doc) => (
            <div
              key={doc.id}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-[#0067C0]/40 dark:hover:border-[#4CC2FF]/35 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 text-[10.5px] font-semibold rounded border ${
                          DOC_TYPE_COLORS[doc.documentType]
                        }`}
                      >
                        {doc.documentType}
                      </span>
                      {doc.ocrIndexed && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-medium rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                          <FileCheck2 className="w-3 h-3" /> OCR
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white mt-1.5 truncate">
                      {doc.title}
                    </h4>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {doc.fileName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditModal(doc)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                    title="Metadaten & Tags bearbeiten"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    {doc.correspondent}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {doc.documentDate}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {doc.sizeKb.toLocaleString('de-DE')} KB
                  </span>
                </div>

                {doc.excerpt && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#11141B] border border-slate-100 dark:border-white/[0.06] rounded-lg p-2.5 line-clamp-2 leading-relaxed">
                    {doc.excerpt}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                {doc.tags.length === 0 ? (
                  <span className="text-[11px] text-slate-400 italic">Keine Tags</span>
                ) : (
                  doc.tags.map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded text-[10.5px] font-medium bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300"
                    >
                      #{t}
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* DSM/QNAP Archive Root Wizard */}
      {wizardOpen && (
        <DsmQnapWizard
          title="Dokumenten-Archiv einrichten"
          subtitle="Paperless-Stil Archiv-Wurzelverzeichnis & Auto-Klassifizierung"
          icon={<Sparkles className="w-4 h-4" />}
          currentStep={wizardStep}
          onStepChange={setWizardStep}
          onClose={() => setWizardOpen(false)}
          busy={busy}
          submitLabel="Archivpfad übernehmen"
          onSubmit={() => void handleSaveRoot()}
          steps={[
            {
              id: 'root',
              title: 'Archiv-Verzeichnis',
              subtitle: 'Speicherort auf einem NAS-Pool festlegen',
              canProceed: rootInput.trim().startsWith('/'),
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      Absoluter Pfad zum Dokumenten-Ordner
                    </label>
                    <input
                      type="text"
                      value={rootInput}
                      onChange={(e) => setRootInput(e.target.value)}
                      placeholder="/mnt/storage/documents"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      Unterstützte Verzeichnisse liegen innerhalb freigegebener Speicherpfade (z. B. <code className="font-mono">/mnt/...</code>, <code className="font-mono">/srv/...</code>, <code className="font-mono">/data/...</code>).
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-sky-500/8 border border-sky-500/20 text-xs text-slate-700 dark:text-slate-300">
                    Beim Speichern werden PDF- und Textdokumente automatisch nach Korrespondent, Dokumenttyp und Schlagwörtern klassifiziert.
                  </div>
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Einstellungen prüfen und Indizierung starten',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'Archiv-Wurzelverzeichnis', value: rootInput.trim(), mono: true },
                    {
                      label: 'Volltext-Extraktion',
                      value: status?.tools.pdftotext ? 'pdftotext aktiv' : 'Dateinamen- & Text-Fallback',
                    },
                    {
                      label: 'Auto-Klassifizierung',
                      value: 'Rechnung, Vertrag, Steuer, Versicherung, Behörde, Kontoauszug',
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      )}

      {/* Inline Metadata Edit Modal */}
      {editingDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveDocMeta(e)}
            className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-slate-50 dark:bg-[#0E1117] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Dokument-Metadaten bearbeiten
                </h4>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {editingDoc.fileName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Titel</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Korrespondent
                  </label>
                  <input
                    type="text"
                    value={editCorrespondent}
                    onChange={(e) => setEditCorrespondent(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dokumenttyp
                  </label>
                  <select
                    value={editType}
                    onChange={(e) =>
                      setEditType(e.target.value as ArchivedDocumentRecord['documentType'])
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  >
                    {DOC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Schlagwörter (kommagetrennt)
                </label>
                <input
                  type="text"
                  value={editTagsInput}
                  onChange={(e) => setEditTagsInput(e.target.value)}
                  placeholder="Steuer2026, Wichtig, Bezahlt"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0E1117] border-t border-slate-200 dark:border-white/[0.08] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] disabled:opacity-50"
              >
                Speichern
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
