import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  ASCII_PALETTES,
  AsciiPaletteId,
  BUILTIN_GRAYSCALE_PRESETS,
  convertImageUrlToAscii,
  DEFAULT_GRAYSCALE_ASCII_OPTIONS,
  generateLiveDualNasPavoAscii,
  GrayscaleAsciiOptions,
  GrayscaleAsciiResult,
} from '../../utils/grayscaleAsciiEngine';
import { ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE } from '../../data/releaseHistory';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface GrayscaleAsciiStudioProps {
  activeCustomAscii: string | null;
  busy?: boolean;
  onPreviewAsciiChange: (ascii: string | null) => void;
  onApplyToHost: (ascii: string) => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const GrayscaleAsciiStudio: React.FC<GrayscaleAsciiStudioProps> = ({
  activeCustomAscii,
  busy = false,
  onPreviewAsciiChange,
  onApplyToHost,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [sourceMode, setSourceMode] = useState<'combined' | 'pavo' | 'nas' | 'upload'>('combined');
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string>('');
  const [options, setOptions] = useState<GrayscaleAsciiOptions>({
    ...DEFAULT_GRAYSCALE_ASCII_OPTIONS,
    columns: 74,
    contrast: 1.35,
    gamma: 0.88,
    edgeBoost: 0.2,
  });
  const [result, setResult] = useState<GrayscaleAsciiResult | null>(null);
  const [converting, setConverting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  // Run real Grayscale => ASCII conversion whenever source or sliders change
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setConverting(true);
      setErrorMsg(null);
      try {
        let next: GrayscaleAsciiResult;
        if (sourceMode === 'combined') {
          next = await generateLiveDualNasPavoAscii(options);
        } else if (sourceMode === 'upload') {
          if (!uploadedUrl) {
            setConverting(false);
            return;
          }
          next = await convertImageUrlToAscii(uploadedUrl, {
            ...options,
            cropFrac: [0, 0, 1, 1],
          });
        } else {
          const preset = BUILTIN_GRAYSCALE_PRESETS.find((p) => p.id === sourceMode);
          if (!preset) {
            setConverting(false);
            return;
          }
          next = await convertImageUrlToAscii(preset.imageUrl, {
            ...options,
            cropFrac: preset.defaultOptions.cropFrac ?? [0, 0, 1, 1],
          });
        }
        if (!cancelled) {
          setResult(next);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Graustufen-Konvertierung fehlgeschlagen.'
          );
        }
      } finally {
        if (!cancelled) setConverting(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [sourceMode, uploadedUrl, options]);

  const selectPreset = (presetId: 'combined' | 'pavo' | 'nas') => {
    const preset = BUILTIN_GRAYSCALE_PRESETS.find((p) => p.id === presetId);
    setSourceMode(presetId);
    if (preset) {
      setOptions((prev) => ({
        ...prev,
        columns: preset.defaultOptions.columns ?? prev.columns,
        contrast: preset.defaultOptions.contrast ?? 1.35,
        gamma: preset.defaultOptions.gamma ?? 0.9,
        edgeBoost: preset.defaultOptions.edgeBoost ?? 0.2,
        invert: preset.defaultOptions.invert ?? false,
      }));
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Bitte eine gültige Bilddatei (PNG, JPG, WebP) auswählen.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Bilddatei darf maximal 8 MB groß sein.');
      return;
    }
    if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    const nextUrl = URL.createObjectURL(file);
    setUploadedUrl(nextUrl);
    setUploadedName(file.name);
    setSourceMode('upload');
    setOptions((prev) => ({
      ...prev,
      columns: 64,
      invert: false,
      contrast: 1.25,
      gamma: 0.95,
      edgeBoost: 0.18,
    }));
    onNotify(`Bild „${file.name}“ geladen — Graustufen-ASCII live berechnet.`);
  };

  const buildCaptionedAscii = (): string => {
    if (!result) return '';
    const safeCodename = ARCTIS_LATEST_RELEASE.codename
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (sourceMode === 'combined') {
      return `${result.ascii}\n  [ ARCTIS-OS 4-BAY NAS ]             [ Codename: ${safeCodename} · v${ARCTIS_CURRENT_VERSION} ]`;
    }
    return result.ascii;
  };

  const handleDownloadTxt = () => {
    const text = buildCaptionedAscii();
    if (!text) return;
    const blob = new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-ascii-${sourceMode}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('ASCII-Art als .txt heruntergeladen.');
  };

  const currentCaptionAscii = buildCaptionedAscii();

  return (
    <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-white/[0.08]">
        <DualViewStudioBanner
          title="OLED- & 7-Bit-ASCII TTY-Artwork Studio"
          subtitle="ITU-R BT.709 Graustufen-Konvertierung & Sobel-Kantenschärfung für /dev/tty1, /etc/issue & Arch-ISO"
          versionTag="v3.11.0 Arktika Somaterio"
          mode={viewMode}
          onModeChange={setViewMode}
          kpis={[
            {
              label: 'Release-Motiv',
              value: ARCTIS_LATEST_RELEASE.codename,
              sublabel: `v${ARCTIS_CURRENT_VERSION} (${ARCTIS_LATEST_RELEASE.animalNameDe})`,
              tone: 'ok',
            },
            {
              label: 'Zeichenbreite',
              value: `${options.columns} Spalten`,
              sublabel: '80×25 VGA-sicher',
            },
            {
              label: 'Kontrast / Gamma',
              value: `${options.contrast.toFixed(2)} / ${options.gamma.toFixed(2)}`,
              sublabel: `Kanten: ${Math.round(options.edgeBoost * 100)} %`,
            },
            {
              label: 'Host-Banner',
              value: activeCustomAscii ? 'Benutzerdefiniert' : 'Standard',
              sublabel: sourceMode.toUpperCase(),
            },
          ]}
          templates={[
            {
              id: 'tpl-ascii-dual',
              title: 'Dual NAS + Maskottchen (Standard)',
              actionLabel: '80×25 TTY laden',
              description: 'Kombiniert das 4-Bay-NAS links mit dem aktuellen Release-Tier rechts.',
              onApply: () => selectPreset('combined'),
            },
            {
              id: 'tpl-ascii-oled',
              title: 'OLED High-Contrast Scharf',
              actionLabel: 'OLED anwenden',
              description: 'Erhöht Kontrast auf 1.55 und Sobel-Kanten auf 30 % für maximale TTY-Lesbarkeit.',
              onApply: () => {
                setOptions((prev) => ({ ...prev, contrast: 1.55, gamma: 0.84, edgeBoost: 0.3 }));
                onNotify('OLED High-Contrast Preset angewendet.');
              },
            },
            {
              id: 'tpl-ascii-vga-compact',
              title: 'Kompakt 64 Spalten (Seriell/IPMI)',
              actionLabel: 'IPMI anwenden',
              description: 'Optimiert die Breite auf 64 Spalten für enge serielle Konsolen und BMC-KVM.',
              onApply: () => {
                setOptions((prev) => ({ ...prev, columns: 64, contrast: 1.35 }));
                onNotify('Kompakt-Preset (64 Spalten für IPMI/Serial) gesetzt.');
              },
            },
          ]}
          expertChecks={[
            {
              id: 'chk-ascii-issue',
              title: 'Aktives /etc/issue Login-Banner prüfen',
              command: 'head -n 25 /etc/issue && wc -L /etc/issue',
              description: 'Maximale Zeilenbreite ≤ 79 Zeichen, reines 7-Bit-ASCII.',
            },
            {
              id: 'chk-ascii-tty',
              title: 'Linux-Konsole Schriftart & Framebuffer prüfen',
              command: 'cat /etc/vconsole.conf && fbset -i 2>/dev/null | head -n 10 || true',
              description: 'Zeigt aktive Tastaturbelegung und TTY-Auflösung.',
            },
            {
              id: 'chk-ascii-export',
              title: 'Custom-Banner im ArctisOS-Verzeichnis verifizieren',
              command: 'ls -lh /etc/arctisos/custom-tty-banner.txt 2>/dev/null || echo "Standard-Release-Banner aktiv"',
              description: 'Zeigt aktives Banner-Artefakt oder Standard-Release-Motiv.',
            },
          ]}
          reportFilename="arctisos-tty-ascii-studio.txt"
          buildReportText={() =>
            [
              `ArctisOS v3.11.0 (Arktika Somaterio) — TTY ASCII Studio Konfiguration`,
              `Quelle: ${sourceMode} | Spalten: ${options.columns} | Kontrast: ${options.contrast} | Gamma: ${options.gamma}`,
              `Aktives Custom-Banner: ${activeCustomAscii ? 'Ja' : 'Nein (Release-Standard)'}`,
            ].join('\n')
          }
          onNotify={onNotify}
        />
      </div>
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Grayscale Bild → ASCII-Art Generator (ITU-R BT.709 + Sobel-Kanten)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Wandelt Graustufen-Vorlagen oder eigene Bilder pixelgenau in schattiertes 7-Bit-ASCII für{' '}
              <span className="font-mono">/dev/tty1</span> &amp; das Arch-ISO um.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] font-medium"
          >
            <Upload className="w-3.5 h-3.5" />
            Eigenes Bild laden
          </button>
          {activeCustomAscii && (
            <button
              type="button"
              onClick={() => {
                onPreviewAsciiChange(null);
                onNotify(`Standard-Graustufen-Banner (NAS + ${ARCTIS_LATEST_RELEASE.codename}) wiederhergestellt.`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Standard
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {/* Built-in Grayscale Artwork Presets */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {BUILTIN_GRAYSCALE_PRESETS.map((preset) => {
            const active = sourceMode === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => selectPreset(preset.id)}
                className={`text-left p-2.5 rounded-lg border transition-colors flex items-center gap-3 ${
                  active
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                    : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                }`}
              >
                <img
                  src={preset.imageUrl}
                  alt={preset.label}
                  referrerPolicy="no-referrer"
                  className="w-12 h-10 rounded object-cover bg-black border border-slate-300/60 dark:border-white/[0.12] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {preset.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {preset.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Sliders + Grayscale Source Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Controls */}
          <div className="lg:col-span-8 p-4 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <Sliders className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Graustufen- &amp; Raster-Parameter
                {sourceMode === 'upload' && uploadedName && (
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    ({uploadedName})
                  </span>
                )}
              </span>
              {result && (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {result.columns}×{result.rows} Zeichen · 7-Bit ASCII
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  ASCII-Palette (Helligkeits-Rampe)
                </span>
                <select
                  value={options.paletteId}
                  onChange={(e) =>
                    setOptions((prev) => ({
                      ...prev,
                      paletteId: e.target.value as AsciiPaletteId,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-100 text-xs"
                >
                  {ASCII_PALETTES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                  <span>Breite (Spalten für tty1)</span>
                  <span className="font-mono tabular-nums">{options.columns}</span>
                </div>
                <input
                  type="range"
                  min={sourceMode === 'combined' ? 54 : 36}
                  max={74}
                  step={2}
                  value={options.columns}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, columns: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                  <span>Kontrast</span>
                  <span className="font-mono tabular-nums">{options.contrast.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.4}
                  step={0.05}
                  value={options.contrast}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, contrast: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                  <span>Gamma (Mitteltöne)</span>
                  <span className="font-mono tabular-nums">{options.gamma.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.04}
                  value={options.gamma}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, gamma: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                  <span>Sobel Kanten-Verstärkung</span>
                  <span className="font-mono tabular-nums">{Math.round(options.edgeBoost * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.55}
                  step={0.02}
                  value={options.edgeBoost}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, edgeBoost: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                  <span>Helligkeit</span>
                  <span className="font-mono tabular-nums">
                    {options.brightness >= 0 ? '+' : ''}
                    {Math.round(options.brightness * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.3}
                  max={0.3}
                  step={0.02}
                  value={options.brightness}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, brightness: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={options.invert}
                  onChange={(e) => setOptions((prev) => ({ ...prev, invert: e.target.checked }))}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Invertieren (Hell/Dunkel tauschen)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={options.autoLevel}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, autoLevel: e.target.checked }))
                  }
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Auto-Kontrast (Perzentil-Normalisierung)</span>
              </label>
            </div>
          </div>

          {/* Processed Grayscale Source Preview */}
          <div className="lg:col-span-4 p-3.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                <ImageIcon className="w-3.5 h-3.5" />
                Graustufen-Quelle (BT.709)
              </span>
              {converting && <span className="font-mono text-[#0067C0] dark:text-[#4CC2FF]">Berechne...</span>}
            </div>
            <div className="w-full h-36 rounded-md bg-black border border-slate-300/60 dark:border-white/[0.1] flex items-center justify-center overflow-hidden">
              {result?.grayscaleDataUrl ? (
                <img
                  src={result.grayscaleDataUrl}
                  alt="Verarbeitetes Graustufenbild"
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-500 font-mono">Warte auf Bild...</span>
              )}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="px-3.5 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Live Generated ASCII Art Output & Action Bar */}
        {result && (
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.09] overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                Generiertes 7-Bit Grayscale-ASCII ({result.columns}×{result.rows})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(currentCaptionAscii);
                    setCopied(true);
                    onNotify('Generiertes Grayscale-ASCII in die Zwischenablage kopiert.');
                    window.setTimeout(() => setCopied(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[11px]"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Kopiert' : 'Kopieren'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[11px]"
                >
                  <Download className="w-3 h-3" />
                  .txt
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPreviewAsciiChange(currentCaptionAscii);
                    onNotify('ASCII-Art in tty1-Vorschau & Banner-Skript übernommen.');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 font-medium text-[11px]"
                >
                  In tty1-Vorschau
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onPreviewAsciiChange(currentCaptionAscii);
                    onApplyToHost(currentCaptionAscii);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#0067C0] dark:bg-[#0078D4] hover:bg-[#0057A8] text-white font-semibold text-[11px] disabled:opacity-50"
                >
                  {busy ? 'Wird angewendet...' : 'Auf Host tty1 anwenden'}
                </button>
              </div>
            </div>
            <div className="notranslate bg-[#040608] text-emerald-300 font-mono text-[10px] sm:text-[11px] leading-[1.15] p-4 overflow-x-auto">
              <pre className="whitespace-pre">{currentCaptionAscii}</pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
