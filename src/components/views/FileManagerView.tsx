import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  File,
  FileCode2,
  FilePlus2,
  FileText,
  Film,
  Folder,
  FolderLock,
  FolderOpen,
  FolderPlus,
  FolderSync,
  HardDrive,
  History,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Lock,
  RefreshCw,
  Save,
  Search,
  Share2,
  Shield,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FilePermissionsModal } from './FilePermissionsEditor';
import { MediaGalleryPanel } from './MediaGalleryPanel';
import { DownloadStationPanel } from './DownloadStationPanel';
import { RecycleRestorePanel } from './RecycleRestorePanel';
import { UniversalSearchPanel } from './UniversalSearchPanel';
import { MobilePhotoBackupPanel } from './MobilePhotoBackupPanel';
import { OcrInboxPanel } from './OcrInboxPanel';
import { DocumentArchivePanel } from './DocumentArchivePanel';
import { PrivateSafePanel } from './PrivateSafePanel';
import { FolderAutopilotPanel } from './FolderAutopilotPanel';
import { FileShareLinksPanel } from './FileShareLinksPanel';
import { FileTimeMachineHubPanel } from './FileTimeMachineHubPanel';
import { LiveWebFileManagerPanel } from './LiveWebFileManagerPanel';
import { NasState } from '../../types/nas';
import {
  createLiveFolder,
  deleteLiveFile,
  fetchLiveFileBlob,
  fetchLiveFileList,
  fetchLiveFilePreview,
  fetchLiveFileRoots,
  LiveConnectionMode,
  LiveFileEntry,
  LiveFilePreviewPayload,
  LiveFileRoot,
  renameLiveFile,
  saveLiveTextFile,
  uploadLiveFile,
} from '../../utils/liveHostClient';

interface FileManagerViewProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialSubTab?: string | null;
}

interface PreviewVfsNode {
  path: string;
  name: string;
  isDir: boolean;
  sizeBytes: number;
  mtimeIso: string;
  modeOctal: string;
  content?: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function formatIsoShort(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return iso;
  }
}

function buildInitialPreviewVfs(state: NasState): PreviewVfsNode[] {
  const now = new Date().toISOString();
  const nodes: PreviewVfsNode[] = [];
  const seen = new Set<string>();
  const addNode = (node: PreviewVfsNode) => {
    if (seen.has(node.path)) return;
    seen.add(node.path);
    nodes.push(node);
  };

  for (const sh of state.smbShares) {
    const clean = sh.path.replace(/\/+$/, '');
    if (!clean) continue;
    addNode({ path: clean, name: sh.name, isDir: true, sizeBytes: 0, mtimeIso: now, modeOctal: '775' });
    addNode({
      path: `${clean}/Dokumente`,
      name: 'Dokumente',
      isDir: true,
      sizeBytes: 0,
      mtimeIso: now,
      modeOctal: '775',
    });
    addNode({
      path: `${clean}/README.md`,
      name: 'README.md',
      isDir: false,
      sizeBytes: 248,
      mtimeIso: now,
      modeOctal: '664',
      content: `# ${sh.name} (${clean})\n\nSamba-Freigabe auf ${state.hostname}.\nVerschlüsselung: ${sh.encryption}\nPapierkorb (.recycle): ${sh.recycleBin ? 'aktiv' : 'inaktiv'}\n\nDu kannst diese Datei direkt im ArctisOS Dateimanager bearbeiten und speichern.\n`,
    });
  }

  for (const pool of state.pools) {
    const clean = pool.mountpoint.replace(/\/+$/, '');
    if (!clean || clean === '/') continue;
    addNode({ path: clean, name: pool.name, isDir: true, sizeBytes: 0, mtimeIso: now, modeOctal: '755' });
    addNode({
      path: `${clean}/backups`,
      name: 'backups',
      isDir: true,
      sizeBytes: 0,
      mtimeIso: now,
      modeOctal: '755',
    });
    addNode({
      path: `${clean}/pool-info.txt`,
      name: 'pool-info.txt',
      isDir: false,
      sizeBytes: 186,
      mtimeIso: now,
      modeOctal: '644',
      content: `Pool: ${pool.name}\nDateisystem: ${pool.fsType} (${pool.topology})\nMountpoint: ${pool.mountpoint}\nKompression: ${pool.compression}\nMount-Optionen: ${pool.mountOptions}\n`,
    });
  }

  if (nodes.length === 0) {
    addNode({ path: '/srv/daten', name: 'daten', isDir: true, sizeBytes: 0, mtimeIso: now, modeOctal: '775' });
  }
  return nodes;
}

export const FileManagerView: React.FC<FileManagerViewProps> = ({
  state,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialSubTab = null,
}) => {
  const isLive = connectionMode === 'live-host';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview-mode stateful VFS
  const [previewVfs, setPreviewVfs] = useState<PreviewVfsNode[]>(() => buildInitialPreviewVfs(state));

  // Shared UI state
  const [roots, setRoots] = useState<LiveFileRoot[]>([]);
  const [currentPath, setCurrentPath] = useState<string>('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<LiveFileEntry[]>([]);
  const [spaceInfo, setSpaceInfo] = useState<{ totalBytes: number; freeBytes: number }>({
    totalBytes: 0,
    freeBytes: 0,
  });

  const [loading, setLoading] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [managerTab, setManagerTab] = useState<
    | 'files'
    | 'timemachine'
    | 'share-links'
    | 'search'
    | 'gallery'
    | 'mobile-backup'
    | 'ocr-inbox'
    | 'doc-archive'
    | 'private-safe'
    | 'autopilot'
    | 'downloads'
    | 'recycle'
  >(() =>
    initialSubTab === 'share-links' || initialSubTab === 'timemachine' || initialSubTab === 'search' || initialSubTab === 'recycle'
      ? initialSubTab
      : 'files'
  );

  useEffect(() => {
    if (
      initialSubTab === 'files' ||
      initialSubTab === 'timemachine' ||
      initialSubTab === 'share-links' ||
      initialSubTab === 'search' ||
      initialSubTab === 'gallery' ||
      initialSubTab === 'mobile-backup' ||
      initialSubTab === 'ocr-inbox' ||
      initialSubTab === 'doc-archive' ||
      initialSubTab === 'private-safe' ||
      initialSubTab === 'autopilot' ||
      initialSubTab === 'downloads' ||
      initialSubTab === 'recycle'
    ) {
      setManagerTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sortBy, setSortBy] = useState<'name' | 'size' | 'mtime'>('name');
  const [dragOver, setDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number; currentFile: string } | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);

  // Selected entry & preview/editor drawer
  const [selectedEntry, setSelectedEntry] = useState<LiveFileEntry | null>(null);
  const [preview, setPreview] = useState<LiveFilePreviewPayload | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [editorDraft, setEditorDraft] = useState<string>('');
  const [editorDirty, setEditorDirty] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [permTarget, setPermTarget] = useState<{ path: string; name: string } | null>(null);

  // Inline creation / rename / delete confirmation bars (zero window.prompt / window.confirm)
  const [inlineDialog, setInlineDialog] = useState<
    | null
    | { mode: 'mkdir'; value: string }
    | { mode: 'newfile'; value: string }
    | { mode: 'rename'; entry: LiveFileEntry; value: string }
    | { mode: 'delete'; entry: LiveFileEntry }
  >(null);

  // Build preview roots from state
  const previewRoots = useMemo<LiveFileRoot[]>(() => {
    const list: LiveFileRoot[] = [];
    const seen = new Set<string>();
    for (const sh of state.smbShares) {
      const p = sh.path.replace(/\/+$/, '');
      if (!p || seen.has(p)) continue;
      seen.add(p);
      list.push({
        id: `sh-${sh.id}`,
        label: sh.name,
        path: p,
        kind: 'share',
        subtitle: `SMB Freigabe · ${p}`,
        totalBytes: 8 * 1024 ** 4,
        freeBytes: 4.6 * 1024 ** 4,
      });
    }
    for (const pool of state.pools) {
      const p = pool.mountpoint.replace(/\/+$/, '');
      if (!p || p === '/' || seen.has(p)) continue;
      seen.add(p);
      list.push({
        id: `pl-${pool.id}`,
        label: pool.name,
        path: p,
        kind: 'pool',
        subtitle: `${pool.fsType} Pool · ${p}`,
        totalBytes: pool.totalGb * 1024 ** 3,
        freeBytes: Math.max(0, pool.totalGb - pool.usedGb) * 1024 ** 3,
      });
    }
    return list;
  }, [state.smbShares, state.pools]);

  // Revoke object URL on unmount or change
  useEffect(() => {
    return () => {
      if (previewImageUrl) URL.revokeObjectURL(previewImageUrl);
    };
  }, [previewImageUrl]);

  const listPreviewDirectory = useCallback(
    (dirPath: string) => {
      const cleanDir = dirPath.replace(/\/+$/, '') || '/';
      const childEntries: LiveFileEntry[] = [];
      for (const n of previewVfs) {
        if (n.path === cleanDir) continue;
        if (!n.path.startsWith(`${cleanDir}/`)) continue;
        const rest = n.path.slice(cleanDir.length + 1);
        if (rest.includes('/')) continue;
        const dotIdx = n.name.lastIndexOf('.');
        const ext = !n.isDir && dotIdx > 0 ? n.name.slice(dotIdx).toLowerCase() : '';
        childEntries.push({
          name: n.name,
          path: n.path,
          isDir: n.isDir,
          isSymlink: false,
          sizeBytes: n.sizeBytes,
          mtimeIso: n.mtimeIso,
          modeOctal: n.modeOctal,
          ext,
          previewKind: n.isDir
            ? 'dir'
            : ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)
            ? 'image'
            : 'text',
        });
      }
      const matchedRoot = previewRoots.find((r) => cleanDir === r.path || cleanDir.startsWith(`${r.path}/`));
      const parentCandidate = cleanDir.includes('/') ? cleanDir.slice(0, cleanDir.lastIndexOf('/')) : '';
      const hasParent = Boolean(
        matchedRoot && cleanDir !== matchedRoot.path && parentCandidate.startsWith(matchedRoot.path)
      );
      setCurrentPath(cleanDir);
      setParentPath(hasParent ? parentCandidate : null);
      setEntries(childEntries);
      setSpaceInfo({
        totalBytes: matchedRoot?.totalBytes ?? 8 * 1024 ** 4,
        freeBytes: matchedRoot?.freeBytes ?? 4.2 * 1024 ** 4,
      });
    },
    [previewVfs, previewRoots]
  );

  const loadDirectory = useCallback(
    async (targetPath: string) => {
      setErrorMsg(null);
      setSelectedEntry(null);
      setPreview(null);
      setEditorDirty(false);
      if (previewImageUrl) {
        URL.revokeObjectURL(previewImageUrl);
        setPreviewImageUrl(null);
      }

      if (!isLive) {
        listPreviewDirectory(targetPath);
        return;
      }

      setLoading(true);
      try {
        const res = await fetchLiveFileList(adminToken, targetPath);
        setAuthNeeded(false);
        setCurrentPath(res.path);
        setParentPath(res.parentPath);
        setEntries(res.entries);
        setSpaceInfo({ totalBytes: res.totalBytes, freeBytes: res.freeBytes });
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          setAuthNeeded(true);
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Verzeichnis konnte nicht geladen werden.');
        }
      } finally {
        setLoading(false);
      }
    },
    [isLive, adminToken, listPreviewDirectory, previewImageUrl]
  );

  // Initial load of roots + first directory
  const initRoots = useCallback(async () => {
    setErrorMsg(null);
    if (!isLive) {
      setAuthNeeded(false);
      setRoots(previewRoots);
      const first = previewRoots[0]?.path || '/srv/daten';
      listPreviewDirectory(currentPath || first);
      return;
    }

    if (!adminToken) {
      setAuthNeeded(true);
      setRoots([]);
      return;
    }

    setLoading(true);
    try {
      const liveRoots = await fetchLiveFileRoots(adminToken);
      setAuthNeeded(false);
      setRoots(liveRoots);
      const target = currentPath && liveRoots.some((r) => currentPath.startsWith(r.path))
        ? currentPath
        : liveRoots[0]?.path || '/srv';
      if (target) {
        const list = await fetchLiveFileList(adminToken, target);
        setCurrentPath(list.path);
        setParentPath(list.parentPath);
        setEntries(list.entries);
        setSpaceInfo({ totalBytes: list.totalBytes, freeBytes: list.freeBytes });
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Dateimanager nicht erreichbar.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, previewRoots, currentPath, listPreviewDirectory]);

  useEffect(() => {
    void initRoots();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, adminToken]);

  // Re-sync preview directory when previewVfs changes
  useEffect(() => {
    if (!isLive && currentPath) {
      listPreviewDirectory(currentPath);
    }
  }, [isLive, currentPath, previewVfs, listPreviewDirectory]);

  const openEntry = async (entry: LiveFileEntry) => {
    if (entry.isDir) {
      await loadDirectory(entry.path);
      return;
    }
    setSelectedEntry(entry);
    setEditorDirty(false);
    setErrorMsg(null);
    if (previewImageUrl) {
      URL.revokeObjectURL(previewImageUrl);
      setPreviewImageUrl(null);
    }

    if (!isLive) {
      const found = previewVfs.find((n) => n.path === entry.path);
      const content = found?.content ?? `# ${entry.name}\n(Vorschau-Datei)\n`;
      setPreview({
        ok: true,
        path: entry.path,
        name: entry.name,
        kind: 'text',
        sizeBytes: entry.sizeBytes,
        mtimeIso: entry.mtimeIso,
        modeOctal: entry.modeOctal,
        content,
      });
      setEditorDraft(content);
      return;
    }

    setBusyAction('preview');
    try {
      const data = await fetchLiveFilePreview(adminToken, entry.path);
      setPreview(data);
      if (data.kind === 'text' && typeof data.content === 'string') {
        setEditorDraft(data.content);
      } else if (data.kind === 'image') {
        const blob = await fetchLiveFileBlob(adminToken, entry.path, true);
        setPreviewImageUrl(URL.createObjectURL(blob));
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Vorschau fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload = async (entry: LiveFileEntry) => {
    if (entry.isDir) return;
    if (!isLive) {
      const found = previewVfs.find((n) => n.path === entry.path);
      const blob = new Blob([found?.content ?? ''], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`„${entry.name}“ heruntergeladen (Vorschau).`);
      return;
    }

    setBusyAction('download');
    try {
      const blob = await fetchLiveFileBlob(adminToken, entry.path, false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`„${entry.name}“ vom Arch-Host heruntergeladen.`);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Download fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !currentPath) return;
    const files = Array.from(fileList);
    setBusyAction('upload');
    setUploadProgress({ done: 0, total: files.length, currentFile: files[0]?.name || '' });
    setErrorMsg(null);

    try {
      if (!isLive) {
        const now = new Date().toISOString();
        const added: PreviewVfsNode[] = [];
        for (let i = 0; i < files.length; i += 1) {
          const f = files[i];
          setUploadProgress({ done: i, total: files.length, currentFile: f.name });
          const text = f.size < 256 * 1024 ? await f.text().catch(() => '') : '';
          added.push({
            path: `${currentPath}/${f.name}`,
            name: f.name,
            isDir: false,
            sizeBytes: f.size,
            mtimeIso: now,
            modeOctal: '664',
            content: text,
          });
        }
        setUploadProgress({ done: files.length, total: files.length, currentFile: '' });
        setPreviewVfs((prev) => [
          ...prev.filter((p) => !added.some((a) => a.path === p.path)),
          ...added,
        ]);
        onNotify(`${files.length} Datei(en) in ${currentPath} hochgeladen (Vorschau).`);
        return;
      }

      for (let i = 0; i < files.length; i += 1) {
        const f = files[i];
        setUploadProgress({ done: i, total: files.length, currentFile: f.name });
        await uploadLiveFile(adminToken, currentPath, f);
      }
      setUploadProgress({ done: files.length, total: files.length, currentFile: '' });
      onNotify(`${files.length} Datei(en) erfolgreich nach ${currentPath} hochgeladen.`);
      await loadDirectory(currentPath);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Upload fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyCurrentPath = async () => {
    if (!currentPath) return;
    try {
      await navigator.clipboard.writeText(currentPath);
      setCopiedPath(true);
      onNotify(`Pfad in Zwischenablage kopiert: ${currentPath}`);
      window.setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      onNotify(`Pfad: ${currentPath}`);
    }
  };

  const handleSaveEditor = async () => {
    if (!selectedEntry || !preview || preview.kind !== 'text') return;
    setBusyAction('save');
    setErrorMsg(null);
    try {
      if (!isLive) {
        const now = new Date().toISOString();
        const bytes = new TextEncoder().encode(editorDraft).length;
        setPreviewVfs((prev) =>
          prev.map((n) =>
            n.path === selectedEntry.path
              ? { ...n, content: editorDraft, sizeBytes: bytes, mtimeIso: now }
              : n
          )
        );
        setEditorDirty(false);
        onNotify(`„${selectedEntry.name}“ gespeichert (Vorschau).`);
        return;
      }
      const msg = await saveLiveTextFile(adminToken, selectedEntry.path, editorDraft);
      setEditorDirty(false);
      onNotify(msg);
      await loadDirectory(currentPath);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitInlineDialog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineDialog || !currentPath) return;
    setBusyAction('dialog');
    setErrorMsg(null);

    try {
      if (inlineDialog.mode === 'mkdir') {
        const name = inlineDialog.value.trim();
        if (!name || name.includes('/') || name.includes('..')) {
          throw new Error('Bitte einen gültigen Ordnernamen eingeben.');
        }
        if (!isLive) {
          const newPath = `${currentPath}/${name}`;
          setPreviewVfs((prev) => [
            ...prev,
            { path: newPath, name, isDir: true, sizeBytes: 0, mtimeIso: new Date().toISOString(), modeOctal: '775' },
          ]);
          onNotify(`Ordner „${name}“ erstellt (Vorschau).`);
        } else {
          const msg = await createLiveFolder(adminToken, currentPath, name);
          onNotify(msg);
          await loadDirectory(currentPath);
        }
      } else if (inlineDialog.mode === 'newfile') {
        const name = inlineDialog.value.trim();
        if (!name || name.includes('/') || name.includes('..')) {
          throw new Error('Bitte einen gültigen Dateinamen eingeben.');
        }
        const newPath = `${currentPath}/${name}`;
        if (!isLive) {
          setPreviewVfs((prev) => [
            ...prev,
            { path: newPath, name, isDir: false, sizeBytes: 0, mtimeIso: new Date().toISOString(), modeOctal: '664', content: '' },
          ]);
          onNotify(`Datei „${name}“ erstellt (Vorschau).`);
        } else {
          const msg = await saveLiveTextFile(adminToken, newPath, '');
          onNotify(msg);
          await loadDirectory(currentPath);
        }
      } else if (inlineDialog.mode === 'rename') {
        const nextName = inlineDialog.value.trim();
        if (!nextName || nextName.includes('/') || nextName.includes('..')) {
          throw new Error('Bitte einen gültigen neuen Namen eingeben.');
        }
        const parent = inlineDialog.entry.path.slice(0, inlineDialog.entry.path.lastIndexOf('/'));
        const toPath = `${parent}/${nextName}`;
        if (!isLive) {
          const oldPath = inlineDialog.entry.path;
          setPreviewVfs((prev) =>
            prev.map((n) => {
              if (n.path === oldPath) return { ...n, path: toPath, name: nextName };
              if (n.path.startsWith(`${oldPath}/`)) {
                return { ...n, path: `${toPath}${n.path.slice(oldPath.length)}` };
              }
              return n;
            })
          );
          onNotify(`Umbenannt nach „${nextName}“ (Vorschau).`);
        } else {
          const msg = await renameLiveFile(adminToken, inlineDialog.entry.path, toPath);
          onNotify(msg);
          await loadDirectory(currentPath);
        }
      } else if (inlineDialog.mode === 'delete') {
        const target = inlineDialog.entry.path;
        if (!isLive) {
          setPreviewVfs((prev) =>
            prev.filter((n) => n.path !== target && !n.path.startsWith(`${target}/`))
          );
          if (selectedEntry?.path === target) {
            setSelectedEntry(null);
            setPreview(null);
          }
          onNotify(`„${inlineDialog.entry.name}“ gelöscht (Vorschau).`);
        } else {
          const msg = await deleteLiveFile(adminToken, target);
          onNotify(msg);
          await loadDirectory(currentPath);
        }
      }
      setInlineDialog(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Dateiaktion fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries;
    return [...list].sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      if (sortBy === 'mtime') return b.mtimeIso.localeCompare(a.mtimeIso);
      return a.name.localeCompare(b.name, 'de', { sensitivity: 'base' });
    });
  }, [entries, searchQuery, sortBy]);

  const breadcrumbs = useMemo(() => {
    if (!currentPath) return [];
    const parts = currentPath.split('/').filter(Boolean);
    const items: Array<{ label: string; path: string }> = [];
    let acc = '';
    for (const part of parts) {
      acc += `/${part}`;
      items.push({ label: part, path: acc });
    }
    return items;
  }, [currentPath]);

  const activeRoot = roots.find((r) => currentPath === r.path || currentPath.startsWith(`${r.path}/`));
  const usedPct =
    spaceInfo.totalBytes > 0
      ? Math.min(100, Math.round(((spaceInfo.totalBytes - spaceInfo.freeBytes) / spaceInfo.totalBytes) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* Top Mode Switcher: Dateien, Medien-Galerie, Download-Station & Papierkorb-Zeitreise */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111111]">
          <button
            type="button"
            onClick={() => setManagerTab('files')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'files'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Dateien &amp; Ordner
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('timemachine')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'timemachine'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ZFS-Zeitmaschine
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('search')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'search'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Volltext-Suche
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('gallery')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'gallery'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Film className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Foto- &amp; Medien-Galerie
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('mobile-backup')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'mobile-backup'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Handy-Foto-Backup
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('ocr-inbox')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'ocr-inbox'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Belege-Sortierer (OCR)
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('doc-archive')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'doc-archive'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Dokumenten-Archiv
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('private-safe')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'private-safe'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FolderLock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Privat-Safe (Tresor)
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('autopilot')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'autopilot'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FolderSync className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Ordner-Autopilot
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('downloads')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'downloads'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Download className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Download-Station
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('share-links')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'share-links'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Freigabe-Links
          </button>
          <button
            type="button"
            onClick={() => setManagerTab('recycle')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              managerTab === 'recycle'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Papierkorb &amp; Zeitreise
          </button>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {managerTab === 'timemachine'
            ? 'ZFS .zfs/snapshot-Zeitmaschine, ripgrep-Volltextsuche mit Vorschau & SMB-Papierkorb-Manager'
            : managerTab === 'share-links'
            ? 'Temporäre & passwortgeschützte Datei-Freigabelinks mit Ablaufdatum und Download-Limit erstellen'
            : managerTab === 'search'
            ? 'Dateinamen & Inhalte (Text, Markdown, JSON, CSV, PDF) über alle Freigaben durchsuchen'
            : managerTab === 'gallery'
            ? 'Fotos mit EXIF-Daten, Videos & Audio direkt im Browser abspielen'
            : managerTab === 'mobile-backup'
            ? 'iPhone & Android Fotos automatisch per QR-Code aufs NAS sichern'
            : managerTab === 'ocr-inbox'
            ? 'Scans & PDFs lokal per OCR durchsuchbar machen und nach Regeln einsortieren'
            : managerTab === 'doc-archive'
            ? 'Paperless-Stil Dokumenten-Bibliothek mit Korrespondenten, Schlagwörtern & Volltext-Suche'
            : managerTab === 'private-safe'
            ? 'Verschlüsselte gocryptfs- & VeraCrypt-Tresore mit automatischer Zeit-Verriegelung'
            : managerTab === 'autopilot'
            ? 'Wenn-Dann-Regeln zum automatischen Sortieren, Entpacken, Archivieren & Bereinigen'
            : managerTab === 'downloads'
            ? 'Dateien & Magnet-Links im Hintergrund direkt auf dein NAS laden'
            : managerTab === 'recycle'
            ? 'Gelöschte Dateien & frühere Snapshot-Versionen per 1-Klick retten'
            : 'Ordner durchsuchen, Dateien bearbeiten & Berechtigungen verwalten'}
        </span>
      </div>

      {managerTab === 'timemachine' ? (
        <FileTimeMachineHubPanel
          liveConnected={isLive}
          liveAuthToken={adminToken}
          initialMode="timemachine"
          onAddLog={(_type, _src, msg) => onNotify(msg)}
        />
      ) : managerTab === 'share-links' ? (
        <FileShareLinksPanel
          liveConnected={isLive}
          liveAuthToken={adminToken}
          defaultFilePath={selectedEntry && !selectedEntry.isDir ? selectedEntry.path : undefined}
          onAddLog={(_type, _src, msg) => onNotify(msg)}
        />
      ) : managerTab === 'search' ? (
        <UniversalSearchPanel
          roots={roots}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
          onOpenFolder={(dirPath) => {
            setManagerTab('files');
            setCurrentPath(dirPath);
          }}
        />
      ) : managerTab === 'gallery' ? (
        <MediaGalleryPanel
          roots={roots}
          initialPath={currentPath || roots[0]?.path || ''}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      ) : managerTab === 'mobile-backup' ? (
        <MobilePhotoBackupPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      ) : managerTab === 'ocr-inbox' ? (
        <OcrInboxPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
          onOpenFolder={(dirPath) => {
            setManagerTab('files');
            setCurrentPath(dirPath);
          }}
        />
      ) : managerTab === 'doc-archive' ? (
        <DocumentArchivePanel token={adminToken} onNotify={onNotify} />
      ) : managerTab === 'private-safe' ? (
        <PrivateSafePanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
          onOpenFolder={(dirPath) => {
            setManagerTab('files');
            setCurrentPath(dirPath);
          }}
        />
      ) : managerTab === 'autopilot' ? (
        <FolderAutopilotPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
          onOpenFolder={(dirPath) => {
            setManagerTab('files');
            setCurrentPath(dirPath);
          }}
        />
      ) : managerTab === 'downloads' ? (
        <DownloadStationPanel
          roots={roots}
          initialPath={currentPath || roots[0]?.path || ''}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      ) : managerTab === 'recycle' ? (
        <RecycleRestorePanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      ) : isLive && authNeeded ? (
        <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] p-8 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <div className="max-w-md space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Admin-Anmeldung für Echtzeit-Dateizugriff erforderlich
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aus Sicherheitsgründen sind alle Dateimanager-Endpunkte (<code className="font-mono">/api/files/*</code>)
              durch deine Bearer-Admin-Sitzung sowie eine strikte Pfad-Jail (<code className="font-mono">/srv</code>,{' '}
              <code className="font-mono">/mnt</code>, <code className="font-mono">/data</code>,{' '}
              <code className="font-mono">/media</code>) geschützt.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequireAuth}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
          >
            <Lock className="w-3.5 h-3.5" />
            Als Administrator anmelden
          </button>
        </div>
      ) : (
        <div
          className={`rounded-xl bg-white dark:bg-[#0A0A0A] border transition-colors overflow-hidden flex flex-col lg:flex-row min-h-[600px] ${
            dragOver
              ? 'border-[#0067C0] dark:border-[#4CC2FF] ring-2 ring-[#0067C0]/20'
              : 'border-slate-200 dark:border-white/[0.09]'
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void handleUploadFiles(e.dataTransfer.files);
          }}
        >
          {/* Left Share & Pool Sidebar */}
          <aside className="w-full lg:w-64 shrink-0 bg-slate-50/70 dark:bg-[#050505] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/[0.08] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Freigaben &amp; Pools
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  {isLive ? 'Live Host' : 'Vorschau'}
                </span>
              </div>

              <div className="space-y-1">
                {roots.map((r) => {
                  const active = activeRoot?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => void loadDirectory(r.path)}
                      className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors ${
                        active
                          ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {r.kind === 'share' ? (
                        <Share2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <HardDrive className="w-4 h-4 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{r.label}</div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">{r.path}</div>
                      </div>
                    </button>
                  );
                })}
                {roots.length === 0 && (
                  <div className="text-xs text-slate-500 p-2">
                    Keine freigegebenen Verzeichnisse unter /srv, /mnt, /data oder /media gefunden.
                  </div>
                )}
              </div>
            </div>

            {/* Volume Free Space Meter */}
            {spaceInfo.totalBytes > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 tabular-nums">
                  <span>Belegung</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {usedPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full ${usedPct > 88 ? 'bg-rose-500' : 'bg-[#0067C0] dark:bg-[#4CC2FF]'}`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                  {formatBytes(spaceInfo.freeBytes)} frei von {formatBytes(spaceInfo.totalBytes)}
                </div>
              </div>
            )}
          </aside>

          {/* Center File Browser */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!parentPath || loading}
                  onClick={() => parentPath && void loadDirectory(parentPath)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-40"
                  title="Übergeordneter Ordner"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!currentPath || loading}
                  onClick={() => currentPath && void loadDirectory(currentPath)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-40"
                  title="Aktualisieren"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleUploadFiles(e.target.files)}
                />
                <button
                  type="button"
                  disabled={!currentPath || busyAction !== null}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {busyAction === 'upload' ? 'Lade hoch...' : 'Hochladen'}
                </button>
                <button
                  type="button"
                  disabled={!currentPath}
                  onClick={() => setInlineDialog({ mode: 'mkdir', value: '' })}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Neuer Ordner
                </button>
                <button
                  type="button"
                  disabled={!currentPath}
                  onClick={() => setInlineDialog({ mode: 'newfile', value: 'notiz.txt' })}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Neue Datei
                </button>
                <button
                  type="button"
                  disabled={!currentPath}
                  onClick={() =>
                    currentPath &&
                    setPermTarget({
                      path: currentPath,
                      name: currentPath.split('/').filter(Boolean).pop() || currentPath,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  title="Berechtigungen des aktuellen Ordners bearbeiten"
                >
                  <Shield className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Ordner-Rechte
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ordner filtern..."
                    className="w-40 sm:w-48 pl-8 pr-2.5 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'name' | 'size' | 'mtime')}
                  className="px-2 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
                >
                  <option value="name">Name</option>
                  <option value="size">Größe</option>
                  <option value="mtime">Geändert</option>
                </select>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`p-1.5 ${
                      viewMode === 'list'
                        ? 'bg-slate-200/80 dark:bg-white/[0.1] text-slate-900 dark:text-white'
                        : 'text-slate-500'
                    }`}
                    title="Listenansicht"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`p-1.5 ${
                      viewMode === 'grid'
                        ? 'bg-slate-200/80 dark:bg-white/[0.1] text-slate-900 dark:text-white'
                        : 'text-slate-500'
                    }`}
                    title="Rasteransicht"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Breadcrumb Path Bar + Copy Path */}
            <div className="px-4 py-2 bg-slate-50/60 dark:bg-[#050505] border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-1 overflow-x-auto text-xs font-mono">
              <FolderOpen className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mr-1" />
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.path}>
                  {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />}
                  <button
                    type="button"
                    onClick={() => void loadDirectory(crumb.path)}
                    className={`px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-white/[0.08] whitespace-nowrap ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {crumb.label}
                  </button>
                </React.Fragment>
              ))}
              {currentPath && (
                <button
                  type="button"
                  onClick={() => void handleCopyCurrentPath()}
                  title="Aktuellen Pfad kopieren"
                  className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.12] text-[11px] font-sans text-slate-600 dark:text-slate-300 hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] shrink-0 whitespace-nowrap"
                >
                  {copiedPath ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  {copiedPath ? 'Kopiert' : 'Pfad kopieren'}
                </button>
              )}
              <span className="ml-auto text-[11px] text-slate-500 shrink-0 tabular-nums">
                {filteredEntries.length} Einträge
              </span>
            </div>

            {/* Drag-and-Drop Visual Dropzone Banner */}
            {dragOver && (
              <div className="px-4 py-3 bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border-b border-[#0067C0]/30 dark:border-[#4CC2FF]/30 flex items-center justify-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                <Upload className="w-4 h-4" />
                Dateien jetzt loslassen, um sie nach <span className="font-mono">{currentPath || '/srv'}</span> hochzuladen
              </div>
            )}

            {/* Live Multi-File Upload Progress Bar */}
            {uploadProgress && (
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0D1117] border-b border-slate-200 dark:border-white/[0.08] space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    Lade hoch: <span className="font-mono">{uploadProgress.currentFile}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 shrink-0">
                    {uploadProgress.done}/{uploadProgress.total} ({Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-200"
                    style={{
                      width: `${Math.max(8, Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Inline Action Dialog Bar (mkdir / newfile / rename / 2-step delete) */}
            {inlineDialog && (
              <form
                onSubmit={handleSubmitInlineDialog}
                className={`px-4 py-2.5 border-b flex flex-wrap items-center gap-2 text-xs ${
                  inlineDialog.mode === 'delete'
                    ? 'bg-rose-500/10 border-rose-500/30'
                    : 'bg-[#0067C0]/5 dark:bg-[#4CC2FF]/5 border-slate-200 dark:border-white/[0.08]'
                }`}
              >
                {inlineDialog.mode === 'delete' ? (
                  <>
                    <span className="font-semibold text-rose-700 dark:text-rose-300">
                      „{inlineDialog.entry.name}“ wirklich dauerhaft löschen?
                    </span>
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="px-3 py-1 font-semibold rounded-md bg-rose-600 hover:bg-rose-700 text-white"
                    >
                      Ja, dauerhaft löschen
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlineDialog(null)}
                      className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-white/[0.15]"
                    >
                      Abbrechen
                    </button>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {inlineDialog.mode === 'mkdir'
                        ? 'Neuer Ordner:'
                        : inlineDialog.mode === 'newfile'
                        ? 'Neue Textdatei:'
                        : `Umbenennen (${inlineDialog.entry.name}):`}
                    </span>
                    <input
                      type="text"
                      autoFocus
                      value={inlineDialog.value}
                      onChange={(e) => setInlineDialog({ ...inlineDialog, value: e.target.value })}
                      placeholder="Name eingeben..."
                      className="flex-1 min-w-[180px] max-w-xs px-2.5 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-300 dark:border-white/[0.16] rounded-md"
                    />
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 px-3 py-1 font-semibold rounded-md text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Übernehmen
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlineDialog(null)}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}
              </form>
            )}

            {errorMsg && (
              <div className="px-4 py-2 bg-rose-500/10 border-b border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
                <span>{errorMsg}</span>
                <button type="button" onClick={() => setErrorMsg(null)}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* File Listing Area */}
            <div className="flex-1 overflow-auto">
              {filteredEntries.length === 0 ? (
                <div className="p-10 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
                  <Folder className="w-8 h-8 mx-auto opacity-40" />
                  <div>Dieses Verzeichnis ist leer — ziehe Dateien per Drag &amp; Drop hierher zum Hochladen.</div>
                </div>
              ) : viewMode === 'list' ? (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-[#080808] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2 pl-4 pr-3 font-medium">Name</th>
                      <th className="py-2 px-3 font-medium text-right">Größe</th>
                      <th className="py-2 px-3 font-medium">Geändert</th>
                      <th className="py-2 px-3 font-medium">Rechte</th>
                      <th className="py-2 pl-3 pr-4 font-medium text-right">Aktionen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {filteredEntries.map((entry) => {
                      const isSelected = selectedEntry?.path === entry.path;
                      return (
                        <tr
                          key={entry.path}
                          onClick={() => void openEntry(entry)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#0067C0]/8 dark:bg-[#4CC2FF]/10'
                              : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <td className="py-2.5 pl-4 pr-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {entry.isDir ? (
                                <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                              ) : entry.previewKind === 'image' ? (
                                <ImageIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                              ) : entry.previewKind === 'text' ? (
                                <FileCode2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                              ) : (
                                <File className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                                {entry.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {entry.isDir ? '—' : formatBytes(entry.sizeBytes)}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatIsoShort(entry.mtimeIso)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500">{entry.modeOctal}</td>
                          <td
                            className="py-2.5 pl-3 pr-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              {!entry.isDir && (
                                <button
                                  type="button"
                                  onClick={() => void handleDownload(entry)}
                                  title="Herunterladen"
                                  className="p-1.5 rounded-md text-slate-500 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPermTarget({ path: entry.path, name: entry.name })}
                                title="Berechtigungen (POSIX / ACL)"
                                className="p-1.5 rounded-md text-slate-500 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                              >
                                <Shield className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setInlineDialog({ mode: 'rename', entry, value: entry.name })}
                                title="Umbenennen"
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setInlineDialog({ mode: 'delete', entry })}
                                title="Löschen"
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {filteredEntries.map((entry) => {
                    const isSelected = selectedEntry?.path === entry.path;
                    return (
                      <button
                        key={entry.path}
                        type="button"
                        onClick={() => void openEntry(entry)}
                        className={`p-3 rounded-xl border text-left space-y-2 transition-colors ${
                          isSelected
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5'
                            : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          {entry.isDir ? (
                            <Folder className="w-6 h-6 text-amber-500" />
                          ) : entry.previewKind === 'image' ? (
                            <ImageIcon className="w-6 h-6 text-emerald-500" />
                          ) : (
                            <FileText className="w-6 h-6 text-[#0067C0] dark:text-[#4CC2FF]" />
                          )}
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                            {entry.isDir ? 'Ordner' : formatBytes(entry.sizeBytes)}
                          </span>
                        </div>
                        <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {entry.name}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Inspector / Live Text Editor / Image Preview Drawer */}
          {selectedEntry && (
            <aside className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {selectedEntry.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {formatBytes(selectedEntry.sizeBytes)} · chmod {selectedEntry.modeOctal}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPermTarget({ path: selectedEntry.path, name: selectedEntry.name })}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:text-[#0067C0]"
                    title="Berechtigungen (POSIX / ACL)"
                  >
                    <Shield className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload(selectedEntry)}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:text-[#0067C0]"
                    title="Herunterladen"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEntry(null);
                      setPreview(null);
                    }}
                    className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 p-4 flex flex-col gap-3 min-h-[260px]">
                {busyAction === 'preview' ? (
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Lade Dateivorschau...
                  </div>
                ) : preview?.kind === 'image' && previewImageUrl ? (
                  <div className="flex-1 flex items-center justify-center bg-black/5 dark:bg-black/40 rounded-lg p-2 overflow-hidden">
                    <img
                      src={previewImageUrl}
                      alt={preview.name}
                      className="max-h-80 max-w-full object-contain rounded"
                    />
                  </div>
                ) : preview?.kind === 'text' ? (
                  <>
                    <textarea
                      value={editorDraft}
                      onChange={(e) => {
                        setEditorDraft(e.target.value);
                        setEditorDirty(true);
                      }}
                      spellCheck={false}
                      className="flex-1 min-h-[300px] w-full p-3 font-mono text-xs leading-relaxed bg-white dark:bg-[#0D0D0D] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/[0.12] rounded-lg resize-none focus:outline-none focus:border-[#0067C0]"
                    />
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[11px] font-mono text-slate-500">
                        {editorDirty ? 'Ungespeicherte Änderungen' : 'UTF-8 Editor bereit'}
                      </span>
                      <button
                        type="button"
                        disabled={!editorDirty || busyAction === 'save'}
                        onClick={() => void handleSaveEditor()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] disabled:opacity-40"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {busyAction === 'save' ? 'Speichere...' : 'Speichern'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="p-4 rounded-lg bg-white dark:bg-[#0D0D0D] border border-slate-200 dark:border-white/[0.08] space-y-2 text-xs text-slate-600 dark:text-slate-400">
                    <div className="font-semibold text-slate-900 dark:text-white">Binärdatei / Große Datei</div>
                    <p>
                      {preview?.truncatedReason ||
                        'Für dieses Dateiformat ist keine Textvorschau verfügbar. Lade die Datei herunter, um sie lokal zu öffnen.'}
                    </p>
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      {managerTab === 'files' && (
        <LiveWebFileManagerPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      <FilePermissionsModal
        isOpen={Boolean(permTarget)}
        onClose={() => setPermTarget(null)}
        title={permTarget ? `Berechtigungen: ${permTarget.name}` : undefined}
        targetPath={permTarget?.path || ''}
        connectionMode={connectionMode}
        adminToken={adminToken}
        availableUsersFallback={state.users.map((u) => u.username)}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
        onSaved={() => {
          if (currentPath) void loadDirectory(currentPath);
        }}
      />
    </div>
  );
};
