/**
 * Site content an admin edits in Admin → Site content (footer, announcement bar).
 * Shapes mirror backend/src/modules/siteContent/siteContent.schema.ts.
 */
export interface FooterLink {
  label: string;
  url: string;
}
export interface FooterColumn {
  title: string;
  links: FooterLink[];
}
export interface FooterContent {
  tagline: string;
  /** Headed link columns (Product, Help, Social…). */
  columns: FooterColumn[];
  /** Small links on the bottom row, beside the copyright. */
  links: FooterLink[];
  /** `{year}` becomes the current year. */
  copyright: string;
}
export type AnnouncementTone = 'info' | 'warning';
export interface AnnouncementContent {
  enabled: boolean;
  message: string;
  tone: AnnouncementTone;
  linkLabel: string;
  linkUrl: string;
}
export interface SiteContent {
  footer: FooterContent;
  announcement: AnnouncementContent;
}
export type SiteBlockKey = keyof SiteContent;

export const MAX_FOOTER_LINKS = 8;
export const MAX_FOOTER_COLUMNS = 4;
export const MAX_COLUMN_LINKS = 6;

export const DEFAULT_SITE_CONTENT: SiteContent = {
  footer: {
    tagline: 'Save anything. Find it fast.',
    columns: [
      {
        title: 'Product',
        links: [
          { label: 'Your library', url: '/app' },
          { label: 'Collections', url: '/app/collections' },
          { label: 'Create account', url: '/register' },
        ],
      },
      {
        title: 'Help',
        links: [
          { label: 'Sign in', url: '/login' },
          { label: 'Forgot password', url: '/forgot-password' },
          { label: 'Privacy policy', url: '/privacy' },
        ],
      },
    ],
    links: [{ label: 'Privacy', url: '/privacy' }],
    copyright: '© {year} KeepWise',
  },
  announcement: { enabled: false, message: '', tone: 'info', linkLabel: '', linkUrl: '' },
};

const SAFE_URL = /^(https:\/\/[^\s<>"']+|mailto:[^\s<>"']+|\/(?!\/)[^\s<>"']*)$/i;

/** Same rule as the server: https:, mailto: or a path on this site. Never javascript:. */
export const isSafeUrl = (url: string) => SAFE_URL.test(url.trim());

/** A path on this site (opened with the router) rather than an outside address. */
export const isInternalUrl = (url: string) => url.startsWith('/') && !url.startsWith('//');

export const fillYear = (text: string, now = new Date()) => text.replaceAll('{year}', String(now.getFullYear()));

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

/**
 * Whatever the server sent, made safe to render: missing or odd fields fall back to the
 * defaults and unsafe links are dropped, so a bad save can never break the page.
 */
export function normalizeSiteContent(raw: unknown): SiteContent {
  const src = isObj(raw) ? raw : {};
  const f = isObj(src.footer) ? src.footer : {};
  const a = isObj(src.announcement) ? src.announcement : {};
  const d = DEFAULT_SITE_CONTENT;
  const cleanLinks = (raw: unknown[], max: number) =>
    raw
      .filter(isObj)
      .map((l) => ({ label: str(l.label, '').trim(), url: str(l.url, '').trim() }))
      .filter((l) => l.label && isSafeUrl(l.url))
      .slice(0, max);
  const links = Array.isArray(f.links) ? cleanLinks(f.links, MAX_FOOTER_LINKS) : d.footer.links;
  const columns = Array.isArray(f.columns)
    ? f.columns
        .filter(isObj)
        .map((c) => ({ title: str(c.title, '').trim(), links: Array.isArray(c.links) ? cleanLinks(c.links, MAX_COLUMN_LINKS) : [] }))
        .filter((c) => c.title)
        .slice(0, MAX_FOOTER_COLUMNS)
    : d.footer.columns;
  const linkUrl = str(a.linkUrl, '');
  const linkOk = linkUrl !== '' && isSafeUrl(linkUrl);
  const message = str(a.message, '').trim();
  return {
    footer: { tagline: str(f.tagline, d.footer.tagline), columns, links, copyright: str(f.copyright, d.footer.copyright) },
    announcement: {
      enabled: a.enabled === true && message !== '',
      message,
      tone: a.tone === 'warning' ? 'warning' : 'info',
      linkLabel: linkOk ? str(a.linkLabel, '') : '',
      linkUrl: linkOk ? linkUrl : '',
    },
  };
}

/** Short stable id for an announcement, so dismissing one doesn't hide the next. */
export function announcementId(a: Pick<AnnouncementContent, 'message' | 'linkUrl'>): string {
  let h = 0;
  for (const ch of `${a.message}\u0000${a.linkUrl}`) h = (Math.imul(31, h) + ch.codePointAt(0)!) | 0;
  return (h >>> 0).toString(36);
}

/** Field errors from the editor, keyed like the server's (`links.0.url`). Empty when it can be saved. */
export function footerErrors(f: FooterContent): Record<string, string> {
  const errors: Record<string, string> = {};
  if (f.tagline.length > 160) errors.tagline = 'Keep it under 160 characters';
  if (f.copyright.length > 100) errors.copyright = 'Keep it under 100 characters';
  if (f.links.length > MAX_FOOTER_LINKS) errors.links = `At most ${MAX_FOOTER_LINKS} links`;
  if (f.columns.length > MAX_FOOTER_COLUMNS) errors.columns = `At most ${MAX_FOOTER_COLUMNS} columns`;
  const checkLinks = (links: FooterLink[], prefix: string) =>
    links.forEach((l, i) => {
      if (!l.label.trim()) errors[`${prefix}.${i}.label`] = 'Give the link a label';
      else if (l.label.length > 40) errors[`${prefix}.${i}.label`] = 'Keep it under 40 characters';
      if (!isSafeUrl(l.url)) errors[`${prefix}.${i}.url`] = 'Use https://…, mailto:… or a path like /privacy';
    });
  checkLinks(f.links, 'links');
  f.columns.forEach((c, i) => {
    if (!c.title.trim()) errors[`columns.${i}.title`] = 'Give the column a heading';
    else if (c.title.length > 40) errors[`columns.${i}.title`] = 'Keep it under 40 characters';
    if (c.links.length > MAX_COLUMN_LINKS) errors[`columns.${i}.links`] = `At most ${MAX_COLUMN_LINKS} links`;
    checkLinks(c.links, `columns.${i}.links`);
  });
  return errors;
}

export function announcementErrors(a: AnnouncementContent): Record<string, string> {
  const errors: Record<string, string> = {};
  if (a.message.length > 200) errors.message = 'Keep it under 200 characters';
  if (a.enabled && !a.message.trim()) errors.message = 'Write a message before turning the bar on';
  if (a.linkUrl && !isSafeUrl(a.linkUrl)) errors.linkUrl = 'Use https://…, mailto:… or a path like /privacy';
  if (!a.linkLabel.trim() !== !a.linkUrl.trim()) errors[a.linkUrl ? 'linkLabel' : 'linkUrl'] = 'A link needs both a label and an address';
  return errors;
}
