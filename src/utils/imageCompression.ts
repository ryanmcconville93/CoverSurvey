export interface CompressedPhotoResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface StorageQuotaStatus {
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  isNearLimit: boolean;
}

const MAX_EDGE_PX = 1280;
const INITIAL_JPEG_QUALITY = 0.78;
const COMPACT_JPEG_QUALITY = 0.58;
const MAX_COMPRESSED_BYTES = 1_200_000;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Browser image compression failed.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

export async function compressImageFile(
  file: File
): Promise<CompressedPhotoResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error(
      `Unsupported file type (${file.type || 'unknown'}). Select a JPEG, PNG, or WebP photograph.`
    );
  }
  if (file.size === 0) {
    throw new Error('Selected image file is empty.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;

    if (!srcWidth || !srcHeight) {
      throw new Error('Image dimensions could not be read.');
    }

    const scale = Math.min(1, MAX_EDGE_PX / Math.max(srcWidth, srcHeight));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable for image compression.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let blob = await canvasToJpegBlob(canvas, INITIAL_JPEG_QUALITY);
    if (blob.size > MAX_COMPRESSED_BYTES) {
      blob = await canvasToJpegBlob(canvas, COMPACT_JPEG_QUALITY);
    }

    return {
      blob,
      mimeType: blob.type || 'image/jpeg',
      width: targetWidth,
      height: targetHeight,
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function getStorageQuotaStatus(): Promise<StorageQuotaStatus | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return null;
  }
  try {
    const estimate = await navigator.storage.estimate();
    const usageBytes = estimate.usage ?? 0;
    const quotaBytes = estimate.quota ?? 0;
    if (quotaBytes <= 0) return null;
    const percentUsed = Math.round((usageBytes / quotaBytes) * 100);
    const remainingBytes = quotaBytes - usageBytes;
    const isNearLimit = percentUsed >= 80 || remainingBytes < 15 * 1024 * 1024;
    return {
      usageBytes,
      quotaBytes,
      percentUsed,
      isNearLimit,
    };
  } catch {
    return null;
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name ?? '';
  const message = (err as { message?: string }).message ?? '';
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(message)
  );
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBlob(base64: string, mimeType = 'image/jpeg'): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
