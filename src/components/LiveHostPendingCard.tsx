import React, { useCallback, useEffect, useState } from 'react';
import { Lock, RefreshCw, Server } from 'lucide-react';

export type LiveDataSetter<T> = (next: T | null | ((prev: T) => T)) => void;

/**
 * Holds real Live-Host state without ever exposing PREVIEW_* mockup objects in `live-host` mode.
 * Also clears preview placeholders if the app transitions from `preview` -> `live-host` after mount.
 */
export function useLiveDataState<T>(
  isLive: boolean,
  previewValue: T
): [T | null, LiveDataSetter<T>] {
  const [value, setValue] = useState<T | null>(() => (isLive ? null : previewValue));

  useEffect(() => {
    setValue((prev) => {
      if (isLive) {
        return prev === previewValue ? null : prev;
      }
      return prev === null ? previewValue : prev;
    });
  }, [isLive, previewValue]);

  const setSafeValue: LiveDataSetter<T> = useCallback((next) => {
    if (typeof next === 'function') {
      const updater = next as (prev: T) => T;
      setValue((prev) => (prev === null ? null : updater(prev)));
    } else {
      setValue(next);
    }
  }, []);

  return [value, setSafeValue];
}

/**
 * Holds a Live-Host array without ever exposing PREVIEW_* mockup rows in `live-host` mode.
 */
export function useLiveArrayState<T>(
  isLive: boolean,
  previewValue: T[]
): [T[], React.Dispatch<React.SetStateAction<T[]>>] {
  const [value, setValue] = useState<T[]>(() => (isLive ? [] : previewValue));

  useEffect(() => {
    setValue((prev) => {
      if (isLive) {
        return prev === previewValue ? [] : prev;
      }
      return prev.length === 0 ? previewValue : prev;
    });
  }, [isLive, previewValue]);

  return [value, setValue];
}

export interface LiveHostPendingCardProps {
  title?: string;
  loading?: boolean;
  needsAuth?: boolean;
  error?: string | null;
  onRequireAuth?: () => void;
  onRetry?: () => void;
}

export const LiveHostPendingCard: React.FC<LiveHostPendingCardProps> = ({
  title,
  loading = false,
  needsAuth = false,
  error = null,
  onRequireAuth,
  onRetry,
}) => {
  return (
    <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-2 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
          {needsAuth ? (
            <Lock className="w-4 h-4" />
          ) : loading ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Server className="w-4 h-4" />
          )}
        </div>
        <div className="min-w-0">
          {title && (
            <div className="text-sm font-semibold text-slate-900 dark:text-white">{title}</div>
          )}
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            {needsAuth
              ? 'Live-Host aktiv — bitte als Administrator anmelden, um echte Systemdaten zu laden.'
              : loading
              ? 'Lade Live-Daten vom verbundenen Arch-Host…'
              : error || 'Live-Host-Daten konnten nicht geladen werden. Bitte Verbindung prüfen und erneut versuchen.'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {needsAuth && onRequireAuth && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] dark:bg-[#0078D4] text-white hover:opacity-95"
          >
            Admin anmelden
          </button>
        )}
        {!needsAuth && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Neu laden
          </button>
        )}
      </div>
    </div>
  );
};
