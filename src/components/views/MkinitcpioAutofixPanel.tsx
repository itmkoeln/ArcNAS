import React, { useMemo, useState } from 'react';
import {
  Wrench,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  Copy,
  Check,
  Terminal,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { IsoBuilderConfig } from '../../types/nas';
import type { IsoProjectFile } from '../../utils/archIsoGenerators';
import {
  analyzeArchisoInitcpio,
  generateMkinitcpioAutofixScript,
  generateOneLineProfileFixCommand,
} from '../../utils/mkinitcpioAutofix';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface MkinitcpioAutofixPanelProps {
  iso: IsoBuilderConfig;
  projectFiles: IsoProjectFile[];
  buildOs: 'windows' | 'linux';
  onUpdateIsoConfig: (cfg: IsoBuilderConfig) => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const SAMPLE_BUILD_LOG = `(18/28) Install DKMS modules
==> dkms install --no-depmod zfs/2.4.5 -k 6.18.67-1-lts
Error! Bad return status for module build on kernel: 6.18.67-1-lts (x86_64)
==> WARNING: \`dkms install --no-depmod zfs/2.4.5 -k 6.18.67-1-lts' exited 10
(19/28) Updating linux initcpios...
  -> Running build hook: [archiso]
==> WARNING: pv not found; falling back to cp for copy to RAM
  -> Running build hook: [archiso_pxe_common]
==> ERROR: file not found: '/usr/lib/initcpio/ipconfig'
==> WARNING: errors were encountered during the build. The image may not be complete.`;

export const MkinitcpioAutofixPanel: React.FC<MkinitcpioAutofixPanelProps> = ({
  iso,
  projectFiles,
  buildOs,
  onUpdateIsoConfig,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [pastedLog, setPastedLog] = useState('');
  const [showLogScanner, setShowLogScanner] = useState(false);
  const [showFixScript, setShowFixScript] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [lastAutoFixSummary, setLastAutoFixSummary] = useState<string | null>(null);

  const report = useMemo(
    () => analyzeArchisoInitcpio(projectFiles, iso, pastedLog),
    [projectFiles, iso, pastedLog]
  );

  const fixScript = useMemo(() => generateMkinitcpioAutofixScript(iso), [iso]);
  const oneLineCmd = useMemo(
    () => generateOneLineProfileFixCommand(iso, buildOs),
    [iso, buildOs]
  );

  const includePxeHooks = iso.includePxeInitcpioHooks !== false;
  const autoHealEnabled = iso.mkinitcpioAutoHeal !== false;

  const handleRunOneClickFix = (disableZfsOnDkmsError = false) => {
    const nextCfg: IsoBuilderConfig = {
      ...iso,
      mkinitcpioAutoHeal: true,
      includePxeInitcpioHooks: includePxeHooks,
      ...(disableZfsOnDkmsError
        ? {
            rootFsType: 'Btrfs',
            kernelFlavor: 'linux-lts',
            includeZfsRepo: false,
          }
        : {}),
    };

    onUpdateIsoConfig(nextCfg);

    const actions: string[] = [
      includePxeHooks
        ? 'mkinitcpio-nfs-utils (/usr/lib/initcpio/ipconfig) & archiso_pxe_common synchronisiert'
        : 'Schlankes Offline/USB-Initramfs ohne PXE-Hooks aktiviert',
      'pv, mkinitcpio-archiso & DKMS-Build-Tools (bc, cpio, pahole) validiert',
      'Pre-Build Auto-Heal-Skript (fix-mkinitcpio-hooks.sh) im ISO-Build aktiviert',
    ];
    if (disableZfsOnDkmsError) {
      actions.push('Root-FS auf natives Btrfs (linux-lts, ohne zfs-dkms) umgestellt');
    }

    const summary = actions.join(' · ');
    setLastAutoFixSummary(summary);
    onNotify('1-Klick mkinitcpio & ipconfig Auto-Fix erfolgreich auf das Archiso-Profil angewendet.');
  };

  const handleDownloadFixScript = () => {
    const blob = new Blob([fixScript], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fix-mkinitcpio-hooks.sh';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Standalone-Reparaturskript "fix-mkinitcpio-hooks.sh" heruntergeladen.');
  };

  const hasErrors = report.errorCount > 0;
  const hasWarnings = report.warningCount > 0;

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Arch-Update-Schutzschild & Initramfs-Autofix"
        subtitle="Automatische Heilung von mkinitcpio-Hooks, ipconfig (/usr/lib/initcpio/ipconfig), pv und DKMS-Build-Fehlern."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-initramfs-autofix-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — Initramfs & Mkinitcpio Autofix-Bericht',
            `Kernel-Profil: ${iso.kernelFlavor} · Root-FS: ${iso.rootFsType}`,
            `Auto-Heal: ${autoHealEnabled ? 'aktiv' : 'inaktiv'} · PXE-Hooks: ${includePxeHooks ? 'aktiv' : 'deaktiviert'}`,
            `Diagnose-Status: ${report.errorCount} Fehler · ${report.warningCount} Warnungen · ${report.checks.length} Prüfungen`,
            `One-Line-Fix: ${oneLineCmd}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Initramfs-Diagnose',
            value: hasErrors ? `${report.errorCount} Fehler` : hasWarnings ? `${report.warningCount} Hinweise` : 'Sauber',
            sublabel: `${report.checks.length} Hook-Checks`,
            tone: hasErrors ? 'crit' : hasWarnings ? 'warn' : 'ok',
          },
          {
            label: 'Kernel & Root-FS',
            value: iso.kernelFlavor,
            sublabel: iso.rootFsType,
          },
          {
            label: 'PXE / ipconfig Hooks',
            value: includePxeHooks ? 'Aktiv' : 'USB-Schlank',
            sublabel: 'mkinitcpio-nfs-utils',
            tone: 'ok',
          },
          {
            label: 'Pre-Build Auto-Heal',
            value: autoHealEnabled ? 'Aktiv' : 'Aus',
            sublabel: 'fix-mkinitcpio-hooks.sh',
            tone: autoHealEnabled ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'mk-full-fix',
            title: '1-Klick Voll-Auto-Fix',
            description: 'Synchronisiert mkinitcpio-nfs-utils (ipconfig), pv, archiso_pxe_common und DKMS-Build-Tools.',
            actionLabel: 'Voll-Fix anwenden',
            onApply: () => handleRunOneClickFix(false),
          },
          {
            id: 'mk-usb-slim',
            title: 'Schlankes USB/NVMe-Initramfs',
            description: 'Deaktiviert PXE-Netboot-Hooks für maximale Boot-Geschwindigkeit und kleinste Initramfs-Images.',
            actionLabel: 'USB-Profil aktivieren',
            onApply: () => {
              onUpdateIsoConfig({
                ...iso,
                mkinitcpioAutoHeal: true,
                includePxeInitcpioHooks: false,
              });
              onNotify('Schlankes Offline/USB-Initramfs ohne PXE-Hooks aktiviert.');
            },
          },
          {
            id: 'mk-btrfs-lts',
            title: 'Notfall-Fallback (Btrfs + LTS)',
            description: 'Wechselt bei zfs-dkms-Konflikten auf natives Btrfs mit linux-lts für garantierte Bootfähigkeit.',
            actionLabel: 'Btrfs-LTS aktivieren',
            onApply: () => handleRunOneClickFix(true),
          },
        ]}
        expertChecks={[
          {
            id: 'mk-rebuild',
            title: 'Alle Initramfs-Presets neu erzeugen',
            description: 'Baut Initramfs-Images für alle installierten Arch-Kernel sauber neu.',
            command: 'sudo mkinitcpio -P',
          },
          {
            id: 'mk-inspect',
            title: 'Enthaltene Hooks & Module im Initramfs prüfen',
            description: 'Verifiziert ZFS-, Btrfs-, NVMe- oder ipconfig-Einträge im erzeugten Image.',
            command: 'lsinitcpio -a /boot/initramfs-linux-lts.img | head -n 40',
          },
          {
            id: 'mk-nfs-utils',
            title: 'Fehlendes ipconfig & pv nachinstallieren',
            description: 'Behebt klassische archiso_pxe_common-Buildfehler auf dem Build-Host.',
            command: 'sudo pacman -S --needed mkinitcpio-nfs-utils pv bc cpio pahole',
          },
          {
            id: 'mk-script-dl',
            title: 'Auto-Heal-Skript auf bestehendem Profil ausführen',
            description: 'Einzeiler zur sofortigen Reparatur eines lokalen Archiso-Ordners.',
            command: oneLineCmd,
          },
        ]}
      />

    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              mkinitcpio Hook- &amp; ipconfig Auto-Fix Utility (Archiso / Initramfs)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            Erkennt und behebt automatisch fehlende Initramfs-Utilities wie{' '}
            <span className="font-mono">/usr/lib/initcpio/ipconfig</span> (
            <span className="font-mono">mkinitcpio-nfs-utils</span>),{' '}
            <span className="font-mono">pv</span>, defekte{' '}
            <span className="font-mono">archiso.conf</span>-Hooks sowie DKMS-Build-Fehler — sowohl
            direkt im ISO-Profil als auch per Reparaturskript für bestehende Build-Ordner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleRunOneClickFix(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            1-Klick Auto-Fix ausführen
          </button>
          {report.recommendsDisableZfsDkms && (
            <button
              type="button"
              onClick={() => handleRunOneClickFix(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap"
            >
              Auto-Fix + Btrfs (ohne zfs-dkms)
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadFixScript}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            fix-mkinitcpio-hooks.sh
          </button>
        </div>
      </div>

      {/* Status Summary & Quick Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4 tabular-nums">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              hasErrors
                ? 'text-red-600 dark:text-red-400'
                : hasWarnings
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {hasErrors ? (
              <XCircle className="w-4 h-4" />
            ) : hasWarnings ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            {hasErrors
              ? `${report.errorCount} Fehler im Initramfs-Profil erkannt`
              : hasWarnings
              ? `${report.warningCount} Warnung(en) gefunden`
              : 'Alle mkinitcpio-Hooks & ipconfig-Abhängigkeiten validiert (0 Fehler)'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={includePxeHooks}
              onChange={(e) => {
                const enabled = e.target.checked;
                onUpdateIsoConfig({ ...iso, includePxeInitcpioHooks: enabled });
                onNotify(
                  enabled
                    ? 'PXE-Initcpio-Hooks (archiso_pxe_common) inkl. mkinitcpio-nfs-utils (ipconfig) aktiviert.'
                    : 'PXE-Initcpio-Hooks entfernt — schlankes Offline/USB-Initramfs ohne ipconfig-Bedarf.'
                );
              }}
              className="accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <span>PXE-Hooks + ipconfig (mkinitcpio-nfs-utils)</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={autoHealEnabled}
              onChange={(e) => {
                onUpdateIsoConfig({ ...iso, mkinitcpioAutoHeal: e.target.checked });
                onNotify(
                  e.target.checked
                    ? 'Automatisches Pre-Build Auto-Heal in build-iso.sh / build-iso.ps1 aktiviert.'
                    : 'Pre-Build Auto-Heal deaktiviert.'
                );
              }}
              className="accent-[#0067C0] dark:accent-[#4CC2FF]"
            />
            <span>Auto-Heal vor mkarchiso erzwingen</span>
          </label>
        </div>
      </div>

      {/* Auto-Fix Applied Confirmation Banner */}
      {lastAutoFixSummary && (
        <div className="p-3.5 rounded-lg border border-emerald-300/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/[0.08] text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Auto-Fix angewendet:</span> {lastAutoFixSummary}
          </div>
        </div>
      )}

      {/* Diagnostic Checks Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {report.checks.map((chk) => (
          <div
            key={chk.id}
            className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-1.5 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {chk.title}
              </span>
              {chk.status === 'ok' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              {chk.status === 'warning' && (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              )}
              {chk.status === 'error' && (
                <XCircle className="w-4 h-4 text-red-500 shrink-0" />
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              {chk.detail}
            </p>
            {chk.autoFixable && (
              <div className="pt-1 font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">
                Fix: {chk.fixSummary}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Existing Build-Folder One-Line Patch + Log Scanner Toggle */}
      <div className="pt-2 border-t border-slate-100 dark:border-white/[0.08] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>
              Schnell-Patch für bereits entpackten Build-Ordner (
              {buildOs === 'windows' ? 'Windows PowerShell' : 'Linux / macOS Bash'}):
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(oneLineCmd);
                setCopiedCmd(true);
                window.setTimeout(() => setCopiedCmd(false), 1800);
                onNotify('Einzeiler-Fix für bestehenden Archiso-Ordner kopiert.');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              {copiedCmd ? (
                <Check className="w-3 h-3 text-emerald-500" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedCmd ? 'Kopiert' : 'Einzeiler kopieren'}
            </button>
            <button
              type="button"
              onClick={() => setShowLogScanner((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              {showLogScanner ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              Build-Log analysieren
            </button>
            <button
              type="button"
              onClick={() => setShowFixScript((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              {showFixScript ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              Skript-Vorschau
            </button>
          </div>
        </div>

        <pre className="p-3 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1]">
          {oneLineCmd}
        </pre>

        {/* Optional Log Analyzer */}
        {showLogScanner && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                mkarchiso / mkinitcpio Fehler-Log einfügen
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPastedLog(SAMPLE_BUILD_LOG)}
                  className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                >
                  Beispiel-Log (ipconfig + pv + DKMS) laden
                </button>
                {pastedLog && (
                  <button
                    type="button"
                    onClick={() => setPastedLog('')}
                    className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Leeren
                  </button>
                )}
              </div>
            </div>
            <textarea
              rows={5}
              value={pastedLog}
              onChange={(e) => setPastedLog(e.target.value)}
              placeholder="Fügen Sie hier die Ausgabe von mkarchiso / mkinitcpio ein (z. B. ERROR: file not found: '/usr/lib/initcpio/ipconfig' oder dkms install exited 10)..."
              className="w-full p-3 font-mono text-[11px] bg-white dark:bg-[#101010] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF]"
            />
            {report.detectedLogIssues.length > 0 && (
              <div className="space-y-1">
                <div className="font-semibold text-amber-700 dark:text-amber-400">
                  Im eingefügten Log erkannt ({report.detectedLogIssues.length}):
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300 font-mono">
                  {report.detectedLogIssues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Script Preview */}
        {showFixScript && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-slate-600 dark:text-slate-300">
                airootfs/root/fix-mkinitcpio-hooks.sh (0755 · Profil- &amp; System-Modus)
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(fixScript);
                  setCopiedScript(true);
                  window.setTimeout(() => setCopiedScript(false), 1800);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
              >
                {copiedScript ? (
                  <Check className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedScript ? 'Kopiert' : 'Skript kopieren'}
              </button>
            </div>
            <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed rounded-lg overflow-auto border border-white/[0.1] max-h-[340px]">
              {fixScript}
            </pre>
          </div>
        )}
      </div>
    </section>
    </div>
  );
};
