import React, {useEffect, useState, useCallback} from 'react';
import {useI18n} from '../i18n';
import ProxyPoolManager, {COUNTRY_LIST} from '../components/ProxyPoolManager';

type NetworkProfile = {
  id: string;
  name: string;
  mode: string;
  proxyUrl?: string;
  localAddress?: string;
  expectedIp?: string;
  enabled: boolean;
  verifyIpUrl?: string;
  lastVerifiedIp?: string;
  lastVerifiedAt?: number;
};

type ProviderWorker = {
  id: string;
  providerId: string;
  accountId?: string;
  baseUrl: string;
  enabled: boolean;
  networkProfileId: string;
  maxConcurrentRuns: number;
  expectedIp?: string;
  lastVerifiedIp?: string;
  lastVerifiedAt?: number;
  status?: string;
};

type ProviderListItem = {
  id: string;
  name: string;
  accounts: Array<{ id: string; name: string }>;
};

type TestedProxy = {
  proxy: string;
  ip: string;
  port: number;
  protocol: string;
  latency: number;
  exitIp: string;
  ok: boolean;
  error?: string;
};

export default function NetworkProfiles() {
  const {t} = useI18n();
  const [profiles, setProfiles] = useState<NetworkProfile[]>([]);
  const [workers, setWorkers] = useState<ProviderWorker[]>([]);
  const [providerList, setProviderList] = useState<ProviderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [directIp, setDirectIp] = useState('');
  const [egressEnabled, setEgressEnabled] = useState(false);
  const [showQuickConfig, setShowQuickConfig] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [editingWorker, setEditingWorker] = useState<ProviderWorker | null>(null);
  const [editingProfile, setEditingProfile] = useState<NetworkProfile | null>(null);
  const modalOpen = Boolean(showQuickConfig || editingWorker || editingProfile);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([
      fetch('/api/network-profiles').then(r => r.json()).then(setProfiles).catch(() => {}),
      fetch('/api/workers').then(r => r.json()).then(setWorkers).catch(() => {}),
      fetch('/api/egress/direct-ip').then(r => r.json()).then(d => setDirectIp(d.ip || '')).catch(() => {}),
      fetch('/api/providers/list').then(r => r.json()).then(setProviderList).catch(() => {}),
      fetch('/api/config').then(r => r.json()).then(d => setEgressEnabled(!!d?.settings?.egressIsolation?.enabled)).catch(() => {}),
    ]);
    setLoading(false);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function deleteWorker(id: string) {
    await fetch(`/api/workers/${id}`, {method: 'DELETE'});
    loadAll();
  }

  async function verifyWorker(id: string) {
    await fetch(`/api/workers/${id}/verify-ip`, {method: 'POST'});
    loadAll();
  }

  async function verifyAllWorkers() {
    await fetch('/api/workers/verify-all', {method: 'POST'});
    loadAll();
  }

  async function saveWorker(w: ProviderWorker) {
    const method = workers.find(x => x.id === w.id) ? 'PUT' : 'POST';
    const url = method === 'PUT' ? `/api/workers/${w.id}` : '/api/workers';
    await fetch(url, {method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify(w)});
    setEditingWorker(null);
    loadAll();
  }

  async function deleteProfile(id: string) {
    await fetch(`/api/network-profiles/${id}`, {method: 'DELETE'});
    loadAll();
  }

  async function saveProfile(p: NetworkProfile) {
    const method = profiles.find(x => x.id === p.id) ? 'PUT' : 'POST';
    const url = method === 'PUT' ? `/api/network-profiles/${p.id}` : '/api/network-profiles';
    await fetch(url, {method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify(p)});
    setEditingProfile(null);
    loadAll();
  }

  function statusClass(s?: string) {
    if (s === 'healthy' || s === 'active') return 'status-alive';
    if (s === 'offline' || s === 'ip-mismatch' || s === 'disabled' || s === 'error') return 'status-dead';
    return 'status-warn';
  }

  function providerName(id: string) {
    return providerList.find(p => p.id === id)?.name || id;
  }

  function profileForWorker(w: ProviderWorker) {
    return profiles.find(p => p.id === w.networkProfileId);
  }

  return (
    <section aria-labelledby="np-title" className={`page-panel${modalOpen ? ' modal-open' : ''}`}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{t('network.eyebrow')}</p>
          <h2 id="np-title">{t('network.title')}</h2>
        </div>
        <div className="action-row">
          <span className="muted" style={{fontSize: '0.85em', marginRight: 12}}>
            {t('label.directIp')}: <strong>{directIp || '...'}</strong>
          </span>
          <button onClick={() => setShowQuickConfig(true)}>{t('network.quickSetup')}</button>
          <button className="secondary" onClick={verifyAllWorkers}>{t('network.verifyAll')}</button>
          <button className="secondary" onClick={loadAll}>{t('common.refresh')}</button>
        </div>
      </div>

      {/* Egress Isolation Warning */}
      {!egressEnabled && workers.length > 0 && (
        <div style={{
          padding: '14px 18px', marginBottom: 16, borderRadius: 8,
          background: 'rgba(240,68,56,0.1)',
          border: '1px solid rgba(240,68,56,0.3)',
          color: 'var(--color-danger)',
          display: 'flex', alignItems: 'flex-start', gap: 12,
        }}>
          <span style={{fontSize: '1.2em', lineHeight: 1}}>&#9888;</span>
          <div>
            <strong>{t('network.egressWarningTitle')}</strong>
            <p style={{margin: '4px 0 0', fontSize: '0.9em', color: 'var(--text-secondary)'}}>
              {t('network.egressWarningDesc')}
            </p>
          </div>
        </div>
      )}

      {/* Workers Section */}
      <div className="surface-card" style={{marginBottom: 16}}>
        <div className="surface-card-head">
          <h3>{t('network.workers')}</h3>
          <div style={{display: 'flex', gap: 8}}>
            <button onClick={() => setShowQuickConfig(true)}>{t('network.quickSetup')}</button>
            <button className="secondary" onClick={() => setEditingWorker({
              id: crypto.randomUUID().slice(0, 8), providerId: 'qwen-ai', baseUrl: window.location.origin,
              enabled: true, networkProfileId: 'direct', maxConcurrentRuns: 5,
            } as ProviderWorker)}>{t('network.addWorker')}</button>
          </div>
        </div>

        {workers.length === 0 ? (
          <div style={{padding: '24px', textAlign: 'center', color: 'var(--text-tertiary)'}}>
            <p style={{marginBottom: 8}}>{t('network.noWorkers')}</p>
            <button onClick={() => setShowQuickConfig(true)}>{t('network.quickSetup')}</button>
          </div>
        ) : (
          <div style={{display: 'flex', flexDirection: 'column', gap: 8, padding: '0 12px 12px'}}>
            {workers.map(w => {
              const profile = profileForWorker(w);
              const proxyDisplay = profile?.proxyUrl
                ? `${profile.mode}: ${profile.proxyUrl.replace(/^(socks5?:\/\/|http:\/\/)/, '').slice(0, 30)}...`
                : t('network.direct');
              return (
                <div key={w.id} className="worker-card" style={{
                  display: 'flex', alignItems: 'center', gap: 16, padding: '10px 14px',
                  background: 'var(--surface-bg)', borderRadius: 8, border: '1px solid var(--border-color)',
                }}>
                  <span className={`status-pill ${statusClass(w.status)}`} style={{minWidth: 70, textAlign: 'center'}}>
                    {w.status || t('common.unknown')}
                  </span>
                  <div style={{flex: 1, minWidth: 0}}>
                    <div style={{display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2}}>
                      <strong>{providerName(w.providerId)}</strong>
                      {w.accountId && <span className="muted" style={{fontSize: '0.8em'}}>({w.accountId.slice(0, 8)})</span>}
                    </div>
                    <div style={{fontSize: '0.8em', color: 'var(--text-tertiary)', fontFamily: 'monospace'}}>
                      {proxyDisplay}
                    </div>
                  </div>
                  <div style={{textAlign: 'right', minWidth: 120}}>
                    <div style={{fontSize: '0.85em', fontFamily: 'monospace'}}>
                      {w.lastVerifiedIp || w.expectedIp || '-'}
                    </div>
                    {w.lastVerifiedAt && (
                      <div style={{fontSize: '0.75em', color: 'var(--text-tertiary)'}}>
                        {new Date(w.lastVerifiedAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                  <div style={{display: 'flex', gap: 4}}>
                    <button onClick={() => verifyWorker(w.id)} style={{fontSize: '0.8em'}} title={t('network.verifyIp')}>
                      {t('common.verify')}
                    </button>
                    <button onClick={() => setEditingWorker({...w})} style={{fontSize: '0.8em'}} title={t('common.edit')}>
                      {t('common.edit')}
                    </button>
                    <button onClick={() => deleteWorker(w.id)} style={{fontSize: '0.8em'}} title={t('common.delete')}>
                      {t('common.delete')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Proxy Pool Manager */}
      <ProxyPoolManager onImportSuccess={loadAll} />

      {/* Advanced: Network Profiles (collapsed) */}
      <div className="surface-card" style={{marginBottom: 16}}>
        <div
          className="surface-card-head"
          style={{cursor: 'pointer'}}
          onClick={() => setShowAdvanced(!showAdvanced)}
        >
          <h3 style={{display: 'flex', alignItems: 'center', gap: 8}}>
            <span style={{fontSize: '0.8em', transition: 'transform 0.2s', transform: showAdvanced ? 'rotate(90deg)' : 'rotate(0deg)'}}>&#9654;</span>
            {t('network.advancedProfiles')} ({profiles.length})
          </h3>
        </div>
        {showAdvanced && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{t('label.name')}</th>
                  <th>{t('label.mode')}</th>
                  <th>{t('label.proxyUrl')}</th>
                  <th>{t('label.expectedIp')}</th>
                  <th>{t('label.verifiedIp')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {profiles.map(p => (
                  <tr key={p.id}>
                    <td style={{fontFamily: 'monospace', fontSize: '0.85em'}}>{p.id}</td>
                    <td>{p.name}</td>
                    <td>{p.mode}</td>
                    <td style={{fontFamily: 'monospace', fontSize: '0.8em', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                      {p.proxyUrl || '-'}
                    </td>
                    <td>{p.expectedIp || '-'}</td>
                    <td>{p.lastVerifiedIp || '-'}</td>
                    <td>
                      <button onClick={() => setEditingProfile({...p})} style={{fontSize: '0.8em', marginRight: 4}}>{t('common.edit')}</button>
                      <button onClick={() => deleteProfile(p.id)} style={{fontSize: '0.8em'}}>{t('common.delete')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {showQuickConfig && (
        <QuickConfigure
          providers={providerList}
          existingWorkers={workers}
          profiles={profiles}
          onCancel={() => setShowQuickConfig(false)}
          onCreated={() => { setShowQuickConfig(false); loadAll(); }}
        />
      )}
      {editingWorker && (
        <WorkerForm
          worker={editingWorker}
          profiles={profiles}
          providers={providerList}
          onSave={saveWorker}
          onCancel={() => setEditingWorker(null)}
        />
      )}
      {editingProfile && (
        <ProfileForm
          profile={editingProfile}
          onSave={saveProfile}
          onCancel={() => setEditingProfile(null)}
        />
      )}
    </section>
  );
}

// ─── Quick Configure Wizard ────────────────────────────────────────

function QuickConfigure({providers, existingWorkers, profiles, onCancel, onCreated}: {
  providers: ProviderListItem[];
  existingWorkers: ProviderWorker[];
  profiles: NetworkProfile[];
  onCancel: () => void;
  onCreated: () => void;
}) {
  const {t} = useI18n();
  const configuredProviderIds = new Set(existingWorkers.map(w => w.providerId));
  const existingProxyUrls = new Set(
    existingWorkers
      .map(w => profiles.find(p => p.id === w.networkProfileId)?.proxyUrl)
      .filter(Boolean)
  );

  // Track proxy URLs used in this wizard session
  const [newlyUsedProxyUrls, setNewlyUsedProxyUrls] = useState<Set<string>>(new Set());

  // Combine existing and newly used proxy URLs
  const usedProxyUrls = new Set([...existingProxyUrls, ...newlyUsedProxyUrls]);

  // Step state
  const [step, setStep] = useState<'select' | 'proxy' | 'review'>('select');

  // Provider selection
  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    () => providers.find(p => !configuredProviderIds.has(p.id))?.id || providers[0]?.id || ''
  );
  const selectedProvider = providers.find(p => p.id === selectedProviderId);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');

  // Proxy selection
  const [proxyMode, setProxyMode] = useState<'auto' | 'manual' | 'direct'>('auto');
  const [testedProxies, setTestedProxies] = useState<TestedProxy[]>([]);
  const [proxyLoading, setProxyLoading] = useState(false);
  const [proxyError, setProxyError] = useState('');
  const [selectedProxyIdx, setSelectedProxyIdx] = useState(0);
  const [manualProxyUrl, setManualProxyUrl] = useState('');
  const [proxyCountry, setProxyCountry] = useState('');

  // Settings
  const [maxRuns] = useState(5);
  const baseUrl = window.location.origin;

  // Create state
  const [creating, setCreating] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{ip: string; ok: boolean} | null>(null);

  // Auto-fetch and test proxies when entering proxy step
  const fetchAndTestProxies = useCallback(async (country?: string) => {
    setProxyLoading(true);
    setProxyError('');
    try {
      // Save source config first (like ProxyPoolManager does)
      const sources = [{
        id: 'proxyscrape-qc',
        type: 'proxyscrape',
        name: 'ProxyScrape',
        enabled: true,
        country: country || 'all',
      }];
      await fetch('/api/proxy-fetcher/config', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({sources}),
      });

      // Fetch from proxy-fetcher
      const fetchRes = await fetch('/api/proxy-fetcher/fetch', {method: 'POST'});
      const fetchData = await fetchRes.json();
      if (!fetchRes.ok) {
        throw new Error(fetchData.error || 'Failed to fetch proxies');
      }

      const proxies: string[] = (fetchData.proxies || []).map((p: any) => p.proxy);
      if (proxies.length === 0) {
        setProxyError(t('network.qcNoProxies'));
        setProxyLoading(false);
        return;
      }

      // Test top 15 proxies
      const toTest = proxies.slice(0, 15);
      const testRes = await fetch('/api/proxy-fetcher/test', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({proxies: toTest}),
      });
      const testData = await testRes.json();

      // Parse results
      const results: TestedProxy[] = [];
      for (const proxyUrl of toTest) {
        const result = testData.results?.[proxyUrl];
        if (!result) continue;
        const url = new URL(proxyUrl);
        results.push({
          proxy: proxyUrl,
          ip: url.hostname,
          port: parseInt(url.port) || 1080,
          protocol: url.protocol.replace(':', ''),
          latency: result.latency || 9999,
          exitIp: result.ip || '',
          ok: result.ok === true,
          error: result.error,
        });
      }

      // Sort: ok first, then by latency
      results.sort((a, b) => {
        if (a.ok !== b.ok) return a.ok ? -1 : 1;
        return a.latency - b.latency;
      });

      setTestedProxies(results);
      if (results.length > 0) {
        setSelectedProxyIdx(0);
      }
    } catch (err: any) {
      setProxyError(err.message || 'Failed to fetch proxies');
    } finally {
      setProxyLoading(false);
    }
  }, [t]);

  function getSelectedProxy(): TestedProxy | null {
    if (proxyMode !== 'manual' || testedProxies.length === 0) return null;
    return testedProxies[selectedProxyIdx] || null;
  }

  function getEffectiveProxyUrl(): string | undefined {
    if (proxyMode === 'direct') return undefined;
    if (proxyMode === 'auto') {
      // Prefer proxies not already used by other workers
      const best = testedProxies.find(p => p.ok && !usedProxyUrls.has(p.proxy))
        || testedProxies.find(p => p.ok);
      return best?.proxy;
    }
    return getSelectedProxy()?.proxy;
  }

  function getEffectiveExpectedIp(): string {
    if (proxyMode === 'direct') return '';
    if (proxyMode === 'auto') {
      const best = testedProxies.find(p => p.ok && !usedProxyUrls.has(p.proxy))
        || testedProxies.find(p => p.ok);
      return best?.exitIp || '';
    }
    return getSelectedProxy()?.exitIp || '';
  }

  async function handleCreate() {
    setCreating(true);
    setVerifyResult(null);
    try {
      const proxyUrl = getEffectiveProxyUrl();
      const expectedIp = getEffectiveExpectedIp();

      // Create or find network profile
      let networkProfileId = 'direct';
      if (proxyUrl) {
        // Parse proxy URL to get IP and port
        let proxyIp = '';
        let proxyPort = 0;
        try {
          const parsed = new URL(proxyUrl);
          proxyIp = parsed.hostname;
          proxyPort = parseInt(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80);
        } catch {}

        // Import the proxy as a network profile
        const importRes = await fetch('/api/proxy-fetcher/import', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            proxies: [{proxy: proxyUrl, ip: proxyIp, port: proxyPort, protocol: proxyUrl.startsWith('socks') ? 'socks5' : 'http'}],
            prefix: 'worker-proxy',
          }),
        });
        const importData = await importRes.json();
        if (importData.imported?.length > 0) {
          networkProfileId = importData.imported[0];
        }
      }

      // Create worker
      const worker = {
        id: crypto.randomUUID().slice(0, 8),
        providerId: selectedProviderId,
        accountId: selectedAccountId || undefined,
        baseUrl,
        enabled: true,
        networkProfileId,
        maxConcurrentRuns: maxRuns,
        expectedIp,
      };
      const createRes = await fetch('/api/workers', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(worker),
      });
      if (!createRes.ok) {
        throw new Error('Failed to create worker');
      }
      const createdWorker = await createRes.json();

      // Track the newly used proxy URL
      if (proxyUrl) {
        setNewlyUsedProxyUrls(prev => new Set([...prev, proxyUrl]));
      }

      // Verify immediately
      if (createdWorker?.id) {
        const verifyRes = await fetch(`/api/workers/${createdWorker.id}/verify-ip`, {method: 'POST'});
        const verifyData = await verifyRes.json();
        setVerifyResult({
          ip: verifyData.ip || expectedIp || 'unknown',
          ok: verifyData.match === true,
        });
      }

      // Small delay to show result
      setTimeout(() => onCreated(), 1500);
    } catch (err: any) {
      setVerifyResult({ip: 'error', ok: false});
      console.error('Quick configure failed:', err);
    } finally {
      setCreating(false);
    }
  }

  const canProceed = step === 'select'
    ? !!selectedProviderId
    : step === 'proxy'
      ? proxyMode === 'direct' || testedProxies.some(p => p.ok) || proxyMode === 'manual'
      : true;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-panel" onClick={e => e.stopPropagation()} style={{maxWidth: 600}}>
        <button className="modal-close-btn" onClick={onCancel}>x</button>
        <h3>{t('network.qcTitle')}</h3>

        {/* Step indicator */}
        <div style={{display: 'flex', gap: 8, marginBottom: 20}}>
          {(['select', 'proxy', 'review'] as const).map((s, i) => (
            <div key={s} style={{
              flex: 1, textAlign: 'center', padding: '6px 0', borderRadius: 4,
              background: step === s ? 'var(--color-accent)' : 'var(--surface-bg)',
              color: step === s ? '#fff' : 'var(--text-secondary)',
              fontSize: '0.82rem', fontWeight: step === s ? 600 : 400,
              cursor: 'pointer',
            }} onClick={() => {
              if (s === 'proxy' && !selectedProviderId) return;
              if (s === 'review' && proxyMode !== 'direct' && !testedProxies.some(p => p.ok)) return;
              setStep(s);
            }}>
              {i + 1}. {t(`network.qcStep${s.charAt(0).toUpperCase() + s.slice(1)}`)}
            </div>
          ))}
        </div>

        {/* Step: Select Provider */}
        {step === 'select' && (
          <div>
            <label className="field" style={{marginBottom: 12}}>
              <span>{t('network.qcSelectProvider')}</span>
              <select value={selectedProviderId} onChange={e => { setSelectedProviderId(e.target.value); setSelectedAccountId(''); }}>
                {providers.map(p => (
                  <option key={p.id} value={p.id} disabled={configuredProviderIds.has(p.id)}>
                    {p.name} {configuredProviderIds.has(p.id) ? `(${t('network.qcAlreadyConfigured')})` : ''}
                  </option>
                ))}
              </select>
            </label>
            {selectedProvider && selectedProvider.accounts.length > 0 && (
              <label className="field" style={{marginBottom: 12}}>
                <span>{t('network.qcSelectAccount')}</span>
                <select value={selectedAccountId} onChange={e => setSelectedAccountId(e.target.value)}>
                  <option value="">{t('network.qcAllAccounts')}</option>
                  {selectedProvider.accounts.map(a => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="action-row" style={{justifyContent: 'flex-end'}}>
              <button onClick={() => setStep('proxy')} disabled={!canProceed}>
                {t('common.next')} &rarr;
              </button>
            </div>
          </div>
        )}

        {/* Step: Proxy Selection */}
        {step === 'proxy' && (
          <div>
            <div style={{display: 'flex', gap: 8, marginBottom: 16}}>
              {(['auto', 'manual', 'direct'] as const).map(mode => (
                <button
                  key={mode}
                  className={proxyMode === mode ? '' : 'secondary'}
                  onClick={() => setProxyMode(mode)}
                  style={{flex: 1}}
                >
                  {t(`network.qcProxy${mode.charAt(0).toUpperCase() + mode.slice(1)}`)}
                </button>
              ))}
            </div>

            {proxyMode === 'auto' && (
              <div>
                {/* Country select and fetch button */}
                <div style={{display: 'flex', gap: 8, marginBottom: 12, alignItems: 'flex-end'}}>
                  <div style={{flex: 1}}>
                    <label style={{fontSize: '0.85em', color: 'var(--text-secondary)', marginBottom: 4, display: 'block'}}>
                      {t('network.qcCountryLabel')}
                    </label>
                    <select
                      value={proxyCountry}
                      onChange={e => setProxyCountry(e.target.value)}
                      style={{width: '100%'}}
                    >
                      {COUNTRY_LIST.map(c => <option key={c.code} value={c.code === 'all' ? '' : c.code}>{c.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <button
                      onClick={() => fetchAndTestProxies(proxyCountry || undefined)}
                      disabled={proxyLoading}
                    >
                      {proxyLoading ? <span className="capture-spinner-sm" /> : null}
                      {t('network.qcFetchProxies')}
                    </button>
                  </div>
                </div>

                {proxyLoading ? (
                  <div style={{textAlign: 'center', padding: 20}}>
                    <span className="capture-spinner-sm" />
                    <p style={{marginTop: 8, color: 'var(--text-tertiary)'}}>{t('network.qcTestingProxies')}</p>
                  </div>
                ) : proxyError ? (
                  <div style={{padding: 12, background: 'var(--color-error-bg, rgba(239,68,68,0.1))', borderRadius: 6, color: 'var(--color-error)'}}>
                    {proxyError}
                    <button className="secondary" onClick={() => fetchAndTestProxies(proxyCountry || undefined)} style={{marginLeft: 8, fontSize: '0.82em'}}>{t('common.retry')}</button>
                  </div>
                ) : testedProxies.length > 0 ? (() => {
                  const best = testedProxies.find(p => p.ok);
                  return best ? (
                    <div style={{padding: 12, background: 'var(--color-success-bg, rgba(34,197,94,0.1))', borderRadius: 6}}>
                      <div style={{display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4}}>
                        <span className="status-pill status-alive">{t('network.qcBestProxy')}</span>
                        <strong style={{fontFamily: 'monospace'}}>{best.ip}:{best.port}</strong>
                      </div>
                      <div style={{fontSize: '0.85em', color: 'var(--text-secondary)'}}>
                        {t('network.qcExitIp')}: <strong>{best.exitIp}</strong>
                        &nbsp;&middot;&nbsp;{t('network.qcLatency')}: <strong>{best.latency}ms</strong>
                      </div>
                    </div>
                  ) : (
                    <div style={{padding: 12, background: 'var(--color-error-bg)', borderRadius: 6, color: 'var(--color-error)'}}>
                      {t('network.qcNoWorkingProxies')}
                    </div>
                  );
                })() : null}
              </div>
            )}

            {proxyMode === 'manual' && (
              <div>
                {proxyLoading ? (
                  <div style={{textAlign: 'center', padding: 20}}>
                    <span className="capture-spinner-sm" />
                    <p style={{marginTop: 8, color: 'var(--text-tertiary)'}}>{t('network.qcTestingProxies')}</p>
                  </div>
                ) : (
                  <>
                    {testedProxies.length > 0 ? (
                      <div style={{maxHeight: 250, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 6}}>
                        {testedProxies.map((p, i) => (
                          <label key={p.proxy} style={{
                            display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
                            background: i === selectedProxyIdx ? 'var(--color-accent-bg, rgba(99,102,241,0.1))' : 'transparent',
                            borderBottom: '1px solid var(--border-color)', cursor: p.ok ? 'pointer' : 'default',
                            opacity: p.ok ? 1 : 0.5,
                          }}>
                            <input
                              type="radio"
                              name="proxy-select"
                              checked={i === selectedProxyIdx}
                              onChange={() => p.ok && setSelectedProxyIdx(i)}
                              disabled={!p.ok}
                            />
                            <span style={{fontFamily: 'monospace', fontSize: '0.85em', minWidth: 150}}>{p.ip}:{p.port}</span>
                            <span className={`status-pill ${p.ok ? 'status-alive' : 'status-dead'}`} style={{fontSize: '0.75em'}}>
                              {p.ok ? `${p.latency}ms` : 'fail'}
                            </span>
                            {p.exitIp && <span className="muted" style={{fontSize: '0.8em'}}>&rarr; {p.exitIp}</span>}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <div style={{padding: 12, textAlign: 'center', color: 'var(--text-tertiary)'}}>
                        {proxyError || t('network.qcNoProxies')}
                      </div>
                    )}
                    <div style={{marginTop: 12}}>
                      <label className="field">
                        <span>{t('network.qcManualProxyUrl')}</span>
                        <input
                          value={manualProxyUrl}
                          onChange={e => setManualProxyUrl(e.target.value)}
                          placeholder="socks5://host:port or http://host:port"
                        />
                      </label>
                    </div>
                  </>
                )}
              </div>
            )}

            {proxyMode === 'direct' && (
              <div style={{padding: 12, background: 'var(--surface-bg)', borderRadius: 6, color: 'var(--text-secondary)', fontSize: '0.9em'}}>
                {t('network.qcDirectWarning')}
              </div>
            )}

            <div className="action-row" style={{justifyContent: 'space-between', marginTop: 16}}>
              <button className="secondary" onClick={() => setStep('select')}>{t('common.back')}</button>
              <button onClick={() => setStep('review')} disabled={!canProceed}>
                {t('common.next')} &rarr;
              </button>
            </div>
          </div>
        )}

        {/* Step: Review & Create */}
        {step === 'review' && (
          <div>
            <div style={{background: 'var(--surface-bg)', borderRadius: 8, padding: 16, marginBottom: 16}}>
              <h4 style={{margin: '0 0 12px', fontSize: '0.95rem'}}>{t('network.qcSummary')}</h4>
              <table style={{width: '100%', fontSize: '0.9em'}}>
                <tbody>
                  <tr>
                    <td className="muted" style={{padding: '4px 8px 4px 0'}}>{t('label.provider')}:</td>
                    <td><strong>{selectedProvider?.name}</strong></td>
                  </tr>
                  {selectedAccountId && (
                    <tr>
                      <td className="muted" style={{padding: '4px 8px 4px 0'}}>{t('label.account')}:</td>
                      <td>{selectedProvider?.accounts.find(a => a.id === selectedAccountId)?.name || selectedAccountId}</td>
                    </tr>
                  )}
                  <tr>
                    <td className="muted" style={{padding: '4px 8px 4px 0'}}>{t('label.baseUrl')}:</td>
                    <td style={{fontFamily: 'monospace', fontSize: '0.85em'}}>{baseUrl}</td>
                  </tr>
                  <tr>
                    <td className="muted" style={{padding: '4px 8px 4px 0'}}>{t('label.proxy')}:</td>
                    <td>
                      {proxyMode === 'direct' ? t('network.direct') : (() => {
                        const url = proxyMode === 'manual' && manualProxyUrl ? manualProxyUrl : getEffectiveProxyUrl();
                        return url ? (
                          <span style={{fontFamily: 'monospace', fontSize: '0.85em'}}>{url}</span>
                        ) : (
                          <span style={{color: 'var(--color-error)'}}>{t('network.qcNoProxySelected')}</span>
                        );
                      })()}
                    </td>
                  </tr>
                  {(proxyMode !== 'direct') && (
                    <tr>
                      <td className="muted" style={{padding: '4px 8px 4px 0'}}>{t('label.expectedIp')}:</td>
                      <td style={{fontFamily: 'monospace'}}>{getEffectiveExpectedIp() || '-'}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {verifyResult && (
              <div style={{
                padding: 12, borderRadius: 6, marginBottom: 16,
                background: verifyResult.ok ? 'var(--color-success-bg, rgba(34,197,94,0.1))' : 'var(--color-error-bg, rgba(239,68,68,0.1))',
                color: verifyResult.ok ? 'var(--color-success)' : 'var(--color-error)',
              }}>
                {verifyResult.ok
                  ? `${t('network.qcVerifyOk')} ${verifyResult.ip}`
                  : `${t('network.qcVerifyFail')} ${verifyResult.ip}`}
              </div>
            )}

            <div className="action-row" style={{justifyContent: 'space-between'}}>
              <button className="secondary" onClick={() => setStep('proxy')}>{t('common.back')}</button>
              <button onClick={handleCreate} disabled={creating}>
                {creating ? <span className="capture-spinner-sm" /> : null}
                {t('network.qcSaveVerify')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Worker Edit Form ──────────────────────────────────────────────

function WorkerForm({worker, profiles, providers, onSave, onCancel}: {
  worker: ProviderWorker;
  profiles: NetworkProfile[];
  providers: ProviderListItem[];
  onSave: (w: ProviderWorker) => void;
  onCancel: () => void;
}) {
  const {t} = useI18n();
  const [w, setW] = useState(worker);
  const selectedProvider = providers.find(p => p.id === w.providerId);

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-panel" onClick={e => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onCancel}>x</button>
        <h3>{t('network.editWorker')}</h3>
        <div className="form-grid">
          <label className="field">
            <span>{t('label.provider')}</span>
            <select value={w.providerId} onChange={e => setW({...w, providerId: e.target.value, accountId: undefined})}>
              {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {selectedProvider && selectedProvider.accounts.length > 0 && (
            <label className="field">
              <span>{t('label.account')}</span>
              <select value={w.accountId || ''} onChange={e => setW({...w, accountId: e.target.value || undefined})}>
                <option value="">{t('common.all')} {t('common.accounts')}</option>
                {selectedProvider.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
          <label className="field field-full">
            <span>{t('label.baseUrl')}</span>
            <input value={w.baseUrl} onChange={e => setW({...w, baseUrl: e.target.value})} />
          </label>
          <label className="field field-full">
            <span>{t('label.networkProfile')}</span>
            <select value={w.networkProfileId} onChange={e => setW({...w, networkProfileId: e.target.value})}>
              {profiles.map(p => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('label.maxConcurrentRuns')}</span>
            <input type="number" value={w.maxConcurrentRuns} onChange={e => setW({...w, maxConcurrentRuns: Number(e.target.value)})} min={1} />
          </label>
          <label className="field">
            <span>{t('label.expectedIp')}</span>
            <input value={w.expectedIp || ''} onChange={e => setW({...w, expectedIp: e.target.value})} />
          </label>
          <label className="toggle-field">
            <input type="checkbox" checked={w.enabled} onChange={e => setW({...w, enabled: e.target.checked})} />
            <span>{t('label.enabled')}</span>
          </label>
        </div>
        <div className="action-row">
          <button onClick={() => onSave(w)}>{t('common.save')}</button>
          <button onClick={onCancel}>{t('common.cancel')}</button>
        </div>
      </div>
    </div>
  );
}

// ─── Profile Edit Form ─────────────────────────────────────────────

function ProfileForm({profile, onSave, onCancel}: {
  profile: NetworkProfile;
  onSave: (p: NetworkProfile) => void;
  onCancel: () => void;
}) {
  const {t} = useI18n();
  const [p, setP] = useState(profile);
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-panel" onClick={e => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onCancel}>x</button>
        <h3>{t('network.editProfile')}</h3>
        <div className="form-grid">
          <label className="field"><span>{t('label.name')}</span><input value={p.name} onChange={e => setP({...p, name: e.target.value})} /></label>
          <label className="field">
            <span>{t('label.mode')}</span>
            <select value={p.mode} onChange={e => setP({...p, mode: e.target.value})}>
              <option value="direct">Direct</option>
              <option value="worker-managed">Worker-managed</option>
              <option value="http-proxy">HTTP Proxy</option>
              <option value="socks5">SOCKS5</option>
            </select>
          </label>
          <label className="field"><span>{t('label.expectedIp')}</span><input value={p.expectedIp || ''} onChange={e => setP({...p, expectedIp: e.target.value})} /></label>
          <label className="field"><span>{t('label.proxyUrl')}</span><input value={p.proxyUrl || ''} onChange={e => setP({...p, proxyUrl: e.target.value})} placeholder="socks5://host:port" /></label>
          <label className="toggle-field">
            <input type="checkbox" checked={p.enabled} onChange={e => setP({...p, enabled: e.target.checked})} />
            <span>{t('label.enabled')}</span>
          </label>
        </div>
        <div className="action-row">
          <button onClick={() => onSave(p)}>{t('common.save')}</button>
          <button onClick={onCancel}>{t('common.cancel')}</button>
        </div>
      </div>
    </div>
  );
}
