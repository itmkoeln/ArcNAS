import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LanguageProvider } from './i18n/LanguageContext';
import './index.css';

// In dev/preview mode, proactively unregister any stale dev-sw.js left over from earlier PWA dev runs
if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      for (const reg of regs) {
        const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
        if (scriptUrl.includes('dev-sw') || scriptUrl.includes('/sw.js')) {
          void reg.unregister();
        }
      }
    })
    .catch(() => {});
}

interface RootErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  RootErrorBoundaryState
> {
  state: RootErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ArctisOS RootErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen w-screen bg-black text-slate-100 flex items-center justify-center p-6 font-sans">
          <div className="max-w-lg w-full rounded-xl border border-white/15 bg-[#0C0C0C] p-6 space-y-4 shadow-2xl">
            <div className="text-sm font-semibold text-rose-400">
              ArctisOS WebUI konnte nicht geladen werden
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Beim Starten der Oberfläche ist ein Fehler aufgetreten (z. B. durch einen veralteten
              Browser-Cache oder beschädigte lokale Einstellungen).
            </p>
            <pre className="p-3 rounded-lg bg-black/70 border border-white/10 text-[11px] font-mono text-rose-300 overflow-x-auto whitespace-pre-wrap">
              {this.state.error.message}
            </pre>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0078D4] hover:bg-[#0067C0] text-white"
              >
                Neu laden
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.clear();
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-slate-100"
              >
                Lokale Einstellungen zurücksetzen &amp; neu laden
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </RootErrorBoundary>
);

