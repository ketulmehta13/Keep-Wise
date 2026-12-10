// "Save from your browser": the bookmarklet and the popup URL the extension also opens.

export const CLIP_PATH = '/app/clip';
const MAX_TEXT = 4000;

/** The popup URL for a page (and any selected text). */
export function clipUrl(origin: string, page: { url?: string; title?: string; text?: string }): string {
  const u = new URL(CLIP_PATH, origin);
  if (page.url) u.searchParams.set('url', page.url);
  if (page.title) u.searchParams.set('title', page.title.slice(0, 500));
  if (page.text) u.searchParams.set('text', page.text.slice(0, MAX_TEXT));
  return u.toString();
}

/**
 * A one-line `javascript:` bookmark that opens the KeepWise popup for the current page,
 * with any selected text as the note. Falls back to a normal tab if popups are blocked.
 */
export function bookmarkletCode(origin: string): string {
  const base = JSON.stringify(new URL(CLIP_PATH, origin).toString());
  return (
    'javascript:(()=>{' +
    `const u=new URL(${base});` +
    'u.searchParams.set("url",location.href);' +
    'u.searchParams.set("title",document.title.slice(0,500));' +
    `const s=String(getSelection()||"").trim().slice(0,${MAX_TEXT});` +
    'if(s)u.searchParams.set("text",s);' +
    'const w=open(u,"keepwise","popup,width=480,height=680");' +
    'if(!w)location.href=u;' +
    '})()'
  );
}
