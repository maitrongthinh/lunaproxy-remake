import axios from 'axios';
import * as net from 'net';
import type { FetchedProxy, ProxyFetcherSource, ProxyFetcherFilter } from './proxyFetcherStore';

const PROXYSCRAPE_BASE =
  'https://api.proxyscrape.com/v4/free-proxy-list/get?request=display_proxies&proxy_format=protocolipport&format=json';

// ─── Build proxyscrape URL ───────────────────────────────────────────────────
export function buildProxyScrapeUrl(country: string = 'all', filter?: ProxyFetcherFilter): string {
  let url = PROXYSCRAPE_BASE;
  if (country && country !== 'all') url += `&country=${country.toUpperCase()}`;
  if (filter?.protocols?.length) url += `&protocol=${filter.protocols.join(',')}`;
  if (filter?.anonymity?.length) url += `&anonymity=${filter.anonymity.join(',')}`;
  return url;
}

// ─── Parse proxyscrape JSON ──────────────────────────────────────────────────
function parseProxyScrapeJson(data: any, source?: string): FetchedProxy[] {
  const list: any[] = Array.isArray(data?.proxies) ? data.proxies : [];
  return list
    .filter(p => p && p.ip && p.port && p.protocol)
    .map(p => ({
      proxy: p.proxy || `${p.protocol}://${p.ip}:${p.port}`,
      protocol: (p.protocol || 'http').toLowerCase(),
      ip: p.ip,
      port: Number(p.port),
      anonymity: p.anonymity,
      uptime: typeof p.uptime === 'number' ? p.uptime : undefined,
      avgTimeout: typeof p.average_timeout === 'number' ? p.average_timeout : undefined,
      country: p.ip_data?.country,
      city: p.ip_data?.city,
      isp: p.ip_data?.isp,
      ssl: Boolean(p.ssl),
      source: source || 'proxyscrape',
      testStatus: 'pending' as const,
    }));
}

// ─── Parse plain text (one proxy per line) ──────────────────────────────────
function parsePlainText(text: string, source?: string): FetchedProxy[] {
  const results: FetchedProxy[] = [];
  for (const line of text.split('\n')) {
    const raw = line.trim();
    if (!raw || raw.startsWith('#')) continue;
    try {
      let url = raw.includes('://') ? raw : `http://${raw}`;
      const parsed = new URL(url);
      const protocol = parsed.protocol.replace(':', '').toLowerCase();
      const ip = parsed.hostname;
      const port = parseInt(parsed.port || (protocol === 'https' ? '443' : '80'));
      if (!ip || !port) continue;
      results.push({
        proxy: `${protocol}://${ip}:${port}`,
        protocol, ip, port,
        source: source || 'manual',
        testStatus: 'pending',
      });
    } catch { /* skip malformed */ }
  }
  return results;
}

// ─── Parse CSV ───────────────────────────────────────────────────────────────
function parseCsv(text: string, source?: string): FetchedProxy[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  // detect header
  const header = lines[0].toLowerCase().split(/[,;]/);
  const ipIdx = header.findIndex(h => h.includes('ip'));
  const portIdx = header.findIndex(h => h.includes('port'));
  const protocolIdx = header.findIndex(h => h.includes('proto'));
  const start = ipIdx >= 0 ? 1 : 0;
  const results: FetchedProxy[] = [];
  for (let i = start; i < lines.length; i++) {
    const cols = lines[i].split(/[,;]/);
    if (ipIdx >= 0 && portIdx >= 0) {
      const ip = cols[ipIdx]?.trim();
      const port = parseInt(cols[portIdx]?.trim() || '0');
      const protocol = (protocolIdx >= 0 ? cols[protocolIdx]?.trim() : 'http') || 'http';
      if (!ip || !port) continue;
      results.push({ proxy: `${protocol}://${ip}:${port}`, protocol, ip, port, source: source || 'csv', testStatus: 'pending' });
    } else {
      // fallback: treat each column as ip:port
      for (const col of cols) {
        const [ip, portStr] = col.trim().split(':');
        const port = parseInt(portStr || '0');
        if (ip && port) {
          results.push({ proxy: `http://${ip}:${port}`, protocol: 'http', ip, port, source: source || 'csv', testStatus: 'pending' });
        }
      }
    }
  }
  return results;
}

// ─── Auto detect format and parse ───────────────────────────────────────────
export function parseProxyText(text: string, source?: string): FetchedProxy[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  // try JSON first
  try {
    const data = JSON.parse(trimmed);
    if (Array.isArray(data?.proxies) || Array.isArray(data)) {
      return parseProxyScrapeJson(Array.isArray(data) ? { proxies: data } : data, source);
    }
    // array of strings
    if (Array.isArray(data)) return parsePlainText(data.join('\n'), source);
  } catch { /* not json */ }
  // try CSV
  if (trimmed.includes(',') && !trimmed.includes('://')) return parseCsv(trimmed, source);
  // plain text
  return parsePlainText(trimmed, source);
}

// ─── Fetch proxies from a source ─────────────────────────────────────────────
export async function fetchFromSource(
  src: ProxyFetcherSource,
  filter?: ProxyFetcherFilter,
  countryOverride?: string,
): Promise<FetchedProxy[]> {
  if (src.type === 'single') {
    const raw = (src.singleProxy || '').trim();
    if (!raw) return [];
    return parsePlainText(raw, 'single');
  }

  if (src.type === 'manual') {
    return parseProxyText(src.rawContent || '', src.name);
  }

  let url: string;
  if (src.type === 'proxyscrape') {
    url = buildProxyScrapeUrl(countryOverride || src.country || 'all', filter);
  } else {
    url = src.url || '';
  }
  if (!url) return [];

  try {
    console.log(`[ProxyFetcher] Fetching from: ${url}`);
    const resp = await axios.get(url, { timeout: 20000 });
    const data = resp.data;
    if (typeof data === 'string') {
      return parseProxyText(data, src.name);
    }
    return parseProxyScrapeJson(data, src.name);
  } catch (err) {
    console.warn(`[ProxyFetcher] Fetch failed for source "${src.name}":`, err instanceof Error ? err.message : err);
    return [];
  }
}

// ─── Apply filters ───────────────────────────────────────────────────────────
export function applyFilter(proxies: FetchedProxy[], filter: ProxyFetcherFilter): FetchedProxy[] {
  return proxies.filter(p => {
    if (filter.protocols.length && !filter.protocols.includes(p.protocol)) return false;
    if (filter.anonymity.length && p.anonymity && !filter.anonymity.includes(p.anonymity.toLowerCase())) return false;
    if (filter.minUptime > 0 && p.uptime != null && p.uptime < filter.minUptime) return false;
    if (filter.maxTimeout > 0 && p.avgTimeout != null && p.avgTimeout > filter.maxTimeout) return false;
    return true;
  });
}

// ─── Deduplicate by ip:port ──────────────────────────────────────────────────
export function deduplicateProxies(proxies: FetchedProxy[]): FetchedProxy[] {
  const seen = new Set<string>();
  return proxies.filter(p => {
    const key = `${p.ip}:${p.port}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ─── Score proxy (higher = better) ──────────────────────────────────────────
export function scoreProxy(p: FetchedProxy): number {
  let score = 0;
  if (p.uptime != null) score += p.uptime * 2;                          // uptime weight
  if (p.avgTimeout != null) score -= p.avgTimeout / 1000;               // penalize slow
  if (p.testLatency != null) score -= p.testLatency / 200;              // penalize latency
  if (p.anonymity === 'elite') score += 20;
  else if (p.anonymity === 'anonymous') score += 10;
  if (p.testStatus === 'ok') score += 50;
  else if (p.testStatus === 'fail') score -= 100;
  if (p.ssl) score += 5;
  return score;
}

// ─── Test a single HTTP proxy ─────────────────────────────────────────────────
async function testHttpProxy(
  proxyUrl: string,
  testUrl: string,
  timeoutMs: number,
): Promise<{ ok: boolean; ip?: string; latency?: number; error?: string }> {
  const start = Date.now();
  try {
    const parsed = new URL(proxyUrl);
    const resp = await axios.get(testUrl, {
      timeout: timeoutMs,
      proxy: {
        host: parsed.hostname,
        port: parseInt(parsed.port),
        protocol: parsed.protocol,
      },
    });
    const latency = Date.now() - start;
    const ip = resp.data?.ip || '';
    return { ok: true, ip, latency };
  } catch (err) {
    return { ok: false, latency: Date.now() - start, error: err instanceof Error ? err.message : String(err) };
  }
}

// ─── Test a SOCKS proxy via TCP connect ──────────────────────────────────────
async function testSocksProxy(
  proxyUrl: string,
  timeoutMs: number,
): Promise<{ ok: boolean; latency?: number; error?: string }> {
  return new Promise(resolve => {
    const start = Date.now();
    try {
      const parsed = new URL(proxyUrl);
      const host = parsed.hostname;
      const port = parseInt(parsed.port);
      if (!host || !port) { resolve({ ok: false, error: 'Invalid proxy URL' }); return; }

      const socket = net.createConnection({ host, port, timeout: timeoutMs });
      socket.once('connect', () => {
        const latency = Date.now() - start;
        socket.destroy();
        resolve({ ok: true, latency });
      });
      socket.once('timeout', () => {
        socket.destroy();
        resolve({ ok: false, latency: Date.now() - start, error: 'TCP timeout' });
      });
      socket.once('error', err => {
        resolve({ ok: false, latency: Date.now() - start, error: err.message });
      });
    } catch (err) {
      resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}

// ─── Test a single proxy (auto detect protocol) ─────────────────────────────
export async function testProxy(
  proxyUrl: string,
  testUrl: string = 'https://api.ipify.org?format=json',
  timeoutMs: number = 8000,
): Promise<{ ok: boolean; ip?: string; latency?: number; error?: string }> {
  const protocol = proxyUrl.split('://')[0]?.toLowerCase() || 'http';
  if (protocol === 'http' || protocol === 'https') {
    return testHttpProxy(proxyUrl, testUrl, timeoutMs);
  }
  // SOCKS — TCP check only
  return testSocksProxy(proxyUrl, timeoutMs);
}

// ─── Batch test with concurrency limit ──────────────────────────────────────
export async function testProxiesBatch(
  proxies: FetchedProxy[],
  testUrl: string,
  timeoutMs: number,
  concurrency: number,
  onProgress?: (proxy: string, result: { ok: boolean; ip?: string; latency?: number; error?: string }) => void,
): Promise<FetchedProxy[]> {
  const results = [...proxies];
  const queue = proxies.map((_, i) => i);

  async function worker() {
    while (queue.length) {
      const idx = queue.shift()!;
      const p = results[idx];
      results[idx] = { ...p, testStatus: 'testing' };
      const res = await testProxy(p.proxy, testUrl, timeoutMs);
      results[idx] = {
        ...results[idx],
        testStatus: res.ok ? 'ok' : 'fail',
        testLatency: res.latency,
        testIp: res.ip,
        testError: res.error,
        testedAt: Date.now(),
      };
      onProgress?.(p.proxy, res);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, proxies.length) }, () => worker()));
  return results;
}

// ─── Sort by score descending ────────────────────────────────────────────────
export function sortByScore(proxies: FetchedProxy[]): FetchedProxy[] {
  return [...proxies].sort((a, b) => scoreProxy(b) - scoreProxy(a));
}
