import dns from 'node:dns';
import net from 'node:net';
import { ScrapeError } from './errors';

/**
 * SSRF protection. The server fetches URLs that users paste, so it must never
 * reach loopback, private networks, link-local / cloud-metadata endpoints
 * (169.254.169.254) or other non-public ranges — directly, via DNS, or via redirects.
 */
// Separate lists: a BlockList also matches IPv4 addresses against IPv6 rules
// (as ::ffff:a.b.c.d), so mixing them would block every IPv4 address.
const blockedV4 = new net.BlockList();
const blockedV6 = new net.BlockList();

const V4_RANGES: Array<[string, number]> = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, incl. cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24], // TEST-NET-3
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
];
const V6_RANGES: Array<[string, number]> = [
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['::ffff:0:0', 96], // IPv4-mapped (checked via their IPv4 form instead)
  ['64:ff9b::', 96], // NAT64
  ['100::', 64], // discard
  ['2001:db8::', 32], // documentation
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
];
for (const [addr, prefix] of V4_RANGES) blockedV4.addSubnet(addr, prefix, 'ipv4');
for (const [addr, prefix] of V6_RANGES) blockedV6.addSubnet(addr, prefix, 'ipv6');

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);
const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

export function isBlockedAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 0) return true;
  if (version === 6) {
    const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return blockedV4.check(mapped[1]!, 'ipv4');
    return blockedV6.check(ip, 'ipv6');
  }
  return blockedV4.check(ip, 'ipv4');
}

/** Validates scheme, port and host *before* any network activity. Returns the parsed URL. */
export function assertSafeUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new ScrapeError('Invalid URL', true);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ScrapeError('Only http(s) URLs can be fetched', true);
  if (url.username || url.password) throw new ScrapeError('URLs with credentials are not allowed', true);
  if (!ALLOWED_PORTS.has(url.port)) throw new ScrapeError(`Port ${url.port} is not allowed`, true);

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new ScrapeError('That address is not reachable from KeepWise', true);
  }
  if (net.isIP(host) && isBlockedAddress(host)) throw new ScrapeError('That address is not reachable from KeepWise', true);
  return url;
}

/** Resolves a hostname and rejects it if *any* address is non-public (defeats mixed A records). */
export async function assertPublicHost(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) throw new ScrapeError('That address is not reachable from KeepWise', true);
    return;
  }
  const addresses = await dns.promises.lookup(host, { all: true }).catch(() => {
    throw new ScrapeError(`Could not resolve ${host}`, true);
  });
  if (!addresses.length || addresses.some((a) => isBlockedAddress(a.address))) {
    throw new ScrapeError('That address is not reachable from KeepWise', true);
  }
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

/**
 * Drop-in for dns.lookup used by the HTTP client at connect time, so the IP that is
 * actually dialled is the one that was checked (prevents DNS-rebinding tricks).
 */
export function safeLookup(hostname: string, options: dns.LookupOptions, callback: LookupCallback): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '');
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((a) => isBlockedAddress(a.address))) {
      const blockedErr = Object.assign(new Error(`Blocked non-public address for ${hostname}`), { code: 'EBLOCKED' });
      return callback(blockedErr, '');
    }
    if (options.all) return callback(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
}
