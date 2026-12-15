import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[4px] border border-white/30 bg-[#194430] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#143726] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-[#8EC63F]" aria-hidden="true" />
        <span>Install app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[4px] border border-white/30 bg-[#194430] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#143726] whitespace-nowrap shrink-0"
        >
          <Share className="h-3.5 w-3.5 text-[#8EC63F]" aria-hidden="true" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-[6px] border border-[#D5D9D5] bg-white p-5 text-[#222222]">
              <div className="flex items-start justify-between gap-3">
                <h2 id="ios-install-title" className="text-base font-bold text-[#225A40]">
                  Install on iPhone or iPad
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-11 w-11 -mr-2 -mt-2 items-center justify-center rounded-[4px] text-[#222222] hover:bg-[#F2F2F2]"
                  aria-label="Close install instructions"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[#222222]">
                <li>
                  1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  2. Scroll down and select <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  3. Confirm <strong>Add</strong> for offline site access.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 min-h-[44px] w-full rounded-[4px] bg-[#225A40] px-4 py-2 text-sm font-semibold text-white hover:bg-[#194430]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
