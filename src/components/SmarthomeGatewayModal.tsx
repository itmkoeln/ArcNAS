import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Radio, ShieldCheck, Wifi, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveSmarthomeGatewayStatus,
  runLiveSmarthomeGatewayAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildSmarthomeGatewayEvidenceReport,
  DEFAULT_SMARTHOME_BROKER,
  DEFAULT_SMARTHOME_DEVICES,
  evaluateSmarthomeHealth,
  generateMosquittoAndZ2mConfig,
  isAllowedSerialByIdPath,
  type SmarthomeBrokerConfig,
  type SmarthomeDeviceSlot,
} from '../utils/smarthomeGatewayEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface SmarthomeGatewayModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const SmarthomeGatewayModal: React.FC<SmarthomeGatewayModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [broker, setBroker] = useState<SmarthomeBrokerConfig>(DEFAULT_SMARTHOME_BROKER);
  const [devices, setDevices] = useState<SmarthomeDeviceSlot[]>(DEFAULT_SMARTHOME_DEVICES);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveSmarthomeGatewayStatus(adminToken)
      .then((res) => {
        if (!active || !res.ok) return;
        if (res.broker && typeof res.broker === 'object') setBroker(res.broker as SmarthomeBrokerConfig);
        if (Array.isArray(res.devices)) setDevices(res.devices as SmarthomeDeviceSlot[]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const health = useMemo(() => evaluateSmarthomeHealth(broker, devices), [broker, devices]);
  const configText = useMemo(() => generateMosquittoAndZ2mConfig(broker), [broker]);

  if (!open) return null;

  const handleSaveBroker = async () => {
    if (!isAllowedSerialByIdPath(broker.zigbeeCoordinatorPath)) {
      onNotify?.('Zigbee-USB-Koordinator muss stabil über /dev/serial/by-id/* adressiert werden.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveSmarthomeGatewayAction(adminToken, {
          action: 'save_broker',
          ...broker,
        });
        if (res.broker && typeof res.broker === 'object') setBroker(res.broker as SmarthomeBrokerConfig);
        onNotify?.(String(res.message || 'Smart-Home-Gateway gespeichert.'), 'success');
      } else {
        onNotify?.(`Mosquitto-Broker & Zigbee-Kanal ${broker.zigbeeChannel} im Demo-Modus gesichert.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportAudit = () => {
    const report = buildSmarthomeGatewayEvidenceReport(nasState.hostname, broker, devices);
    appendEvidenceRecord({
      kind: 'security-hardening-guard',
      title: 'Smart-Home-, MQTT-, Zigbee- & Matter-Gateway Audit',
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${health.onlineDevices}/${health.totalDevices} Geräte online · Ø LQI ${health.avgLqi}`,
      contentText: report.text,
    });
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(report.text);
    }
    onNotify?.(`Gateway-Nachweis gesichert (${report.sha256.slice(0, 12)}…) und kopiert.`, 'success');
  };

  return (
    <div className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="arctis-surface-modal w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border overflow-hidden text-slate-900 dark:text-zinc-100">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full flex items-center justify-center border border-slate-900/12 dark:border-white/15 bg-white/75 dark:bg-zinc-900/80 text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">Smart-Home-, MQTT-, Zigbee- &amp; Matter-Gateway-Zentrale</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate font-mono tabular-nums">
                {health.onlineDevices}/{health.totalDevices} Geräte online · Ø LQI {health.avgLqi} · Kanal {broker.zigbeeChannel} · {health.localOnlyHardened ? 'Lokal gehärtet' : 'Prüfen'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportAudit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] text-white"
            >
              <Download className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Smart-Home-Zentrale schließen"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="arctis-surface-card rounded-xl border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Mosquitto-Broker, Zigbee2MQTT &amp; Matter-OTBR
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveBroker}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] text-white"
              >
                Gateway speichern
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="sm:col-span-2 space-y-1">
                <span className="text-slate-500 dark:text-zinc-400">USB-Koordinator (/dev/serial/by-id/*)</span>
                <input
                  type="text"
                  value={broker.zigbeeCoordinatorPath}
                  onChange={(e) => setBroker((prev) => ({ ...prev, zigbeeCoordinatorPath: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-zinc-400">Zigbee-Kanal (11–26)</span>
                <input
                  type="number"
                  min={11}
                  max={26}
                  value={broker.zigbeeChannel}
                  onChange={(e) => setBroker((prev) => ({ ...prev, zigbeeChannel: Number(e.target.value) || 25 }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 font-mono text-xs tabular-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {[
                { key: 'tlsEnabled', label: 'MQTT TLS (8883)' },
                { key: 'aclEnforced', label: 'ACL & Passwort-Zwang' },
                { key: 'matterOtbrEnabled', label: 'Matter/Thread OTBR-Bridge' },
              ].map((opt) => {
                const active = Boolean(broker[opt.key as keyof SmarthomeBrokerConfig]);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      setBroker((prev) => ({
                        ...prev,
                        [opt.key]: !prev[opt.key as keyof SmarthomeBrokerConfig],
                      }))
                    }
                    className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors ${
                      active
                        ? 'bg-[#0067C0]/14 dark:bg-[#4CC2FF]/18 border-[#0067C0]/40 dark:border-[#4CC2FF]/45 text-[#0067C0] dark:text-[#4CC2FF]'
                        : 'border-slate-900/12 dark:border-white/15 text-slate-600 dark:text-zinc-400'
                    }`}
                  >
                    {opt.label}: {active ? 'AN' : 'AUS'}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  setBroker((prev) => ({
                    ...prev,
                    permitJoinSeconds: prev.permitJoinSeconds > 0 ? 0 : 120,
                  }))
                }
                className="px-3 py-1.5 rounded-lg font-semibold border border-slate-900/12 dark:border-white/15 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
              >
                {broker.permitJoinSeconds > 0
                  ? `Pairing aktiv (${broker.permitJoinSeconds}s) — Stoppen`
                  : 'Geräte-Pairing 120s öffnen'}
              </button>
            </div>
          </div>

          <div className="arctis-surface-card rounded-xl border divide-y divide-slate-900/10 dark:divide-white/10">
            {devices.map((dev) => (
              <div key={dev.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <Wifi className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <div>
                    <div className="font-bold">{dev.name}</div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                      {dev.room} · {dev.protocol} · {dev.topicPrefix}
                    </div>
                  </div>
                </div>
                <div className="font-mono tabular-nums text-slate-600 dark:text-zinc-300">
                  LQI {dev.lqi} · {dev.batteryPct !== null ? `Akku ${dev.batteryPct}%` : 'Netzbetrieb'}
                </div>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {dev.online ? 'Online' : 'Offline'}
                </span>
              </div>
            ))}
          </div>

          <div className="arctis-surface-card rounded-xl border p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Mosquitto &amp; Zigbee2MQTT Konfiguration</span>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard.writeText(configText);
                  }
                  onNotify?.('Smart-Home-Konfiguration kopiert.', 'info');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-slate-900/12 dark:border-white/15 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
              >
                <Copy className="w-3 h-3" />
                Kopieren
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto max-h-44">
              {configText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
