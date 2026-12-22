import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  FolderSync,
  AlertCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { WorkspaceFile } from '../types/workspace';
import { buildExportBundle, type FolderRecord } from '../utils/db';
import {
  DriveAuthError,
  deleteDriveFile,
  downloadDriveFile,
  downloadDriveText,
  listDriveFiles,
  uploadFileToDrive,
  type DriveFileItem,
} from '../utils/googleDrive';
import {
  listCloudBackups,
  pullWorkspaceFromCloud,
  recordCloudBackup,
  syncWorkspaceToCloud,
  type CloudBackupMeta,
} from '../utils/cloudSync';
import { formatBytes, formatRelativeTime } from '../utils/deviceInfo';
import { ConfirmModal } from './ConfirmModal';

interface DriveSyncPanelProps {
  user: User | null;
  accessToken: string | null;
  isOnline: boolean;
  files: WorkspaceFile[];
  folders: FolderRecord[];
  deletedBuiltInIds: number[];
  nextFileId: () => number;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onTokenExpired: () => void;
  onImportFile: (file: WorkspaceFile) => void;
  onRestoreBundleJson: (rawJson: string) => void;
  onMergeCloudData: (cloudFiles: WorkspaceFile[], cloudFolders: FolderRecord[]) => void;
  onNotify: (msg: string) => void;
}

const GoogleGlyph = () => (
  <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export const DriveSyncPanel: React.FC<DriveSyncPanelProps> = ({
  user,
  accessToken,
  isOnline,
  files,
  folders,
  deletedBuiltInIds,
  nextFileId,
  onConnectGoogle,
  onDisconnectGoogle,
  onTokenExpired,
  onImportFile,
  onRestoreBundleJson,
  onMergeCloudData,
  onNotify,
}) => {
  const [driveItems, setDriveItems] = useState<DriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'backups'>('all');
  const [targetFolder, setTargetFolder] = useState(folders[0]?.name || 'IT111');
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupMeta[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<DriveFileItem | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<DriveFileItem | null>(null);

  useEffect(() => {
    if (folders.length > 0 && !folders.some((f) => f.name === targetFolder)) {
      setTargetFolder(folders[0].name);
    }
  }, [folders, targetFolder]);

  const loadDrive = useCallback(async () => {
    if (!accessToken || !isOnline) return;
    setLoadingDrive(true);
    setDriveError(null);
    try {
      const items = await listDriveFiles(accessToken, submittedQuery, filterMode === 'backups');
      setDriveItems(items);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
        setDriveError(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : 'Unable to load Google Drive files.');
      }
    } finally {
      setLoadingDrive(false);
    }
  }, [accessToken, isOnline, submittedQuery, filterMode, onTokenExpired]);

  const loadBackupsMeta = useCallback(async () => {
    if (!user || !isOnline) return;
    try {
      const list = await listCloudBackups(user.uid);
      setCloudBackups(list);
    } catch {
      // ignore non-fatal metadata read error
    }
  }, [user, isOnline]);

  useEffect(() => {
    if (accessToken && isOnline) {
      void loadDrive();
    }
  }, [accessToken, isOnline, filterMode, loadDrive]);

  useEffect(() => {
    if (user && isOnline) {
      void loadBackupsMeta();
    }
  }, [user, isOnline, loadBackupsMeta]);

  const handleExportBackupToDrive = async () => {
    if (!accessToken || !user) return;
    setBusyAction('backup');
    try {
      const bundle = buildExportBundle(files, folders, deletedBuiltInIds);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const name = `folder-manager-backup-${stamp}.json`;
      const uploaded = await uploadFileToDrive(accessToken, name, bundle, 'application/json');
      await recordCloudBackup(user.uid, {
        label: `Drive Backup · ${new Date().toLocaleDateString()}`,
        fileCount: files.length,
        folderCount: folders.length,
        sizeBytes: new Blob([bundle]).size,
        driveFileId: uploaded.id,
      });
      onNotify(`Saved backup "${name}" to Google Drive.`);
      await Promise.all([loadDrive(), loadBackupsMeta()]);
    } catch (err) {
      if (err instanceof DriveAuthError) onTokenExpired();
      setDriveError(err instanceof Error ? err.message : 'Failed to export backup.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportDriveItem = async (item: DriveFileItem) => {
    if (!accessToken) return;
    setBusyAction(`import_${item.id}`);
    try {
      const imported = await downloadDriveFile(accessToken, item, targetFolder, nextFileId());
      onImportFile(imported);
      onNotify(`Imported "${imported.file_name}" into ${targetFolder}.`);
    } catch (err) {
      if (err instanceof DriveAuthError) onTokenExpired();
      setDriveError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!confirmRestore || !accessToken) return;
    const item = confirmRestore;
    setConfirmRestore(null);
    setBusyAction(`restore_${item.id}`);
    try {
      const text = await downloadDriveText(accessToken, item.id);
      onRestoreBundleJson(text);
      onNotify(`Restored backup "${item.name}".`);
    } catch (err) {
      if (err instanceof DriveAuthError) onTokenExpired();
      setDriveError(err instanceof Error ? err.message : 'Could not restore backup.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDeleteDrive = async () => {
    if (!confirmDelete || !accessToken) return;
    const item = confirmDelete;
    setConfirmDelete(null);
    setBusyAction(`del_${item.id}`);
    try {
      await deleteDriveFile(accessToken, item.id);
      setDriveItems((prev) => prev.filter((x) => x.id !== item.id));
      onNotify(`Deleted "${item.name}" from Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthError) onTokenExpired();
      setDriveError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePushCloud = async () => {
    if (!user) return;
    setBusyAction('push-cloud');
    try {
      const res = await syncWorkspaceToCloud(user.uid, files, folders);
      onNotify(
        `Synced ${res.syncedFiles} file(s) and ${res.syncedFolders} folder(s) to cloud database.` +
          (res.skippedLargeFiles > 0 ? ` (${res.skippedLargeFiles} large file(s) kept locally)` : '')
      );
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePullCloud = async () => {
    if (!user) return;
    setBusyAction('pull-cloud');
    try {
      const res = await pullWorkspaceFromCloud(user.uid);
      onMergeCloudData(res.files, res.folders);
      onNotify(`Loaded ${res.files.length} file(s) and ${res.folders.length} folder(s) from cloud database.`);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Cloud load failed.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header / Connection Card */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[#24292F] dark:text-neutral-100">
            Google Drive & Cloud Database
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {user && accessToken
              ? `Connected as ${user.email || user.displayName || 'Google user'}. Export backups, import Drive files, or sync across devices.`
              : 'Optional connection. Your files already save automatically on this device without signing in.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {user && accessToken ? (
            <button
              type="button"
              onClick={() => void onDisconnectGoogle()}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141820] text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Disconnect</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onConnectGoogle()}
              disabled={!isOnline}
              className="gsi-material-button"
            >
              <span className="gsi-material-button-content-wrapper">
                <span className="gsi-material-button-icon">
                  <GoogleGlyph />
                </span>
                <span>Sign in with Google</span>
              </span>
            </button>
          )}
        </div>
      </section>

      {!isOnline && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>You are offline. Google Drive and cloud sync resume automatically when you reconnect.</span>
        </div>
      )}

      {driveError && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/60 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          <span>{driveError}</span>
          <button
            type="button"
            onClick={() => setDriveError(null)}
            className="text-xs font-medium underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Connected actions */}
      {user && accessToken && (
        <>
          {/* Quick Sync Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => void handleExportBackupToDrive()}
              disabled={!isOnline || busyAction !== null}
              className="flex items-center gap-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141820] p-4 text-left hover:bg-neutral-50 dark:hover:bg-[#1A1F28] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-[#ECE9F4] dark:bg-[#232030] text-[#6B5B95] dark:text-[#B3A4D6] flex items-center justify-center shrink-0">
                <CloudUpload className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#24292F] dark:text-neutral-100">
                  {busyAction === 'backup' ? 'Uploading backup…' : 'Backup to Drive'}
                </div>
                <div className="text-xs text-[#57606A] dark:text-neutral-400 truncate">
                  Save full JSON snapshot
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handlePushCloud()}
              disabled={!isOnline || busyAction !== null}
              className="flex items-center gap-3 rounded-2xl border border-[#E1E4E8] dark:border-[#2A2E39] bg-[#FFFFFF] dark:bg-[#171A21] p-4 text-left hover:bg-[#ECE9F4]/60 dark:hover:bg-[#232030] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-[#4A8B8C]/12 dark:bg-[#4A8B8C]/20 text-[#4A8B8C] dark:text-[#7BBABA] flex items-center justify-center shrink-0">
                <FolderSync className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#24292F] dark:text-neutral-100">
                  {busyAction === 'push-cloud' ? 'Saving to cloud…' : 'Save to Cloud DB'}
                </div>
                <div className="text-xs text-[#57606A] dark:text-neutral-400 truncate">
                  Push editable files & folders
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handlePullCloud()}
              disabled={!isOnline || busyAction !== null}
              className="flex items-center gap-3 rounded-2xl border border-[#E1E4E8] dark:border-[#2A2E39] bg-[#FFFFFF] dark:bg-[#171A21] p-4 text-left hover:bg-[#ECE9F4]/60 dark:hover:bg-[#232030] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-[#ECE9F4] dark:bg-[#232030] text-[#6B5B95] dark:text-[#B3A4D6] flex items-center justify-center shrink-0">
                <CloudDownload className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {busyAction === 'pull-cloud' ? 'Loading from cloud…' : 'Pull from Cloud DB'}
                </div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                  Merge saved cloud files
                </div>
              </div>
            </button>
          </div>

          {/* Drive File Browser */}
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#ECE9F4] dark:bg-[#231F2E]">
                  <button
                    type="button"
                    onClick={() => setFilterMode('all')}
                    className={`h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      filterMode === 'all'
                        ? 'bg-white dark:bg-[#242B38] text-neutral-900 dark:text-neutral-100'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    All Drive files
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('backups')}
                    className={`h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      filterMode === 'backups'
                        ? 'bg-white dark:bg-[#242B38] text-neutral-900 dark:text-neutral-100'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    Backups
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void loadDrive()}
                  disabled={loadingDrive || !isOnline}
                  className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
                  aria-label="Refresh Drive files"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingDrive ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={driveQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDriveQuery(val);
                      if (!val.trim() && submittedQuery) setSubmittedQuery('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (driveQuery === submittedQuery) {
                          void loadDrive();
                        } else {
                          setSubmittedQuery(driveQuery);
                        }
                      }
                    }}
                    placeholder="Search Drive (press Enter)…"
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#FFFFFF] dark:bg-[#1A1822] border border-[#E1E4E8] dark:border-[#2C2836] text-xs text-[#24292F] dark:text-[#F0EEF5] placeholder:text-[#6E7781] focus:outline-none focus:ring-2 focus:ring-[#6B5B95]"
                  />
                </div>
                <select
                  value={targetFolder}
                  onChange={(e) => setTargetFolder(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-[#E1E4E8] dark:border-[#2C2836] bg-[#FFFFFF] dark:bg-[#1A1822] text-xs text-[#24292F] dark:text-[#F0EEF5] focus:outline-none focus:ring-2 focus:ring-[#6B5B95]"
                  aria-label="Import target folder"
                >
                  {folders.map((fd) => (
                    <option key={fd.id} value={fd.name}>
                      Into: {fd.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loadingDrive ? (
              <div className="space-y-2">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-14 rounded-xl bg-[#ECE9F4] dark:bg-[#231F2E] animate-pulse"
                  />
                ))}
              </div>
            ) : driveItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-800 py-12 px-6 text-center">
                <Cloud className="w-7 h-7 mx-auto text-neutral-300 dark:text-neutral-600" />
                <p className="mt-3 text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  No matching files in Google Drive
                </p>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  Upload a backup from Folder Manager or try a different search term.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
                {driveItems.map((item) => {
                  const isBackup = item.name.toLowerCase().includes('folder-manager-backup') && item.name.endsWith('.json');
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-[#141820] hover:bg-[#F7F9FC] dark:hover:bg-[#191E28] transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                          <span>{item.size ? formatBytes(Number(item.size)) : 'Google Doc'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(item.modifiedTime)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isBackup && (
                          <button
                            type="button"
                            onClick={() => setConfirmRestore(item)}
                            disabled={busyAction !== null}
                            className="h-8 px-3 rounded-lg text-xs font-medium text-[#6B5B95] dark:text-[#C5B9E3] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] cursor-pointer"
                          >
                            Restore
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleImportDriveItem(item)}
                          disabled={busyAction !== null}
                          className="h-8 px-3 rounded-lg bg-[#ECE9F4] dark:bg-[#232030] text-xs font-medium text-[#24292F] dark:text-neutral-100 hover:bg-[#E1DCEB] dark:hover:bg-[#2E2A40] cursor-pointer"
                        >
                          {busyAction === `import_${item.id}` ? 'Importing…' : 'Import'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(item)}
                          disabled={busyAction !== null}
                          className="h-8 w-8 flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          aria-label={`Delete ${item.name} from Google Drive`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {cloudBackups.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-3">
                Recent Cloud Backup Log
              </h3>
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
                {cloudBackups.slice(0, 6).map((b) => (
                  <div
                    key={b.backupId}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs bg-white dark:bg-[#141820]"
                  >
                    <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
                      {b.label}
                    </span>
                    <span className="text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                      {b.fileCount} files · {formatBytes(b.sizeBytes)} · {formatRelativeTime(b.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete from Google Drive?"
        description={`This permanently deletes "${confirmDelete?.name}" from your Google Drive. This action cannot be undone.`}
        confirmLabel="Delete from Drive"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void handleConfirmDeleteDrive()}
      />

      <ConfirmModal
        open={Boolean(confirmRestore)}
        title="Restore Drive backup?"
        description={`Restore files and folders from "${confirmRestore?.name}"? A safety snapshot of your current workspace will be saved first.`}
        confirmLabel="Restore backup"
        onCancel={() => setConfirmRestore(null)}
        onConfirm={() => void handleConfirmRestoreBackup()}
      />
    </div>
  );
};
