import { create } from 'zustand';

/** Chrome/Edge/Android install prompt (not in the standard DOM typings). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

interface PwaState {
  installEvent: BeforeInstallPromptEvent | null;
  installed: boolean;
}

export const usePwaStore = create<PwaState>(() => ({ installEvent: null, installed: false }));

/** Registers the service worker (production builds) and captures the install prompt. */
export function initPwa(): void {
  usePwaStore.setState({ installed: isStandalone() });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own "Install app" button instead of the mini-infobar
    usePwaStore.setState({ installEvent: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => usePwaStore.setState({ installEvent: null, installed: true }));

  // The dev server's HMR doesn't mix well with a service worker; opt in with VITE_ENABLE_SW=true.
  if ('serviceWorker' in navigator && (import.meta.env.PROD || import.meta.env.VITE_ENABLE_SW === 'true')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* offline support is a progressive enhancement */
      });
    });
  }
}

export async function promptInstall(): Promise<boolean> {
  const event = usePwaStore.getState().installEvent;
  if (!event) return false;
  await event.prompt();
  const { outcome } = await event.userChoice;
  usePwaStore.setState({ installEvent: null });
  return outcome === 'accepted';
}

const SHARE_CACHE = 'kw-share';
const SHARED_FILE = '/shared-file';

/** A file shared to the installed app (stashed by the service worker). */
export async function readSharedFile(): Promise<File | null> {
  if (!('caches' in window)) return null;
  const res = await (await caches.open(SHARE_CACHE)).match(SHARED_FILE);
  if (!res) return null;
  const blob = await res.blob();
  const name = decodeURIComponent(res.headers.get('X-File-Name') ?? 'shared-file');
  return new File([blob], name, { type: blob.type || res.headers.get('Content-Type') || '' });
}

export async function clearSharedFile(): Promise<void> {
  if ('caches' in window) await (await caches.open(SHARE_CACHE)).delete(SHARED_FILE);
}
