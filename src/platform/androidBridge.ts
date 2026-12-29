/**
 * Safe, zero-dependency Capacitor / Android bridge.
 * Works identically on desktop web, mobile browsers, and Capacitor Android WebView
 * without requiring @capacitor/* npm packages to be installed during web builds.
 */
interface CapacitorAppPlugin {
  addListener?: (event: string, cb: (info: { isActive?: boolean; canGoBack?: boolean }) => void) => Promise<{ remove: () => void }> | { remove: () => void };
  exitApp?: () => void;
}
interface CapacitorStatusBarPlugin {
  hide?: () => Promise<void>;
  setOverlaysWebView?: (opts: { overlay: boolean }) => Promise<void>;
}
interface CapacitorHapticsPlugin {
  impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  selectionChanged?: () => Promise<void>;
}
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: CapacitorAppPlugin;
    StatusBar?: CapacitorStatusBarPlugin;
    Haptics?: CapacitorHapticsPlugin;
  };
}

function getCap(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor ?? null;
}

export function isNativeAndroid(): boolean {
  try {
    return Boolean(getCap()?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export async function hideAndroidStatusBar(): Promise<void> {
  try {
    const sb = getCap()?.Plugins?.StatusBar;
    await sb?.setOverlaysWebView?.({ overlay: true });
    await sb?.hide?.();
  } catch {
    // Graceful no-op on web
  }
}

export async function lockLandscapeOrientation(): Promise<void> {
  try {
    const orient = (typeof screen !== 'undefined' ? screen.orientation : null) as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | null;
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape');
    }
  } catch {
    // Many desktop/iOS browsers reject lock() unless fullscreen; RotateOverlay handles fallback cleanly
  }
}

export function exitAndroidApp(): void {
  try {
    getCap()?.Plugins?.App?.exitApp?.();
  } catch {
    // Web no-op
  }
}

export function triggerHaptic(kind: 'light' | 'medium' | 'heavy' | 'selection' = 'light', enabled = true): void {
  if (!enabled) return;
  try {
    const hap = getCap()?.Plugins?.Haptics;
    if (hap) {
      if (kind === 'selection' && hap.selectionChanged) {
        void hap.selectionChanged();
        return;
      }
      if (hap.impact) {
        void hap.impact({ style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
        return;
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'heavy' ? 28 : kind === 'medium' ? 16 : 10);
    }
  } catch {
    // Ignore unsupported devices
  }
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export async function acquireScreenWakeLock(): Promise<void> {
  try {
    if (activeWakeLock) return;
    const wl = (navigator as unknown as { wakeLock?: { request?: (type: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
    if (wl?.request) {
      activeWakeLock = await wl.request('screen');
    }
  } catch {
    // Ignore battery-saver or unsupported browsers
  }
}

export async function releaseScreenWakeLock(): Promise<void> {
  try {
    if (activeWakeLock) {
      const ref = activeWakeLock;
      activeWakeLock = null;
      await ref.release();
    }
  } catch {
    activeWakeLock = null;
  }
}

export interface LifecycleHandlers {
  onPause: () => void;
  onResume: () => void;
  onBackButton: () => void;
}

/**
 * Wires visibilitychange, pagehide, and Capacitor Android appStateChange + hardware backButton.
 * Returns a clean teardown function.
 */
export function registerPlatformLifecycle(handlers: LifecycleHandlers): () => void {
  const cleanups: Array<() => void> = [];

  const onVis = () => {
    if (document.hidden) {
      void releaseScreenWakeLock();
      handlers.onPause();
    } else {
      handlers.onResume();
    }
  };
  const onPageHide = () => {
    void releaseScreenWakeLock();
    handlers.onPause();
  };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pagehide', onPageHide);
  cleanups.push(() => {
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pagehide', onPageHide);
  });

  const capApp = getCap()?.Plugins?.App;
  if (capApp?.addListener) {
    try {
      const stateSub = capApp.addListener('appStateChange', (state) => {
        if (state.isActive === false) {
          void releaseScreenWakeLock();
          handlers.onPause();
        } else if (state.isActive === true) {
          handlers.onResume();
        }
      });
      const backSub = capApp.addListener('backButton', () => {
        handlers.onBackButton();
      });
      cleanups.push(() => {
        Promise.resolve(stateSub).then((s) => s?.remove?.()).catch(() => {});
        Promise.resolve(backSub).then((s) => s?.remove?.()).catch(() => {});
      });
    } catch {
      // Safe fallback
    }
  }

  return () => {
    void releaseScreenWakeLock();
    for (const fn of cleanups) fn();
  };
}
