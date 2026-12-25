import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Folder,
  File,
  Upload,
  Trash2,
  Link2,
  KeyRound,
  Clock,
  RefreshCw,
  Copy,
  Download,
  Plus,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Gauge,
  Terminal,
  Wand2,
  Code2,
} from 'lucide-react';
import { S3ObjectStorageConfig } from '../../types/nas';
import { executeHostAction, LiveConnectionMode } from '../../utils/liveHostClient';

interface RustfsObjectBrowserPanelProps {
  s3: S3ObjectStorageConfig;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onUpdateS3: (cfg: S3ObjectStorageConfig) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

interface S3ObjectEntry {
  key: string;
  name: string;
  isDir: boolean;
  sizeBytes: number;
  modifiedAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RustfsObjectBrowserPanel: React.FC<RustfsObjectBrowserPanelProps> = ({
  s3,
  connectionMode,
  adminToken,
  onUpdateS3,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [subTab, setSubTab] = useState<'browser' | 'quotas' | 'clients' | 'keys' | 'lifecycle'>('browser');
  const [selectedBucket, setSelectedBucket] = useState<string>(s3.buckets[0]?.name || '');
  const [prefix, setPrefix] = useState('');
  const [objects, setObjects] = useState<S3ObjectEntry[]>([]);
  const [loadingObjects, setLoadingObjects] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Pre-signed link state
  const [presignedTtl, setPresignedTtl] = useState<number>(3600);
  const [generatedLink, setGeneratedLink] = useState<{
    key: string;
    url: string;
    expiresAt: string;
  } | null>(null);

  // Bucket quotas (GB limit per bucket name)
  const [bucketQuotasGb, setBucketQuotasGb] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    s3.buckets.forEach((b, idx) => {
      init[b.name] = idx === 0 ? 500 : 1000;
    });
    return init;
  });

  // Client profile generator target
  const [clientProfile, setClientProfile] = useState<'restic' | 'proxmox' | 'rclone'>('restic');

  // Expert checklist state
  const [expertChecks, setExpertChecks] = useState<Record<string, boolean>>({
    tlsProxy: true,
    leastPrivilege: true,
    quotaSet: true,
    lifecycleActive: false,
  });

  // Access keys state
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyPerm, setNewKeyPerm] = useState<'readwrite' | 'readonly'>('readwrite');
  const [revealedSecret, setRevealedSecret] = useState<{
    accessKeyId: string;
    secretAccessKey: string;
  } | null>(null);

  // Lifecycle rule state
  const [lcBucket, setLcBucket] = useState(s3.buckets[0]?.name || '');
  const [lcPrefix, setLcPrefix] = useState('logs/');
  const [lcDays, setLcDays] = useState(30);

  useEffect(() => {
    if (s3.buckets.length > 0 && !s3.buckets.some((b) => b.name === selectedBucket)) {
      setSelectedBucket(s3.buckets[0].name);
      setPrefix('');
    }
    if (s3.buckets.length > 0 && !s3.buckets.some((b) => b.name === lcBucket)) {
      setLcBucket(s3.buckets[0].name);
    }
  }, [s3.buckets, selectedBucket, lcBucket]);

  const loadObjects = useCallback(
    async (bucketName: string, dirPrefix: string) => {
      if (!bucketName) {
        setObjects([]);
        return;
      }
      if (!isLive) {
        setObjects([
          {
            key: `${dirPrefix ? `${dirPrefix}/` : ''}backup-manifest.json`,
            name: 'backup-manifest.json',
            isDir: false,
            sizeBytes: 4218,
            modifiedAt: new Date().toISOString(),
          },
          {
            key: `${dirPrefix ? `${dirPrefix}/` : ''}archive-2026.tar.zst`,
            name: 'archive-2026.tar.zst',
            isDir: false,
            sizeBytes: 1842900,
            modifiedAt: new Date().toISOString(),
          },
        ]);
        return;
      }
      setLoadingObjects(true);
      try {
        const res = await executeHostAction(adminToken, 's3_browser_action', {
          subAction: 'list_objects',
          bucket: bucketName,
          prefix: dirPrefix,
        });
        if (res.output) {
          const parsed = JSON.parse(res.output) as { objects?: S3ObjectEntry[] };
          setObjects(Array.isArray(parsed.objects) ? parsed.objects : []);
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth();
        } else {
          onNotify(err instanceof Error ? err.message : 'Bucket-Inhalt konnte nicht geladen werden.');
        }
      } finally {
        setLoadingObjects(false);
      }
    },
    [isLive, adminToken, onRequireAuth, onNotify]
  );

  useEffect(() => {
    if (viewMode === 'guided' && subTab === 'browser' && selectedBucket) {
      void loadObjects(selectedBucket, prefix);
    }
  }, [viewMode, subTab, selectedBucket, prefix, loadObjects]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedBucket) return;
    if (file.size > 10 * 1024 * 1024) {
      onNotify('WebUI-Direktupload ist auf maximal 10 MB pro Objekt begrenzt.');
      e.target.value = '';
      return;
    }
    const targetKey = prefix ? `${prefix.replace(/\/+$/, '')}/${file.name}` : file.name;

    if (!isLive) {
      setObjects((prev) => [
        ...prev,
        {
          key: targetKey,
          name: file.name,
          isDir: false,
          sizeBytes: file.size,
          modifiedAt: new Date().toISOString(),
        },
      ]);
      onNotify(`Vorschau: Objekt s3://${selectedBucket}/${targetKey} hochgeladen.`);
      e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result || '');
          const idx = raw.indexOf(',');
          resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
        };
        reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
        reader.readAsDataURL(file);
      });
      const res = await executeHostAction(adminToken, 's3_browser_action', {
        subAction: 'upload_object',
        bucket: selectedBucket,
        key: targetKey,
        contentBase64: base64,
      });
      onNotify(res.message);
      await loadObjects(selectedBucket, prefix);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Upload fehlgeschlagen.');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteObject = async (obj: S3ObjectEntry) => {
    if (!selectedBucket) return;
    if (!isLive) {
      setObjects((prev) => prev.filter((o) => o.key !== obj.key));
      onNotify(`Vorschau: Objekt s3://${selectedBucket}/${obj.key} gelöscht.`);
      return;
    }
    try {
      const res = await executeHostAction(adminToken, 's3_browser_action', {
        subAction: 'delete_object',
        bucket: selectedBucket,
        key: obj.key,
      });
      onNotify(res.message);
      await loadObjects(selectedBucket, prefix);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
      }
    }
  };

  const handleCreatePresigned = async (obj: S3ObjectEntry) => {
    if (!selectedBucket || obj.isDir) return;
    if (!isLive) {
      const exp = new Date(Date.now() + presignedTtl * 1000).toISOString();
      setGeneratedLink({
        key: obj.key,
        url: `${window.location.origin}/api/s3/presigned-download?bucket=${encodeURIComponent(selectedBucket)}&key=${encodeURIComponent(obj.key)}&exp=${Math.floor(Date.now() / 1000) + presignedTtl}&sig=preview-hmac-sha256`,
        expiresAt: exp,
      });
      onNotify(`Vorschau: Pre-Signed Link für ${obj.name} erstellt.`);
      return;
    }
    try {
      const res = await executeHostAction(adminToken, 's3_browser_action', {
        subAction: 'create_presigned_url',
        bucket: selectedBucket,
        key: obj.key,
        ttlSeconds: presignedTtl,
      });
      if (res.output) {
        const parsed = JSON.parse(res.output) as { url: string; expiresAt: string };
        setGeneratedLink({
          key: obj.key,
          url: `${window.location.origin}${parsed.url}`,
          expiresAt: parsed.expiresAt,
        });
      }
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Pre-Signed Link konnte nicht erstellt werden.');
      }
    }
  };

  const handleCreateAccessKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newKeyLabel.trim() || 'S3 App Key';
    if (!isLive) {
      const accessKeyId = `AKIA${Math.random().toString(16).slice(2, 18).toUpperCase().padEnd(16, 'A')}`;
      const secretAccessKey = `preview_secret_${Math.random().toString(36).slice(2)}`;
      const keyMeta = {
        id: `s3k-${Date.now()}`,
        accessKeyId,
        label,
        permission: newKeyPerm,
        createdAt: new Date().toISOString(),
      };
      onUpdateS3({
        ...s3,
        accessKeys: [...(s3.accessKeys || []), keyMeta],
      });
      setRevealedSecret({ accessKeyId, secretAccessKey });
      setNewKeyLabel('');
      onNotify(`Vorschau: S3 Access Key ${accessKeyId} erzeugt.`);
      return;
    }

    try {
      const res = await executeHostAction(adminToken, 's3_browser_action', {
        subAction: 'create_access_key',
        label,
        permission: newKeyPerm,
      });
      if (res.output) {
        const parsed = JSON.parse(res.output) as {
          keyMeta: NonNullable<S3ObjectStorageConfig['accessKeys']>[number];
          secretAccessKey: string;
        };
        onUpdateS3({
          ...s3,
          accessKeys: [...(s3.accessKeys || []), parsed.keyMeta],
        });
        setRevealedSecret({
          accessKeyId: parsed.keyMeta.accessKeyId,
          secretAccessKey: parsed.secretAccessKey,
        });
      }
      setNewKeyLabel('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Access Key konnte nicht erzeugt werden.');
      }
    }
  };

  const handleRevokeAccessKey = async (accessKeyId: string) => {
    if (!isLive) {
      onUpdateS3({
        ...s3,
        accessKeys: (s3.accessKeys || []).filter((k) => k.accessKeyId !== accessKeyId),
      });
      onNotify(`Vorschau: S3 Key ${accessKeyId} widerrufen.`);
      return;
    }
    try {
      const res = await executeHostAction(adminToken, 's3_browser_action', {
        subAction: 'revoke_access_key',
        accessKeyId,
      });
      onUpdateS3({
        ...s3,
        accessKeys: (s3.accessKeys || []).filter((k) => k.accessKeyId !== accessKeyId),
      });
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Widerruf fehlgeschlagen.');
      }
    }
  };

  const saveLifecycleRules = async (
    nextRules: NonNullable<S3ObjectStorageConfig['lifecycleRules']>
  ) => {
    onUpdateS3({ ...s3, lifecycleRules: nextRules });
    if (!isLive) {
      onNotify(`Vorschau: ${nextRules.length} S3-Lifecycle-Regel(n) gespeichert.`);
      return;
    }
    try {
      const res = await executeHostAction(adminToken, 's3_browser_action', {
        subAction: 'save_lifecycle',
        rules: nextRules,
      });
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Lifecycle-Regeln konnten nicht gespeichert werden.');
      }
    }
  };

  const accessKeys = s3.accessKeys || [];
  const lifecycleRules = s3.lifecycleRules || [];
  const activeBucketName = selectedBucket || s3.buckets[0]?.name || 'arctis-backups';
  const endpointUrl = `http://arctis-nas.local:${s3.apiPort || 9000}`;
  const sampleAccessKey = accessKeys[0]?.accessKeyId || s3.rootUser || 'AKIA_ARCTIS_KEY';

  const clientSnippets: Record<'restic' | 'proxmox' | 'rclone', { title: string; subtitle: string; code: string }> = {
    restic: {
      title: 'Restic Verschlüsseltes S3-Backup',
      subtitle: 'Direkt einsatzbereit für Linux, macOS & Arch-Clients gegen deinen RustFS S3-Bucket.',
      code: [
        `export AWS_ACCESS_KEY_ID="${sampleAccessKey}"`,
        `export AWS_SECRET_ACCESS_KEY="<SECRET_KEY_EINSETZEN>"`,
        `export RESTIC_REPOSITORY="s3:${endpointUrl}/${activeBucketName}"`,
        `restic init`,
        `restic backup /srv/daten --tag arctis-daily`,
        `restic check --read-data-subset=5%`,
      ].join('\n'),
    },
    proxmox: {
      title: 'Proxmox Backup / Datastore S3-Sync',
      subtitle: 'Anbindung als Offsite-Objektspeicher für VM-Backups & Konfigurations-Archive.',
      code: [
        `# Proxmox S3 / AWS CLI Sync-Profil`,
        `aws --endpoint-url ${endpointUrl} s3 mb s3://${activeBucketName}`,
        `aws --endpoint-url ${endpointUrl} s3 sync /var/lib/vz/dump s3://${activeBucketName}/pve-dumps/ --storage-class STANDARD`,
      ].join('\n'),
    },
    rclone: {
      title: 'Rclone / TrueNAS Cloud-Sync (rclone.conf)',
      subtitle: 'Für automatische Cross-NAS-Replikation oder Cloud-Spiegelung.',
      code: [
        `[arctis-rustfs]`,
        `type = s3`,
        `provider = Minio`,
        `endpoint = ${endpointUrl}`,
        `access_key_id = ${sampleAccessKey}`,
        `secret_access_key = <SECRET_KEY_EINSETZEN>`,
        `region = ${s3.region || 'eu-central-1'}`,
        ``,
        `# Test: rclone ls arctis-rustfs:${activeBucketName}`,
      ].join('\n'),
    },
  };

  const expertCliBlocks = [
    {
      title: '1. MinIO / RustFS Client Alias anlegen',
      cmd: `mc alias set arctis ${endpointUrl} ${sampleAccessKey} <SECRET_KEY> --api S3v4`,
    },
    {
      title: '2. Bucket-Quota setzen & Speicherverbrauch prüfen',
      cmd: `mc quota set arctis/${activeBucketName} --size ${bucketQuotasGb[activeBucketName] || 500}GiB && mc du arctis/${activeBucketName}`,
    },
    {
      title: '3. Objekte per AWS CLI auflisten & Pre-Signed Link generieren',
      cmd: `aws --endpoint-url ${endpointUrl} s3 ls s3://${activeBucketName}/ && aws --endpoint-url ${endpointUrl} s3 presign s3://${activeBucketName}/backup-manifest.json --expires-in ${presignedTtl}`,
    },
    {
      title: '4. systemd-Dienst & Lifecycle-Timer auf Arch Linux prüfen',
      cmd: `systemctl status rustfs.service arctis-s3-lifecycle.timer --no-pager`,
    },
  ];

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
      {/* Header + Dual-View Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
            S3 / RustFS Objekt-Speicher-Studio (Browser, Quotas, Pre-Signed URLs &amp; Client-Profile)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verwaltung von Objekten in <span className="font-mono">/srv/rustfs</span>, Bucket-Kontingenten, zeitbegrenzten HMAC-SHA256-Links, Restic/Proxmox-Profilen &amp; Lifecycle-Regeln.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] text-xs">
          <button
            type="button"
            onClick={() => setViewMode('guided')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
              viewMode === 'guided'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Ansicht 1: Geführter Assistent
          </button>
          <button
            type="button"
            onClick={() => setViewMode('expert')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
              viewMode === 'expert'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Ansicht 2: Experten-Checkliste
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* Sub-Navigation */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg text-xs w-fit">
            {[
              { id: 'browser', label: 'Objekt-Browser' },
              { id: 'quotas', label: `Bucket-Quotas (${s3.buckets.length})` },
              { id: 'clients', label: 'Restic / Proxmox Profile' },
              { id: 'keys', label: `Access Keys (${accessKeys.length})` },
              { id: 'lifecycle', label: `Lifecycle (${lifecycleRules.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                  subTab === t.id
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* SUBTAB 1: OBJECT BROWSER */}
          {subTab === 'browser' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedBucket}
                    onChange={(e) => {
                      setSelectedBucket(e.target.value);
                      setPrefix('');
                      setGeneratedLink(null);
                    }}
                    className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    {s3.buckets.length === 0 ? (
                      <option value="">Kein Bucket vorhanden</option>
                    ) : (
                      s3.buckets.map((b) => (
                        <option key={b.id} value={b.name}>
                          s3://{b.name}
                        </option>
                      ))
                    )}
                  </select>

                  {prefix && (
                    <button
                      type="button"
                      onClick={() => {
                        const parts = prefix.split('/').filter(Boolean);
                        parts.pop();
                        setPrefix(parts.join('/'));
                      }}
                      className="px-2.5 py-1.5 font-mono border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    >
                      .. ({prefix})
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={presignedTtl}
                    onChange={(e) => setPresignedTtl(Number(e.target.value))}
                    title="Gültigkeitsdauer für Pre-Signed Links"
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value={900}>Link-TTL: 15 Min.</option>
                    <option value={3600}>Link-TTL: 1 Std.</option>
                    <option value={86400}>Link-TTL: 24 Std.</option>
                  </select>

                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={!selectedBucket || uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Lade hoch...' : 'Objekt hochladen (≤10 MB)'}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedBucket || loadingObjects}
                    onClick={() => void loadObjects(selectedBucket, prefix)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingObjects ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {generatedLink && (
                <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Signierter Download-Link für {generatedLink.key} (gültig bis{' '}
                      {new Date(generatedLink.expiresAt).toLocaleTimeString('de-DE')})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(generatedLink.url);
                          onNotify('Pre-Signed Download-Link in die Zwischenablage kopiert.');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-[#0A0A0A] border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                      >
                        <Copy className="w-3 h-3" />
                        Kopieren
                      </button>
                      {isLive && (
                        <a
                          href={generatedLink.url}
                          download
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                    {generatedLink.url}
                  </div>
                </div>
              )}

              <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {!selectedBucket ? (
                  <div className="p-5 text-slate-500">
                    Bitte oben zuerst mindestens einen S3-Bucket anlegen.
                  </div>
                ) : objects.length === 0 ? (
                  <div className="p-5 text-slate-500">
                    Bucket <span className="font-mono">s3://{selectedBucket}/{prefix}</span> ist derzeit leer.
                  </div>
                ) : (
                  objects.map((obj) => (
                    <div
                      key={obj.key}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {obj.isDir ? (
                          <Folder className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                        ) : (
                          <File className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        {obj.isDir ? (
                          <button
                            type="button"
                            onClick={() => setPrefix(obj.key)}
                            className="font-mono font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline truncate flex items-center gap-1"
                          >
                            {obj.name}
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                            {obj.name}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {obj.isDir ? 'Ordner' : formatBytes(obj.sizeBytes)}
                        </span>
                        {!obj.isDir && (
                          <button
                            type="button"
                            onClick={() => void handleCreatePresigned(obj)}
                            title="Zeitbegrenzten Pre-Signed Download-Link erzeugen"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                          >
                            <Link2 className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                            Pre-Signed Link
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteObject(obj)}
                          title="Objekt löschen"
                          className="p-1 text-slate-400 hover:text-rose-500 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 2: BUCKET QUOTAS */}
          {subTab === 'quotas' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Bucket-Quotas &amp; Speicher-Kontingente
                </div>
                <span className="text-[11px] text-slate-500 font-mono">
                  Warnung ab 85 % Auslastung
                </span>
              </div>
              {s3.buckets.length === 0 ? (
                <div className="p-4 border border-slate-200 dark:border-white/[0.08] rounded-lg text-slate-500">
                  Noch keine S3-Buckets vorhanden.
                </div>
              ) : (
                <div className="space-y-3">
                  {s3.buckets.map((bucket) => {
                    const quotaGb = bucketQuotasGb[bucket.name] ?? 500;
                    const usedGb = Number(bucket.usedGb || 0);
                    const pct = quotaGb > 0 ? Math.min(100, Math.round((usedGb / quotaGb) * 100)) : 0;
                    return (
                      <div
                        key={bucket.id}
                        className="border border-slate-200 dark:border-white/[0.09] rounded-lg p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              s3://{bucket.name}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              Belegt: {usedGb.toFixed(1)} GB / Limit: {quotaGb} GB ({pct} %) · Richtlinie: {bucket.policy}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {[250, 500, 1000, 4000].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  setBucketQuotasGb((prev) => ({ ...prev, [bucket.name]: preset }));
                                  onNotify(`Quota für Bucket „${bucket.name}“ auf ${preset} GB gesetzt.`);
                                }}
                                className={`px-2 py-1 rounded text-[11px] font-mono border ${
                                  quotaGb === preset
                                    ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                                    : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {preset >= 1000 ? `${preset / 1000} TB` : `${preset} GB`}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#161616] overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              pct >= 85 ? 'bg-amber-500' : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
                            }`}
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 3: RESTIC / PROXMOX / RCLONE CLIENT PROFILES */}
          {subTab === 'clients' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {(['restic', 'proxmox', 'rclone'] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setClientProfile(id)}
                      className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                        clientProfile === id
                          ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                          : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {id === 'restic'
                        ? 'Restic Backup'
                        : id === 'proxmox'
                          ? 'Proxmox S3-Sync'
                          : 'TrueNAS / Rclone'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(clientSnippets[clientProfile].code);
                    onNotify(`${clientSnippets[clientProfile].title} in Zwischenablage kopiert.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] text-white font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Profil kopieren
                </button>
              </div>
              <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg p-4 bg-slate-50/50 dark:bg-[#0D0D0D] space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                  <Code2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  {clientSnippets[clientProfile].title}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {clientSnippets[clientProfile].subtitle}
                </p>
                <pre className="p-3 rounded-lg bg-white dark:bg-[#080808] border border-slate-200 dark:border-white/[0.08] font-mono text-[11px] text-slate-800 dark:text-emerald-300 overflow-x-auto whitespace-pre-wrap">
                  {clientSnippets[clientProfile].code}
                </pre>
              </div>
            </div>
          )}

          {/* SUBTAB 4: S3 ACCESS KEYS */}
          {subTab === 'keys' && (
            <div className="space-y-4 text-xs">
              {revealedSecret && (
                <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4" />
                    Einmalige Anzeige — Secret Access Key jetzt sichern (Hash gespeichert unter /etc/arctisos/rustfs-keys.json, 0600)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                    <div className="p-2 rounded bg-white dark:bg-[#0A0A0A] border border-amber-200 dark:border-amber-900">
                      <div className="text-slate-500">Access Key ID</div>
                      <div className="text-slate-900 dark:text-slate-100 select-all">
                        {revealedSecret.accessKeyId}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-white dark:bg-[#0A0A0A] border border-amber-200 dark:border-amber-900">
                      <div className="text-slate-500">Secret Access Key</div>
                      <div className="text-slate-900 dark:text-slate-100 select-all">
                        {revealedSecret.secretAccessKey}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
                {accessKeys.length === 0 ? (
                  <div className="p-4 text-slate-500">Noch keine S3-Zugriffsschlüssel erstellt.</div>
                ) : (
                  accessKeys.map((k) => (
                    <div key={k.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <KeyRound className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {k.accessKeyId}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            · {k.permission}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {k.label} · Erstellt: {new Date(k.createdAt).toLocaleString('de-DE')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRevokeAccessKey(k.accessKeyId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3 h-3" />
                        Widerrufen
                      </button>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleCreateAccessKey} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newKeyLabel}
                  onChange={(e) => setNewKeyLabel(e.target.value)}
                  placeholder="Schlüssel-Bezeichnung (z. B. Veeam / Restic Backup)"
                  className="sm:col-span-6 px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
                <select
                  value={newKeyPerm}
                  onChange={(e) => setNewKeyPerm(e.target.value as 'readwrite' | 'readonly')}
                  className="sm:col-span-3 px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="readwrite">Lesen &amp; Schreiben</option>
                  <option value="readonly">Nur Lesen</option>
                </select>
                <button
                  type="submit"
                  className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Access Key erzeugen
                </button>
              </form>
            </div>
          )}

          {/* SUBTAB 5: LIFECYCLE RULES */}
          {subTab === 'lifecycle' && (
            <div className="space-y-4 text-xs">
              <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
                {lifecycleRules.length === 0 ? (
                  <div className="p-4 text-slate-500">
                    Keine automatischen S3-Lifecycle-Ablaufregeln definiert.
                  </div>
                ) : (
                  lifecycleRules.map((r) => (
                    <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                          s3://{r.bucketName}/{r.prefix || '*'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Automatisches Löschen nach {r.expireDays} Tagen via <span className="font-mono">arctis-s3-lifecycle.timer</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void saveLifecycleRules(
                              lifecycleRules.map((x) =>
                                x.id === r.id ? { ...x, enabled: !x.enabled } : x
                              )
                            )
                          }
                          className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                            r.enabled
                              ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                              : 'border-slate-200 dark:border-white/[0.14] text-slate-400'
                          }`}
                        >
                          {r.enabled ? 'Aktiv' : 'Pausiert'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void saveLifecycleRules(lifecycleRules.filter((x) => x.id !== r.id))
                          }
                          className="p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!lcBucket) return;
                  const next = [
                    ...lifecycleRules,
                    {
                      id: `lc-${Date.now()}`,
                      bucketName: lcBucket,
                      prefix: lcPrefix.trim().replace(/^\/+/, ''),
                      expireDays: Math.max(1, Math.min(3650, lcDays)),
                      enabled: true,
                    },
                  ];
                  void saveLifecycleRules(next);
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2"
              >
                <select
                  value={lcBucket}
                  onChange={(e) => setLcBucket(e.target.value)}
                  className="sm:col-span-4 px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  {s3.buckets.length === 0 ? (
                    <option value="">Kein Bucket</option>
                  ) : (
                    s3.buckets.map((b) => (
                      <option key={b.id} value={b.name}>
                        s3://{b.name}
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="text"
                  value={lcPrefix}
                  onChange={(e) => setLcPrefix(e.target.value)}
                  placeholder="Präfix (z. B. logs/ oder leer)"
                  className="sm:col-span-4 px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={lcDays}
                  onChange={(e) => setLcDays(Number(e.target.value) || 30)}
                  placeholder="Tage"
                  className="sm:col-span-2 px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
                <button
                  type="submit"
                  disabled={!lcBucket}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Regel
                </button>
              </form>
            </div>
          )}
        </div>
      ) : (
        /* ANSICHT 2: EXPERTEN-CHECKLISTE & S3-CLI-BEFEHLE */
        <div className="space-y-4 text-xs">
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              S3 / RustFS Objekt-Speicher Experten-Checkliste
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
              {[
                { key: 'tlsProxy', text: 'Nginx Reverse-Proxy mit TLS 1.3 vor Port 9000 geschaltet' },
                { key: 'leastPrivilege', text: 'Separate Access Keys pro Backup-Client (kein Root-Key in Skripten)' },
                { key: 'quotaSet', text: 'Hard-Quota je Bucket gesetzt, damit Logs den Pool nicht füllen' },
                { key: 'lifecycleActive', text: 'Lifecycle-Ablaufregeln für temporäre Backups/Logs aktiv' },
              ].map((item) => (
                <label key={item.key} className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(expertChecks[item.key])}
                    onChange={(e) =>
                      setExpertChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="mt-0.5"
                  />
                  <span>{item.text}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Direkte CLI-Befehle (mc, aws s3, restic &amp; systemd)
            </div>
            {expertCliBlocks.map((b) => (
              <div
                key={b.title}
                className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 bg-slate-50/50 dark:bg-[#0D0D0D] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{b.title}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(b.cmd);
                      onNotify(`Befehl kopiert: ${b.title}`);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-700 dark:text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                  {b.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
