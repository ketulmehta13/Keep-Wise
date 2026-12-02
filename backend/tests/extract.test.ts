import { extractArticle, normalizeText } from '../src/services/scraper/extract';

const paragraph = (n: number) =>
  `<p>Paragraph ${n}: React re-renders happen when state or props change. Profiling with the React DevTools shows which components render and why, so you can memoise the expensive ones and keep state close to where it is used.</p>`;

const HTML = `<!doctype html>
<html lang="en">
<head>
  <title>Fallback title | Blog</title>
  <meta property="og:title" content="Optimizing React re-renders">
  <meta property="og:description" content="A practical guide to wasted renders.">
  <meta property="og:site_name" content="Example Blog">
  <meta property="og:image" content="/images/cover.png">
  <meta name="author" content="Ada Lovelace">
  <meta property="article:published_time" content="2026-11-20T10:00:00Z">
  <link rel="icon" href="/favicon-32.png">
</head>
<body>
  <nav>Home · About · Contact</nav>
  <article>
    <h1>Optimizing React re-renders</h1>
    ${Array.from({ length: 8 }, (_, i) => paragraph(i + 1)).join('\n')}
    <p><a href="/related">Related post</a></p>
    <img src="/images/diagram.png" onerror="alert('xss')">
    <script>alert('xss')</script>
    <p onclick="steal()" style="color:red">Click me <a href="javascript:alert(1)">bad link</a></p>
  </article>
  <footer>© Example</footer>
</body>
</html>`;

describe('extractArticle', () => {
  const page = extractArticle(HTML, 'https://blog.example.com/posts/react');

  it('reads Open Graph and standard metadata, resolving relative URLs', () => {
    expect(page).toMatchObject({
      title: 'Optimizing React re-renders',
      description: 'A practical guide to wasted renders.',
      siteName: 'Example Blog',
      author: 'Ada Lovelace',
      lang: 'en',
      coverImage: 'https://blog.example.com/images/cover.png',
      favicon: 'https://blog.example.com/favicon-32.png',
    });
    expect(page.publishedAt?.toISOString()).toBe('2026-11-20T10:00:00.000Z');
  });

  it('extracts the main article text and reading time', () => {
    expect(page.text).toContain('Paragraph 8: React re-renders');
    expect(page.text).not.toContain('Home · About');
    expect(page.wordCount).toBeGreaterThan(250);
    expect(page.readingTimeMin).toBeGreaterThanOrEqual(1);
  });

  it('sanitises article HTML for the reader', () => {
    const html = page.contentHtml ?? '';
    expect(html).toContain('Paragraph 1');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/onerror|onclick|style=/i);
    expect(html).not.toMatch(/javascript:/i);
    expect(html).toMatch(/href="https:\/\/blog\.example\.com\/related"[^>]*target="_blank"/);
    expect(html).toMatch(/rel="noopener noreferrer nofollow"/);
  });

  it('falls back gracefully on minimal pages', () => {
    const minimal = extractArticle('<html><head><title>Just a title</title></head><body>Hi</body></html>', 'https://x.test/');
    expect(minimal.title).toBe('Just a title');
    expect(minimal.favicon).toBe('https://x.test/favicon.ico');
    expect(minimal.text).toBe('Hi');
  });
});

describe('normalizeText', () => {
  it('collapses whitespace but keeps paragraph breaks', () => {
    expect(normalizeText('  a   b \r\n\r\n\r\n\n c  ')).toBe('a b\n\nc');
  });
});
