import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { WorkspaceFile } from '../types/workspace';
import type { FolderRecord } from './db';

const MAX_CLOUD_CONTENT_BYTES = 600_000;

export interface CloudBackupMeta {
  backupId: string;
  label: string;
  fileCount: number;
  folderCount: number;
  sizeBytes: number;
  driveFileId?: string;
  createdAt: string;
}

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean.length > 0 ? clean : `id_${Date.now()}`;
}

export async function syncWorkspaceToCloud(
  userId: string,
  files: WorkspaceFile[],
  folders: FolderRecord[]
): Promise<{ syncedFiles: number; syncedFolders: number; skippedLargeFiles: number }> {
  const ownerId = sanitizeId(userId);
  const customFolders = folders.filter((f) => !f.isBuiltIn);
  const userFiles = files.filter((f) => !f.isReadOnly && !f.isBuiltIn);

  let syncedFolders = 0;
  let syncedFiles = 0;
  let skippedLargeFiles = 0;

  try {
    const batch = writeBatch(db);
    let ops = 0;

    for (const folder of customFolders.slice(0, 50)) {
      const folderId = sanitizeId(folder.id);
      const ref = doc(db, `users/${ownerId}/folders`, folderId);
      batch.set(ref, {
        ownerId,
        folderId,
        name: folder.name.slice(0, 80),
        ...(folder.description ? { description: folder.description.slice(0, 200) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
      syncedFolders++;
    }

    for (const file of userFiles.slice(0, 100)) {
      const content = file.content || '';
      if (content.length > MAX_CLOUD_CONTENT_BYTES) {
        skippedLargeFiles++;
        continue;
      }
      const fileId = sanitizeId(`f_${file.id}`);
      const ref = doc(db, `users/${ownerId}/files`, fileId);
      batch.set(ref, {
        ownerId,
        fileId,
        numericId: Math.max(1, Math.floor(file.id)),
        file_name: (file.file_name || 'untitled.txt').slice(0, 180),
        file_type: file.file_type,
        language: (file.language || 'plaintext').slice(0, 40),
        subject: (file.subject || 'IT111').slice(0, 120),
        file_size: Math.max(0, Math.min(104857600, Math.floor(file.file_size || content.length))),
        ...(file.mime_type ? { mime_type: file.mime_type.slice(0, 120) } : {}),
        ...(file.source_device ? { source_device: file.source_device.slice(0, 80) } : {}),
        content,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
      syncedFiles++;
    }

    if (ops > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${ownerId}/files`);
  }

  return { syncedFiles, syncedFolders, skippedLargeFiles };
}

export async function pullWorkspaceFromCloud(userId: string): Promise<{
  files: WorkspaceFile[];
  folders: FolderRecord[];
}> {
  const ownerId = sanitizeId(userId);
  const filesPath = `users/${ownerId}/files`;
  const foldersPath = `users/${ownerId}/folders`;

  try {
    const [filesSnap, foldersSnap] = await Promise.all([
      getDocs(query(collection(db, filesPath), where('ownerId', '==', ownerId), limit(150))),
      getDocs(query(collection(db, foldersPath), where('ownerId', '==', ownerId), limit(100))),
    ]);

    const allowedFileTypes = new Set<WorkspaceFile['file_type']>([
      'code',
      'web',
      'pdf',
      'docx',
      'image',
      'png',
      'file',
    ]);
    const files: WorkspaceFile[] = filesSnap.docs.map((d) => {
      const data = d.data();
      const ts = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : new Date().toISOString();
      const rawName = String(data.file_name || 'untitled.txt').replace(/[\u0000-\u001F\u007F/\\:*?"<>|]/g, '_');
      const safeType = allowedFileTypes.has(data.file_type) ? data.file_type : 'code';
      return {
        id: Number(data.numericId) || Date.now(),
        file_name: rawName.slice(0, 180) || 'untitled.txt',
        file_type: safeType,
        language: String(data.language || 'plaintext').slice(0, 40),
        subject: String(data.subject || 'IT111').slice(0, 120),
        file_size: Math.max(0, Number(data.file_size) || 0),
        mime_type: data.mime_type ? String(data.mime_type).slice(0, 120) : undefined,
        source_device: String(data.source_device || 'Cloud Database').slice(0, 80),
        content: String(data.content || ''),
        created_at: ts,
        updated_at: ts,
      };
    });

    const folders: FolderRecord[] = foldersSnap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      return {
        id: String(data.folderId || d.id),
        name: String(data.name || 'Folder'),
        description: data.description ? String(data.description) : undefined,
        createdAt: ts,
      };
    });

    return { files, folders };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, filesPath);
  }
}

export async function recordCloudBackup(
  userId: string,
  meta: Omit<CloudBackupMeta, 'backupId' | 'createdAt'>
): Promise<void> {
  const ownerId = sanitizeId(userId);
  const backupId = sanitizeId(`bk_${Date.now()}`);
  const path = `users/${ownerId}/backups/${backupId}`;
  try {
    await setDoc(doc(db, path), {
      ownerId,
      backupId,
      label: meta.label.slice(0, 120),
      fileCount: Math.max(0, Math.floor(meta.fileCount)),
      folderCount: Math.max(0, Math.floor(meta.folderCount)),
      sizeBytes: Math.max(0, Math.floor(meta.sizeBytes)),
      ...(meta.driveFileId ? { driveFileId: meta.driveFileId.slice(0, 160) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listCloudBackups(userId: string): Promise<CloudBackupMeta[]> {
  const ownerId = sanitizeId(userId);
  const path = `users/${ownerId}/backups`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', ownerId), limit(25))
    );
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          backupId: String(data.backupId || d.id),
          label: String(data.label || 'Cloud Snapshot'),
          fileCount: Number(data.fileCount) || 0,
          folderCount: Number(data.folderCount) || 0,
          sizeBytes: Number(data.sizeBytes) || 0,
          driveFileId: data.driveFileId ? String(data.driveFileId) : undefined,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteCloudFile(userId: string, numericId: number): Promise<void> {
  const ownerId = sanitizeId(userId);
  const fileId = sanitizeId(`f_${numericId}`);
  const path = `users/${ownerId}/files/${fileId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
