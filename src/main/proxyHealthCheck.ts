import { getProxyFetcherConfig, getProxyFetcherProxies, setProxyFetcherProxies } from './proxyFetcherStore';
import { testProxy, fetchFromSource, sortByScore } from './proxyFetcher';
import { getNetworkProfiles, upsertNetworkProfile } from '../runtime/networkProfiles';
import { getWorkers } from '../modules/workers';

let healthCheckTimer: ReturnType<typeof setInterval> | null = null;

export function startProxyHealthCheck(): void {
  stopProxyHealthCheck();
  const cfg = getProxyFetcherConfig();
  if (!cfg.healthCheckEnabled) return;

  const intervalMs = (cfg.healthCheckIntervalMin || 10) * 60 * 1000;
  console.log(`[ProxyHealthCheck] Starting with interval ${cfg.healthCheckIntervalMin}min`);
  healthCheckTimer = setInterval(() => {
    runProxyHealthCheck().catch(err => {
      console.error('[ProxyHealthCheck] Error:', err instanceof Error ? err.message : err);
    });
  }, intervalMs);
}

export function stopProxyHealthCheck(): void {
  if (healthCheckTimer) {
    clearInterval(healthCheckTimer);
    healthCheckTimer = null;
  }
}

export async function runProxyHealthCheck(): Promise<{ checked: number; dead: number; replaced: number; errors: string[] }> {
  const cfg = getProxyFetcherConfig();
  const profiles = getNetworkProfiles();
  const poolProfiles = profiles.filter(p => p.id.startsWith(cfg.profileNamePrefix || 'pool-proxy') && p.proxyUrl);

  if (poolProfiles.length === 0) {
    return { checked: 0, dead: 0, replaced: 0, errors: [] };
  }

  console.log(`[ProxyHealthCheck] Checking ${poolProfiles.length} pool proxies...`);
  const errors: string[] = [];
  let dead = 0;
  let replaced = 0;

  for (const profile of poolProfiles) {
    if (!profile.proxyUrl) continue;

    try {
      const result = await testProxy(profile.proxyUrl, cfg.testUrl, cfg.testTimeoutMs);
      if (!result.ok) {
        dead++;
        console.log(`[ProxyHealthCheck] Dead proxy: ${profile.proxyUrl} (${profile.id})`);
        const replacement = await findReplacementProxy(profile.proxyUrl, cfg);
        if (replacement) {
          upsertNetworkProfile({
            ...profile,
            proxyUrl: replacement.proxy,
            name: profile.name.replace(/https?:\/\/[^ ]+/, replacement.proxy),
            lastVerifiedAt: undefined,
            lastVerifiedIp: undefined,
          });
          replaced++;
          console.log(`[ProxyHealthCheck] Replaced ${profile.proxyUrl} -> ${replacement.proxy} (latency: ${replacement.testLatency}ms)`);
        } else {
          errors.push(`No replacement found for ${profile.id}`);
          console.warn(`[ProxyHealthCheck] No replacement found for ${profile.id}`);
        }
      }
    } catch (err) {
      errors.push(`Error checking ${profile.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log(`[ProxyHealthCheck] Done. checked=${poolProfiles.length} dead=${dead} replaced=${replaced}`);
  return { checked: poolProfiles.length, dead, replaced, errors };
}

async function findReplacementProxy(
  deadProxyUrl: string,
  cfg: ReturnType<typeof getProxyFetcherConfig>,
): Promise<{ proxy: string; testLatency?: number } | null> {
  // Get already-used proxy URLs
  const usedUrls = new Set(
    getNetworkProfiles()
      .filter(p => p.proxyUrl)
      .map(p => p.proxyUrl!),
  );

  // Fetch fresh proxies from sources
  const allSources = cfg.sources.filter(s => s.enabled);
  if (allSources.length === 0) return null;

  let candidates: Awaited<ReturnType<typeof fetchFromSource>> = [];
  for (const src of allSources) {
    const fetched = await fetchFromSource(src, cfg.filter);
    candidates.push(...fetched);
  }

  // Deduplicate and filter out already-used proxies
  const seen = new Set<string>();
  candidates = candidates.filter(p => {
    if (usedUrls.has(p.proxy)) return false;
    if (seen.has(p.proxy)) return false;
    seen.add(p.proxy);
    return true;
  });

  if (candidates.length === 0) return null;

  // Test top candidates (limit to 10 for speed)
  const toTest = candidates.slice(0, 10);
  const tested = await Promise.all(
    toTest.map(async p => {
      const res = await testProxy(p.proxy, cfg.testUrl, cfg.testTimeoutMs);
      return { ...p, testStatus: res.ok ? 'ok' as const : 'fail' as const, testLatency: res.latency, testIp: res.ip };
    }),
  );

  // Pick best OK proxy by latency
  const okProxies = tested.filter(p => p.testStatus === 'ok');
  if (okProxies.length === 0) return null;

  okProxies.sort((a, b) => (a.testLatency ?? Infinity) - (b.testLatency ?? Infinity));
  return { proxy: okProxies[0].proxy, testLatency: okProxies[0].testLatency };
}
