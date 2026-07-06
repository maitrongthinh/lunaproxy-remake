import fs from 'fs';
import path from 'path';

export interface ProxyFetcherSource {
  id: string;
  type: 'proxyscrape' | 'url' | 'manual' | 'single';
  name: string;
  enabled: boolean;
  /** proxyscrape country code, e.g. "vn", "all" */
  country?: string;
  /** custom fetch URL (for type=url or proxyscrape override) */
  url?: string;
  /** raw text/json/csv content (for type=manual) */
  rawContent?: string;
  /** single proxy string e.g. "socks5://1.2.3.4:1080" (for type=single) */
  singleProxy?: string;
}

export interface ProxyFetcherFilter {
  protocols: string[];        // [] = all
  anonymity: string[];        // [] = all
  minUptime: number;          // 0–100
  maxTimeout: number;         // ms, 0 = no limit
  maxLatency: number;         // ms, 0 = no limit
}

export interface ProxyFetcherConfig {
  enabled: boolean;
  sources: ProxyFetcherSource[];
  filter: ProxyFetcherFilter;
  /** auto-test after fetch */
  autoTest: boolean;
  /** test URL used to verify proxies */
  testUrl: string;
  /** test timeout in ms */
  testTimeoutMs: number;
  /** max concurrent test workers */
  testConcurrency: number;
  /** how many top proxies to keep as Network Profiles */
  topN: number;
  /** auto-refresh: replace dead profiles */
  autoRefresh: boolean;
  /** name prefix for imported profiles */
  profileNamePrefix: string;
  /** last fetch time */
  lastFetchedAt?: number;
  /** enable periodic proxy health check */
  healthCheckEnabled: boolean;
  /** health check interval in minutes */
  healthCheckIntervalMin: number;
}

export interface FetchedProxy {
  proxy: string;           // e.g. "socks5://1.2.3.4:1080"
  protocol: string;
  ip: string;
  port: number;
  anonymity?: string;
  uptime?: number;
  avgTimeout?: number;
  country?: string;
  city?: string;
  isp?: string;
  ssl?: boolean;
  source?: string;
  /** Test result fields - populated after test */
  testStatus?: 'pending' | 'testing' | 'ok' | 'fail';
  testLatency?: number;
  testIp?: string;
  testError?: string;
  testedAt?: number;
}

const DATA_PATH = path.join(process.cwd(), 'data', 'proxy-fetcher.json');

const DEFAULT_CONFIG: ProxyFetcherConfig = {
  enabled: true,
  sources: [
    {
      id: 'proxyscrape-vn',
      type: 'proxyscrape',
      name: 'ProxyScrape — Vietnam (Elite)',
      enabled: true,
      country: 'vn',
    },
    {
      id: 'proxyscrape-global',
      type: 'proxyscrape',
      name: 'ProxyScrape — Global (Elite)',
      enabled: false,
      country: 'all',
    },
  ],
  filter: {
    protocols: [],
    anonymity: ['elite', 'anonymous'],
    minUptime: 50,
    maxTimeout: 10000,
    maxLatency: 5000,
  },
  autoTest: true,
  testUrl: 'https://api.ipify.org?format=json',
  testTimeoutMs: 8000,
  testConcurrency: 10,
  topN: 20,
  autoRefresh: true,
  profileNamePrefix: 'pool-proxy',
  healthCheckEnabled: true,
  healthCheckIntervalMin: 10,
};

export interface ProxyFetcherStore {
  config: ProxyFetcherConfig;
  proxies: FetchedProxy[];
}

let store: ProxyFetcherStore = {
  config: DEFAULT_CONFIG,
  proxies: [],
};

function loadStore(): void {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(DATA_PATH)) {
      const raw = fs.readFileSync(DATA_PATH, 'utf8');
      const parsed = JSON.parse(raw) as ProxyFetcherStore;
      store = {
        config: { ...DEFAULT_CONFIG, ...parsed.config,
          filter: { ...DEFAULT_CONFIG.filter, ...(parsed.config?.filter || {}) },
          sources: parsed.config?.sources ?? DEFAULT_CONFIG.sources,
        },
        proxies: parsed.proxies ?? [],
      };
    }
  } catch (err) {
    console.warn('[ProxyFetcher] Failed to load store:', err);
  }
}

function saveStore(): void {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.warn('[ProxyFetcher] Failed to save store:', err);
  }
}

loadStore();

export function getProxyFetcherConfig(): ProxyFetcherConfig {
  return { ...store.config };
}

export function updateProxyFetcherConfig(partial: Partial<ProxyFetcherConfig>): ProxyFetcherConfig {
  store.config = { ...store.config, ...partial,
    filter: { ...store.config.filter, ...(partial.filter || {}) },
    sources: partial.sources ?? store.config.sources,
  };
  saveStore();
  return store.config;
}

export function getProxyFetcherProxies(): FetchedProxy[] {
  return [...store.proxies];
}

export function setProxyFetcherProxies(proxies: FetchedProxy[]): void {
  store.proxies = proxies;
  store.config.lastFetchedAt = Date.now();
  saveStore();
}

export function updateProxyTestResult(
  proxyStr: string,
  result: Pick<FetchedProxy, 'testStatus' | 'testLatency' | 'testIp' | 'testError' | 'testedAt'>
): void {
  const idx = store.proxies.findIndex(p => p.proxy === proxyStr);
  if (idx >= 0) {
    store.proxies[idx] = { ...store.proxies[idx], ...result };
    saveStore();
  }
}
