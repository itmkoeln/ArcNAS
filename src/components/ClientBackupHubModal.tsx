import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, HardDriveDownload, Laptop, ShieldCheck, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveClientBackupHubStatus,
  runLiveClientBackupHubAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildClientBackupHubEvidenceReport,
  DEFAULT_CLIENT_BACKUP_TARGETS,
  evaluateClientBackupSummary,
  generateClientBackupSetupSnippet,
  isAllowedClientRepoPath,
  type ClientBackupProtocol,
  type ClientBackupTarget,
} from '../utils/clientBackupHubEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface ClientBackupHubModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ClientBackupHubModal: React.FC<ClientBackupHubModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>('guided');
  const [clients, setClients] = useState<ClientBackupTarget[]>(DEFAULT_CLIENT_BACKUP_TARGETS);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_CLIENT_BACKUP_TARGETS[0].id);
  const [name, setName] = useState('Linux Laptop Mobil');
  const [protocol, setProtocol] = useState<ClientBackupProtocol>('borg');
  const [repoPath, setRepoPath] = useState('/tank/backups/borg/linux-laptop');
  const [quotaGb, setQuotaGb] = useState(1000);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveClientBackupHubStatus(adminToken)
      .then((res) => {
        if (active && res.ok && Array.isArray(res.clients) && res.clients.length > 0) {
          setClients(res.clients);
          setSelectedId(res.clients[0].id);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const summary = useMemo(() => evaluateClientBackupSummary(clients), [clients]);
  const selectedClient = clients.find((c) => c.id === selectedId) || clients[0];
  const snippet = useMemo(
    () => (selectedClient ? generateClientBackupSetupSnippet(selectedClient, nasState.hostname) : ''),
    [selectedClient, nasState.hostname]
  );

  if (!open) return null;

  const handleRegister = async () => {
    if (!name.trim() || !isAllowedClientRepoPath(repoPath)) {
      onNotify?.('Bitte Gerätenamen und zulässigen Pfad unter /tank/backups/... angeben.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveClientBackupHubAction(adminToken, {
          action: 'register_client',
          name,
          protocol,
          repoPath,
          quotaGb,
        });
        if (Array.isArray(res.clients)) {
          setClients(res.clients as ClientBackupTarget[]);
        }
        onNotify?.(String(res.message || 'Endgerät registriert.'), 'success');
      } else {
        const created: ClientBackupTarget = {
          id: `cli-${Date.now().toString(36)}`,
          name: name.trim(),
          protocol,
          repoPath: repoPath.trim(),
          quotaGb,
          usedGb: 0,
          encrypted: true,
          lastSuccessIso: new Date().toISOString(),
          status: 'ok',
        };
        setClients((prev) => [created, ...prev]);
        setSelectedId(created.id);
        onNotify?.(`Backup-Endgerät „${created.name}“ hinzugefügt.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Registrierung fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (clientId: string) => {
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveClientBackupHubAction(adminToken, { action: 'verify_repo', clientId });
        if (Array.isArray(res.clients)) {
          setClients(res.clients as ClientBackupTarget[]);
        }
        onNotify?.(String(res.message || 'Integrität geprüft.'), 'success');
      } else {
        setClients((prev) =>
          prev.map((c) => (c.id === clientId ? { ...c, status: 'ok', lastSuccessIso: new Date().toISOString() } : c))
        );
        onNotify?.('Repository-Integritätsprüfung erfolgreich abgeschlossen.', 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Prüfung fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordEvidence = () => {
    const report = buildClientBackupHubEvidenceReport(nasState.hostname, clients);
    appendEvidenceRecord({
      kind: 'client-backup-hub',
      title: `Client-Backup-Zentrale (${summary.healthyCount}/${summary.totalClients} OK)`,
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${summary.totalUsedGb} / ${summary.totalQuotaGb} GB (${summary.utilizationPct}%)`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    onNotify?.(`SHA-256 Nachweis im Tresor gespeichert (${report.sha256.slice(0, 12)}…).`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#080808] border border-slate-200 dark:border-white/[0.12] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-white/[0.08] text-white flex items-center justify-center shrink-0">
              <HardDriveDownload className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-950 dark:text-white truncate">
                Time-Machine-, Borg- &amp; Restic-Client-Backup-Zentrale
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                macOS-, Windows- &amp; Linux-Endgeräte mit Quotas, Verschlüsselung &amp; Auto-Verifikation
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs">
              {(['guided', 'expert'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    viewMode === m
                      ? 'bg-white dark:bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m === 'guided' ? 'Geführt' : 'Experte'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Endgeräte gesund</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {summary.healthyCount} / {summary.totalClients}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Belegter Backup-Speicher</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {summary.totalUsedGb} GB
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Gesamt-Kontingent</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {summary.utilizationPct}% ({summary.totalQuotaGb} GB)
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {clients.map((client) => {
              const pct = client.quotaGb > 0 ? Math.round((client.usedGb / client.quotaGb) * 100) : 0;
              return (
                <div
                  key={client.id}
                  onClick={() => setSelectedId(client.id)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-colors flex flex-wrap items-center justify-between gap-3 ${
                    selectedId === client.id
                      ? 'border-[#0077e6] dark:border-[#4CC2FF] bg-slate-50 dark:bg-white/[0.05]'
                      : 'border-slate-200 dark:border-white/[0.1]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white">
                      <Laptop className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                      <span>{client.name}</span>
                      <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">
                        · {client.protocol}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                      {client.repoPath} · {client.usedGb}/{client.quotaGb} GB ({pct}%) ·{' '}
                      {client.status === 'ok' ? 'Verifiziert' : 'Prüfung überfällig'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleVerify(client.id);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Repo prüfen
                  </button>
                </div>
              );
            })}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] space-y-3">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Neues Backup-Endgerät anbinden
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Gerätename"
                className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ClientBackupProtocol)}
                className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              >
                <option value="timemachine">macOS Time Machine</option>
                <option value="borg">BorgBackup (SSH)</option>
                <option value="restic">Restic (SFTP/REST)</option>
              </select>
              <input
                type="text"
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                placeholder="/tank/backups/..."
                className="px-3 py-2 rounded-lg text-xs font-mono border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <input
                type="number"
                min={50}
                max={32000}
                value={quotaGb}
                onChange={(e) => setQuotaGb(Number(e.target.value))}
                className="px-3 py-2 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRegister()}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-950 dark:bg-white text-white dark:text-black hover:opacity-90"
            >
              Endgerät registrieren
            </button>
          </div>

          {viewMode === 'expert' && snippet && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Client-Einrichtungsbefehl für „{selectedClient?.name}“
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto border border-white/[0.1]">
                {snippet}
              </pre>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleRecordEvidence}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            SHA-256 Nachweis sichern
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-slate-200 dark:hover:bg-white/[0.14]"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
};
