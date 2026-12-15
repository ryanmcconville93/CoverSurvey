import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { DefectPhoto } from '../types/survey';
import { formatBytes } from '../utils/imageCompression';

interface PhotoViewerModalProps {
  photo: DefectPhoto | null;
  defectRef?: string;
  onClose: () => void;
  onRequestDelete?: (photo: DefectPhoto) => void;
}

export const PhotoViewerModal: React.FC<PhotoViewerModalProps> = ({
  photo,
  defectRef,
  onClose,
  onRequestDelete,
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!photo) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo.blob);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  useEffect(() => {
    if (!photo) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [photo, onClose]);

  if (!photo || !objectUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-viewer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[6px] border border-[#D5D9D5] bg-white text-[#222222]">
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#8EC63F] bg-[#225A40] px-4 py-2.5 text-white">
          <div className="min-w-0">
            <h2 id="photo-viewer-title" className="truncate text-sm font-bold tabular-nums">
              {photo.photoRef}
              {defectRef ? ` · ${defectRef}` : ''}
            </h2>
            <p className="text-xs text-white/85 tabular-nums">
              {photo.width > 0 && photo.height > 0
                ? `${photo.width} × ${photo.height} px · `
                : ''}
              {formatBytes(photo.sizeBytes)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] -mr-1 items-center justify-center rounded-[4px] text-white hover:bg-[#194430]"
            aria-label="Close photograph viewer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#1B1E1C] p-3">
          <img
            src={objectUrl}
            alt={photo.caption || `${photo.photoRef} site photograph`}
            className="max-h-[65dvh] w-auto max-w-full rounded-[2px] object-contain"
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-[#D5D9D5] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[#222222]">
            {photo.caption.trim() || 'No caption recorded'}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {onRequestDelete ? (
              <button
                type="button"
                onClick={() => onRequestDelete(photo)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-[#D5D9D5] bg-white px-3.5 py-2 text-sm font-semibold text-[#B42318] hover:bg-[#FEF2F2]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete photo</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-[4px] bg-[#225A40] px-4 py-2 text-sm font-semibold text-white hover:bg-[#194430]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
