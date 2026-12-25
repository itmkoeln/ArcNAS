import { useEffect, useRef, useState } from 'react';
import {
  fetchLiveSystemMetrics,
  LiveConnectionMode,
  LiveSystemMetricsPayload,
  LiveSystemTelemetryStreamEvent,
  LiveTelemetryPoint,
} from '../utils/liveHostClient';

export interface LiveTelemetryBusState {
  current: LiveTelemetryPoint | null;
  history: LiveTelemetryPoint[];
  memoryUsedPct: number | null;
  collectedAt: string | null;
  viaSse: boolean;
}

/**
 * v2.92.0 Shared 1-Second SSE Telemetry Bus Hook:
 * - Listens directly to the global `arctis:telemetry-tick` SSE event bus fed by `/api/system/stream`
 * - Performs a single initial `/api/system/metrics` snapshot fetch on mount so charts populate immediately
 * - Only falls back to HTTP polling when no SSE tick has arrived within the last 5 seconds
 *   (e.g. before admin authentication or on proxies that buffer SSE)
 */
export function useLiveTelemetryBus(
  connectionMode: LiveConnectionMode,
  fallbackIntervalMs = 4000,
  maxPoints = 36
): LiveTelemetryBusState {
  const isLive = connectionMode === 'live-host';
  const [state, setState] = useState<LiveTelemetryBusState>({
    current: null,
    history: [],
    memoryUsedPct: null,
    collectedAt: null,
    viaSse: false,
  });
  const lastSseAtRef = useRef<number>(0);

  useEffect(() => {
    if (!isLive) {
      lastSseAtRef.current = 0;
      setState({
        current: null,
        history: [],
        memoryUsedPct: null,
        collectedAt: null,
        viaSse: false,
      });
      return;
    }

    let cancelled = false;

    const applyHttpPayload = (data: LiveSystemMetricsPayload | null) => {
      if (cancelled || !data) return;
      const incomingHistory = Array.isArray(data.history) ? data.history.slice(-maxPoints) : [];
      setState((prev) => ({
        current: data.current ?? incomingHistory[incomingHistory.length - 1] ?? prev.current,
        history: incomingHistory.length > 0 ? incomingHistory : prev.history,
        memoryUsedPct: typeof data.memoryUsedPct === 'number' ? data.memoryUsedPct : prev.memoryUsedPct,
        collectedAt: data.collectedAt || new Date().toISOString(),
        viaSse: Date.now() - lastSseAtRef.current < 5000,
      }));
    };

    const handleSseTick = (ev: Event) => {
      if (cancelled) return;
      const payload = (ev as CustomEvent<LiveSystemTelemetryStreamEvent>).detail;
      if (!payload || !payload.current) return;
      lastSseAtRef.current = Date.now();
      setState((prev) => {
        let nextHistory: LiveTelemetryPoint[];
        if (Array.isArray(payload.history) && payload.history.length > 0) {
          nextHistory = payload.history.slice(-maxPoints);
        } else {
          const last = prev.history[prev.history.length - 1];
          if (last && last.ts === payload.current.ts) {
            nextHistory = [...prev.history.slice(0, -1), payload.current];
          } else {
            nextHistory = [...prev.history, payload.current].slice(-maxPoints);
          }
        }
        return {
          current: payload.current,
          history: nextHistory,
          memoryUsedPct: typeof payload.memoryUsedPct === 'number' ? payload.memoryUsedPct : prev.memoryUsedPct,
          collectedAt: payload.collectedAt || new Date().toISOString(),
          viaSse: true,
        };
      });
    };

    window.addEventListener('arctis:telemetry-tick', handleSseTick);

    // One-time initial snapshot so charts don't wait for the first tick
    void fetchLiveSystemMetrics().then(applyHttpPayload);

    // Adaptive fallback poll: skipped completely whenever live 1s SSE ticks are flowing
    const timer = window.setInterval(() => {
      if (Date.now() - lastSseAtRef.current < 5000) return;
      void fetchLiveSystemMetrics().then(applyHttpPayload);
    }, Math.max(2500, fallbackIntervalMs));

    return () => {
      cancelled = true;
      window.removeEventListener('arctis:telemetry-tick', handleSseTick);
      window.clearInterval(timer);
    };
  }, [fallbackIntervalMs, isLive, maxPoints]);

  return state;
}
