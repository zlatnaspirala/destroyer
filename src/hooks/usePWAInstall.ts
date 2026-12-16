import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

// Module-level singleton state so mounting multiple PWA components never double-registers SW
let swInitialized = false;
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedIsInstalled = false;
let sharedNeedRefresh = false;
let sharedOfflineReady = false;
let sharedRegistration: ServiceWorkerRegistration | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((cb) => cb());
}

function warmWorkerCache(worker: ServiceWorker | null | undefined) {
  if (!worker) return;
  try {
    const urls = new Set<string>();
    urls.add(window.location.href);
    urls.add(`${window.location.origin}/`);
    urls.add(`${window.location.origin}/manifest.webmanifest`);
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    for (let i = 0; i < entries.length; i++) {
      const name = entries[i].name;
      if (
        name &&
        (name.startsWith('http://') || name.startsWith('https://')) &&
        !name.includes('/api/') &&
        !name.includes('/cache-worker.js')
      ) {
        urls.add(name);
      }
    }
    worker.postMessage({ type: 'CACHE_URLS', urls: Array.from(urls) });
  } catch {
    // Ignore optional warm-up errors
  }
}

async function setupCacheWorker() {
  if (!('serviceWorker' in navigator)) return;

  try {
    // Remove legacy dev-sw.js / sw.js registrations so /cache-worker.js owns scope cleanly
    const existingRegs = await navigator.serviceWorker.getRegistrations();
    for (const reg of existingRegs) {
      const scriptUrl =
        reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
      if (scriptUrl && !scriptUrl.endsWith('/cache-worker.js')) {
        await reg.unregister();
      }
    }

    const registration = await navigator.serviceWorker.register('/cache-worker.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    sharedRegistration = registration;

    // Immediately check server for bumped cacheVersion
    void registration.update();

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') {
          if (navigator.serviceWorker.controller) {
            sharedNeedRefresh = true;
            notifyListeners();
          } else {
            sharedOfflineReady = true;
            notifyListeners();
          }
          warmWorkerCache(installing);
        }
      });
    });

    const readyReg = await navigator.serviceWorker.ready;
    warmWorkerCache(readyReg.active || navigator.serviceWorker.controller);

    // Follow-up sweep after lazy 3D models & shaders finish loading on first pass
    window.setTimeout(() => {
      warmWorkerCache(readyReg.active || navigator.serviceWorker.controller);
    }, 3000);

    window.setInterval(() => {
      void registration.update();
    }, 15 * 60 * 1000);
  } catch (err) {
    console.warn('[Cache Worker Setup]:', err);
  }
}

function initPWASingleton() {
  if (swInitialized || typeof window === 'undefined') return;
  swInitialized = true;

  sharedIsInstalled =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    sharedIsInstalled = true;
    sharedDeferredPrompt = null;
    notifyListeners();
  });

  if (document.readyState === 'complete') {
    void setupCacheWorker();
  } else {
    window.addEventListener('load', () => {
      void setupCacheWorker();
    });
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    initPWASingleton();
    const forceUpdate = () => setTick((t) => t + 1);
    listeners.add(forceUpdate);
    forceUpdate();
    return () => {
      listeners.delete(forceUpdate);
    };
  }, []);

  const isIOS =
    typeof window !== 'undefined' &&
    /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());

  const install = useCallback(async () => {
    if (!sharedDeferredPrompt) return false;
    await sharedDeferredPrompt.prompt();
    const { outcome } = await sharedDeferredPrompt.userChoice;
    if (outcome === 'accepted') {
      sharedIsInstalled = true;
      sharedDeferredPrompt = null;
      notifyListeners();
      return true;
    }
    return false;
  }, []);

  const applyUpdate = useCallback(async () => {
    if (sharedRegistration?.waiting) {
      sharedRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  }, []);

  const dismissUpdate = useCallback(() => {
    sharedNeedRefresh = false;
    sharedOfflineReady = false;
    notifyListeners();
  }, []);

  return {
    appVersion: APP_VERSION,
    isInstallable: !!sharedDeferredPrompt,
    isInstalled: sharedIsInstalled,
    isIOS,
    needRefresh: sharedNeedRefresh,
    offlineReady: sharedOfflineReady,
    install,
    applyUpdate,
    dismissUpdate,
  };
}
