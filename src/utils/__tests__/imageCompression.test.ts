import { describe, expect, it } from 'vitest';
import {
  base64ToBlob,
  blobToBase64,
  formatBytes,
  isQuotaExceededError,
} from '../imageCompression';

describe('imageCompression utilities', () => {
  it('round-trips binary Blob through base64 without corruption', async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 12, 34, 56, 78, 0, 255]);
    const original = new Blob([bytes], { type: 'image/jpeg' });

    const b64 = await blobToBase64(original);
    const restored = base64ToBlob(b64, 'image/jpeg');

    expect(restored.type).toBe('image/jpeg');
    expect(restored.size).toBe(original.size);
    const restoredBytes = new Uint8Array(await restored.arrayBuffer());
    expect(Array.from(restoredBytes)).toEqual(Array.from(bytes));
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(145 * 1024)).toBe('145 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  it('detects QuotaExceededError across browser shapes', () => {
    const domErr = new Error('Storage full');
    domErr.name = 'QuotaExceededError';
    expect(isQuotaExceededError(domErr)).toBe(true);

    const ffErr = { name: 'NS_ERROR_DOM_QUOTA_REACHED', message: '' };
    expect(isQuotaExceededError(ffErr)).toBe(true);

    expect(isQuotaExceededError(new Error('Network error'))).toBe(false);
  });
});
