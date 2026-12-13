import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  'metadata.goog',
]);

function ipv4ToLong(ip) {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

function inCidr(ip, baseIp, maskBits) {
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipv4ToLong(ip) & mask) === (ipv4ToLong(baseIp) & mask);
}

export function isPrivateOrBlockedIp(rawIp) {
  let ip = (rawIp || '').trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }

  const version = net.isIP(ip);
  if (version === 4) {
    const blockedRanges = [
      ['0.0.0.0', 8],      // "this" network
      ['10.0.0.0', 8],     // RFC1918
      ['100.64.0.0', 10],  // CGNAT
      ['127.0.0.0', 8],    // loopback
      ['169.254.0.0', 16], // link-local & cloud metadata
      ['172.16.0.0', 12],  // RFC1918
      ['192.0.0.0', 24],   // IETF protocol assignments
      ['192.0.2.0', 24],   // TEST-NET-1
      ['192.168.0.0', 16], // RFC1918
      ['198.18.0.0', 15],  // benchmark
      ['198.51.100.0', 24],
      ['203.0.113.0', 24],
      ['224.0.0.0', 4],    // multicast
      ['240.0.0.0', 4],    // reserved
    ];
    return blockedRanges.some(([base, bits]) => inCidr(ip, base, bits));
  }

  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    // Unique local (fc00::/7) and link-local (fe80::/10) and multicast (ff00::/8)
    if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb') || ip.startsWith('ff')) {
      return true;
    }
    return false;
  }

  return true;
}

export function validateUrlSyntax(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('URL is required.');
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const withScheme = hasScheme ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`Invalid URL syntax: "${rawUrl}"`);
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`Blocked URL protocol "${parsed.protocol}". Only http and https are allowed.`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error(`Blocked internal/localhost hostname: "${hostname}"`);
  }

  if (!net.isIP(hostname) && !hostname.includes('.')) {
    throw new Error(`Blocked non-public single-label hostname: "${hostname}"`);
  }

  if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
    throw new Error(`Blocked private or loopback IP address: "${hostname}"`);
  }

  return parsed;
}

export async function assertSafePublicUrl(rawUrl) {
  const parsed = validateUrlSyntax(rawUrl);
  const hostname = parsed.hostname.toLowerCase();

  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error(`Blocked private IP target: ${hostname}`);
    }
    return parsed.toString();
  }

  let records;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch (err) {
    throw new Error(`DNS resolution failed for "${hostname}": ${err.message}`);
  }

  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for "${hostname}"`);
  }

  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error(`SSRF protection blocked "${hostname}" resolving to private IP ${rec.address}`);
    }
  }

  return parsed.toString();
}

