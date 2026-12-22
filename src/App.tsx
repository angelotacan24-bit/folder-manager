import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Cloud,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  LayoutGrid,
  List,
  Lock,
  Menu,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  WifiOff,
  X,
  FilePlus2,
  Download,
  CloudUpload,
  Pencil,
  Copy,
  FileCode2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { WorkspaceFile } from './types/workspace';
import {
  buildExportBundle,
  createBackupSnapshot,
  deleteBackupSnapshot,
  ensureBuiltInFolders,
  flushEmergencyWAL,
  getAllBuiltInIds,
  listBackupSnapshots,
  loadInitialState,
  parseImportBundle,
  REMOVABLE_BUILT_IN_IDS,
  saveWorkspaceToDB,
  type BackupSnapshot,
  type FolderRecord,
} from './utils/db';
import {
  detectDeviceProfile,
  formatBytes,
  formatRelativeTime,
  getStorageEstimate,
  inferFileMeta,
  isTextEditableFile,
  requestPersistentStorage,
  type StorageEstimateInfo,
} from './utils/deviceInfo';
import {
  clearAccessToken,
  connectGoogleAccount,
  disconnectGoogleAccount,
  getAccessToken,
  initAuth,
  testConnection,
} from './firebase';
import { uploadFileToDrive, workspaceFileToUploadBlob, DriveAuthError } from './utils/googleDrive';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { FileCard, FileListRow } from './components/FileCard';
import { FileActionSheet } from './components/FileActionSheet';
import { FilePreviewDrawer } from './components/FilePreviewDrawer';
import { DriveSyncPanel } from './components/DriveSyncPanel';
import { DeviceBackupPanel } from './components/DeviceBackupPanel';
import { ConfirmModal } from './components/ConfirmModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ErrorBoundary } from './components/ErrorBoundary';

type NavView = 'home' | 'recent' | 'drive' | 'backup' | `folder:${string}`;
type TypeFilter = 'all' | 'code' | 'web' | 'pdf' | 'docs';
type ViewLayout = 'grid' | 'list';

interface DirectoryHandleLike {
  name: string;
  values: () => AsyncIterable<{ kind: string; name: string; getFile?: () => Promise<File> }>;
  getFileHandle: (name: string) => Promise<{ getFile: () => Promise<File> }>;
}

function FolderManagerApp() {
  const isOnline = useOnlineStatus();
  const device = useMemo(() => detectDeviceProfile(), []);

  const [ready, setReady] = useState(false);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [deletedBuiltInIds, setDeletedBuiltInIds] = useState<number[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);
  const [lastSavedAt, setLastSavedAt] = useState<string>(new Date().toISOString());
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageEstimateInfo>({
    usageBytes: 0,
    quotaBytes: 0,
    percentUsed: 0,
    persisted: false,
    supported: false,
  });

  // Navigation & UI state
  const [nav, setNav] = useState<NavView>('home');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [layout, setLayout] = useState<ViewLayout>('grid');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeFileId, setActiveFileId] = useState<number | null>(null);
  const [autoEditFileId, setAutoEditFileId] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{ file: WorkspaceFile; x: number; y: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [newFileModal, setNewFileModal] = useState<{ open: boolean; name: string; folder: string }>({
    open: false,
    name: '',
    folder: 'IT112',
  });
  const [newFolderModal, setNewFolderModal] = useState<{ open: boolean; name: string; description: string }>({
    open: false,
    name: '',
    description: '',
  });
  const [renameModal, setRenameModal] = useState<{ file: WorkspaceFile | null; name: string }>({
    file: null,
    name: '',
  });
  const [deleteFileConfirm, setDeleteFileConfirm] = useState<WorkspaceFile | null>(null);
  const [deleteFolderConfirm, setDeleteFolderConfirm] = useState<FolderRecord | null>(null);
  const [creditsOpen, setCreditsOpen] = useState(false);

  // Google Auth / Drive (optional, zero login wall!)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Connected local system folder (File System Access API)
  const [dirHandle, setDirHandle] = useState<DirectoryHandleLike | null>(null);
  const [dirFiles, setDirFiles] = useState<string[]>([]);

  const quickUploadRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef({ files, folders, deletedBuiltInIds, theme, autoBackupEnabled });
  const dirtySinceBackupRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  stateRef.current = { files, folders, deletedBuiltInIds, theme, autoBackupEnabled };

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  // Apply theme class
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  // Initial load from IndexedDB / shutdown WAL / OPFS
  useEffect(() => {
    let mounted = true;
    void testConnection();
    (async () => {
      const initial = await loadInitialState();
      const [snaps, est] = await Promise.all([listBackupSnapshots(), getStorageEstimate()]);
      if (!mounted) return;
      setFiles(initial.files);
      setFolders(initial.folders);
      setDeletedBuiltInIds(initial.deletedBuiltInIds);
      setTheme(initial.theme);
      setAutoBackupEnabled(initial.autoBackupEnabled);
      setLastSavedAt(initial.lastSavedAt);
      setLastBackupAt(initial.lastBackupAt);
      setBackups(snaps);
      setStorageInfo(est);
      setReady(true);
      if (initial.recoveredFromShutdown) {
        notify('Recovered your unsaved files from the last session.');
      }
      // Create an initial baseline snapshot if none exists yet
      if (snaps.length === 0) {
        const snap = await createBackupSnapshot(
          initial.files,
          initial.folders,
          initial.deletedBuiltInIds,
          'auto'
        );
        if (mounted) {
          setBackups([snap]);
          setLastBackupAt(snap.createdAt);
        }
      }
    })();

    const unsubAuth = initAuth((user, token) => {
      setGoogleUser(user);
      setAccessToken(token);
    });

    return () => {
      mounted = false;
      unsubAuth();
    };
  }, [notify]);

  // Debounced auto-save to IndexedDB + OPFS mirror
  useEffect(() => {
    if (!ready) return;
    dirtySinceBackupRef.current = true;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void saveWorkspaceToDB(files, folders, deletedBuiltInIds, {
        theme,
        autoBackupEnabled,
      }).then(async (ts) => {
        setLastSavedAt(ts);
        const est = await getStorageEstimate();
        setStorageInfo(est);
      });
    }, 650);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [files, folders, deletedBuiltInIds, theme, autoBackupEnabled, ready]);

  // Shutdown-safe emergency flush (pagehide / visibilitychange / beforeunload)
  useEffect(() => {
    if (!ready) return;
    const emergencyFlush = () => {
      const s = stateRef.current;
      flushEmergencyWAL(s.files, s.folders, s.deletedBuiltInIds);
      void saveWorkspaceToDB(s.files, s.folders, s.deletedBuiltInIds, {
        theme: s.theme,
        autoBackupEnabled: s.autoBackupEnabled,
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') emergencyFlush();
    };
    window.addEventListener('pagehide', emergencyFlush);
    window.addEventListener('beforeunload', emergencyFlush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', emergencyFlush);
      window.removeEventListener('beforeunload', emergencyFlush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ready]);

  // Rolling automatic backup snapshot every 3 minutes when changes occurred
  useEffect(() => {
    if (!ready || !autoBackupEnabled) return;
    const id = window.setInterval(() => {
      if (!dirtySinceBackupRef.current) return;
      dirtySinceBackupRef.current = false;
      const s = stateRef.current;
      void createBackupSnapshot(s.files, s.folders, s.deletedBuiltInIds, 'auto').then(async (snap) => {
        setLastBackupAt(snap.createdAt);
        setBackups(await listBackupSnapshots());
      });
    }, 180_000);
    return () => window.clearInterval(id);
  }, [ready, autoBackupEnabled]);

  // Close floating menus on click / escape
  useEffect(() => {
    const closeMenus = () => {
      setContextMenu(null);
      setNewMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenus();
        setActiveFileId(null);
      }
    };
    window.addEventListener('click', closeMenus);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closeMenus);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const nextFileId = useCallback(() => {
    const max = stateRef.current.files.reduce((acc, f) => (f.id > acc ? f.id : acc), 1000);
    return max + 1;
  }, []);

  const activeFolderName = nav.startsWith('folder:') ? nav.slice('folder:'.length) : null;
  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) || null,
    [files, activeFileId]
  );

  const visibleFiles = useMemo(() => {
    let list = files.slice();
    if (activeFolderName) {
      list = list.filter((f) => f.subject === activeFolderName);
    } else if (nav === 'recent') {
      list.sort(
        (a, b) =>
          new Date(b.updated_at || b.created_at || 0).getTime() -
          new Date(a.updated_at || a.created_at || 0).getTime()
      );
      list = list.slice(0, 20);
    }

    if (typeFilter === 'code') list = list.filter((f) => f.file_type === 'code' && !['markdown', 'plaintext'].includes(f.language));
    else if (typeFilter === 'web') list = list.filter((f) => f.file_type === 'web' || f.language === 'html');
    else if (typeFilter === 'pdf') list = list.filter((f) => f.file_type === 'pdf');
    else if (typeFilter === 'docs') list = list.filter((f) => ['docx'].includes(f.file_type) || ['markdown', 'plaintext'].includes(f.language));

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (f) =>
          f.file_name.toLowerCase().includes(q) ||
          f.subject.toLowerCase().includes(q) ||
          f.language.toLowerCase().includes(q)
      );
    }

    if (nav !== 'recent') {
      list.sort((a, b) => {
        if (Boolean(a.isReadOnly) !== Boolean(b.isReadOnly)) return a.isReadOnly ? -1 : 1;
        return a.file_name.localeCompare(b.file_name);
      });
    }
    return list;
  }, [files, activeFolderName, nav, typeFilter, search]);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of files) {
      counts.set(f.subject, (counts.get(f.subject) || 0) + 1);
    }
    return counts;
  }, [files]);

  // Handlers
  const handleSaveContent = useCallback((id: number, content: string) => {
    const now = new Date().toISOString();
    const size = new TextEncoder().encode(content).length;
    setFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, content, file_size: size, updated_at: now } : f))
    );
  }, []);

  const handleDuplicate = useCallback(
    (source: WorkspaceFile, openInEdit = false) => {
      const id = nextFileId();
      const now = new Date().toISOString();
      const dot = source.file_name.lastIndexOf('.');
      const copyName =
        dot > 0
          ? `${source.file_name.slice(0, dot)}_copy${source.file_name.slice(dot)}`
          : `${source.file_name}_copy`;
      const copy: WorkspaceFile = {
        ...source,
        id,
        file_name: copyName,
        isBuiltIn: false,
        isReadOnly: false,
        source_device: device.deviceBrand,
        created_at: now,
        updated_at: now,
      };
      setFiles((prev) => [copy, ...prev]);
      if (openInEdit) setAutoEditFileId(copy.id);
      setActiveFileId(copy.id);
      notify(openInEdit ? `Editing copy "${copyName}".` : `Created editable copy "${copyName}".`);
    },
    [device.deviceBrand, nextFileId, notify]
  );

  const handleCreateNewFile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFileModal.name.trim();
    if (!trimmed) return;
    const meta = inferFileMeta(trimmed);
    const now = new Date().toISOString();
    const starter =
      meta.language === 'c'
        ? '#include <stdio.h>\n\nint main(void) {\n    printf("Hello from Folder Manager\\n");\n    return 0;\n}\n'
        : meta.language === 'html'
        ? '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>' + trimmed + '</title>\n</head>\n<body>\n  <h1>Hello</h1>\n</body>\n</html>\n'
        : '';
    const newFile: WorkspaceFile = {
      id: nextFileId(),
      file_name: trimmed,
      file_type: meta.file_type === 'file' ? 'code' : meta.file_type,
      language: meta.language === 'binary' ? 'plaintext' : meta.language,
      subject: newFileModal.folder,
      file_size: new TextEncoder().encode(starter).length,
      source_device: device.deviceBrand,
      content: starter,
      created_at: now,
      updated_at: now,
    };
    setFiles((prev) => [newFile, ...prev]);
    setNewFileModal({ open: false, name: '', folder: activeFolderName || 'IT112' });
    setAutoEditFileId(newFile.id);
    setActiveFileId(newFile.id);
    notify(`Created "${trimmed}" in ${newFile.subject}.`);
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFolderModal.name.trim();
    if (!name) return;
    if (folders.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      notify('A folder with that name already exists.');
      return;
    }
    const created: FolderRecord = {
      id: `folder_${Date.now()}`,
      name,
      description: newFolderModal.description.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    setFolders((prev) => [...prev, created]);
    setNewFolderModal({ open: false, name: '', description: '' });
    setNav(`folder:${name}`);
    notify(`Created folder "${name}".`);
  };

  const handleDeleteFolder = () => {
    if (!deleteFolderConfirm) return;
    const target = deleteFolderConfirm;
    setDeleteFolderConfirm(null);
    setFolders((prev) => prev.filter((f) => f.id !== target.id));
    setFiles((prev) => prev.map((f) => (f.subject === target.name ? { ...f, subject: 'IT111' } : f)));
    if (activeFolderName === target.name) setNav('home');
    notify(`Removed folder "${target.name}". Files moved to IT111.`);
  };

  const handleRenameConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const target = renameModal.file;
    const newName = renameModal.name.trim();
    if (!target || !newName) return;
    const meta = inferFileMeta(newName, target.mime_type);
    setFiles((prev) =>
      prev.map((f) =>
        f.id === target.id
          ? {
              ...f,
              file_name: newName,
              file_type: target.file_type === 'pdf' ? 'pdf' : meta.file_type,
              language: target.file_type === 'pdf' ? 'pdf' : meta.language,
              updated_at: new Date().toISOString(),
            }
          : f
      )
    );
    setRenameModal({ file: null, name: '' });
    notify(`Renamed to "${newName}".`);
  };

  const handleMoveFile = (file: WorkspaceFile, targetFolder: string) => {
    if (file.subject === targetFolder) return;
    setFiles((prev) =>
      prev.map((f) =>
        f.id === file.id ? { ...f, subject: targetFolder, updated_at: new Date().toISOString() } : f
      )
    );
    notify(`Moved "${file.file_name}" to ${targetFolder}.`);
  };

  const handleDeleteFileConfirm = () => {
    if (!deleteFileConfirm) return;
    const target = deleteFileConfirm;
    setDeleteFileConfirm(null);
    if (target.isBuiltIn) {
      notify(`"${target.file_name}" is a protected built-in file and cannot be deleted.`);
      return;
    }
    if (activeFileId === target.id) setActiveFileId(null);
    setFiles((prev) => prev.filter((f) => f.id !== target.id));
    if (REMOVABLE_BUILT_IN_IDS.has(target.id)) {
      setDeletedBuiltInIds((prev) => (prev.includes(target.id) ? prev : [...prev, target.id]));
    }
    notify(`Deleted "${target.file_name}".`);
  };

  const ingestFileObjects = useCallback(
    async (incoming: File[], targetFolder?: string) => {
      const folder = targetFolder || activeFolderName || 'IT111';
      let baseId = nextFileId();
      const added: WorkspaceFile[] = [];

      for (const file of incoming) {
        const meta = inferFileMeta(file.name, file.type);
        const textMode = isTextEditableFile(file.name, file.type);
        let content = '';
        if (textMode) {
          content = await file.text();
        } else {
          content = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
        }
        const now = new Date().toISOString();
        const safeFileName =
          file.name.replace(/[\u0000-\u001F\u007F/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim().slice(0, 180) ||
          'untitled.txt';
        added.push({
          id: baseId++,
          file_name: safeFileName,
          file_type: meta.file_type,
          language: meta.language,
          subject: folder,
          file_size: file.size,
          mime_type: file.type || undefined,
          source_device: device.deviceBrand,
          content,
          created_at: now,
          updated_at: now,
        });
      }

      if (added.length > 0) {
        setFiles((prev) => [...added, ...prev]);
        notify(`Imported ${added.length} file(s) into ${folder}.`);
      }
    },
    [activeFolderName, device.deviceBrand, nextFileId, notify]
  );

  const handleDownloadFile = async (file: WorkspaceFile) => {
    try {
      const { blob } = workspaceFileToUploadBlob(file);
      const safeDownloadName =
        file.file_name.replace(/[\u0000-\u001F\u007F/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim() ||
        'download';
      const safeAssetUrl =
        file.assetUrl && (file.assetUrl.startsWith('/assets/') || /^https:\/\//i.test(file.assetUrl))
          ? file.assetUrl
          : '';
      let url = safeAssetUrl;
      let shouldRevoke = false;
      if (!url) {
        url = URL.createObjectURL(blob);
        shouldRevoke = true;
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = safeDownloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (shouldRevoke) window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(`Saved "${file.file_name}" to your device.`);
    } catch {
      notify('Could not download file.');
    }
  };

  const handleShareFile = async (file: WorkspaceFile) => {
    try {
      if (typeof navigator.share === 'function') {
        let blob: Blob;
        let mimeType = file.mime_type || 'application/octet-stream';
        if (file.assetUrl && !file.content?.startsWith('data:')) {
          const resp = await fetch(file.assetUrl);
          blob = await resp.blob();
          mimeType = blob.type || mimeType;
        } else {
          const built = workspaceFileToUploadBlob(file);
          blob = built.blob;
          mimeType = built.mimeType;
        }
        const nativeFile = new File([blob], file.file_name, { type: mimeType });
        if (navigator.canShare?.({ files: [nativeFile] })) {
          await navigator.share({ files: [nativeFile], title: file.file_name });
        } else if (file.assetUrl) {
          const absoluteUrl = new URL(file.assetUrl, window.location.origin).toString();
          await navigator.share({ title: file.file_name, url: absoluteUrl });
        } else {
          await navigator.share({
            title: file.file_name,
            text: file.content?.slice(0, 1200) || file.file_name,
          });
        }
        return;
      }
      // Desktop fallback: copy absolute link (for asset files) or file text to clipboard
      if (navigator.clipboard?.writeText) {
        if (file.assetUrl && !file.content?.startsWith('data:')) {
          const absoluteUrl = new URL(file.assetUrl, window.location.origin).toString();
          await navigator.clipboard.writeText(absoluteUrl);
          notify(`Copied share link for "${file.file_name}".`);
        } else {
          await navigator.clipboard.writeText(file.content || file.file_name);
          notify(`Copied "${file.file_name}" content to share.`);
        }
      } else {
        notify('Sharing is not supported on this browser — use Save to device.');
      }
    } catch {
      // user cancelled share dialog
    }
  };

  const handleConnectGoogle = async () => {
    try {
      const res = await connectGoogleAccount();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
      notify(`Connected Google Drive (${res.user.email}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    }
  };

  const handleDisconnectGoogle = async () => {
    await disconnectGoogleAccount();
    setGoogleUser(null);
    setAccessToken(null);
    notify('Disconnected Google Drive.');
  };

  const handleExportToDrive = async (file: WorkspaceFile) => {
    const token = accessToken || getAccessToken();
    if (!token) {
      setNav('drive');
      notify('Connect Google Drive to export files.');
      return;
    }
    try {
      const { blob, mimeType } = workspaceFileToUploadBlob(file);
      await uploadFileToDrive(token, file.file_name, blob, mimeType);
      notify(`Exported "${file.file_name}" to Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearAccessToken();
        setAccessToken(null);
      }
      notify(err instanceof Error ? err.message : 'Export to Google Drive failed.');
    }
  };

  const handleConnectDeviceFolder = async () => {
    try {
      const picker = (window as unknown as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> })
        .showDirectoryPicker;
      if (!picker) {
        notify('Use "Import files" or "Import folder" on this browser.');
        return;
      }
      const handle = await picker();
      const names: string[] = [];
      for await (const entry of handle.values()) {
        if (entry.kind === 'file') names.push(entry.name);
      }
      setDirHandle(handle);
      setDirFiles(names.sort((a, b) => a.localeCompare(b)));
      notify(`Connected device folder "${handle.name}".`);
    } catch {
      // cancelled
    }
  };

  const handleImportFromConnectedFolder = async (fileName: string) => {
    if (!dirHandle) return;
    try {
      const fh = await dirHandle.getFileHandle(fileName);
      const file = await fh.getFile();
      await ingestFileObjects([file]);
    } catch {
      notify(`Could not read "${fileName}".`);
    }
  };

  const handleCreateSnapshotNow = async () => {
    const snap = await createBackupSnapshot(files, folders, deletedBuiltInIds, 'manual');
    setLastBackupAt(snap.createdAt);
    setBackups(await listBackupSnapshots());
    notify('Backup snapshot saved.');
  };

  const handleDownloadBackupJson = () => {
    const raw = buildExportBundle(files, folders, deletedBuiltInIds);
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `folder-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Exported full workspace backup.');
  };

  const handleRestoreBundleJson = useCallback(
    async (rawJson: string) => {
      try {
        await createBackupSnapshot(files, folders, deletedBuiltInIds, 'pre-restore');
        const restored = parseImportBundle(rawJson);
        setFiles(restored.files);
        setFolders(restored.folders);
        setDeletedBuiltInIds(restored.deletedBuiltInIds);
        setBackups(await listBackupSnapshots());
        notify('Workspace restored successfully.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Invalid backup file.');
      }
    },
    [files, folders, deletedBuiltInIds, notify]
  );

  const handleRestoreSnapshot = async (snapshot: BackupSnapshot) => {
    await createBackupSnapshot(files, folders, deletedBuiltInIds, 'pre-restore');
    const restored = parseImportBundle(
      JSON.stringify({
        files: snapshot.files,
        folders: snapshot.folders,
        deletedBuiltInIds: snapshot.deletedBuiltInIds,
      })
    );
    setFiles(restored.files);
    setFolders(restored.folders);
    setDeletedBuiltInIds(restored.deletedBuiltInIds);
    setBackups(await listBackupSnapshots());
    notify('Snapshot restored.');
  };

  const handleMergeCloudData = (cloudFiles: WorkspaceFile[], cloudFolders: FolderRecord[]) => {
    const protectedIds = getAllBuiltInIds();
    setFolders((prev) => ensureBuiltInFolders([...prev, ...cloudFolders]));
    setFiles((prev) => {
      const map = new Map<number, WorkspaceFile>();
      for (const f of prev) map.set(f.id, f);
      for (const cf of cloudFiles) {
        if (protectedIds.has(cf.id)) continue;
        const existing = map.get(cf.id);
        if (!existing || (!existing.isReadOnly && !existing.isBuiltIn)) {
          map.set(cf.id, { ...cf, isBuiltIn: false, isReadOnly: false });
        }
      }
      return Array.from(map.values());
    });
  };

  const heading =
    nav === 'home'
      ? 'Welcome to Folder Manager'
      : nav === 'recent'
      ? 'Recent files'
      : nav === 'drive'
      ? 'Google Drive'
      : nav === 'backup'
      ? 'Device & Backups'
      : activeFolderName || 'Files';

  const navItemClass = (active: boolean) =>
    `w-full flex items-center gap-3 px-3.5 h-9 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3]'
        : 'text-[#24292F] dark:text-neutral-300 hover:bg-[#ECE9F4]/60 dark:hover:bg-[#232030]'
    }`;

  const SidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand mark */}
      <div className="flex items-center gap-2.5 px-2 pt-1 pb-5">
        <img
          src="/logo.png"
          alt="Folder Manager logo"
          className="w-9 h-9 rounded-xl object-contain bg-white border border-[#E1E4E8] dark:border-[#2A2E39] p-0.5 shrink-0"
        />
        <span className="font-display text-[17px] font-semibold tracking-tight text-[#24292F] dark:text-neutral-100 whitespace-nowrap">
          Folder Manager
        </span>
      </div>

      {/* Prominent primary Upload / New button */}
      <div className="relative px-0.5 mb-5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setNewMenuOpen((v) => !v);
          }}
          className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-[#6B5B95] text-white text-sm font-medium hover:bg-[#5E4F85] transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New / Upload</span>
        </button>

        {newMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute left-1 top-14 z-30 w-52 rounded-xl bg-white dark:bg-[#1A202B] border border-neutral-200 dark:border-neutral-700 py-1.5 shadow-lg"
          >
            <button
              type="button"
              onClick={() => {
                setNewMenuOpen(false);
                setNewFileModal({ open: true, name: '', folder: activeFolderName || 'IT112' });
              }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4 text-neutral-500" />
              <span>New file</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setNewMenuOpen(false);
                setNewFolderModal({ open: true, name: '', description: '' });
              }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-neutral-500" />
              <span>New folder</span>
            </button>
            <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" />
            <button
              type="button"
              onClick={() => {
                setNewMenuOpen(false);
                quickUploadRef.current?.click();
              }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-neutral-500" />
              <span>Upload from device</span>
            </button>
          </div>
        )}
      </div>

      {/* Primary navigation */}
      <nav className="flex-1 overflow-y-auto space-y-0.5 pr-1">
        <button
          type="button"
          onClick={() => {
            setNav('home');
            setMobileMenuOpen(false);
          }}
          className={navItemClass(nav === 'home')}
        >
          <Home className="w-4 h-4 shrink-0" />
          <span className="flex-1 text-left">Home</span>
          <span className="text-[11px] opacity-60 tabular-nums">{files.length}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setNav('recent');
            setMobileMenuOpen(false);
          }}
          className={navItemClass(nav === 'recent')}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span className="flex-1 text-left">Recent</span>
        </button>

        <div className="pt-4 pb-1 px-3.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
          Folders
        </div>

        {folders.map((fd) => (
          <div key={fd.id} className="group flex items-center">
            <button
              type="button"
              onClick={() => {
                setNav(`folder:${fd.name}`);
                setMobileMenuOpen(false);
              }}
              className={navItemClass(nav === `folder:${fd.name}`)}
            >
              <Folder className="w-4 h-4 shrink-0 text-[#6B5B95] dark:text-[#B3A4D6]" />
              <span className="flex-1 text-left truncate">{fd.name}</span>
              <span className="text-[11px] opacity-65 tabular-nums">
                {folderCounts.get(fd.name) || 0}
              </span>
            </button>
            {!fd.isBuiltIn && (
              <button
                type="button"
                onClick={() => setDeleteFolderConfirm(fd)}
                className="opacity-0 group-hover:opacity-100 p-1.5 text-neutral-400 hover:text-red-600 transition-opacity cursor-pointer shrink-0"
                aria-label={`Remove folder ${fd.name}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}

        <div className="pt-4 pb-1 px-3.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
          Sync & System
        </div>

        <button
          type="button"
          onClick={() => {
            setNav('drive');
            setMobileMenuOpen(false);
          }}
          className={navItemClass(nav === 'drive')}
        >
          <Cloud className="w-4 h-4 shrink-0" />
          <span className="flex-1 text-left">Google Drive</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setNav('backup');
            setMobileMenuOpen(false);
          }}
          className={navItemClass(nav === 'backup')}
        >
          <HardDrive className="w-4 h-4 shrink-0" />
          <span className="flex-1 text-left">Device & Backups</span>
        </button>
      </nav>

      {/* Real Storage meter */}
      <div className="pt-4 mt-2 px-2.5 border-t border-[#E1E4E8] dark:border-[#2A2E39] space-y-2.5">
        <div>
          <div className="flex items-center justify-between text-[11px] text-[#57606A] dark:text-neutral-400 mb-1.5 tabular-nums">
            <span>Local storage</span>
            <span>{storageInfo.supported ? formatBytes(storageInfo.usageBytes) : 'Active'}</span>
          </div>
          <div className="h-1.5 rounded-full bg-[#E1E4E8] dark:bg-[#2A2E39] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#4A8B8C]"
              style={{ width: `${Math.max(storageInfo.percentUsed, 3)}%` }}
            />
          </div>
          <div className="mt-1.5 text-[11px] text-[#57606A] dark:text-neutral-400 tabular-nums">
            {storageInfo.supported && storageInfo.quotaBytes > 0
              ? `${formatBytes(storageInfo.usageBytes)} of ${formatBytes(storageInfo.quotaBytes)} used`
              : `Auto-saved ${formatRelativeTime(lastSavedAt)}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setNav('backup');
            setMobileMenuOpen(false);
          }}
          className="w-full h-9 rounded-lg border border-[#E1E4E8] dark:border-[#2A2E39] text-xs font-medium text-[#6B5B95] dark:text-[#C5B9E3] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
        >
          Manage backups
        </button>
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={() => {
            setCreditsOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full h-8 rounded-lg text-[11px] font-medium text-[#57606A] dark:text-[#A39CB3] hover:text-[#6B5B95] dark:hover:text-[#C5B9E3] hover:bg-[#ECE9F4]/60 dark:hover:bg-[#232030] transition-colors cursor-pointer"
        >
          Credits & Owners
        </button>
      </div>
    </div>
  );

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#111318] flex flex-col items-center justify-center gap-3">
        <img
          src="/logo.png"
          alt="Folder Manager logo"
          className="w-16 h-16 rounded-2xl object-contain bg-white border border-[#E1E4E8] dark:border-[#2A2E39] p-1 shadow-xs"
        />
        <div className="text-sm font-medium text-[#57606A] dark:text-neutral-400">
          Loading Folder Manager…
        </div>
      </div>
    );
  }

  const isHomeFolderView = nav === 'home' && search.trim().length === 0;

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#111318] text-[#24292F] dark:text-neutral-100 flex flex-col md:flex-row">
      {/* Hidden global file upload input */}
      <input
        ref={quickUploadRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void ingestFileObjects(Array.from(e.target.files));
          e.target.value = '';
        }}
      />

      {/* Desktop Left Sidebar (Crisp Mist) */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 md:sticky md:top-0 md:h-screen bg-[#FFFFFF] dark:bg-[#171A21] border-r border-[#E1E4E8] dark:border-[#2A2E39] px-4 py-5">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="absolute inset-0 bg-black/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-[#FFFFFF] dark:bg-[#171A21] border-r border-[#E1E4E8] dark:border-[#2A2E39] p-4 shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-3 p-2 text-neutral-500 hover:text-[#24292F] dark:hover:text-neutral-100 cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Right Main Area (Cool Alabaster) */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimalist Search Top Bar */}
        <header className="sticky top-0 z-20 flex items-center gap-3 px-4 sm:px-7 py-3 bg-[#F8F9FB]/95 dark:bg-[#111318]/95 backdrop-blur-sm border-b border-[#E1E4E8] dark:border-[#2A2E39]">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="md:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-lg text-[#24292F] dark:text-neutral-300 hover:bg-[#ECE9F4] cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <img
            src="/logo.png"
            alt="Folder Manager"
            className="md:hidden w-8 h-8 rounded-lg object-contain bg-white border border-[#E1E4E8] dark:border-[#2A2E39] p-0.5 shrink-0"
          />

          <div className="relative flex-1 max-w-xl">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#57606A] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (nav === 'drive' || nav === 'backup') setNav('home');
              }}
              placeholder="Search folders and files"
              className="w-full h-10 pl-10 pr-9 rounded-lg bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] text-sm text-[#24292F] dark:text-neutral-100 placeholder:text-[#57606A]/80 focus:outline-none focus:ring-2 focus:ring-[#6B5B95]/30 focus:border-[#6B5B95] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-[#24292F] dark:hover:text-neutral-100 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#57606A] dark:text-neutral-300 hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => quickUploadRef.current?.click()}
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#6B5B95] text-white text-xs font-medium hover:bg-[#5E4F85] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas (Cool Alabaster) */}
        <main className="flex-1 px-5 sm:px-8 py-7 pb-24 md:pb-10">
          {/* Workspace heading & controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="min-w-0">
              {activeFolderName && (
                <button
                  type="button"
                  onClick={() => setNav('home')}
                  className="text-xs font-medium text-[#6B5B95] dark:text-[#C5B9E3] hover:underline mb-1 inline-block cursor-pointer"
                >
                  ← All folders
                </button>
              )}
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#24292F] dark:text-neutral-100">
                {isHomeFolderView ? 'Folders' : search.trim() && nav === 'home' ? `Search: "${search.trim()}"` : heading}
              </h1>
              <p className="mt-1 text-xs text-[#57606A] dark:text-neutral-400 tabular-nums">
                {nav === 'drive'
                  ? 'Import, export, and back up files with Google Drive'
                  : nav === 'backup'
                  ? `${device.deviceBrand} · ${device.osName} · Saved locally ${formatRelativeTime(lastSavedAt)}`
                  : isHomeFolderView
                  ? `${folders.length} folder${folders.length === 1 ? '' : 's'} · ${files.length} total files · Auto-saved offline`
                  : `${visibleFiles.length} file${visibleFiles.length === 1 ? '' : 's'} · Auto-saved offline`}
              </p>
            </div>

            {isHomeFolderView ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setNewFolderModal({ open: true, name: '', description: '' })}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-[#E1E4E8] dark:border-[#2A2E39] bg-[#FFFFFF] dark:bg-[#171A21] text-[#24292F] dark:text-neutral-100 text-xs font-medium hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4 text-[#6B5B95] dark:text-[#C5B9E3]" />
                  <span>Add folder</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setNewFileModal({ open: true, name: '', folder: folders[0]?.name || 'IT111' })
                  }
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#6B5B95] text-white text-xs font-medium hover:bg-[#5E4F85] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>Add files</span>
                </button>
              </div>
            ) : nav !== 'drive' && nav !== 'backup' ? (
              <div className="flex items-center justify-between sm:justify-end gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] overflow-x-auto max-w-full">
                  {(['all', 'code', 'web', 'pdf', 'docs'] as TypeFilter[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        typeFilter === t
                          ? 'bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3]'
                          : 'text-[#57606A] dark:text-neutral-400 hover:text-[#24292F] dark:hover:text-neutral-200'
                      }`}
                    >
                      {t === 'all'
                        ? 'All'
                        : t === 'code'
                        ? 'Code'
                        : t === 'web'
                        ? 'Web'
                        : t === 'pdf'
                        ? 'PDF'
                        : 'Docs'}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] shrink-0">
                  <button
                    type="button"
                    onClick={() => setLayout('list')}
                    className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                      layout === 'list'
                        ? 'bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3]'
                        : 'text-[#57606A] dark:text-neutral-400'
                    }`}
                    aria-label="List view"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout('grid')}
                    className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                      layout === 'grid'
                        ? 'bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3]'
                        : 'text-[#57606A] dark:text-neutral-400'
                    }`}
                    aria-label="Grid view"
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Views */}
          {nav === 'drive' ? (
            <DriveSyncPanel
              user={googleUser}
              accessToken={accessToken}
              isOnline={isOnline}
              files={files}
              folders={folders}
              deletedBuiltInIds={deletedBuiltInIds}
              nextFileId={nextFileId}
              onConnectGoogle={handleConnectGoogle}
              onDisconnectGoogle={handleDisconnectGoogle}
              onTokenExpired={() => {
                clearAccessToken();
                setAccessToken(null);
              }}
              onImportFile={(file) => setFiles((prev) => [file, ...prev])}
              onRestoreBundleJson={(raw) => void handleRestoreBundleJson(raw)}
              onMergeCloudData={handleMergeCloudData}
              onNotify={notify}
            />
          ) : nav === 'backup' ? (
            <DeviceBackupPanel
              device={device}
              storage={storageInfo}
              isOnline={isOnline}
              connectedDirName={dirHandle?.name || null}
              connectedDirFiles={dirFiles}
              autoBackupEnabled={autoBackupEnabled}
              lastSavedAt={lastSavedAt}
              lastBackupAt={lastBackupAt}
              backups={backups}
              onToggleAutoBackup={() => setAutoBackupEnabled((v) => !v)}
              onRequestPersistentStorage={async () => {
                const granted = await requestPersistentStorage();
                setStorageInfo(await getStorageEstimate());
                notify(
                  granted
                    ? 'Persistent local storage enabled.'
                    : 'Your browser will manage storage automatically.'
                );
              }}
              onConnectDeviceFolder={handleConnectDeviceFolder}
              onImportFromConnectedFolder={handleImportFromConnectedFolder}
              onUploadDeviceFiles={(list) => void ingestFileObjects(Array.from(list))}
              onCreateSnapshotNow={handleCreateSnapshotNow}
              onDownloadBackupJson={handleDownloadBackupJson}
              onRestoreBackupFile={(file) => {
                void file
                  .text()
                  .then((raw) => handleRestoreBundleJson(raw))
                  .catch(() => notify('Could not read the selected backup file.'));
              }}
              onRestoreSnapshot={handleRestoreSnapshot}
              onDeleteSnapshot={async (id) => {
                await deleteBackupSnapshot(id);
                setBackups(await listBackupSnapshots());
                notify('Snapshot removed.');
              }}
            />
          ) : isHomeFolderView ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {folders.map((fd) => {
                const count = folderCounts.get(fd.name) || 0;
                const folderBytes = files
                  .filter((f) => f.subject === fd.name)
                  .reduce((sum, f) => sum + (f.file_size || 0), 0);
                return (
                  <div
                    key={fd.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setNav(`folder:${fd.name}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setNav(`folder:${fd.name}`);
                      }
                    }}
                    className="group relative flex flex-col justify-between rounded-2xl bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] hover:bg-[#ECE9F4]/65 dark:hover:bg-[#232030] hover:border-[#6B5B95]/40 transition-colors p-5 min-h-[148px] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B5B95]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="w-12 h-12 rounded-xl bg-[#ECE9F4] dark:bg-[#2A2438] flex items-center justify-center shrink-0">
                        <Folder className="w-6 h-6 text-[#6B5B95] dark:text-[#C5B9E3] fill-current" />
                      </span>
                      {!fd.isBuiltIn && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteFolderConfirm(fd);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all cursor-pointer"
                          aria-label={`Remove folder ${fd.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="mt-5">
                      <h2 className="text-base font-semibold text-[#24292F] dark:text-neutral-100 truncate">
                        {fd.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#57606A] dark:text-neutral-400 truncate">
                        {fd.description || 'Custom folder'}
                      </p>
                      <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-[#4A8B8C] dark:text-[#7BBABA] tabular-nums">
                        <span>{count} file{count === 1 ? '' : 's'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(folderBytes)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : visibleFiles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E1E4E8] dark:border-[#2A2E39] bg-[#FFFFFF] dark:bg-[#171A21] py-16 px-6 text-center">
              <FileCode2 className="w-8 h-8 mx-auto text-[#6B5B95]/40" />
              <p className="mt-3 text-sm font-medium text-[#24292F] dark:text-neutral-100">
                No files here yet
              </p>
              <p className="mt-1 text-xs text-[#57606A] dark:text-neutral-400">
                Create a new file, upload from your device, or clear your search filter.
              </p>
              <div className="mt-5 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setNewFileModal({ open: true, name: '', folder: activeFolderName || 'IT112' })
                  }
                  className="h-9 px-4 rounded-lg bg-[#6B5B95] text-white text-xs font-medium hover:bg-[#5E4F85] cursor-pointer"
                >
                  Add file
                </button>
                <button
                  type="button"
                  onClick={() => quickUploadRef.current?.click()}
                  className="h-9 px-4 rounded-lg border border-[#E1E4E8] dark:border-[#2A2E39] text-xs font-medium text-[#24292F] dark:text-neutral-300 hover:bg-[#ECE9F4] dark:hover:bg-[#232030] cursor-pointer"
                >
                  Upload file
                </button>
              </div>
            </div>
          ) : layout === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {visibleFiles.map((file) => (
                <FileCard
                  key={file.id}
                  file={file}
                  onOpen={(f) => setActiveFileId(f.id)}
                  onOpenMenu={(f, rect) =>
                    setContextMenu({
                      file: f,
                      x: rect.right - 228,
                      y: rect.bottom + 6,
                    })
                  }
                  onLongPress={(f, x, y) => setContextMenu({ file: f, x, y })}
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E1E4E8] dark:border-[#2A2E39] text-[12px] font-medium text-[#57606A] dark:text-neutral-400">
                    <th className="py-3 pl-4 pr-4 font-medium">Name</th>
                    <th className="py-3 px-3 font-medium hidden sm:table-cell">Folder</th>
                    <th className="py-3 px-3 font-medium hidden md:table-cell">Type</th>
                    <th className="py-3 px-3 font-medium text-right">Size</th>
                    <th className="py-3 pl-3 font-medium text-right hidden sm:table-cell">Modified</th>
                    <th className="py-3 pr-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E4E8]/70 dark:divide-[#252934]">
                  {visibleFiles.map((file) => (
                    <FileListRow
                      key={file.id}
                      file={file}
                      onOpen={(f) => setActiveFileId(f.id)}
                      onOpenMenu={(f, rect) =>
                        setContextMenu({
                          file: f,
                          x: rect.right - 228,
                          y: rect.bottom + 4,
                        })
                      }
                      onLongPress={(f, x, y) => setContextMenu({ file: f, x, y })}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Minimalist Owner & Team Credits Footer */}
          <footer className="mt-10 pt-5 border-t border-[#E1E4E8]/80 dark:border-[#2A2E39] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#57606A] dark:text-[#A39CB3]">
            <button
              type="button"
              onClick={() => setCreditsOpen(true)}
              className="text-center sm:text-left hover:text-[#6B5B95] dark:hover:text-[#C5B9E3] transition-colors cursor-pointer"
            >
              <span className="font-medium text-[#24292F] dark:text-[#F0EEF5]">Created by </span>
              Angelo Tac An · Jemmanuel T. Salibay · Ronelio Saluta · Arjhon Dipolog
            </button>
            <span className="shrink-0">Folder Manager</span>
          </footer>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#FFFFFF]/95 dark:bg-[#171A21]/95 backdrop-blur-md border-t border-[#E1E4E8] dark:border-[#2A2E39] grid grid-cols-4 h-16 pb-safe">
        <button
          type="button"
          onClick={() => setNav('home')}
          className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            nav === 'home' || nav === 'recent' || activeFolderName
              ? 'text-[#6B5B95] dark:text-[#C5B9E3]'
              : 'text-[#57606A] dark:text-neutral-400'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-medium">Folders</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[#57606A] dark:text-neutral-400 cursor-pointer"
        >
          <Folder className="w-5 h-5" />
          <span className="text-[10px] font-medium">Menu</span>
        </button>
        <button
          type="button"
          onClick={() => setNav('drive')}
          className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            nav === 'drive' ? 'text-[#6B5B95] dark:text-[#C5B9E3]' : 'text-[#57606A] dark:text-neutral-400'
          }`}
        >
          <Cloud className="w-5 h-5" />
          <span className="text-[10px] font-medium">Drive</span>
        </button>
        <button
          type="button"
          onClick={() => setNav('backup')}
          className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            nav === 'backup' ? 'text-[#6B5B95] dark:text-[#C5B9E3]' : 'text-[#57606A] dark:text-neutral-400'
          }`}
        >
          <ShieldCheck className="w-5 h-5" />
          <span className="text-[10px] font-medium">Backup</span>
        </button>
      </nav>

      {/* Long-Press / Right-Click File Action Sheet */}
      <FileActionSheet
        file={contextMenu?.file || null}
        x={contextMenu?.x || 0}
        y={contextMenu?.y || 0}
        folders={folders}
        onClose={() => setContextMenu(null)}
        onOpen={(file) => setActiveFileId(file.id)}
        onEdit={(file) => {
          if (file.isReadOnly) {
            handleDuplicate(file, true);
          } else {
            setAutoEditFileId(file.id);
            setActiveFileId(file.id);
          }
        }}
        onSave={(file) => void handleDownloadFile(file)}
        onShare={(file) => void handleShareFile(file)}
        onExportDrive={(file) => void handleExportToDrive(file)}
        onDuplicate={(file) => handleDuplicate(file)}
        onRename={(file) => setRenameModal({ file, name: file.file_name })}
        onMove={handleMoveFile}
        onDelete={(file) => setDeleteFileConfirm(file)}
      />

      {/* File Preview / Code Editor Drawer */}
      <FilePreviewDrawer
        file={activeFile}
        allFiles={files}
        folders={folders}
        driveConnected={Boolean(accessToken)}
        autoEditFileId={autoEditFileId}
        onAutoEditConsumed={() => setAutoEditFileId(null)}
        onOpenFile={(id) => setActiveFileId(id)}
        onClose={() => setActiveFileId(null)}
        onSaveContent={handleSaveContent}
        onDuplicate={handleDuplicate}
        onRename={(file) => setRenameModal({ file, name: file.file_name })}
        onMove={handleMoveFile}
        onDelete={(file) => setDeleteFileConfirm(file)}
        onDownload={(file) => void handleDownloadFile(file)}
        onExportDrive={(file) => void handleExportToDrive(file)}
        onShare={(file) => void handleShareFile(file)}
      />

      {/* New File Modal */}
      {newFileModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
          <form
            onSubmit={handleCreateNewFile}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161920] border border-neutral-200 dark:border-neutral-800 p-6"
          >
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Create new file
            </h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  File name
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={newFileModal.name}
                  onChange={(e) => setNewFileModal((s) => ({ ...s, name: e.target.value }))}
                  placeholder="notes.txt or lab21.c"
                  className="w-full h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-[#6B5B95]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Folder
                </label>
                <select
                  value={newFileModal.folder}
                  onChange={(e) => setNewFileModal((s) => ({ ...s, folder: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#161920] text-sm focus:outline-none focus:ring-2 focus:ring-[#6B5B95]"
                >
                  {folders.map((fd) => (
                    <option key={fd.id} value={fd.name}>
                      {fd.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFileModal((s) => ({ ...s, open: false }))}
                className="h-10 px-4 rounded-lg border border-neutral-200 dark:border-neutral-700 text-sm font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-[#6B5B95] text-white text-sm font-medium hover:bg-[#5E4F85] cursor-pointer"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Folder Modal */}
      {newFolderModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
          <form
            onSubmit={handleCreateFolder}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161920] border border-neutral-200 dark:border-neutral-800 p-6"
          >
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Create folder
            </h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Folder name
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={newFolderModal.name}
                  onChange={(e) => setNewFolderModal((s) => ({ ...s, name: e.target.value }))}
                  placeholder="Projects"
                  className="w-full h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-[#6B5B95]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={newFolderModal.description}
                  onChange={(e) => setNewFolderModal((s) => ({ ...s, description: e.target.value }))}
                  placeholder="Personal coursework & notes"
                  className="w-full h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-[#6B5B95]"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFolderModal((s) => ({ ...s, open: false }))}
                className="h-10 px-4 rounded-lg border border-neutral-200 dark:border-neutral-700 text-sm font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-[#6B5B95] text-white text-sm font-medium hover:bg-[#5E4F85] cursor-pointer"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename File Modal */}
      {renameModal.file && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
          <form
            onSubmit={handleRenameConfirm}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161920] border border-neutral-200 dark:border-neutral-800 p-6"
          >
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Rename file
            </h2>
            <input
              type="text"
              autoFocus
              required
              value={renameModal.name}
              onChange={(e) => setRenameModal((s) => ({ ...s, name: e.target.value }))}
              className="mt-4 w-full h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-[#6B5B95]"
            />
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameModal({ file: null, name: '' })}
                className="h-10 px-4 rounded-lg border border-neutral-200 dark:border-neutral-700 text-sm font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-[#6B5B95] text-white text-sm font-medium hover:bg-[#5E4F85] cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete File */}
      <ConfirmModal
        open={Boolean(deleteFileConfirm)}
        title="Delete file?"
        description={`Remove "${deleteFileConfirm?.file_name}" from Folder Manager? You can restore it from a recent backup snapshot if needed.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteFileConfirm(null)}
        onConfirm={handleDeleteFileConfirm}
      />

      {/* Confirm Delete Folder */}
      <ConfirmModal
        open={Boolean(deleteFolderConfirm)}
        title="Remove folder?"
        description={`Remove "${deleteFolderConfirm?.name}"? Any files inside will be moved safely to IT111.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleteFolderConfirm(null)}
        onConfirm={handleDeleteFolder}
      />

      {/* Owner & Team Credits Modal */}
      {creditsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24292F]/35 backdrop-blur-[2px] p-4"
          onClick={() => setCreditsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#FFFFFF] dark:bg-[#161920] border border-[#E1E4E8] dark:border-[#2A2E39] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/logo.png"
                  alt="Folder Manager logo"
                  className="w-11 h-11 rounded-xl object-contain bg-white border border-[#E1E4E8] dark:border-[#2A2E39] p-0.5 shrink-0"
                />
                <div>
                  <h2 className="text-base font-semibold text-[#24292F] dark:text-[#F0EEF5]">
                    Credits & Owners
                  </h2>
                  <p className="text-xs text-[#57606A] dark:text-[#A39CB3]">
                    Folder Manager
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreditsOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-[#57606A] hover:text-[#24292F] dark:hover:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] cursor-pointer"
                aria-label="Close credits"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 space-y-2">
              {[
                { name: 'Angelo Tac An', initials: 'AT' },
                { name: 'Jemmanuel T. Salibay', initials: 'JS' },
                { name: 'Ronelio Saluta', initials: 'RS' },
                { name: 'Arjhon Dipolog', initials: 'AD' },
              ].map((owner) => (
                <div
                  key={owner.name}
                  className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-[#F8F9FB] dark:bg-[#111318] border border-[#E1E4E8] dark:border-[#2A2E39]"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3] text-xs font-semibold flex items-center justify-center shrink-0">
                    {owner.initials}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#24292F] dark:text-[#F0EEF5] truncate">
                      {owner.name}
                    </div>
                    <div className="text-[11px] text-[#4A8B8C] dark:text-[#7BBABA]">
                      Owner
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setCreditsOpen(false)}
              className="mt-5 w-full h-10 rounded-xl bg-[#6B5B95] hover:bg-[#5B4B85] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Subtle Offline Banner (only shown when actually offline) */}
      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-40 flex items-center gap-2 rounded-full bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-3.5 py-2 text-xs font-medium shadow-md">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Offline · All files available locally</span>
        </div>
      )}

      {/* Action Toast */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-5 right-5 z-50 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-4 py-2.5 text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FolderManagerApp />
    </ErrorBoundary>
  );
}
