import React, { useState } from 'react';
import { Download, RefreshCw, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        onClick={() => void install()}
        className="flex items-center gap-1 px-2 py-1 bg-cyan-600 hover:bg-cyan-500 active:scale-95 text-white rounded text-xs font-semibold transition-all whitespace-nowrap shrink-0 shadow-sm shadow-cyan-500/20"
        title="Install Destroyer App for offline play & faster loading"
      >
        <Download className="w-3 h-3 shrink-0" />
        <span className="hidden sm:inline">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1 px-2 py-1 bg-zinc-900 hover:bg-zinc-800 border border-cyan-700/60 text-cyan-300 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          title="Install on iPhone or iPad"
        >
          <Share className="w-3 h-3 shrink-0" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-xl bg-zinc-900 border border-zinc-800 p-5 shadow-2xl text-zinc-100">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-white">Install Destroyer on iOS</h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-zinc-400 hover:text-white rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                1. Tap the <strong className="text-cyan-300">Share</strong> icon in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong className="text-cyan-300">Add to Home Screen</strong>.
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-zinc-800 hover:bg-zinc-700 py-2 text-xs font-semibold text-zinc-200 transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const PWAStatusBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { appVersion, needRefresh, applyUpdate, dismissUpdate } = usePWAInstall();

  if (isOnline && !needRefresh) {
    return null;
  }

  return (
    <div className="fixed bottom-3 left-3 z-50 flex flex-col gap-2 max-w-xs">
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-950/95 border border-amber-500/60 px-3 py-1.5 text-[11px] font-medium text-amber-200 shadow-lg">
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Offline Mode — Cached game v{appVersion}</span>
        </div>
      )}

      {needRefresh && (
        <div className="flex items-center gap-2.5 rounded-lg bg-zinc-900/95 border border-cyan-500/60 px-3 py-2 text-xs text-zinc-100 shadow-xl">
          <RefreshCw className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-white">Update v{appVersion} Ready</div>
            <div className="text-[10px] text-zinc-400">New game cache ready</div>
          </div>
          <button
            onClick={() => void applyUpdate()}
            className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-bold text-[11px] shrink-0"
          >
            Reload
          </button>
          <button
            onClick={dismissUpdate}
            className="p-0.5 text-zinc-400 hover:text-white"
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
