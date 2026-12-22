import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  CloudUpload,
  Copy,
  Download,
  Eye,
  FolderInput,
  Lock,
  Pencil,
  Share2,
  SquarePen,
  Trash2,
} from 'lucide-react';
import type { WorkspaceFile } from '../types/workspace';
import type { FolderRecord } from '../utils/db';
import { formatBytes } from '../utils/deviceInfo';
import { getFileGlyphStyle } from './FileCard';

interface FileActionSheetProps {
  file: WorkspaceFile | null;
  x: number;
  y: number;
  folders: FolderRecord[];
  onClose: () => void;
  onOpen: (file: WorkspaceFile) => void;
  onEdit: (file: WorkspaceFile) => void;
  onSave: (file: WorkspaceFile) => void;
  onShare: (file: WorkspaceFile) => void;
  onExportDrive: (file: WorkspaceFile) => void;
  onDuplicate: (file: WorkspaceFile) => void;
  onRename: (file: WorkspaceFile) => void;
  onMove: (file: WorkspaceFile, targetFolder: string) => void;
  onDelete: (file: WorkspaceFile) => void;
}

export const FileActionSheet: React.FC<FileActionSheetProps> = ({
  file,
  x,
  y,
  folders,
  onClose,
  onOpen,
  onEdit,
  onSave,
  onShare,
  onExportDrive,
  onDuplicate,
  onRename,
  onMove,
  onDelete,
}) => {
  const [showMoveList, setShowMoveList] = useState(false);

  useEffect(() => {
    setShowMoveList(false);
  }, [file?.id]);

  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, onClose]);

  if (!file) return null;

  const glyph = getFileGlyphStyle(file);
  const GlyphIcon = glyph.icon;
  const isPdf = file.file_type === 'pdf' || /\.pdf$/i.test(file.file_name);
  const isImage = file.file_type === 'image' || file.file_type === 'png';
  const isTextEditable =
    !isPdf && !isImage && file.file_type !== 'docx' && !file.content?.startsWith('data:');

  const menuWidth = 228;
  const estimatedHeight = file.isBuiltIn ? 310 : 410;
  const clampedX =
    typeof window !== 'undefined'
      ? Math.max(12, Math.min(x, window.innerWidth - menuWidth - 12))
      : x;
  const clampedY =
    typeof window !== 'undefined'
      ? Math.max(12, Math.min(y, window.innerHeight - estimatedHeight - 12))
      : y;

  const menuBody = (
    <>
      {/* File header */}
      <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[#E1E4E8] dark:border-[#2C2836]">
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${glyph.tintBg}`}>
          <GlyphIcon className={`w-4 h-4 ${glyph.tintText}`} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-[#24292F] dark:text-[#F0EEF5] truncate">
              {file.file_name}
            </span>
            {file.isReadOnly && (
              <Lock className="w-3 h-3 text-[#6B5B95] dark:text-[#C5B9E3] shrink-0" />
            )}
          </div>
          <div className="text-[11px] text-[#57606A] dark:text-[#A39CB3] tabular-nums truncate">
            {file.subject} · {formatBytes(file.file_size)}
          </div>
        </div>
      </div>

      {/* Primary actions */}
      <div className="py-1.5">
        <button
          type="button"
          onClick={() => {
            onOpen(file);
            onClose();
          }}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
        >
          <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#6B5B95] dark:text-[#C5B9E3]" />
          <span>{file.isPortal ? 'Open Portal' : isPdf ? 'Review PDF' : 'Open / Review'}</span>
        </button>

        {isTextEditable && (
          <button
            type="button"
            onClick={() => {
              onEdit(file);
              onClose();
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
          >
            <SquarePen className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#6B5B95] dark:text-[#C5B9E3]" />
            <span>{file.isReadOnly ? 'Edit a copy' : 'Edit'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onSave(file);
            onClose();
          }}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#4A8B8C] dark:text-[#7BBABA]" />
          <span>Save to device</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onShare(file);
            onClose();
          }}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
        >
          <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#4A8B8C] dark:text-[#7BBABA]" />
          <span>Share</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onExportDrive(file);
            onClose();
          }}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
        >
          <CloudUpload className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
          <span>Export to Drive</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onDuplicate(file);
            onClose();
          }}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
        >
          <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
          <span>Duplicate</span>
        </button>

        {!file.isBuiltIn && (
          <>
            <div className="my-1 border-t border-[#E1E4E8] dark:border-[#2C2836]" />
            <button
              type="button"
              onClick={() => {
                onRename(file);
                onClose();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
              <span>Rename</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMoveList((v) => !v)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <FolderInput className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
                <span>Move to folder</span>
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-[#57606A] transition-transform ${
                  showMoveList ? 'rotate-90' : ''
                }`}
              />
            </button>

            {showMoveList && (
              <div className="mx-2 mb-1 rounded-lg bg-[#F8F9FB] dark:bg-[#0F0E13] border border-[#E1E4E8] dark:border-[#2C2836] py-1">
                {folders.map((fd) => (
                  <button
                    key={fd.id}
                    type="button"
                    onClick={() => {
                      onMove(file, fd.name);
                      onClose();
                    }}
                    className={`w-full text-left px-3 py-2 sm:py-1.5 text-xs hover:bg-[#ECE9F4] dark:hover:bg-[#232030] cursor-pointer ${
                      fd.name === file.subject
                        ? 'font-semibold text-[#6B5B95] dark:text-[#C5B9E3]'
                        : 'text-[#24292F] dark:text-[#F0EEF5]'
                    }`}
                  >
                    {fd.name}
                    {fd.name === file.subject ? ' (current)' : ''}
                  </button>
                ))}
              </div>
            )}

            <div className="my-1 border-t border-[#E1E4E8] dark:border-[#2C2836]" />
            <button
              type="button"
              onClick={() => {
                onDelete(file);
                onClose();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span>Delete</span>
            </button>
          </>
        )}

        {file.isBuiltIn && (
          <div className="mt-1 px-3.5 py-2 border-t border-[#E1E4E8] dark:border-[#2C2836] flex items-center gap-2 text-[11px] text-[#6B5B95] dark:text-[#C5B9E3]">
            <Lock className="w-3 h-3 shrink-0" />
            <span>Protected built-in file</span>
          </div>
        )}
      </div>
    </>
  );

  return (
    <div
      className="fixed inset-0 z-50"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {/* Dimmed backdrop on mobile */}
      <div className="absolute inset-0 bg-[#24292F]/30 sm:bg-transparent backdrop-blur-[1px] sm:backdrop-blur-none" />

      {/* Mobile bottom action sheet */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="sm:hidden fixed inset-x-0 bottom-0 z-10 rounded-t-3xl bg-[#FFFFFF] dark:bg-[#1A1822] border-t border-[#E1E4E8] dark:border-[#2C2836] shadow-2xl pb-safe max-h-[85vh] overflow-y-auto"
      >
        <div className="pt-2.5 pb-1 flex justify-center">
          <div className="w-9 h-1 rounded-full bg-[#E1E4E8] dark:bg-[#3A3447]" />
        </div>
        {menuBody}
        <div className="p-2.5 pt-1 border-t border-[#E1E4E8] dark:border-[#2C2836]">
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-xl bg-[#F8F9FB] dark:bg-[#232030] text-sm font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>

      {/* Desktop floating context menu */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ left: clampedX, top: clampedY, width: menuWidth }}
        className="hidden sm:block fixed z-10 rounded-xl bg-[#FFFFFF] dark:bg-[#1A1822] border border-[#E1E4E8] dark:border-[#2C2836] shadow-xl overflow-hidden"
      >
        {menuBody}
      </div>
    </div>
  );
};
