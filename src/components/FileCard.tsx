import React from 'react';
import {
  FileCode2,
  FileSpreadsheet,
  FileText,
  Globe,
  Image as ImageIcon,
  Lock,
  MoreVertical,
  File as FileIcon,
} from 'lucide-react';
import type { WorkspaceFile } from '../types/workspace';
import { formatBytes, formatRelativeTime } from '../utils/deviceInfo';
import { useLongPress } from '../hooks/useLongPress';

export function getFileGlyphStyle(file: WorkspaceFile): {
  icon: React.FC<{ className?: string }>;
  tintBg: string;
  tintText: string;
  label: string;
} {
  if (file.file_type === 'pdf') {
    return {
      icon: FileText,
      tintBg: 'bg-red-500/10 dark:bg-red-500/20',
      tintText: 'text-red-600 dark:text-red-400',
      label: 'PDF',
    };
  }
  if (file.file_type === 'web' || file.language === 'html') {
    return {
      icon: Globe,
      tintBg: 'bg-[#4A8B8C]/12 dark:bg-[#4A8B8C]/20',
      tintText: 'text-[#4A8B8C] dark:text-[#7BBABA]',
      label: file.isPortal ? 'PORTAL' : 'HTML',
    };
  }
  if (file.file_type === 'image' || file.file_type === 'png') {
    return {
      icon: ImageIcon,
      tintBg: 'bg-[#6B5B95]/12 dark:bg-[#6B5B95]/20',
      tintText: 'text-[#6B5B95] dark:text-[#B3A4D6]',
      label: file.file_type === 'png' ? 'PNG' : 'IMG',
    };
  }
  if (file.language === 'sql' || file.language === 'csv') {
    return {
      icon: FileSpreadsheet,
      tintBg: 'bg-[#4A8B8C]/12 dark:bg-[#4A8B8C]/20',
      tintText: 'text-[#4A8B8C] dark:text-[#7BBABA]',
      label: file.language.toUpperCase(),
    };
  }
  if (['c', 'cpp', 'python', 'javascript', 'typescript', 'java', 'css', 'json'].includes(file.language)) {
    return {
      icon: FileCode2,
      tintBg: 'bg-[#6B5B95]/12 dark:bg-[#6B5B95]/20',
      tintText: 'text-[#6B5B95] dark:text-[#B3A4D6]',
      label: file.language.toUpperCase(),
    };
  }
  if (file.file_type === 'docx' || file.language === 'markdown' || file.language === 'plaintext') {
    return {
      icon: FileText,
      tintBg: 'bg-[#4A8B8C]/12 dark:bg-[#4A8B8C]/20',
      tintText: 'text-[#4A8B8C] dark:text-[#7BBABA]',
      label: file.language === 'plaintext' ? 'TXT' : file.language.slice(0, 4).toUpperCase(),
    };
  }
  return {
    icon: FileIcon,
    tintBg: 'bg-[#ECE9F4] dark:bg-[#232030]',
    tintText: 'text-[#6B5B95] dark:text-[#B3A4D6]',
    label: (file.language || 'FILE').slice(0, 4).toUpperCase(),
  };
}

interface FileCardProps {
  file: WorkspaceFile;
  onOpen: (file: WorkspaceFile) => void;
  onOpenMenu: (file: WorkspaceFile, anchorRect: DOMRect) => void;
  onLongPress?: (file: WorkspaceFile, x: number, y: number) => void;
}

export const FileCard: React.FC<FileCardProps> = ({ file, onOpen, onOpenMenu, onLongPress }) => {
  const glyph = getFileGlyphStyle(file);
  const GlyphIcon = glyph.icon;
  const { handlers, pressing, consumeClickSuppression } = useLongPress({
    onLongPress: (x, y) => onLongPress?.(file, x, y),
  });
  const isImage =
    (file.file_type === 'image' || file.file_type === 'png') &&
    Boolean(file.assetUrl || file.content?.startsWith('data:'));
  const imgSrc = file.assetUrl || (file.content?.startsWith('data:') ? file.content : '');
  const isTextSnippet =
    !file.content?.startsWith('data:') &&
    file.file_type !== 'pdf' &&
    file.file_type !== 'docx' &&
    !isImage &&
    file.file_type !== 'web' &&
    (file.content || '').trim().length > 0;

  return (
    <div
      role="button"
      tabIndex={0}
      {...handlers}
      onClick={() => {
        if (consumeClickSuppression()) return;
        onOpen(file);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(file);
        }
      }}
      className={`group flex flex-col rounded-2xl bg-[#FFFFFF] dark:bg-[#171A21] border p-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B5B95] select-none [-webkit-touch-callout:none] transition-all duration-150 ${
        pressing
          ? 'scale-[0.975] bg-[#ECE9F4] dark:bg-[#232030] border-[#6B5B95]/60 shadow-sm'
          : 'border-[#E1E4E8] dark:border-[#2A2E39] hover:bg-[#ECE9F4]/60 dark:hover:bg-[#232030] hover:border-[#6B5B95]/30'
      }`}
    >
      {/* Card header: icon + title + menu */}
      <div className="flex items-center gap-2 min-w-0 mb-2.5 px-0.5">
        <span className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${glyph.tintBg}`}>
          <GlyphIcon className={`w-3.5 h-3.5 ${glyph.tintText}`} />
        </span>
        <span className="text-[13px] font-medium text-[#24292F] dark:text-neutral-100 truncate flex-1">
          {file.file_name}
        </span>
        {file.isReadOnly && (
          <Lock className="w-3 h-3 text-[#6B5B95]/60 dark:text-[#B3A4D6]/60 shrink-0" aria-label="Built-in read-only" />
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(file, e.currentTarget.getBoundingClientRect());
          }}
          className="w-7 h-7 flex items-center justify-center rounded-full text-neutral-500 hover:text-[#24292F] dark:hover:text-neutral-100 hover:bg-[#ECE9F4] dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          aria-label={`Actions for ${file.file_name}`}
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      {/* Preview surface */}
      <div className="relative h-32 rounded-xl bg-[#F8F9FB] dark:bg-[#111318] border border-[#E1E4E8]/80 dark:border-[#252934] overflow-hidden flex items-center justify-center">
        {isImage && imgSrc ? (
          <img
            src={imgSrc}
            alt={file.file_name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : isTextSnippet ? (
          <div className="w-full h-full p-3 overflow-hidden relative select-none">
            <pre className="font-mono text-[9.5px] leading-[1.45] text-[#24292F]/70 dark:text-neutral-400 whitespace-pre-wrap break-all">
              {file.content.slice(0, 320)}
            </pre>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#F8F9FB] dark:from-[#111318] to-transparent" />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5">
            <span className={`w-12 h-12 rounded-2xl flex items-center justify-center ${glyph.tintBg}`}>
              <GlyphIcon className={`w-6 h-6 ${glyph.tintText}`} />
            </span>
            <span className="text-[10px] font-mono tracking-wider text-[#24292F]/55 dark:text-neutral-500">
              {glyph.label}
            </span>
          </div>
        )}
      </div>

      {/* Quiet unboxed footer metadata */}
      <div className="mt-2.5 px-0.5 flex items-center gap-1.5 text-[11px] text-[#57606A] dark:text-neutral-400 tabular-nums truncate">
        <span className="truncate">{file.subject}</span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{formatBytes(file.file_size)}</span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{formatRelativeTime(file.updated_at || file.created_at)}</span>
      </div>
    </div>
  );
};

interface FileListRowProps {
  file: WorkspaceFile;
  onOpen: (file: WorkspaceFile) => void;
  onOpenMenu: (file: WorkspaceFile, anchorRect: DOMRect) => void;
  onLongPress: (file: WorkspaceFile, x: number, y: number) => void;
}

export const FileListRow: React.FC<FileListRowProps> = ({
  file,
  onOpen,
  onOpenMenu,
  onLongPress,
}) => {
  const glyph = getFileGlyphStyle(file);
  const GlyphIcon = glyph.icon;
  const { handlers, pressing, consumeClickSuppression } = useLongPress({
    onLongPress: (x, y) => onLongPress(file, x, y),
  });

  return (
    <tr
      {...handlers}
      onClick={() => {
        if (consumeClickSuppression()) return;
        onOpen(file);
      }}
      className={`transition-colors cursor-pointer select-none [-webkit-touch-callout:none] ${
        pressing
          ? 'bg-[#ECE9F4] dark:bg-[#2A2438]'
          : 'hover:bg-[#ECE9F4]/60 dark:hover:bg-[#232030]'
      }`}
    >
      <td className="py-2.5 pl-4 pr-4">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${glyph.tintBg}`}
          >
            <GlyphIcon className={`w-3.5 h-3.5 ${glyph.tintText}`} />
          </span>
          <span className="text-sm text-[#24292F] dark:text-neutral-100 truncate">
            {file.file_name}
          </span>
          {file.isReadOnly && (
            <Lock className="w-3 h-3 text-[#6B5B95]/70 dark:text-[#C5B9E3]/70 shrink-0" />
          )}
        </div>
      </td>
      <td className="py-2.5 px-3 text-xs text-[#57606A] dark:text-neutral-400 hidden sm:table-cell whitespace-nowrap">
        {file.subject}
      </td>
      <td className="py-2.5 px-3 text-xs font-mono text-[#57606A] dark:text-neutral-400 hidden md:table-cell whitespace-nowrap">
        {glyph.label}
      </td>
      <td className="py-2.5 px-3 text-xs text-[#57606A] dark:text-neutral-400 text-right tabular-nums whitespace-nowrap">
        {formatBytes(file.file_size)}
      </td>
      <td className="py-2.5 pl-3 text-xs text-[#57606A] dark:text-neutral-400 text-right tabular-nums hidden sm:table-cell whitespace-nowrap">
        {formatRelativeTime(file.updated_at || file.created_at)}
      </td>
      <td className="py-2.5 pl-2 pr-2 text-right">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(file, e.currentTarget.getBoundingClientRect());
          }}
          className="w-8 h-8 inline-flex items-center justify-center rounded-full text-[#57606A] hover:text-[#24292F] hover:bg-[#ECE9F4] dark:hover:bg-white/10 cursor-pointer"
          aria-label={`Actions for ${file.file_name}`}
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </td>
    </tr>
  );
};
