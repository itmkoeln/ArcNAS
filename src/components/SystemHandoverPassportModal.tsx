import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { NasState } from '../types/nas';
import {
  buildSystemHandoverPassport,
  createDefaultPassportConfig,
  PASSPORT_PROFILES,
  PASSPORT_SECTION_LABELS,
  PassportConfig,
  PassportProfileId,
  PassportSectionKey,
} from '../utils/systemHandoverPassport';
import { useI18n } from '../i18n/LanguageContext';

interface SystemHandoverPassportModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNotify?: (msg: string) => void;
  initialProfile?: PassportProfileId;
}

export const SystemHandoverPassportModal: React.FC<SystemHandoverPassportModalProps> = ({
  open,
  onClose,
  state,
  onNotify,
  initialProfile = 'admin-full',
}) => {
  const { t: tr } = useI18n();
  const [config, setConfig] = useState<PassportConfig>(() =>
    createDefaultPassportConfig(initialProfile)
  );
  const [viewTab, setViewTab] = useState<'configure' | 'preview'>('configure');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);

  const doc = useMemo(() => buildSystemHandoverPassport(state, config), [state, config]);

  if (!open) return null;

  const applyProfile = (profileId: PassportProfileId) => {
    const preset = PASSPORT_PROFILES.find((p) => p.id === profileId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      profile: preset.id,
      redactSensitive: preset.redactSensitive,
      includeSections: { ...preset.includeSections },
    }));
  };

  const toggleSection = (key: PassportSectionKey) => {
    setConfig((prev) => ({
      ...prev,
      includeSections: {
        ...prev.includeSections,
        [key]: !prev.includeSections[key],
      },
    }));
  };

  const handleDownloadHtml = () => {
    const blob = new Blob([doc.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.filename;
    link.click();
    URL.revokeObjectURL(url);
    onNotify?.(`System-Übergabe-Pass „${doc.filename}“ exportiert (SHA-256 ${doc.sha256Seal.slice(0, 12)}…).`);
  };

  const handlePrintPassport = () => {
    const frame = printFrameRef.current;
    if (!frame) return;
    const frameDoc = frame.contentDocument || frame.contentWindow?.document;
    if (!frameDoc) return;
    frameDoc.open();
    frameDoc.write(doc.html);
    frameDoc.close();
    window.setTimeout(() => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        handleDownloadHtml();
      }
    }, 120);
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(doc.plainTextSummary);
      setCopiedSummary(true);
      onNotify?.('Übergabe-Zusammenfassung inkl. SHA-256-Siegel kopiert.');
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      onNotify?.('Zwischenablage nicht verfügbar — bitte HTML-Export nutzen.');
    }
  };

  const toneClass =
    doc.healthStatusLabel === 'GESUND'
      ? 'text-emerald-700 dark:text-emerald-400'
      : doc.healthStatusLabel === 'HINWEIS'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-red-700 dark:text-red-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={tr('System-Übergabe- & Gesundheits-Pass (HTML)')}
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.09] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>v3.7.0 Polusa Alaudo</span>
              <span aria-hidden="true">·</span>
              <span>Offline-HTML &amp; A4-Druck</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">SHA-256 {doc.sha256Seal.slice(0, 12)}</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white truncate mt-0.5">
              {tr('System-Übergabe- & Gesundheits-Pass (HTML)')}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.09]">
              <button
                type="button"
                onClick={() => setViewTab('configure')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewTab === 'configure'
                    ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tr('Konfiguration')}
              </button>
              <button
                type="button"
                onClick={() => setViewTab('preview')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewTab === 'preview'
                    ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tr('HTML-Vorschau')}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Schließen')}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-6 py-3 bg-slate-50/70 dark:bg-[#050505] border-b border-slate-200 dark:border-white/[0.08] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Systemzustand')}</div>
            <div className={`font-mono tabular-nums font-semibold mt-0.5 ${toneClass}`}>
              {doc.healthScore}/100 · {doc.healthStatusLabel}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Enthaltene Kapitel')}</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
              {doc.sectionCount} / 6 aktiv
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Datenschutz-Schwärzung')}</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
              {config.redactSensitive ? `Aktiv (${doc.redactedFieldCount} Felder)` : 'Aus (Klartext)'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">{tr('Dateigröße (Offline-HTML)')}</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
              {(doc.html.length / 1024).toFixed(1)} KB
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {viewTab === 'configure' ? (
            <>
              {/* Profile Selector */}
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {tr('Übergabe-Profil wählen')}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {PASSPORT_PROFILES.map((preset) => {
                    const active = config.profile === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyProfile(preset.id)}
                        className={`text-left p-3.5 rounded-lg border transition-colors ${
                          active
                            ? 'border-[#0077e6] dark:border-[#4CC2FF] bg-[#0077e6]/[0.05] dark:bg-[#4CC2FF]/[0.08]'
                            : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/[0.18]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            {tr(preset.label)}
                          </span>
                          {active && (
                            <ShieldCheck className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          {preset.shortDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Privacy Redaction Toggle */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-[#0D0D0D] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {config.redactSensitive ? (
                    <EyeOff className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] mt-0.5 shrink-0" />
                  ) : (
                    <Eye className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {tr('IP-Adressen, Seriennummern & Kontodaten schwärzen')}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Maskiert IPv4/IPv6-Adressen, Laufwerks-Seriennummern, MAC-Adressen, Domains und E-Mail-Konten für sichere Support-Weitergabe.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      redactSensitive: !prev.redactSensitive,
                    }))
                  }
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    config.redactSensitive
                      ? 'bg-[#0077e6] text-white'
                      : 'bg-white dark:bg-[#171717] border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {config.redactSensitive ? tr('Schwärzung aktiv') : tr('Schwärzung einschalten')}
                </button>
              </div>

              {/* Chapter Checkboxes */}
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {tr('Kapitel im Übergabe-Pass')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(Object.keys(PASSPORT_SECTION_LABELS) as PassportSectionKey[]).map((key) => {
                    const checked = config.includeSections[key];
                    const meta = PASSPORT_SECTION_LABELS[key];
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'border-slate-300 dark:border-white/[0.16] bg-white dark:bg-[#111111]'
                            : 'border-slate-200/70 dark:border-white/[0.06] opacity-70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSection(key)}
                          className="mt-1 accent-[#0077e6]"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {meta.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {meta.subtitle}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Optional Operator & Emergency Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tr('Verantwortlicher / Betreiber (optional)')}
                  </label>
                  <input
                    type="text"
                    value={config.operatorName}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, operatorName: e.target.value }))
                    }
                    placeholder="z. B. Thomas Müller · Heim-NAS Admin"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white focus:outline-none focus:border-[#0077e6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tr('Notfall-Hinweis zu Tresor-/Wiederherstellungsschlüsseln (optional)')}
                  </label>
                  <input
                    type="text"
                    value={config.emergencyLocationNote}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        emergencyLocationNote: e.target.value,
                      }))
                    }
                    placeholder="z. B. LUKS- & Bitwarden-Notfallblatt im Haus-Tresor Ordner A"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white focus:outline-none focus:border-[#0077e6]"
                  />
                </div>
              </div>

              {/* SHA-256 Integrity Seal */}
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>SHA-256 Integritätssiegel:</span>
                </div>
                <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                  {doc.sha256Seal}
                </span>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.12] overflow-hidden bg-white h-[460px]">
              <iframe
                title="System-Übergabe-Pass Vorschau"
                sandbox=""
                srcDoc={doc.html}
                className="w-full h-full border-0 bg-white"
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate max-w-sm">
            {doc.filename}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              {copiedSummary ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedSummary ? tr('Kopiert') : tr('Text kopieren')}
            </button>
            <button
              type="button"
              onClick={handlePrintPassport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              {tr('A4 drucken / PDF')}
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              disabled={doc.sectionCount === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0077e6] hover:bg-[#0063c2] text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {tr('HTML-Pass herunterladen')}
            </button>
          </div>
        </div>
      </div>

      {/* Hidden iframe strictly for safe popup-free A4 printing */}
      <iframe
        ref={printFrameRef}
        title="ArctisOS Passport Print Frame"
        className="hidden"
      />
    </div>
  );
};
