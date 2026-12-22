import type { WorkspaceFile } from '../types/workspace';
import { inferFileMeta } from './deviceInfo';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
  webViewLink?: string;
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const APP_DRIVE_FOLDER_NAME = 'Folder Manager';

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please reconnect.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    let message = `Google Drive request failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error?.message) message = json.error.message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res;
}

export async function listDriveFiles(
  token: string,
  searchQuery = '',
  onlyBackups = false
): Promise<DriveFileItem[]> {
  const clauses = ['trashed = false', `mimeType != '${FOLDER_MIME}'`];
  if (onlyBackups) {
    clauses.push("name contains 'folder-manager-backup'");
  }
  if (searchQuery.trim()) {
    const cleaned = searchQuery.trim().replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 120);
    const escaped = cleaned.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    clauses.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '40',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink)',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token);
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function ensureAppDriveFolder(token: string): Promise<string> {
  const params = new URLSearchParams({
    q: `name = '${APP_DRIVE_FOLDER_NAME}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
    pageSize: '1',
    fields: 'files(id,name)',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token);
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  if (data.files && data.files[0]?.id) {
    return data.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: APP_DRIVE_FOLDER_NAME,
      mimeType: FOLDER_MIME,
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadFileToDrive(
  token: string,
  fileName: string,
  content: string | Blob,
  mimeType: string,
  existingDriveFileId?: string
): Promise<DriveFileItem> {
  const folderId = existingDriveFileId ? undefined : await ensureAppDriveFolder(token);
  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const boundary = `fm_boundary_${Date.now()}`;
  const blobPart = content instanceof Blob ? content : new Blob([content], { type: mimeType });

  const bodyBlob = new Blob([
    `--${boundary}\r\n`,
    'Content-Type: application/json; charset=UTF-8\r\n\r\n',
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\n`,
    `Content-Type: ${mimeType}\r\n\r\n`,
    blobPart,
    `\r\n--${boundary}--`,
  ]);

  const url = existingDriveFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingDriveFileId)}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`;

  const res = await driveFetch(url, token, {
    method: existingDriveFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: bodyBlob,
  });
  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveFile(
  token: string,
  item: DriveFileItem,
  targetFolder: string,
  nextId: number
): Promise<WorkspaceFile> {
  let finalName = item.name;
  let mimeType = item.mimeType || 'text/plain';
  let url = `${DRIVE_API}/files/${encodeURIComponent(item.id)}?alt=media`;

  // Convert Google Workspace native docs to portable formats
  if (mimeType === 'application/vnd.google-apps.document') {
    url = `${DRIVE_API}/files/${encodeURIComponent(item.id)}/export?mimeType=text/plain`;
    mimeType = 'text/plain';
    if (!finalName.endsWith('.txt')) finalName += '.txt';
  } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `${DRIVE_API}/files/${encodeURIComponent(item.id)}/export?mimeType=text/csv`;
    mimeType = 'text/csv';
    if (!finalName.endsWith('.csv')) finalName += '.csv';
  } else if (mimeType === 'application/vnd.google-apps.presentation') {
    url = `${DRIVE_API}/files/${encodeURIComponent(item.id)}/export?mimeType=application/pdf`;
    mimeType = 'application/pdf';
    if (!finalName.endsWith('.pdf')) finalName += '.pdf';
  }

  const res = await driveFetch(url, token);
  const meta = inferFileMeta(finalName, mimeType);
  const isBinary = meta.file_type === 'pdf' || meta.file_type === 'image' || meta.file_type === 'png' || meta.file_type === 'docx' || meta.file_type === 'file';

  let content = '';
  let fileSize = 0;

  if (isBinary) {
    const blob = await res.blob();
    fileSize = blob.size;
    content = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } else {
    content = await res.text();
    fileSize = new TextEncoder().encode(content).length;
  }

  const now = new Date().toISOString();
  return {
    id: nextId,
    file_name: finalName,
    file_type: meta.file_type,
    language: meta.language,
    subject: targetFolder,
    file_size: fileSize,
    mime_type: mimeType,
    source_device: 'Google Drive',
    content,
    created_at: now,
    updated_at: now,
  };
}

export async function downloadDriveText(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, token);
  return res.text();
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, token, {
    method: 'DELETE',
  });
}

export function workspaceFileToUploadBlob(file: WorkspaceFile): {
  blob: Blob;
  mimeType: string;
} {
  const mime =
    file.mime_type ||
    (file.file_type === 'pdf'
      ? 'application/pdf'
      : file.language === 'html'
      ? 'text/html'
      : file.language === 'json'
      ? 'application/json'
      : 'text/plain');

  if (file.content && file.content.startsWith('data:')) {
    const [header, b64] = file.content.split(',');
    const detectedMime = header.match(/data:([^;]+);/)?.[1] || mime;
    const bin = atob(b64 || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { blob: new Blob([bytes], { type: detectedMime }), mimeType: detectedMime };
  }

  return { blob: new Blob([file.content || ''], { type: mime }), mimeType: mime };
}
