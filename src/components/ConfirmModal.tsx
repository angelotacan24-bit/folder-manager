import React from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-sm rounded-xl bg-[#FFFFFF] dark:bg-[#171A21] border border-[#E1E4E8] dark:border-[#2A2E39] p-6">
        <div className="flex items-start justify-between gap-4">
          <h2
            id="confirm-modal-title"
            className="text-base font-semibold text-[#24292F] dark:text-neutral-100"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-neutral-400 hover:text-[#24292F] dark:hover:text-neutral-100 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-2 text-sm text-[#57606A] dark:text-neutral-400 leading-relaxed">
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 px-4 rounded-lg border border-[#E1E4E8] dark:border-[#2A2E39] text-sm font-medium text-[#24292F] dark:text-neutral-300 hover:bg-[#ECE9F4] dark:hover:bg-[#232030] transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`h-10 px-4 rounded-lg text-sm font-medium text-white transition-opacity hover:opacity-90 cursor-pointer ${
              destructive ? 'bg-red-600' : 'bg-[#6B5B95]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
