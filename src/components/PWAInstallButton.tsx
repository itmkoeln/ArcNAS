import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="ArctisOS NAS als App installieren"
        className={`inline-flex items-center gap-1.5 rounded-lg border border-[#0067C0]/35 dark:border-[#4CC2FF]/35 bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/20 dark:hover:bg-[#4CC2FF]/22 transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs font-medium' : 'px-3.5 py-2 text-xs font-semibold'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>App installieren</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="Auf iPhone oder iPad zum Home-Bildschirm hinzufügen"
          className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/70 dark:bg-white/[0.06] text-slate-700 dark:text-zinc-200 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-xs font-medium' : 'px-3.5 py-2 text-xs font-semibold'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Auf iOS installieren</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0A0A0A] p-6 shadow-2xl arctis-surface-modal">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Auf iPhone / iPad installieren
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                  aria-label="Schließen"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                1. Tippe in Safari unten auf das <strong>Teilen</strong>-Symbol.<br />
                2. Scrolle nach unten und wähle <strong>Zum Home-Bildschirm</strong>.<br />
                3. Tippe oben rechts auf <strong>Hinzufügen</strong>, um ArctisOS im Vollbild zu starten.
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] dark:hover:bg-[#1688f5] text-white text-sm font-semibold transition-colors"
              >
                Verstanden
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ lastSyncedAt?: string | null }> = ({ lastSyncedAt }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  const formattedTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 md:bottom-4 left-3 right-3 md:right-auto md:left-4 z-[110] flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-600 text-white px-3.5 py-2 text-xs font-semibold shadow-xl"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span className="truncate">
        Offline-Modus — schreibgeschützter Cache aktiv
        {formattedTime ? ` (Stand ${formattedTime})` : ''}
      </span>
    </div>
  );
};
