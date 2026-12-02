import { assertSafeUrl, isBlockedAddress, safeLookup } from '../src/services/scraper/netguard';
import { safeFetch } from '../src/services/scraper/safeFetch';
import { ScrapeError } from '../src/services/scraper/errors';

describe('isBlockedAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.5.5',
    '192.168.1.1',
    '169.254.169.254', // cloud metadata
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fe80::1',
    'fd00::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    'not-an-ip',
  ])('blocks %s', (ip) => expect(isBlockedAddress(ip)).toBe(true));

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '93.184.216.34', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    'allows public %s',
    (ip) => expect(isBlockedAddress(ip)).toBe(false),
  );
});

describe('assertSafeUrl', () => {
  it.each([
    'file:///etc/passwd',
    'ftp://example.com/x',
    'javascript:alert(1)',
    'http://localhost:4000/api',
    'http://api.localhost/',
    'http://printer.local/',
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://user:pw@example.com/',
    'http://example.com:22/',
    'not a url',
  ])('rejects %s', (url) => {
    expect(() => assertSafeUrl(url)).toThrow(ScrapeError);
  });

  it('accepts ordinary public URLs', () => {
    expect(assertSafeUrl('https://example.com/article?id=1').hostname).toBe('example.com');
    expect(assertSafeUrl('http://example.com:8080/').port).toBe('8080');
  });
});

describe('safeLookup', () => {
  it('refuses hostnames that resolve to loopback', (done) => {
    safeLookup('localhost', {}, (err) => {
      expect(err).toBeTruthy();
      expect((err as NodeJS.ErrnoException).code).toBe('EBLOCKED');
      done();
    });
  });
});

describe('safeFetch', () => {
  it('refuses private targets before making any request', async () => {
    await expect(safeFetch('http://127.0.0.1:8080/', { maxBytes: 1024 })).rejects.toMatchObject({
      name: 'ScrapeError',
      permanent: true,
    });
    await expect(safeFetch('http://169.254.169.254/latest/meta-data/', { maxBytes: 1024 })).rejects.toBeInstanceOf(
      ScrapeError,
    );
  });
});
