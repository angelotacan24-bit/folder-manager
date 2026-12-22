import type { WorkspaceFile } from '../types/workspace';
import { getAllProtectedIds, reconcileWorkspaceBuiltIns } from './reconcileBuiltIns';

export interface FolderRecord {
  id: string;
  name: string;
  description?: string;
  isBuiltIn?: boolean;
  createdAt: string;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  reason: 'auto' | 'manual' | 'shutdown-recovery' | 'pre-restore' | 'drive-import';
  fileCount: number;
  folderCount: number;
  sizeBytes: number;
  files: WorkspaceFile[];
  folders: FolderRecord[];
  deletedBuiltInIds: number[];
}

export interface PersistedState {
  files: WorkspaceFile[];
  folders: FolderRecord[];
  deletedBuiltInIds: number[];
  theme: 'light' | 'dark';
  autoBackupEnabled: boolean;
  lastSavedAt: string;
  lastBackupAt: string | null;
  recoveredFromShutdown: boolean;
}

const DB_NAME = 'FolderManagerDB';
const DB_VERSION = 1;
const STORE_FILES = 'files';
const STORE_FOLDERS = 'folders';
const STORE_META = 'meta';
const STORE_BACKUPS = 'backups';
const MAX_BACKUPS = 15;
const WAL_KEY = 'fm_emergency_wal_v1';
const OPFS_BACKUP_NAME = 'folder-manager-recovery.json';

export const BUILT_IN_FOLDERS: FolderRecord[] = [
  {
    id: 'IT111',
    name: 'IT111',
    description: 'Group 8 IoT portal & documents',
    isBuiltIn: true,
    createdAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'IT112',
    name: 'IT112',
    description: 'Code & activity files',
    isBuiltIn: true,
    createdAt: '2026-10-01T08:00:00.000Z',
  },
];

export const REMOVABLE_BUILT_IN_IDS = new Set<number>();

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        const store = db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(tx: IDBTransaction, result?: Promise<T>): Promise<T | void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => {
      if (result) result.then(resolve, reject);
      else resolve();
    };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function byteSize(str: string): number {
  try {
    return new TextEncoder().encode(str).length;
  } catch {
    return str.length;
  }
}

export function ensureBuiltInFolders(folders: FolderRecord[]): FolderRecord[] {
  const map = new Map<string, FolderRecord>();
  for (const b of BUILT_IN_FOLDERS) {
    map.set(b.name.toLowerCase(), b);
  }
  for (const f of folders) {
    if (!f?.name) continue;
    const key = f.name.toLowerCase();
    if (key === 'it111' || key === 'it112') continue;
    if (!map.has(key)) map.set(key, f);
  }
  return Array.from(map.values());
}

export async function writeOPFSMirror(payload: string): Promise<boolean> {
  try {
    if (!navigator.storage?.getDirectory) return false;
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(OPFS_BACKUP_NAME, { create: true });
    const writable = await handle.createWritable();
    await writable.write(payload);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function readOPFSMirror(): Promise<{
  files: WorkspaceFile[];
  folders: FolderRecord[];
  deletedBuiltInIds: number[];
  savedAt: string;
} | null> {
  try {
    if (!navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(OPFS_BACKUP_NAME);
    const file = await handle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (parsed && Array.isArray(parsed.files)) return parsed;
    return null;
  } catch {
    return null;
  }
}

/**
 * Synchronous crash/shutdown write-ahead journal.
 * Called on visibilitychange (hidden), pagehide, and beforeunload so edits survive abrupt shutdown.
 */
export function flushEmergencyWAL(
  files: WorkspaceFile[],
  folders: FolderRecord[],
  deletedBuiltInIds: number[]
): void {
  try {
    // Store only user-created or modified files compactly so localStorage never overflows
    const userAndModified = files.filter((f) => {
      if (!f.isBuiltIn) {
        // Keep data URLs small in WAL (full blobs stay in IndexedDB/OPFS)
        return (f.content || '').length < 300_000;
      }
      return false;
    });
    const entry = {
      savedAt: new Date().toISOString(),
      files: userAndModified,
      folders,
      deletedBuiltInIds,
    };
    const serialized = JSON.stringify(entry);
    if (serialized.length < 2_500_000) {
      localStorage.setItem(WAL_KEY, serialized);
    }
  } catch {
    // Quota reached — IndexedDB remains the durable primary database
  }
}

export function clearEmergencyWAL(): void {
  try {
    localStorage.removeItem(WAL_KEY);
  } catch {
    // ignore
  }
}

export async function loadInitialState(): Promise<PersistedState> {
  let rawFiles: WorkspaceFile[] = [];
  let rawFolders: FolderRecord[] = [];
  let deletedBuiltInIds: number[] = [];
  let theme: 'light' | 'dark' = 'light';
  let autoBackupEnabled = true;
  let lastSavedAt = new Date().toISOString();
  let lastBackupAt: string | null = null;
  let recoveredFromShutdown = false;

  try {
    const db = await openDB();
    const tx = db.transaction([STORE_FILES, STORE_FOLDERS, STORE_META], 'readonly');
    const [filesRes, foldersRes, metaRes] = await Promise.all([
      reqPromise(tx.objectStore(STORE_FILES).getAll()),
      reqPromise(tx.objectStore(STORE_FOLDERS).getAll()),
      reqPromise(tx.objectStore(STORE_META).getAll()),
    ]);
    db.close();

    rawFiles = Array.isArray(filesRes) ? (filesRes as WorkspaceFile[]) : [];
    rawFolders = Array.isArray(foldersRes) ? (foldersRes as FolderRecord[]) : [];

    const metaMap = new Map<string, unknown>();
    for (const row of metaRes as Array<{ key: string; value: unknown }>) {
      metaMap.set(row.key, row.value);
    }
    if (Array.isArray(metaMap.get('deletedBuiltInIds'))) {
      deletedBuiltInIds = metaMap.get('deletedBuiltInIds') as number[];
    }
    if (metaMap.get('theme') === 'dark') theme = 'dark';
    if (typeof metaMap.get('autoBackupEnabled') === 'boolean') {
      autoBackupEnabled = metaMap.get('autoBackupEnabled') as boolean;
    }
    if (typeof metaMap.get('lastSavedAt') === 'string') {
      lastSavedAt = metaMap.get('lastSavedAt') as string;
    }
    if (typeof metaMap.get('lastBackupAt') === 'string') {
      lastBackupAt = metaMap.get('lastBackupAt') as string;
    }
  } catch {
    // Fallback to WAL/OPFS below
  }

  // Check if a newer emergency WAL snapshot exists after an abrupt shutdown
  try {
    const walRaw = localStorage.getItem(WAL_KEY);
    if (walRaw) {
      const wal = JSON.parse(walRaw) as {
        savedAt?: string;
        files?: WorkspaceFile[];
        folders?: FolderRecord[];
        deletedBuiltInIds?: number[];
      };
      if (wal.savedAt && new Date(wal.savedAt).getTime() > new Date(lastSavedAt).getTime()) {
        const mergedById = new Map<number, WorkspaceFile>();
        for (const f of rawFiles) mergedById.set(f.id, f);
        for (const wf of wal.files || []) mergedById.set(wf.id, wf);
        rawFiles = Array.from(mergedById.values());
        if (Array.isArray(wal.folders) && wal.folders.length > 0) {
          rawFolders = wal.folders;
        }
        if (Array.isArray(wal.deletedBuiltInIds)) {
          deletedBuiltInIds = wal.deletedBuiltInIds;
        }
        lastSavedAt = wal.savedAt;
        recoveredFromShutdown = true;
      }
    }
  } catch {
    // ignore corrupt WAL
  }

  // Check OPFS mirror only if IndexedDB was completely empty (e.g. evicted cache)
  if (rawFiles.length === 0) {
    const opfs = await readOPFSMirror();
    if (opfs && opfs.files.length > 0) {
      rawFiles = opfs.files;
      rawFolders = opfs.folders || [];
      deletedBuiltInIds = opfs.deletedBuiltInIds || [];
      lastSavedAt = opfs.savedAt || lastSavedAt;
      recoveredFromShutdown = true;
    }
  }

  const folders = ensureBuiltInFolders(rawFolders);
  const { files, changed: builtInsChanged } = reconcileWorkspaceBuiltIns(
    rawFiles,
    deletedBuiltInIds
  );

  const state: PersistedState = {
    files,
    folders,
    deletedBuiltInIds,
    theme,
    autoBackupEnabled,
    lastSavedAt,
    lastBackupAt,
    recoveredFromShutdown,
  };

  // Persist cleaned state if DB was empty, recovered, or built-in files were reconciled
  if (rawFiles.length === 0 || recoveredFromShutdown || builtInsChanged) {
    await saveWorkspaceToDB(state.files, state.folders, state.deletedBuiltInIds, {
      theme: state.theme,
      autoBackupEnabled: state.autoBackupEnabled,
    });
    if (recoveredFromShutdown) {
      await createBackupSnapshot(
        state.files,
        state.folders,
        state.deletedBuiltInIds,
        'shutdown-recovery'
      );
      clearEmergencyWAL();
    }
  }

  return state;
}

export async function saveWorkspaceToDB(
  files: WorkspaceFile[],
  folders: FolderRecord[],
  deletedBuiltInIds: number[],
  prefs?: { theme?: 'light' | 'dark'; autoBackupEnabled?: boolean; lastBackupAt?: string | null }
): Promise<string> {
  const now = new Date().toISOString();
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_FILES, STORE_FOLDERS, STORE_META], 'readwrite');
    const fileStore = tx.objectStore(STORE_FILES);
    const folderStore = tx.objectStore(STORE_FOLDERS);
    const metaStore = tx.objectStore(STORE_META);

    fileStore.clear();
    for (const f of files) {
      fileStore.put(f);
    }
    folderStore.clear();
    for (const fd of folders) {
      folderStore.put(fd);
    }
    metaStore.put({ key: 'deletedBuiltInIds', value: deletedBuiltInIds });
    metaStore.put({ key: 'lastSavedAt', value: now });
    if (prefs?.theme) metaStore.put({ key: 'theme', value: prefs.theme });
    if (typeof prefs?.autoBackupEnabled === 'boolean') {
      metaStore.put({ key: 'autoBackupEnabled', value: prefs.autoBackupEnabled });
    }
    if (prefs?.lastBackupAt !== undefined) {
      metaStore.put({ key: 'lastBackupAt', value: prefs.lastBackupAt });
    }

    await txPromise(tx);
    db.close();
  } catch (err) {
    console.error('Failed to persist to IndexedDB:', err);
  }

  // Mirror asynchronously to Origin Private File System for extra shutdown durability
  const opfsPayload = JSON.stringify({
    savedAt: now,
    files: files.filter((f) => !f.isReadOnly),
    folders,
    deletedBuiltInIds,
  });
  void writeOPFSMirror(opfsPayload);

  // Also clear stale emergency WAL once durable save completes
  clearEmergencyWAL();

  return now;
}

export async function createBackupSnapshot(
  files: WorkspaceFile[],
  folders: FolderRecord[],
  deletedBuiltInIds: number[],
  reason: BackupSnapshot['reason'] = 'auto'
): Promise<BackupSnapshot> {
  const createdAt = new Date().toISOString();
  // Store editable/user files in snapshot (built-in locked PDFs are always restored from app bundle)
  const snapshotFiles = files.filter((f) => !f.isReadOnly);
  const serialized = JSON.stringify({ files: snapshotFiles, folders, deletedBuiltInIds });
  const snapshot: BackupSnapshot = {
    id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt,
    reason,
    fileCount: files.length,
    folderCount: folders.length,
    sizeBytes: byteSize(serialized),
    files: snapshotFiles,
    folders,
    deletedBuiltInIds,
  };

  try {
    const db = await openDB();
    const tx = db.transaction([STORE_BACKUPS, STORE_META], 'readwrite');
    const store = tx.objectStore(STORE_BACKUPS);
    store.put(snapshot);
    tx.objectStore(STORE_META).put({ key: 'lastBackupAt', value: createdAt });

    const all = (await reqPromise(store.getAll())) as BackupSnapshot[];
    if (all.length > MAX_BACKUPS) {
      all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      for (const old of all.slice(MAX_BACKUPS)) {
        store.delete(old.id);
      }
    }
    await txPromise(tx);
    db.close();
  } catch (err) {
    console.error('Failed to write backup snapshot:', err);
  }

  return snapshot;
}

export async function listBackupSnapshots(): Promise<BackupSnapshot[]> {
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_BACKUPS], 'readonly');
    const all = (await reqPromise(tx.objectStore(STORE_BACKUPS).getAll())) as BackupSnapshot[];
    db.close();
    return all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function deleteBackupSnapshot(id: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_BACKUPS], 'readwrite');
    tx.objectStore(STORE_BACKUPS).delete(id);
    await txPromise(tx);
    db.close();
  } catch {
    // ignore
  }
}

export function buildExportBundle(
  files: WorkspaceFile[],
  folders: FolderRecord[],
  deletedBuiltInIds: number[]
): string {
  return JSON.stringify(
    {
      app: 'Folder Manager',
      version: 1,
      exportedAt: new Date().toISOString(),
      folders,
      deletedBuiltInIds,
      files: files.filter((f) => !f.isReadOnly),
    },
    null,
    2
  );
}

const ALLOWED_FILE_TYPES = new Set<WorkspaceFile['file_type']>([
  'code',
  'web',
  'pdf',
  'docx',
  'image',
  'png',
  'file',
]);

function sanitizeImportedFileName(raw: unknown): string {
  const cleaned = String(raw || 'untitled.txt')
    .replace(/[\u0000-\u001F\u007F/\\:*?"<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 180);
  return cleaned || 'untitled.txt';
}

function isSafeImportedAssetUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/assets/')) return trimmed;
  if (/^data:(image\/(png|jpeg|jpg|gif|webp)|application\/pdf);base64,/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.toString();
  } catch {
    return undefined;
  }
  return undefined;
}

export function parseImportBundle(rawJson: string): {
  files: WorkspaceFile[];
  folders: FolderRecord[];
  deletedBuiltInIds: number[];
} {
  const parsed = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.files)) {
    throw new Error('Invalid backup file format. Expected a Folder Manager JSON backup.');
  }
  const safeFolders: FolderRecord[] = (Array.isArray(parsed.folders) ? parsed.folders : [])
    .slice(0, 200)
    .filter((fd: unknown): fd is Record<string, unknown> => Boolean(fd && typeof fd === 'object'))
    .map((fd: Record<string, unknown>) => ({
      id: String(fd.id || '').slice(0, 120) || `folder_${Date.now()}`,
      name: String(fd.name || 'Folder').replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 80),
      description: typeof fd.description === 'string' ? fd.description.slice(0, 200) : undefined,
      isBuiltIn: false,
      createdAt: typeof fd.createdAt === 'string' ? fd.createdAt : new Date().toISOString(),
    }));
  const folders = ensureBuiltInFolders(safeFolders);
  const deletedBuiltInIds = Array.isArray(parsed.deletedBuiltInIds)
    ? parsed.deletedBuiltInIds
        .filter((n: unknown): n is number => typeof n === 'number' && Number.isFinite(n))
        .slice(0, 500)
    : [];
  const protectedIds = getAllProtectedIds();
  const sanitizedFiles: WorkspaceFile[] = parsed.files
    .slice(0, 1000)
    .filter((f: unknown): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .filter((f: Record<string, unknown>) => typeof f.id === 'number' && Number.isFinite(f.id) && !protectedIds.has(f.id))
    .map((f: Record<string, unknown>) => {
      const now = new Date().toISOString();
      const rawType = f.file_type as WorkspaceFile['file_type'];
      const fileType = ALLOWED_FILE_TYPES.has(rawType) ? rawType : 'file';
      const safeAssetUrl = isSafeImportedAssetUrl(f.assetUrl);
      return {
        id: Math.max(1, Math.floor(f.id as number)),
        file_name: sanitizeImportedFileName(f.file_name),
        file_type: fileType,
        language: typeof f.language === 'string' ? f.language.slice(0, 40) : 'plaintext',
        subject: typeof f.subject === 'string' ? f.subject.slice(0, 120) : 'IT111',
        file_size:
          typeof f.file_size === 'number' && Number.isFinite(f.file_size)
            ? Math.max(0, Math.min(104857600, Math.floor(f.file_size)))
            : 0,
        mime_type: typeof f.mime_type === 'string' ? f.mime_type.slice(0, 120) : undefined,
        source_device: typeof f.source_device === 'string' ? f.source_device.slice(0, 80) : 'Backup',
        content: typeof f.content === 'string' ? f.content : '',
        ...(safeAssetUrl ? { assetUrl: safeAssetUrl } : {}),
        created_at: typeof f.created_at === 'string' ? f.created_at : now,
        updated_at: typeof f.updated_at === 'string' ? f.updated_at : now,
        isBuiltIn: false,
        isReadOnly: false,
      };
    });
  const { files } = reconcileWorkspaceBuiltIns(sanitizedFiles, deletedBuiltInIds);
  return { files, folders, deletedBuiltInIds };
}

export function getAllBuiltInIds(): Set<number> {
  return getAllProtectedIds();
}
