import React, {useEffect, useState, useMemo} from 'react';
import {useI18n} from '../i18n';

type ProviderConfig = { id: string; name?: string; credentials?: Record<string,string>; oauth?: any; accounts?: Array<{ id: string; name?: string; enabled?: boolean; credentials?: Record<string,string> }> };
type ProviderStatus = 'alive' | 'warn' | 'dead';
type InputMode = 'manual' | 'auto';

const builtinProviders = [
  { id: 'qwen-ai', name: 'Qwen AI (International)', loginUrl: 'https://chat.qwen.ai' },
];

export default function Providers() {
  const {t} = useI18n();
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [inputMode, setInputMode] = useState<InputMode>('manual');
  const [tokenValue, setTokenValue] = useState('');
  const [cookieValue, setCookieValue] = useState('');
  const [validation, setValidation] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [oauthPolling, setOauthPolling] = useState(false);
  const [providerStatus, setProviderStatus] = useState<Record<string, ProviderStatus>>({});
  const [isEditing, setIsEditing] = useState(false);
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [emailValue, setEmailValue] = useState('');
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);

  useEffect(() => { loadConfig(); }, []);

  async function loadConfig() {
    setLoading(true);
    try {
      const res = await fetch('/api/config');
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const items = data.providers || [];
      setProviders(items);

      const list: { providerId: string; accountId: string }[] = [];
      items.forEach((p: any) => {
        if (Array.isArray(p.accounts) && p.accounts.length > 0) {
          p.accounts.forEach((acc: any) => {
            list.push({ providerId: p.id, accountId: acc.id });
          });
        } else if (p.credentials && Object.keys(p.credentials).length > 0) {
          list.push({ providerId: p.id, accountId: 'default' });
        }
      });

      await Promise.all(
        list.map(async (item) => {
          try {
            const s = await fetch(`/api/provider/status?providerId=${encodeURIComponent(item.providerId)}&accountId=${encodeURIComponent(item.accountId)}`);
            const d = await s.json();
            if (d?.status) {
              setProviderStatus(prev => ({...prev, [`${item.providerId}:${item.accountId}`]: d.status as ProviderStatus}));
            }
          } catch {
            setProviderStatus(prev => ({...prev, [`${item.providerId}:${item.accountId}`]: 'warn'}));
          }
        }),
      );
    } catch (err) {
      console.error('Failed to load config', err);
      setProviders([]);
    } finally {
      setLoading(false);
    }
  }

  type AccountItem = {
    providerId: string;
    providerName: string;
    accountId: string;
    accountName: string;
    enabled: boolean;
    credentials: Record<string, string>;
  };

  const configuredAccounts = useMemo(() => {
    const list: AccountItem[] = [];
    providers.forEach(p => {
      if (Array.isArray(p.accounts) && p.accounts.length > 0) {
        p.accounts.forEach(acc => {
          list.push({
            providerId: p.id,
            providerName: p.name || p.id,
            accountId: acc.id,
            accountName: acc.name || 'Account',
            enabled: acc.enabled !== false,
            credentials: acc.credentials || {},
          });
        });
      } else if (p.credentials && Object.keys(p.credentials).length > 0) {
        list.push({
          providerId: p.id,
          providerName: p.name || p.id,
          accountId: 'default',
          accountName: p.name || 'Default Account',
          enabled: true,
          credentials: p.credentials,
        });
      }
    });
    return list;
  }, [providers]);

  function openAdd() {
    const bp = builtinProviders[0];
    setSelected(bp);
    setTokenValue('');
    setCookieValue('');
    setRawJsonInput('');
    setEmailValue('');
    setInputMode('manual');
    setValidation(null);
    setIsEditing(false);
    setEditingAccountId(null);
    setShowAdd(true);
  }

  function openEditorForAccount(acc: AccountItem) {
    const built = builtinProviders.find(b => b.id === acc.providerId) || {id: acc.providerId, name: acc.providerName || acc.providerId, loginUrl: 'https://chat.qwen.ai'};
    setSelected(built);
    setTokenValue(acc.credentials?.token || '');
    setCookieValue((acc.credentials?.cookies || acc.credentials?.cookie || ''));
    setRawJsonInput('');
    setEmailValue(acc.accountName || '');
    setInputMode('manual');
    setValidation(null);
    setIsEditing(true);
    setEditingAccountId(acc.accountId);
    setShowAdd(true);
  }

  function closeAdd() {
    if (oauthPolling) return; // prevent close while capturing
    setShowAdd(false);
  }

  function handleJsonChange(val: string) {
    setRawJsonInput(val);
    if (!val.trim()) return;
    try {
      const parsed = JSON.parse(val.trim());
      if (parsed && parsed.token) {
        setTokenValue(parsed.token);
        setEmailValue(parsed.email || parsed.name || 'Qwen Account');
        setValidation(null);
      } else {
        setValidation({ text: 'JSON hợp lệ nhưng không tìm thấy trường "token".', type: 'error' });
      }
    } catch {
      // đang dán JSON chưa hoàn chỉnh, bỏ qua
    }
  }

  async function startOAuth() {
    if (!selected) return;
    setValidation(null);
    setOauthPolling(true);
    try {
      setValidation({ text: t('providers.autoCaptureRunning'), type: 'info' });
      const resp = await fetch('/api/provider/oauth/capture', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({providerId: selected.id, timeout: 300000}),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        setValidation({ text: data.error || t('providers.oauthFailed'), type: 'error' });
        return;
      }

      const creds = data.credentials || {};
      if (creds.token) setTokenValue(creds.token);
      if (creds.cookies) setCookieValue(creds.cookies);

      // Auto-save after successful capture (include cookies!)
      await saveCredentials(
        selected.id,
        creds.token || tokenValue,
        creds.cookies || cookieValue,
        emailValue || selected.name,
        editingAccountId,
      );
      await loadConfig();
      setValidation({ text: t('providers.autoCaptureSuccess'), type: 'success' });
      // Close modal after brief delay
      setTimeout(() => setShowAdd(false), 1500);
    } catch (err) {
      console.error('startOAuth failed', err);
      setValidation({ text: err instanceof Error ? err.message : t('providers.oauthStartFailed'), type: 'error' });
    } finally {
      setOauthPolling(false);
    }
  }

  async function saveCredentials(providerId: string, token: string, cookies: string, name: string, accountId?: string | null) {
    const credentials: Record<string, string> = {};
    if (token && token.trim()) credentials.token = token.trim();
    if (cookies && cookies.trim()) credentials.cookies = cookies.trim();
    await fetch('/api/provider/token', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ providerId, credentials, name, accountId }),
    });
  }

  async function deleteAccount(acc: AccountItem, e: React.MouseEvent) {
    e.stopPropagation();
    if (!confirm(`Bạn có chắc muốn xóa tài khoản "${acc.accountName}" không?`)) return;
    try {
      const res = await fetch(`/api/providers/${encodeURIComponent(acc.providerId)}/accounts/${encodeURIComponent(acc.accountId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await loadConfig();
      }
    } catch (err) {
      console.error('Failed to delete account', err);
    }
  }

  async function validate() {
    if (!selected) return;
    setValidation({ text: t('providers.checking'), type: 'info' });

    let token = tokenValue;
    if (rawJsonInput && !token) {
      try {
        const parsed = JSON.parse(rawJsonInput.trim());
        if (parsed.token) {
          token = parsed.token;
          setTokenValue(token);
          setEmailValue(parsed.email || parsed.name || 'Qwen Account');
        }
      } catch {
        setValidation({ text: 'JSON không hợp lệ. Vui lòng kiểm tra lại.', type: 'error' });
        return;
      }
    }

    if (!token || token.trim().length === 0) {
      setValidation({ text: 'Vui lòng dán JSON chứa token hợp lệ.', type: 'error' });
      return;
    }

    const credentials: Record<string, string> = { token: token.trim() };
    if (cookieValue && cookieValue.trim()) credentials.cookies = cookieValue.trim();

    try {
      const resp = await fetch('/api/provider/validate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: selected.id, credentials }),
      });
      const data = await resp.json();
      if (data && data.ok) setValidation({ text: t('providers.valid'), type: 'success' });
      else setValidation({ text: t('providers.invalid'), type: 'error' });
    } catch {
      setValidation({ text: t('providers.validationFailed'), type: 'error' });
    }
  }

  async function save() {
    if (!selected) return;
    let token = tokenValue;
    let email = emailValue;

    if (rawJsonInput) {
      try {
        const parsed = JSON.parse(rawJsonInput.trim());
        if (parsed.token) {
          token = parsed.token;
          email = parsed.email || parsed.name || 'Qwen Account';
        }
      } catch {
        setValidation({ text: 'JSON không hợp lệ. Vui lòng kiểm tra lại.', type: 'error' });
        return;
      }
    }

    if (!token || token.trim().length === 0) {
      setValidation({ text: 'Vui lòng dán JSON chứa token hợp lệ.', type: 'error' });
      return;
    }

    try {
      await saveCredentials(selected.id, token, cookieValue, email, editingAccountId);
      await loadConfig();
      setShowAdd(false);
    } catch (err) {
      console.error('save failed', err);
      setValidation({ text: 'Lỗi kết nối khi lưu cấu hình.', type: 'error' });
    }
  }

  const tabManualKey = isEditing ? 'providers.editTabManual' : 'providers.tabManual';
  const tabAutoKey   = isEditing ? 'providers.editTabAuto'   : 'providers.tabAuto';

  return (
    <div className="page-panel">
      <div className="page-heading">
        <h2 id="providers-title">{t('nav.providers')}</h2>
        <button className="btn" onClick={openAdd}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          {t('providers.add')}
        </button>
      </div>

      <div className="providers-wrapper">
        {loading ? (
          <div className="muted">{t('common.loading')}</div>
        ) : configuredAccounts.length === 0 ? (
          <div className="muted">{t('providers.empty')}</div>
        ) : (
          configuredAccounts.map(acc => (
            <div key={`${acc.providerId}:${acc.accountId}`} className="surface-card provider-card" onClick={() => openEditorForAccount(acc)}>
              <div className="provider-card-layout">
                {acc.providerId === 'qwen-ai' ? (
                  <img src="/qwen.svg" className="provider-card-logo" alt="Qwen" />
                ) : (
                  <div className="provider-card-logo-fallback">🤖</div>
                )}
                <div className="provider-card-info">
                  <div className="provider-card-head">
                    <h3 className="provider-name">{acc.accountName}</h3>
                    <span className="provider-id-badge">{acc.accountId.slice(0, 8)}</span>
                  </div>
                  <p className="provider-type">{acc.providerName}</p>
                  <p className="provider-credentials">
                    {acc.credentials ? Object.keys(acc.credentials).map(k => `${k}: ${String(acc.credentials[k]).slice(0,8)}...`).join(' • ') : ''}
                  </p>
                </div>
                <div className="provider-card-actions">
                  <span className={`provider-status-dot status-${providerStatus[`${acc.providerId}:${acc.accountId}`] || 'warn'}`} />
                  <button className="provider-delete-btn" onClick={(e) => deleteAccount(acc, e)} title={t('common.delete')}>
                    🗑
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {showAdd && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-panel">
            {/* Header */}
            <div className="surface-card-head" style={{ marginBottom: 'var(--space-3)' }}>
              <h3 id="modal-title" style={{ fontSize: '1.25rem' }}>
                {isEditing ? t('providers.editAccount') : t('providers.add')}
              </h3>
              <button
                aria-label={t('common.close')}
                className="modal-close-btn"
                onClick={closeAdd}
                disabled={oauthPolling}
              >×</button>
            </div>

            {/* Mode Tab Switcher */}
            <div className="input-mode-tabs" role="tablist" aria-label="Input mode">
              <button
                role="tab"
                aria-selected={inputMode === 'manual'}
                className={`input-mode-tab${inputMode === 'manual' ? ' active' : ''}`}
                onClick={() => { setInputMode('manual'); setValidation(null); }}
                disabled={oauthPolling}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
                {t(tabManualKey)}
              </button>
              <button
                role="tab"
                aria-selected={inputMode === 'auto'}
                className={`input-mode-tab${inputMode === 'auto' ? ' active' : ''}`}
                onClick={() => { setInputMode('auto'); setValidation(null); }}
                disabled={oauthPolling}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
                  <path d="M4.93 4.93a10 10 0 0 0 0 14.14"/>
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                  <path d="M8.46 8.46a5 5 0 0 0 0 7.07"/>
                </svg>
                {t(tabAutoKey)}
                <span className="tab-badge-auto">AUTO</span>
              </button>
            </div>

            {/* ── MANUAL TAB ── */}
            {inputMode === 'manual' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                {isEditing ? (
                  <>
                    <label className="field">
                      <span>{t('providers.displayName')}</span>
                      <input
                        type="text"
                        value={emailValue}
                        onChange={(e) => setEmailValue(e.target.value)}
                        placeholder="yourMail@gmail.com"
                      />
                    </label>
                    <label className="field">
                      <span>{t('providers.sessionTokenJson')}</span>
                      <textarea
                        value={rawJsonInput}
                        onChange={(e) => handleJsonChange(e.target.value)}
                        style={{ height: '120px', resize: 'vertical', fontFamily: 'monospace', fontSize: '0.85rem' }}
                        placeholder={t('providers.sessionTokenPlaceholder')}
                      />
                    </label>
                    <label className="field">
                      <span>{t('providers.cookie')}</span>
                      <textarea
                        value={cookieValue}
                        onChange={(e) => setCookieValue(e.target.value)}
                        style={{ height: '80px', resize: 'vertical', fontFamily: 'monospace', fontSize: '0.85rem' }}
                        placeholder={t('providers.cookiePlaceholder')}
                      />
                      <p className="field-hint" style={{marginTop: 4, fontSize: '0.82em', color: 'var(--text-tertiary)'}}>
                        {t('providers.cookieHint')}
                      </p>
                    </label>
                  </>
                ) : (
                  <>
                    <div>
                      <strong style={{ display: 'block', marginBottom: 'var(--space-2)' }}>{t('providers.step1')}</strong>
                      <button className="btn secondary" onClick={() => window.open('https://chat.qwen.ai/auth', '_blank')}>
                        {t('providers.goToLogin')}
                      </button>
                    </div>

                    <div>
                      <strong style={{ display: 'block', marginBottom: 'var(--space-2)' }}>{t('providers.step2')}</strong>
                      <button className="btn secondary" onClick={() => window.open('https://chat.qwen.ai/api/v1/auths/', '_blank')}>
                        {t('providers.goToApi')}
                      </button>
                    </div>

                    <div className="field">
                      <strong style={{ display: 'block', marginBottom: 'var(--space-2)' }}>{t('providers.step3')}</strong>
                      <textarea
                        value={rawJsonInput}
                        onChange={(e) => handleJsonChange(e.target.value)}
                        style={{ height: '120px', resize: 'vertical', fontFamily: 'monospace', fontSize: '0.85rem' }}
                        placeholder={t('providers.jsonPlaceholder')}
                      />
                    </div>

                    <div className="field">
                      <strong style={{ display: 'block', marginBottom: 'var(--space-2)' }}>{t('providers.step4')}</strong>
                      <textarea
                        value={cookieValue}
                        onChange={(e) => setCookieValue(e.target.value)}
                        style={{ height: '80px', resize: 'vertical', fontFamily: 'monospace', fontSize: '0.85rem' }}
                        placeholder={t('providers.cookiePlaceholder')}
                      />
                      <p className="field-hint" style={{marginTop: 4, fontSize: '0.82em', color: 'var(--text-tertiary)'}}>
                        {t('providers.cookieHint')}
                      </p>
                    </div>
                  </>
                )}

                {validation && (
                  <div className={`validation-box status-${validation.type}`}>
                    <span>{validation.text}</span>
                  </div>
                )}

                <div className="btn-group" style={{ justifyContent: 'flex-end', marginTop: 'var(--space-2)' }}>
                  <button className="btn secondary" onClick={validate}>{t('providers.validate')}</button>
                  <button className="btn" onClick={save}>{t('providers.save')}</button>
                </div>
              </div>
            )}

            {/* ── AUTO DETECT TAB ── */}
            {inputMode === 'auto' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                {/* Info card */}
                <div className="auto-capture-info">
                  <div className="auto-capture-icon">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z"/>
                      <circle cx="12" cy="12" r="3"/>
                      <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
                    </svg>
                  </div>
                  <div>
                    <p style={{ margin: '0 0 6px', color: 'var(--text-primary)', fontWeight: 500 }}>
                      {t(isEditing ? 'providers.editAutoDesc' : 'providers.autoDesc')}
                    </p>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                      </svg>
                      {t('providers.autoRequires')}
                    </p>
                  </div>
                </div>

                {/* Steps visual */}
                {!oauthPolling && (
                  <div className="auto-steps">
                    {[
                      { icon: '🌐', label: 'Mở Chromium' },
                      { icon: '🔑', label: 'Bạn đăng nhập' },
                      { icon: '⚡', label: 'Token tự động bắt' },
                      { icon: '✅', label: 'Lưu vào config' },
                    ].map((step, i) => (
                      <React.Fragment key={i}>
                        <div className="auto-step">
                          <span className="auto-step-icon">{step.icon}</span>
                          <span className="auto-step-label">{step.label}</span>
                        </div>
                        {i < 3 && <div className="auto-step-arrow">→</div>}
                      </React.Fragment>
                    ))}
                  </div>
                )}

                {/* Status / spinner when polling */}
                {oauthPolling && (
                  <div className="auto-capture-running">
                    <div className="capture-spinner" />
                    <div>
                      <p style={{ margin: 0, fontWeight: 500, color: 'var(--text-primary)' }}>
                        {t('providers.autoCaptureRunning')}
                      </p>
                      <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-tertiary)' }}>
                        Proxy-Luna đang theo dõi trình duyệt...
                      </p>
                    </div>
                  </div>
                )}

                {/* Validation result */}
                {validation && (
                  <div className={`validation-box status-${validation.type}`}>
                    <span>{validation.text}</span>
                  </div>
                )}

                {/* Action button */}
                <div className="btn-group" style={{ justifyContent: 'flex-end' }}>
                  {oauthPolling ? (
                    <button className="btn secondary" disabled>
                      <span className="capture-spinner-sm" />
                      Đang chờ đăng nhập...
                    </button>
                  ) : (
                    <button className="btn auto-start-btn" id="auto-capture-btn" onClick={startOAuth}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                        <polyline points="15 3 21 3 21 9"/>
                        <line x1="10" y1="14" x2="21" y2="3"/>
                      </svg>
                      {t(isEditing ? 'providers.editAutoStart' : 'providers.autoStart')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
