import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderInput,
  Globe,
  Link2,
  Lock,
  Maximize2,
  Minimize2,
  Pencil,
  Save,
  Share2,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkspaceFile } from '../types/workspace';
import type { FolderRecord } from '../utils/db';
import { formatBytes, formatRelativeTime } from '../utils/deviceInfo';
import {
  buildPortalDocument,
  extractExternalLinks,
  findCompanionCssFiles,
  findLinkedPortalHtmlFiles,
} from '../utils/portalResolver';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface FilePreviewDrawerProps {
  file: WorkspaceFile | null;
  allFiles: WorkspaceFile[];
  folders: FolderRecord[];
  driveConnected: boolean;
  autoEditFileId?: number | null;
  onAutoEditConsumed?: () => void;
  onOpenFile?: (id: number) => void;
  onClose: () => void;
  onSaveContent: (id: number, content: string) => void;
  onDuplicate: (file: WorkspaceFile, openInEdit?: boolean) => void;
  onRename: (file: WorkspaceFile) => void;
  onMove: (file: WorkspaceFile, targetFolder: string) => void;
  onDelete: (file: WorkspaceFile) => void;
  onDownload: (file: WorkspaceFile) => void;
  onExportDrive: (file: WorkspaceFile) => void;
  onShare: (file: WorkspaceFile) => void;
}

export const FilePreviewDrawer: React.FC<FilePreviewDrawerProps> = ({
  file,
  allFiles,
  folders,
  driveConnected,
  autoEditFileId,
  onAutoEditConsumed,
  onOpenFile,
  onClose,
  onSaveContent,
  onDuplicate,
  onRename,
  onMove,
  onDelete,
  onDownload,
  onExportDrive,
  onShare,
}) => {
  const [draft, setDraft] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('code');
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle');
  const [copied, setCopied] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const clearSaveTimer = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  };

  // Reset viewer state when switching files
  useEffect(() => {
    clearSaveTimer();
    if (!file) return;
    const initial = file.content || '';
    setDraft(initial);
    setOriginalContent(initial);
    setSaveState('idle');
    setMoveOpen(false);
    setCopied(false);

    const shouldAutoEdit = !file.isReadOnly && autoEditFileId === file.id;
    if (shouldAutoEdit) {
      setIsEditing(true);
      setViewMode('code');
      onAutoEditConsumed?.();
    } else {
      setIsEditing(false);
      if (
        file.file_type === 'web' ||
        file.language === 'html' ||
        /\.html?$/i.test(file.file_name) ||
        file.file_type === 'pdf' ||
        file.file_type === 'image' ||
        file.file_type === 'png'
      ) {
        setViewMode('preview');
      } else {
        setViewMode('code');
      }
    }
  }, [file?.id]);

  // Focus editor when entering Edit Mode
  useEffect(() => {
    if (isEditing && viewMode === 'code') {
      const id = window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [isEditing, viewMode]);

  // Clean up pending timer on unmount
  useEffect(() => () => clearSaveTimer(), []);

  const isHtml = Boolean(
    file && (file.file_type === 'web' || file.language === 'html' || /\.html?$/i.test(file.file_name))
  );
  const isCss = Boolean(
    file && (file.language === 'css' || /\.css$/i.test(file.file_name))
  );
  const isPdf = Boolean(file && (file.file_type === 'pdf' || /\.pdf$/i.test(file.file_name)));
  const isImage = Boolean(file && (file.file_type === 'image' || file.file_type === 'png'));
  const isText = Boolean(
    file && !isPdf && !isImage && file.file_type !== 'docx' && !file.content?.startsWith('data:')
  );

  // Detect linked companion CSS (for HTML portals) and linked HTML portals (for CSS files)
  const linkedCssFiles = useMemo(() => {
    if (!file || !isHtml) return [];
    return findCompanionCssFiles(file, draft, allFiles);
  }, [file, isHtml, draft, allFiles]);

  const linkedPortalHtmlFiles = useMemo(() => {
    if (!file || !isCss) return [];
    return findLinkedPortalHtmlFiles(file, allFiles);
  }, [file, isCss, allFiles]);

  const activeLinkedPortal = linkedPortalHtmlFiles[0] || null;
  const canShowPortal = isHtml || Boolean(activeLinkedPortal);

  // Build final self-contained HTML+CSS gateway portal document
  const portalSrcDoc = useMemo(() => {
    if (!file) return '';
    if (isHtml) {
      return buildPortalDocument(draft, linkedCssFiles);
    }
    if (isCss && activeLinkedPortal) {
      const companionCss = findCompanionCssFiles(
        activeLinkedPortal,
        activeLinkedPortal.content || '',
        allFiles
      );
      return buildPortalDocument(activeLinkedPortal.content || '', companionCss, {
        fileName: file.file_name,
        content: draft,
      });
    }
    return '';
  }, [file, isHtml, isCss, draft, linkedCssFiles, activeLinkedPortal, allFiles]);

  // Recognize clickable external links inside HTML or plain text files
  const recognizedLinks = useMemo(() => {
    if (!file || !isText) return [];
    return extractExternalLinks(draft, isHtml);
  }, [file, isText, isHtml, draft]);

  // Debounced auto-save for any editable text/code file so work survives unexpected shutdowns
  useEffect(() => {
    if (!file || file.isReadOnly || !isText || saveState !== 'dirty') return;
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => {
      setSaveState('saving');
      onSaveContent(file.id, draft);
      saveTimerRef.current = window.setTimeout(() => setSaveState('saved'), 180);
    }, 900);
    return clearSaveTimer;
  }, [draft, saveState, file, isText, onSaveContent]);

  const lines = useMemo(() => {
    const split = draft.split('\n');
    return split.length > 0 ? split : [''];
  }, [draft]);

  if (!file) return null;

  const isSafePreviewSrc = (src: string | undefined, expectedPrefix: 'pdf' | 'image'): boolean => {
    if (!src) return false;
    const trimmed = src.trim();
    if (trimmed.startsWith('/assets/')) return true;
    if (expectedPrefix === 'pdf' && /^data:application\/pdf;base64,/i.test(trimmed)) return true;
    if (expectedPrefix === 'image' && /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(trimmed)) {
      return true;
    }
    try {
      return new URL(trimmed).protocol === 'https:';
    } catch {
      return false;
    }
  };

  const pdfSrc = isPdf
    ? isSafePreviewSrc(file.assetUrl, 'pdf')
      ? file.assetUrl || ''
      : isSafePreviewSrc(file.content, 'pdf')
      ? file.content
      : ''
    : '';
  const imageSrc = isImage
    ? isSafePreviewSrc(file.assetUrl, 'image')
      ? file.assetUrl || ''
      : isSafePreviewSrc(file.content, 'image')
      ? file.content
      : ''
    : '';

  const commitSave = (contentToSave: string, updateBaseline = false) => {
    clearSaveTimer();
    if (file.isReadOnly) return;
    setSaveState('saving');
    onSaveContent(file.id, contentToSave);
    if (updateBaseline) {
      setOriginalContent(contentToSave);
    }
    window.setTimeout(() => setSaveState('saved'), 140);
  };

  const handleStartEdit = () => {
    if (file.isReadOnly) {
      onDuplicate(file, true);
      return;
    }
    setOriginalContent(draft);
    setViewMode('code');
    setIsEditing(true);
    setSaveState('idle');
  };

  const handleSaveClick = () => {
    commitSave(draft, true);
  };

  const handleDoneClick = () => {
    if (saveState === 'dirty' || draft !== originalContent) {
      commitSave(draft, true);
    }
    setIsEditing(false);
    if (canShowPortal) {
      setViewMode('preview');
    }
  };

  const handleCancelEdit = () => {
    clearSaveTimer();
    if (draft !== originalContent) {
      setDraft(originalContent);
      onSaveContent(file.id, originalContent);
    }
    setSaveState('idle');
    setIsEditing(false);
  };

  const handleClose = () => {
    if (isEditing && !file.isReadOnly && (saveState === 'dirty' || draft !== originalContent)) {
      commitSave(draft, true);
    }
    onClose();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handleSaveClick();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = draft.slice(0, start) + '  ' + draft.slice(end);
      setDraft(next);
      setSaveState('dirty');
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const syncScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const statusText =
    saveState === 'saving'
      ? 'Saving…'
      : saveState === 'dirty'
      ? 'Unsaved changes'
      : saveState === 'saved'
      ? 'Saved'
      : formatRelativeTime(file.updated_at || file.created_at);

  const hasMetaStrip =
    (isHtml && linkedCssFiles.length > 0) ||
    (isCss && activeLinkedPortal !== null) ||
    recognizedLinks.length > 0;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="absolute inset-0 bg-[#24292F]/30 backdrop-blur-[1px]"
        onClick={handleClose}
        aria-hidden="true"
      />
      <aside
        className={`relative z-10 flex flex-col w-full bg-[#FFFFFF] dark:bg-[#14121A] border-l border-[#E1E4E8] dark:border-[#2C2836] h-full shadow-xl transition-[max-width] duration-200 ${
          expanded ? 'max-w-full border-l-0' : canShowPortal || isPdf ? 'max-w-5xl' : 'max-w-3xl'
        }`}
      >
        {/* Top bar */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E1E4E8] dark:border-[#2C2836]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-[#24292F] dark:text-[#F0EEF5] truncate">
                {file.file_name}
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-[#4A8B8C]/12 text-[#4A8B8C] dark:text-[#7BBABA] shrink-0">
                {isHtml && (file.isPortal || linkedCssFiles.length > 0)
                  ? 'Gateway Portal'
                  : file.language || file.file_type}
              </span>
              {file.isReadOnly && (
                <Lock
                  className="w-3.5 h-3.5 text-[#6B5B95] dark:text-[#C5B9E3] shrink-0"
                  aria-label="Built-in undeleteable file"
                />
              )}
              {isEditing && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3] shrink-0">
                  Editing
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#57606A] dark:text-[#A39CB3] tabular-nums">
              <span>{file.subject}</span>
              <span aria-hidden="true">·</span>
              <span>
                {formatBytes(isEditing ? new TextEncoder().encode(draft).length : file.file_size)}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  saveState === 'dirty'
                    ? 'text-[#6B5B95] dark:text-[#C5B9E3] font-medium'
                    : saveState === 'saved'
                    ? 'text-[#4A8B8C] dark:text-[#7BBABA] font-medium'
                    : ''
                }
              >
                {statusText}
              </span>
              {file.isBuiltIn && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#6B5B95] dark:text-[#C5B9E3] font-medium">
                    Built-in · Protected
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#57606A] dark:text-[#A39CB3] hover:text-[#24292F] dark:hover:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
              aria-label={expanded ? 'Exit full width' : 'Expand preview'}
              title={expanded ? 'Exit full width' : 'Expand preview'}
            >
              {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#57606A] dark:text-[#A39CB3] hover:text-[#24292F] dark:hover:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action toolbar */}
        <div className="flex items-center justify-between gap-2 px-5 py-2.5 border-b border-[#E1E4E8] dark:border-[#2C2836] bg-[#FFFFFF] dark:bg-[#14121A] overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Primary Edit / Save Controls */}
            {isText && !isEditing && (
              <button
                type="button"
                onClick={handleStartEdit}
                title={
                  file.isReadOnly
                    ? 'Creates an editable copy so the built-in file stays protected'
                    : 'Edit this file'
                }
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#6B5B95] hover:bg-[#5B4B85] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer shadow-xs"
              >
                <SquarePen className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}

            {isText && isEditing && (
              <>
                <button
                  type="button"
                  onClick={handleSaveClick}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#4A8B8C] hover:bg-[#3F7879] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                  title="Save changes (Ctrl/Cmd + S)"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saveState === 'saving' ? 'Saving…' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDoneClick}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#6B5B95] hover:bg-[#5B4B85] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#57606A] dark:text-[#A39CB3] hover:text-[#24292F] dark:hover:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
              </>
            )}

            {/* Gateway Portal / Source toggle for HTML & linked CSS files */}
            {canShowPortal && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#ECE9F4] dark:bg-[#232030] ml-1">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'preview'
                      ? 'bg-[#FFFFFF] dark:bg-[#14121A] text-[#24292F] dark:text-[#F0EEF5] shadow-2xs'
                      : 'text-[#57606A] dark:text-[#A39CB3] hover:text-[#24292F] dark:hover:text-[#F0EEF5]'
                  }`}
                >
                  {isCss ? <Globe className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{isCss ? 'Portal Output' : 'Portal'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('code')}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'code'
                      ? 'bg-[#FFFFFF] dark:bg-[#14121A] text-[#24292F] dark:text-[#F0EEF5] shadow-2xs'
                      : 'text-[#57606A] dark:text-[#A39CB3] hover:text-[#24292F] dark:hover:text-[#F0EEF5]'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>{isCss ? 'CSS' : 'Source'}</span>
                </button>
              </div>
            )}

            {isText && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#4A8B8C]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}

            {!isEditing && !file.isBuiltIn && (
              <>
                <button
                  type="button"
                  onClick={() => onRename(file)}
                  className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] whitespace-nowrap cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
                  <span>Rename</span>
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMoveOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] whitespace-nowrap cursor-pointer"
                  >
                    <FolderInput className="w-3.5 h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
                    <span>Move</span>
                  </button>
                  {moveOpen && (
                    <div className="absolute left-0 top-10 z-20 w-44 rounded-lg bg-[#FFFFFF] dark:bg-[#1A1822] border border-[#E1E4E8] dark:border-[#2C2836] py-1 shadow-md">
                      {folders.map((fd) => (
                        <button
                          key={fd.id}
                          type="button"
                          onClick={() => {
                            onMove(file, fd.name);
                            setMoveOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-xs hover:bg-[#ECE9F4] dark:hover:bg-[#232030] cursor-pointer ${
                            fd.name === file.subject
                              ? 'font-semibold text-[#6B5B95] dark:text-[#C5B9E3]'
                              : 'text-[#24292F] dark:text-[#F0EEF5]'
                          }`}
                        >
                          {fd.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] whitespace-nowrap cursor-pointer"
              title="Download to device"
            >
              <Download className="w-3.5 h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => onExportDrive(file)}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] whitespace-nowrap cursor-pointer"
              title={driveConnected ? 'Export to Google Drive' : 'Connect Google Drive to export'}
            >
              <CloudUpload className="w-3.5 h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
              <span>Drive</span>
            </button>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={() => onShare(file)}
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-[#24292F] dark:text-[#F0EEF5] hover:bg-[#ECE9F4] dark:hover:bg-[#232030] whitespace-nowrap cursor-pointer"
                aria-label="Share file"
              >
                <Share2 className="w-3.5 h-3.5 text-[#57606A] dark:text-[#A39CB3]" />
              </button>
            )}
            {!file.isBuiltIn && (
              <button
                type="button"
                onClick={() => onDelete(file)}
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap cursor-pointer"
                aria-label="Delete file"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Recognized Gateway Links & Paired HTML/CSS Strip */}
        {hasMetaStrip && (
          <div className="px-5 py-2 border-b border-[#E1E4E8] dark:border-[#2C2836] bg-[#F8F9FB] dark:bg-[#111017] flex items-center gap-2 overflow-x-auto text-[11px]">
            <Link2 className="w-3.5 h-3.5 text-[#4A8B8C] dark:text-[#7BBABA] shrink-0" />
            {isHtml &&
              linkedCssFiles.map((css) => (
                <button
                  key={css.id}
                  type="button"
                  onClick={() => onOpenFile?.(css.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3] font-medium hover:opacity-85 whitespace-nowrap cursor-pointer shrink-0"
                  title="Open linked stylesheet"
                >
                  <Code2 className="w-3 h-3" />
                  <span>{css.file_name}</span>
                </button>
              ))}
            {isCss && activeLinkedPortal && (
              <button
                type="button"
                onClick={() => onOpenFile?.(activeLinkedPortal.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECE9F4] dark:bg-[#2A2438] text-[#6B5B95] dark:text-[#C5B9E3] font-medium hover:opacity-85 whitespace-nowrap cursor-pointer shrink-0"
                title="Open linked gateway portal"
              >
                <Globe className="w-3 h-3" />
                <span>Portal: {activeLinkedPortal.file_name}</span>
              </button>
            )}
            {recognizedLinks.map((lnk) => (
              <a
                key={lnk.url}
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E1E4E8] dark:border-[#2C2836] bg-[#FFFFFF] dark:bg-[#1A1822] text-[#24292F] dark:text-[#F0EEF5] hover:border-[#4A8B8C] hover:text-[#4A8B8C] whitespace-nowrap shrink-0 transition-colors"
                title={lnk.url}
              >
                <ExternalLink className="w-2.5 h-2.5 text-[#4A8B8C] shrink-0" />
                <span className="max-w-[180px] truncate">{lnk.label}</span>
              </a>
            ))}
          </div>
        )}

        {/* Content viewport */}
        <div className="flex-1 min-h-0 overflow-hidden bg-[#F8F9FB] dark:bg-[#0F0E13]">
          {canShowPortal && viewMode === 'preview' ? (
            <iframe
              title={isCss && activeLinkedPortal ? activeLinkedPortal.file_name : file.file_name}
              srcDoc={portalSrcDoc}
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
              className="w-full h-full border-0 bg-white"
            />
          ) : isPdf && pdfSrc ? (
            <PdfCanvasViewer src={pdfSrc} fileName={file.file_name} />
          ) : isImage && imageSrc ? (
            <div className="h-full flex items-center justify-center p-6 overflow-auto">
              <img
                src={imageSrc}
                alt={file.file_name}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-full object-contain rounded-lg border border-[#E1E4E8] dark:border-[#2C2836] bg-white"
              />
            </div>
          ) : isText && isEditing ? (
            <div className="flex h-full min-h-[360px] bg-[#FFFFFF] dark:bg-[#121018]">
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="w-12 py-4 pr-2.5 text-right font-mono text-[12px] leading-[1.65] text-[#8C959F] dark:text-[#5F5870] bg-[#F8F9FB] dark:bg-[#0F0E13] border-r border-[#E1E4E8] dark:border-[#2C2836] select-none overflow-hidden shrink-0 tabular-nums"
              >
                {lines.map((_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>
              <textarea
                ref={textareaRef}
                value={draft}
                onScroll={syncScroll}
                onKeyDown={handleEditorKeyDown}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setSaveState('dirty');
                }}
                spellCheck={file.language === 'plaintext' || file.language === 'markdown'}
                placeholder="Start typing…"
                className="flex-1 h-full min-h-[360px] p-4 bg-transparent font-mono text-[13px] leading-[1.65] text-[#24292F] dark:text-[#F0EEF5] placeholder:text-[#8C959F] focus:outline-none resize-none whitespace-pre overflow-auto"
              />
            </div>
          ) : isText ? (
            <div className="flex h-full min-h-[360px] overflow-auto">
              <div
                aria-hidden="true"
                className="w-12 py-4 pr-2.5 text-right font-mono text-[12px] leading-[1.65] text-[#8C959F] dark:text-[#5F5870] border-r border-[#E1E4E8] dark:border-[#2C2836] select-none shrink-0 tabular-nums"
              >
                {lines.map((_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>
              <pre className="flex-1 p-4 font-mono text-[13px] leading-[1.65] text-[#24292F] dark:text-[#F0EEF5] whitespace-pre overflow-x-auto m-0">
                {draft || (
                  <span className="text-[#8C959F] italic">
                    Empty file — click Edit to start writing.
                  </span>
                )}
              </pre>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <p className="text-sm font-medium text-[#24292F] dark:text-[#F0EEF5]">
                Binary file preview unavailable
              </p>
              <p className="mt-1 text-xs text-[#57606A] dark:text-[#A39CB3]">
                Save this file to your device or export it to Google Drive to open it.
              </p>
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="mt-4 h-10 px-4 rounded-lg bg-[#6B5B95] hover:bg-[#5B4B85] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                Download file
              </button>
            </div>
          )}
        </div>

        {/* Minimal editor footer hint while editing */}
        {isText && isEditing && (
          <div className="px-5 py-2 border-t border-[#E1E4E8] dark:border-[#2C2836] bg-[#FFFFFF] dark:bg-[#14121A] flex items-center justify-between text-[11px] text-[#57606A] dark:text-[#A39CB3] tabular-nums">
            <span>
              {lines.length} {lines.length === 1 ? 'line' : 'lines'} · {draft.length} chars
            </span>
            <span className="hidden sm:inline">Auto-saves locally · Ctrl/Cmd + S to save</span>
          </div>
        )}
      </aside>
    </div>
  );
};
