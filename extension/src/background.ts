import { AuthError, saveItem, uploadFile, type SaveBody, type SavedItem } from './lib/api';
import { appLink, getSettings, isSavableUrl } from './lib/settings';

/**
 * Background service worker: right-click menu entries and the "quick save" shortcut.
 * Feedback is shown on the toolbar badge (✓ saved, 2× already saved, ! problem).
 */
const MENU = {
  page: 'kw-save-page',
  link: 'kw-save-link',
  image: 'kw-save-image',
  selection: 'kw-save-selection',
} as const;

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU.page, title: 'Save page to KeepWise', contexts: ['page'] });
    chrome.contextMenus.create({ id: MENU.link, title: 'Save link to KeepWise', contexts: ['link'] });
    chrome.contextMenus.create({ id: MENU.image, title: 'Save image to KeepWise', contexts: ['image'] });
    chrome.contextMenus.create({ id: MENU.selection, title: 'Save “%s” to KeepWise', contexts: ['selection'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void withFeedback(tab?.id, async () => {
    switch (info.menuItemId) {
      case MENU.page:
        return savePage(tab);
      case MENU.link:
        if (!isSavableUrl(info.linkUrl)) throw new Error('Only web links can be saved');
        return isDuplicate(await saveItem({ input: info.linkUrl }));
      case MENU.image:
        return saveImage(info.srcUrl, info.pageUrl, tab?.title);
      case MENU.selection:
        return saveSelection(info.selectionText ?? '', info.pageUrl, tab?.title);
      default:
        return false;
    }
  });
});

/**
 * Saves requested by the popup run here, so they finish even if the popup is closed
 * straight away. The popup gets the result if it's still open; the badge shows it anyway.
 */
export type SaveRequest = { type: 'kw-save'; body: SaveBody; tabId?: number };
export type SaveResult = { ok: true; item: SavedItem; duplicate: boolean } | { ok: false; auth: boolean; error: string };

chrome.runtime.onMessage.addListener((msg: SaveRequest, _sender, sendResponse: (r: SaveResult) => void) => {
  if (msg?.type !== 'kw-save') return false;
  void (async () => {
    await badge(msg.tabId, '…', '#5c564e');
    try {
      const r = await saveItem(msg.body);
      await badge(msg.tabId, r.duplicateOf ? '2×' : '✓', '#15803d');
      sendResponse({ ok: true, item: r.item, duplicate: Boolean(r.duplicateOf) });
    } catch (err) {
      await badge(msg.tabId, '!', '#b91c1c');
      sendResponse({ ok: false, auth: err instanceof AuthError, error: (err as Error).message });
    }
    setTimeout(() => void badge(msg.tabId, '', '#5c564e'), 2500);
  })();
  return true; // keep the channel open for the async reply
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'quick-save') void withFeedback(tab?.id, () => savePage(tab));
});

async function savePage(tab: chrome.tabs.Tab | undefined): Promise<boolean> {
  if (!isSavableUrl(tab?.url)) throw new Error('This page can’t be saved');
  return isDuplicate(await saveItem({ input: tab.url, title: tab.title }));
}

/** Quotes are kept as notes with the page they came from. */
async function saveSelection(text: string, pageUrl: string | undefined, pageTitle: string | undefined): Promise<boolean> {
  const quote = text.trim().slice(0, 45_000);
  if (!quote) throw new Error('Nothing selected');
  // Wrapping in quotes keeps a selected bare URL from being saved as a link.
  await saveItem({ input: `“${quote}”`, title: pageTitle ? `Quote · ${pageTitle}`.slice(0, 500) : undefined, note: pageUrl });
  return false;
}

/** Uploads the image itself when the browser can read it; otherwise saves its URL. */
async function saveImage(src: string | undefined, pageUrl: string | undefined, pageTitle: string | undefined): Promise<boolean> {
  if (!src) throw new Error('No image found');
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    if (res.ok && blob.type.startsWith('image/') && blob.size <= MAX_IMAGE_BYTES) {
      const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg').replace(/\+.*/, '') || 'png';
      const base = src.startsWith('data:') ? 'image' : decodeURIComponent(new URL(src).pathname.split('/').pop() || 'image');
      const name = base.replace(/\.[a-z0-9]+$/i, '').slice(0, 80) || 'image';
      await uploadFile(blob, `${name}.${ext}`, { title: pageTitle ? `Image · ${pageTitle}` : undefined, note: pageUrl });
      return false;
    }
  } catch (err) {
    if (err instanceof AuthError) throw err;
    // CORS or network: fall through to saving the address.
  }
  if (!isSavableUrl(src)) throw new Error('This image can’t be saved');
  return isDuplicate(await saveItem({ input: src, note: pageUrl }));
}

const isDuplicate = (r: { duplicateOf: unknown }) => Boolean(r.duplicateOf);

async function withFeedback(tabId: number | undefined, run: () => Promise<boolean>): Promise<void> {
  await badge(tabId, '…', '#5c564e');
  try {
    const duplicate = await run();
    await badge(tabId, duplicate ? '2×' : '✓', '#15803d');
  } catch (err) {
    console.warn('[KeepWise]', err);
    await badge(tabId, '!', '#b91c1c');
    if (err instanceof AuthError) {
      const s = await getSettings();
      await chrome.tabs.create({ url: appLink(s, '/login') });
    }
  }
  setTimeout(() => void badge(tabId, '', '#5c564e'), 2500);
}

async function badge(tabId: number | undefined, text: string, color: string): Promise<void> {
  const target = tabId === undefined ? {} : { tabId };
  await chrome.action.setBadgeBackgroundColor({ ...target, color }).catch(() => undefined);
  await chrome.action.setBadgeText({ ...target, text }).catch(() => undefined);
}
