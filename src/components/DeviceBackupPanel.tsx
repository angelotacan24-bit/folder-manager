import React, { useRef, useState } from 'react';
import {
  Download,
  FolderOpen,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Laptop,
  Tablet,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BackupSnapshot } from '../utils/db';
import {
  formatBytes,
  formatRelativeTime,
  type DeviceProfile,
  type StorageEstimateInfo,
} from '../utils/deviceInfo';
import { ConfirmModal } from './ConfirmModal';

interface DeviceBackupPanelProps {
  device: DeviceProfile;
  storage: StorageEstimateInfo;
  isOnline: boolean;
  connectedDirName: string | null;
  connectedDirFiles: string[];
  autoBackupEnabled: boolean;
  lastSavedAt: string;
  lastBackupAt: string | null;
  backups: BackupSnapshot[];
  onToggleAutoBackup: () => void;
  onRequestPersistentStorage: () => Promise<void>;
  onConnectDeviceFolder: () => Promise<void>;
  onImportFromConnectedFolder: (fileName: string) => Promise<void>;
  onUploadDeviceFiles: (fileList: FileList) => void;
  onCreateSnapshotNow: () => Promise<void>;
  onDownloadBackupJson: () => void;
  onRestoreBackupFile: (file: File) => void;
  onRestoreSnapshot: (snapshot: BackupSnapshot) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
}

export const DeviceBackupPanel: React.FC<DeviceBackupPanelProps> = ({
  device,
  storage,
  isOnline,
  connectedDirName,
  connectedDirFiles,
  autoBackupEnabled,
  lastSavedAt,
  lastBackupAt,
  backups,
  onToggleAutoBackup,
  onRequestPersistentStorage,
  onConnectDeviceFolder,
  onImportFromConnectedFolder,
  onUploadDeviceFiles,
  onCreateSnapshotNow,
  onDownloadBackupJson,
  onRestoreBackupFile,
  onRestoreSnapshot,
  onDeleteSnapshot,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [confirmRestoreSnap, setConfirmRestoreSnap] = useState<BackupSnapshot | null>(null);
  const [confirmDeleteSnap, setConfirmDeleteSnap] = useState<BackupSnapshot | null>(null);

  const DeviceIcon =
    device.formFactor === 'Phone'
      ? Smartphone
      : device.formFactor === 'Tablet'
      ? Tablet
      : Laptop;

  const reasonLabel: Record<BackupSnapshot['reason'], string> = {
    auto: 'Automatic snapshot',
    manual: 'Manual snapshot',
    'shutdown-recovery': 'Recovered after shutdown',
    'pre-restore': 'Safety copy before restore',
    'drive-import': 'Before Drive import',
  };

  return (
    <div className="space-y-6">
      {/* Device & Local Storage Recognition */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] p-5">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#ECE9F4] dark:bg-[#232030] flex items-center justify-center shrink-0">
              <DeviceIcon className="w-5 h-5 text-[#6B5B95] dark:text-[#B3A4D6]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#24292F] dark:text-neutral-100">
                Recognized Device
              </h2>
              <p className="mt-0.5 text-sm text-[#24292F] dark:text-neutral-300">
                {device.deviceBrand} · {device.osName}
                {device.osVersion ? ` ${device.osVersion}` : ''}
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                {device.browser} · {device.formFactor} · {isOnline ? 'Online' : 'Offline mode'}
                {device.isStandalonePWA ? ' · Installed app' : ''}
              </p>
              <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                Storage location: {device.storageHint}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#4A8B8C]/12 dark:bg-[#4A8B8C]/20 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5 text-[#4A8B8C] dark:text-[#7BBABA]" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#24292F] dark:text-neutral-100">
                  Local Database Storage
                </h2>
                <p className="mt-0.5 text-sm text-[#24292F] dark:text-neutral-300 tabular-nums">
                  {storage.supported
                    ? `${formatBytes(storage.usageBytes)} used of ${formatBytes(storage.quotaBytes)}`
                    : 'IndexedDB active'}
                </p>
                <p className="mt-1 text-xs text-[#57606A] dark:text-neutral-400">
                  {storage.persisted
                    ? 'Protected persistent storage enabled'
                    : 'Request persistent storage to prevent automatic cleanup'}
                </p>
              </div>
            </div>
            {!storage.persisted && device.supportsPersistentStorage && (
              <button
                type="button"
                onClick={() => void onRequestPersistentStorage()}
                className="h-8 px-3 rounded-lg bg-[#ECE9F4] dark:bg-[#232030] border border-[#E1E4E8] dark:border-[#2A2E39] text-xs font-medium text-[#6B5B95] dark:text-[#C5B9E3] hover:opacity-90 shrink-0 cursor-pointer"
              >
                Protect
              </button>
            )}
          </div>
          {storage.supported && storage.quotaBytes > 0 && (
            <div className="mt-4 h-1.5 rounded-full bg-[#E1E4E8] dark:bg-[#2A2E39] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#4A8B8C] transition-all"
                style={{ width: `${Math.max(storage.percentUsed, 1.5)}%` }}
              />
            </div>
          )}
        </div>
      </section>

      {/* Device File System Bridge */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141820] p-5">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Connect Device Files
        </h3>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Import files directly from your phone or computer storage. Folder Manager saves copies into the offline database automatically.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {device.supportsDirectoryPicker && (
            <button
              type="button"
              onClick={() => void onConnectDeviceFolder()}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#6B5B95] text-white text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span>{connectedDirName ? `Switch folder (${connectedDirName})` : 'Open system folder'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#191E28] text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import files from device</span>
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#191E28] text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Import folder</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) onUploadDeviceFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) onUploadDeviceFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {connectedDirName && (
          <div className="mt-4 pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <div className="text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2">
              Connected folder: {connectedDirName} · {connectedDirFiles.length} file(s)
            </div>
            {connectedDirFiles.length === 0 ? (
              <p className="text-xs text-neutral-500">No files found in the selected folder root.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto">
                {connectedDirFiles.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => void onImportFromConnectedFolder(name)}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8F9FB] dark:bg-[#1A1822] hover:bg-[#ECE9F4] dark:hover:bg-[#2A2438] text-xs text-[#24292F] dark:text-[#F0EEF5] border border-[#E1E4E8] dark:border-[#2C2836] transition-colors cursor-pointer"
                  >
                    <span className="truncate">{name}</span>
                    <span className="text-[#6B5B95] dark:text-[#C5B9E3] font-medium shrink-0">Import</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Automatic Shutdown-Safe Backup System */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141820] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Automatic Shutdown-Safe Backups
              </h3>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                Last saved {formatRelativeTime(lastSavedAt)}
                {lastBackupAt ? ` · Last snapshot ${formatRelativeTime(lastBackupAt)}` : ''}
                {device.supportsOPFS ? ' · Mirror storage active' : ''}
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer shrink-0">
              <input
              type="checkbox"
              checked={autoBackupEnabled}
              onChange={onToggleAutoBackup}
              className="w-4 h-4 accent-[#6B5B95] rounded cursor-pointer"
            />
            <span>Auto-backup</span>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onCreateSnapshotNow()}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-[#6B5B95] text-white text-xs font-medium hover:opacity-90 cursor-pointer"
          >
            <span>Create snapshot now</span>
          </button>
          <button
            type="button"
            onClick={onDownloadBackupJson}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export backup (.json)</span>
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore from file</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onRestoreBackupFile(f);
              e.target.value = '';
            }}
          />
        </div>

        <div className="mt-5">
          <h4 className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2">
            Saved snapshots ({backups.length}/15)
          </h4>
          {backups.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4">
              No snapshots yet. Snapshots are created automatically on edits and before shutdown.
            </p>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              {backups.map((snap) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white dark:bg-[#141820]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-neutral-800 dark:text-neutral-200 truncate">
                      {reasonLabel[snap.reason]}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                      {new Date(snap.createdAt).toLocaleString()} · {snap.fileCount} files · {formatBytes(snap.sizeBytes)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreSnap(snap)}
                      className="h-8 px-2.5 rounded-lg text-xs font-medium text-[#6B5B95] dark:text-[#C5B9E3] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] cursor-pointer"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSnap(snap)}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      aria-label="Delete snapshot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <ConfirmModal
        open={Boolean(confirmRestoreSnap)}
        title="Restore this snapshot?"
        description="Your current files will be saved in a safety snapshot before restoring this earlier version."
        confirmLabel="Restore"
        onCancel={() => setConfirmRestoreSnap(null)}
        onConfirm={() => {
          if (confirmRestoreSnap) void onRestoreSnapshot(confirmRestoreSnap);
          setConfirmRestoreSnap(null);
        }}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteSnap)}
        title="Delete snapshot?"
        description="This removes only the selected backup snapshot from local storage."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDeleteSnap(null)}
        onConfirm={() => {
          if (confirmDeleteSnap) void onDeleteSnapshot(confirmDeleteSnap.id);
          setConfirmDeleteSnap(null);
        }}
      />
    </div>
  );
};
