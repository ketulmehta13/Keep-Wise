// KeepWise extension: opens the KeepWise "Save" window for the page, a link, an image or
// selected text. It never sees your password or a token: the window uses your normal
// KeepWise sign-in, exactly like the website.
importScripts('config.js');

async function baseUrl() {
  const { serverUrl } = await chrome.storage.sync.get('serverUrl');
  return (serverUrl || self.KEEPWISE_DEFAULT_URL).replace(/\/+$/, '');
}

const isWeb = (url) => /^https?:\/\//i.test(url || '');

async function openClip(page) {
  const u = new URL('/app/clip', await baseUrl());
  if (isWeb(page.url)) u.searchParams.set('url', page.url);
  if (page.title) u.searchParams.set('title', String(page.title).slice(0, 500));
  if (page.text) u.searchParams.set('text', String(page.text).trim().slice(0, 4000));
  const width = 480;
  const height = 680;
  let position = {};
  try {
    const win = await chrome.windows.getCurrent();
    position = { left: Math.max(0, (win.left ?? 0) + (win.width ?? width) - width - 24), top: (win.top ?? 0) + 72 };
  } catch {
    // No current window (rare): let the browser place it.
  }
  await chrome.windows.create({ url: u.toString(), type: 'popup', width, height, ...position });
}

async function selectedText(tabId) {
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: () => String(getSelection() || '') });
    return res?.result || '';
  } catch {
    return ''; // Browser pages (chrome://, the Web Store) can't be read.
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  openClip({ url: tab.url, title: tab.title, text: tab.id ? await selectedText(tab.id) : '' });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'page', title: 'Save page to KeepWise', contexts: ['page'] });
    chrome.contextMenus.create({ id: 'link', title: 'Save link to KeepWise', contexts: ['link'] });
    chrome.contextMenus.create({ id: 'image', title: 'Save image to KeepWise', contexts: ['image'] });
    chrome.contextMenus.create({ id: 'selection', title: 'Save “%s” to KeepWise', contexts: ['selection'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  switch (info.menuItemId) {
    case 'link':
      return openClip({ url: info.linkUrl, title: info.selectionText || '' });
    case 'image':
      return openClip({ url: info.srcUrl, title: tab?.title });
    case 'selection':
      return openClip({ url: tab?.url, title: tab?.title, text: info.selectionText });
    default:
      return openClip({ url: tab?.url, title: tab?.title });
  }
});
