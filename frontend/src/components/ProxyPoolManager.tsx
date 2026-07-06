import React, { useEffect, useState, useRef } from 'react';
import { useI18n } from '../i18n';

/* ─── Types ──────────────────────────────────────────────────────────────── */
type Protocol = 'http' | 'https' | 'socks4' | 'socks5';
type Anonymity = 'elite' | 'anonymous' | 'transparent';
type TestStatus = 'pending' | 'testing' | 'ok' | 'fail';
type SourceType = 'proxyscrape' | 'url' | 'manual' | 'single';
type InputTab = 'proxyscrape' | 'url' | 'manual' | 'single';

interface ProxySource {
  id: string; type: SourceType; name: string; enabled: boolean;
  country?: string; url?: string; rawContent?: string; singleProxy?: string;
}
interface FetcherFilter {
  protocols: string[]; anonymity: string[];
  minUptime: number; maxTimeout: number; maxLatency: number;
}
interface FetcherConfig {
  enabled: boolean; sources: ProxySource[]; filter: FetcherFilter;
  autoTest: boolean; testUrl: string; testTimeoutMs: number;
  testConcurrency: number; topN: number; autoRefresh: boolean;
  profileNamePrefix: string; lastFetchedAt?: number;
  healthCheckEnabled: boolean; healthCheckIntervalMin: number;
}
interface FetchedProxy {
  proxy: string; protocol: string; ip: string; port: number;
  anonymity?: string; uptime?: number; avgTimeout?: number;
  country?: string; city?: string; isp?: string; ssl?: boolean;
  source?: string;
  testStatus?: TestStatus; testLatency?: number; testIp?: string;
  testError?: string; testedAt?: number;
}

export const COUNTRY_LIST = [
  { code: 'all', label: '🌍 All Countries' },
  { code: 'vn',  label: '🇻🇳 Vietnam' },
  { code: 'us',  label: '🇺🇸 United States' },
  { code: 'de',  label: '🇩🇪 Germany' },
  { code: 'fr',  label: '🇫🇷 France' },
  { code: 'gb',  label: '🇬🇧 United Kingdom' },
  { code: 'jp',  label: '🇯🇵 Japan' },
  { code: 'sg',  label: '🇸🇬 Singapore' },
  { code: 'cn',  label: '🇨🇳 China' },
  { code: 'kr',  label: '🇰🇷 South Korea' },
  { code: 'th',  label: '🇹🇭 Thailand' },
  { code: 'id',  label: '🇮🇩 Indonesia' },
  { code: 'br',  label: '🇧🇷 Brazil' },
  { code: 'in',  label: '🇮🇳 India' },
  { code: 'ru',  label: '🇷🇺 Russia' },
  { code: 'nl',  label: '🇳🇱 Netherlands' },
  { code: 'ca',  label: '🇨🇦 Canada' },
];

function statusBadge(s?: TestStatus, latency?: number) {
  if (!s || s === 'pending') return <span className="proxy-badge badge-pending">—</span>;
  if (s === 'testing') return <span className="proxy-badge badge-testing">⏳</span>;
  if (s === 'ok') return <span className="proxy-badge badge-ok">✓ {latency != null ? `${latency}ms` : ''}</span>;
  return <span className="proxy-badge badge-fail">✗ fail</span>;
}

function uptimeBar(uptime?: number) {
  if (uptime == null) return <span className="muted">—</span>;
  const cls = uptime >= 80 ? 'uptime-high' : uptime >= 50 ? 'uptime-mid' : 'uptime-low';
  return (
    <div className="uptime-wrap">
      <div className="uptime-bar"><div className={`uptime-fill ${cls}`} style={{ width: `${uptime}%` }} /></div>
      <span className="uptime-label">{uptime.toFixed(0)}%</span>
    </div>
  );
}

/* ─── Setup Guide Component ──────────────────────────────────────────────── */
function SetupGuide({ onClose }: { onClose: () => void }) {
  const [activeStep, setActiveStep] = useState(0);
  const { t, language } = useI18n();

  const steps = [
    {
      icon: '🔎',
      title: 'Bước 1: Chọn nguồn và Fetch Proxy',
      titleEn: 'Step 1: Choose Source & Fetch Proxies',
      color: '#7a5af8',
      content: (
        <div className="sg-step-body">
          <p className="sg-desc">Chọn tab nguồn phù hợp và nhấn <strong>Lấy Proxy</strong> để tải danh sách proxy.</p>

          <div className="sg-options-grid">
            <div className="sg-option">
              <div className="sg-option-icon">🔗</div>
              <div>
                <strong>ProxyScrape (Khuyến nghị)</strong>
                <p>Nguồn miễn phí, tự động cập nhật. Chọn quốc gia (VN, US, SG…) và mức ẩn danh <em>Elite</em> để đảm bảo chất lượng.</p>
                <div className="sg-tip">⚡ Elite proxy ẩn IP thật hoàn toàn, không tiết lộ bạn đang dùng proxy</div>
              </div>
            </div>
            <div className="sg-option">
              <div className="sg-option-icon">🌐</div>
              <div>
                <strong>Custom URL</strong>
                <p>Nhập URL API trả về danh sách proxy dạng JSON, text hoặc CSV.</p>
                <div className="sg-code">https://api.example.com/proxies.json</div>
              </div>
            </div>
            <div className="sg-option">
              <div className="sg-option-icon">📋</div>
              <div>
                <strong>Dán danh sách (3 định dạng)</strong>
                <pre className="sg-pre">{`# Định dạng Text (mỗi dòng 1 proxy):
socks5://1.2.3.4:1080
http://5.6.7.8:8080

# Định dạng JSON:
{"proxies":[{"ip":"1.2.3.4","port":1080,"protocol":"socks5"}]}

# Định dạng CSV:
ip,port,protocol
1.2.3.4,1080,socks5`}</pre>
              </div>
            </div>
            <div className="sg-option">
              <div className="sg-option-icon">🔌</div>
              <div>
                <strong>Một Proxy đơn</strong>
                <p>Thêm thủ công 1 proxy, hỗ trợ xác thực user/pass.</p>
                <pre className="sg-pre">{`socks5://user:pass@1.2.3.4:1080
http://1.2.3.4:8080`}</pre>
              </div>
            </div>
          </div>

          <div className="sg-note">
            💡 <strong>Mẹo:</strong> Bật <em>Auto-test sau khi fetch</em> trong ⚙ Settings — hệ thống sẽ tự test ngay sau khi tải xong.
          </div>
        </div>
      ),
      contentEn: (
        <div className="sg-step-body">
          <p className="sg-desc">Select the appropriate source tab and click <strong>Fetch Proxies</strong> to load the proxy list.</p>

          <div className="sg-options-grid">
            <div className="sg-option">
              <div className="sg-option-icon">🔗</div>
              <div>
                <strong>ProxyScrape (Recommended)</strong>
                <p>Free source, auto-updated. Select country (VN, US, SG...) and anonymity level <em>Elite</em> to ensure quality.</p>
                <div className="sg-tip">⚡ Elite proxies hide your real IP completely, not revealing you use a proxy</div>
              </div>
            </div>
            <div className="sg-option">
              <div className="sg-option-icon">🌐</div>
              <div>
                <strong>Custom URL</strong>
                <p>Enter an API URL that returns a proxy list in JSON, plain text, or CSV format.</p>
                <div className="sg-code">https://api.example.com/proxies.json</div>
              </div>
            </div>
            <div className="sg-option">
              <div className="sg-option-icon">📋</div>
              <div>
                <strong>Paste List (3 formats)</strong>
                <pre className="sg-pre">{`# Text format (one per line):
socks5://1.2.3.4:1080
http://5.6.7.8:8080

# JSON format:
{"proxies":[{"ip":"1.2.3.4","port":1080,"protocol":"socks5"}]}

# CSV format:
ip,port,protocol
1.2.3.4,1080,socks5`}</pre>
              </div>
            </div>
            <div className="sg-option">
              <div className="sg-option-icon">🔌</div>
              <div>
                <strong>Single Proxy</strong>
                <p>Manually add a single proxy, supports user/pass authentication.</p>
                <pre className="sg-pre">{`socks5://user:pass@1.2.3.4:1080
http://1.2.3.4:8080`}</pre>
              </div>
            </div>
          </div>

          <div className="sg-note">
            💡 <strong>Tip:</strong> Enable <em>Auto-test after fetch</em> in ⚙ Settings — the system will automatically test them right after loading.
          </div>
        </div>
      ),
    },
    {
      icon: '🧪',
      title: 'Bước 2: Test và xác minh proxy',
      titleEn: 'Step 2: Test & Verify Proxies',
      color: '#0ea5e9',
      content: (
        <div className="sg-step-body">
          <p className="sg-desc">Sau khi fetch, nhấn <strong>Test tất cả</strong> để kiểm tra proxy nào hoạt động.</p>

          <div className="sg-test-explain">
            <div className="sg-test-type">
              <div className="sg-badge-demo" style={{ background: 'rgba(16,185,129,0.15)', color: '#34d399', border: '1px solid rgba(16,185,129,0.25)' }}>✓ 245ms</div>
              <div>
                <strong>HTTP/HTTPS Proxy</strong>
                <p>Test bằng cách gửi HTTP request qua proxy tới URL kiểm tra (mặc định: <code>https://api.ipify.org</code>). Trả về latency thực tế và IP đầu ra.</p>
              </div>
            </div>
            <div className="sg-test-type">
              <div className="sg-badge-demo" style={{ background: 'rgba(122,90,248,0.15)', color: '#a78bfa', border: '1px solid rgba(122,90,248,0.25)' }}>✓ 120ms</div>
              <div>
                <strong>SOCKS4/SOCKS5 Proxy</strong>
                <p>Test bằng TCP connect đến host:port của proxy. Proxy alive = kết nối thành công trong timeout. 💡 SOCKS có thể dùng cho cả HTTP và HTTPS traffic.</p>
              </div>
            </div>
            <div className="sg-test-type">
              <div className="sg-badge-demo" style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171', border: '1px solid rgba(239,68,68,0.2)' }}>✗ fail</div>
              <div>
                <strong>Proxy dead</strong>
                <p>Không kết nối được trong thời gian timeout (mặc định 8s). Ảnh hưởng score — proxy này sẽ xuống cuối danh sách.</p>
              </div>
            </div>
          </div>

          <div className="sg-setting-hint">
            <strong>⚙ Cài đặt test trong Settings:</strong>
            <ul>
              <li><strong>Test URL</strong> — URL để gửi request qua proxy. Mặc định <code>https://api.ipify.org?format=json</code></li>
              <li><strong>Timeout</strong> — Thời gian chờ tối đa (ms). Khuyến nghị 8000–12000ms</li>
              <li><strong>Số luồng</strong> — Test bao nhiêu proxy cùng lúc. 10–20 là phù hợp</li>
            </ul>
          </div>
        </div>
      ),
      contentEn: (
        <div className="sg-step-body">
          <p className="sg-desc">After fetching, click <strong>Test All</strong> to check which proxies are working.</p>

          <div className="sg-test-explain">
            <div className="sg-test-type">
              <div className="sg-badge-demo" style={{ background: 'rgba(16,185,129,0.15)', color: '#34d399', border: '1px solid rgba(16,185,129,0.25)' }}>✓ 245ms</div>
              <div>
                <strong>HTTP/HTTPS Proxy</strong>
                <p>Tested by sending an HTTP request through the proxy to the test URL (default: <code>https://api.ipify.org</code>). Returns actual latency and exit IP.</p>
              </div>
            </div>
            <div className="sg-test-type">
              <div className="sg-badge-demo" style={{ background: 'rgba(122,90,248,0.15)', color: '#a78bfa', border: '1px solid rgba(122,90,248,0.25)' }}>✓ 120ms</div>
              <div>
                <strong>SOCKS4/SOCKS5 Proxy</strong>
                <p>Tested by TCP connection to the proxy's host:port. Proxy alive = connection succeeded within timeout. 💡 SOCKS can be used for both HTTP and HTTPS traffic.</p>
              </div>
            </div>
            <div className="sg-test-type">
              <div className="sg-badge-demo" style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171', border: '1px solid rgba(239,68,68,0.2)' }}>✗ fail</div>
              <div>
                <strong>Proxy dead</strong>
                <p>Failed to connect within timeout (default 8s). Affects score — this proxy will move to the bottom of the list.</p>
              </div>
            </div>
          </div>

          <div className="sg-setting-hint">
            <strong>⚙ Test Settings in Settings:</strong>
            <ul>
              <li><strong>Test URL</strong> — URL to send requests through the proxy. Default: <code>https://api.ipify.org?format=json</code></li>
              <li><strong>Timeout</strong> — Max wait time (ms). Recommended: 8000–12000ms</li>
              <li><strong>Concurrency</strong> — How many proxies to test at once. 10–20 is suitable</li>
            </ul>
          </div>
        </div>
      ),
    },
    {
      icon: '✅',
      title: 'Bước 3: Chọn proxy tốt và Import',
      titleEn: 'Step 3: Select Good Proxies & Import',
      color: '#10b981',
      content: (
        <div className="sg-step-body">
          <p className="sg-desc">Chọn các proxy đã test thành công và import thành <strong>Network Profile</strong>.</p>

          <div className="sg-flow">
            <div className="sg-flow-step">
              <div className="sg-flow-num">1</div>
              <div>
                <strong>Nhấn “Chọn proxy hoạt động”</strong>
                <p>Tự động tick tất cả proxy có status ✓ OK</p>
              </div>
            </div>
            <div className="sg-flow-arrow">↓</div>
            <div className="sg-flow-step">
              <div className="sg-flow-num">2</div>
              <div>
                <strong>Nhấn “Import vào Profile”</strong>
                <p>Mỗi proxy → 1 <strong>Network Profile</strong> với ID dạng <code>pool-proxy-{'{ip}'}-{'{port}'}</code></p>
                <p style={{fontSize:'0.8rem', marginTop:4, color:'var(--text-secondary)'}}>Protocol: <em>socks4/socks5 → SOCKS5 mode</em> | <em>http/https → HTTP-Proxy mode</em></p>
              </div>
            </div>
            <div className="sg-flow-arrow">↓</div>
            <div className="sg-flow-step">
              <div className="sg-flow-num">3</div>
              <div>
                <strong>Kiểm tra Network Profiles ở dưới</strong>
                <p>Các proxy vừa import xuất hiện trong bảng Network Profiles cùng trang này</p>
              </div>
            </div>
          </div>

          <div className="sg-note">
            💡 <strong>Tiền tố tên Profile</strong> có thể thay trong ⚙ Settings (mặc định: <code>pool-proxy</code>). Đổi thành tên dự án hoặc provider để phân biệt dễ hơn.
          </div>
        </div>
      ),
      contentEn: (
        <div className="sg-step-body">
          <p className="sg-desc">Select successfully tested proxies and import them as <strong>Network Profiles</strong>.</p>

          <div className="sg-flow">
            <div className="sg-flow-step">
              <div className="sg-flow-num">1</div>
              <div>
                <strong>Click "Select Working"</strong>
                <p>Automatically checks all proxies with status ✓ OK</p>
              </div>
            </div>
            <div className="sg-flow-arrow">↓</div>
            <div className="sg-flow-step">
              <div className="sg-flow-num">2</div>
              <div>
                <strong>Click "Import to Profiles"</strong>
                <p>Each proxy → 1 <strong>Network Profile</strong> with ID like <code>pool-proxy-{'{ip}'}-{'{port}'}</code></p>
                <p style={{fontSize:'0.8rem', marginTop:4, color:'var(--text-secondary)'}}>Protocol: <em>socks4/socks5 → SOCKS5 mode</em> | <em>http/https → HTTP-Proxy mode</em></p>
              </div>
            </div>
            <div className="sg-flow-arrow">↓</div>
            <div className="sg-flow-step">
              <div className="sg-flow-num">3</div>
              <div>
                <strong>Check Network Profiles below</strong>
                <p>The imported proxies will appear in the Network Profiles table on this page</p>
              </div>
            </div>
          </div>

          <div className="sg-note">
            💡 <strong>Profile Name Prefix</strong> can be customized in ⚙ Settings (default: <code>pool-proxy</code>). Change it to your project name or provider to differentiate easily.
          </div>
        </div>
      ),
    },
    {
      icon: '💻',
      title: 'Bước 4: Tạo Worker và gán Network Profile',
      titleEn: 'Step 4: Create Worker & Assign Network Profile',
      color: '#f59e0b',
      content: (
        <div className="sg-step-body">
          <p className="sg-desc">Worker là đơn vị thực thi request. Mỗi Worker gắn với 1 Provider và 1 Network Profile (proxy).</p>

          <div className="sg-worker-guide">
            <div className="sg-worker-step">
              <div className="sg-step-badge" style={{background:'rgba(245,158,11,0.15)', color:'#fbbf24'}}>1</div>
              <div>
                <strong>Kéo xuống phần "Workers" cùng trang này</strong>
                <p>Nhấn nút <strong>+ Add Worker</strong></p>
              </div>
            </div>
            <div className="sg-worker-step">
              <div className="sg-step-badge" style={{background:'rgba(245,158,11,0.15)', color:'#fbbf24'}}>2</div>
              <div>
                <strong>Cấu hình Worker:</strong>
                <div className="sg-worker-fields">
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Provider ID</span>
                    <span className="sg-field-val"><code>qwen-ai</code> (tên của provider)</span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Account ID</span>
                    <span className="sg-field-val">ID tài khoản cụ thể, hoặc để trống = dùng cho tất cả</span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Base URL</span>
                    <span className="sg-field-val"><code>http://localhost:3001</code> (URL của proxy server này)</span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Network Profile</span>
                    <span className="sg-field-val" style={{color:'#34d399'}}>Chọn proxy vừa import — ví dụ: <code>pool-proxy-1.2.3.4-1080</code></span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Max Concurrent Runs</span>
                    <span className="sg-field-val">Số request tối đa chạy song song qua proxy này (khuyến nghị: 2–5)</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="sg-worker-step">
              <div className="sg-step-badge" style={{background:'rgba(245,158,11,0.15)', color:'#fbbf24'}}>3</div>
              <div>
                <strong>Nhấn Verify IP</strong>
                <p>Kiểm tra worker thực sự đang dùng proxy IP đúng. Nếu khớp với IP proxy → hoạt động chính xác.</p>
              </div>
            </div>
          </div>

          <div className="sg-note sg-note-warn">
            ⚠️ <strong>Lưu ý:</strong> Mỗi proxy chỉ nên gán cho 1 worker. Nếu gán nhiều worker cùng 1 proxy, giới hạn <em>maxConcurrentRuns</em> sẽ chia sẻ giữa các worker đó.
          </div>
        </div>
      ),
      contentEn: (
        <div className="sg-step-body">
          <p className="sg-desc">Workers execute requests. Each worker is bound to 1 Provider and 1 Network Profile (proxy).</p>

          <div className="sg-worker-guide">
            <div className="sg-worker-step">
              <div className="sg-step-badge" style={{background:'rgba(245,158,11,0.15)', color:'#fbbf24'}}>1</div>
              <div>
                <strong>Scroll down to "Workers" on this page</strong>
                <p>Click the <strong>+ Add Worker</strong> button</p>
              </div>
            </div>
            <div className="sg-worker-step">
              <div className="sg-step-badge" style={{background:'rgba(245,158,11,0.15)', color:'#fbbf24'}}>2</div>
              <div>
                <strong>Configure Worker:</strong>
                <div className="sg-worker-fields">
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Provider ID</span>
                    <span className="sg-field-val"><code>qwen-ai</code> (provider name)</span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Account ID</span>
                    <span className="sg-field-val">Specific account ID, or leave blank to use for all</span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Base URL</span>
                    <span className="sg-field-val"><code>http://localhost:3001</code> (URL of this proxy manager server)</span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Network Profile</span>
                    <span className="sg-field-val" style={{color:'#34d399'}}>Select the imported proxy — e.g. <code>pool-proxy-1.2.3.4-1080</code></span>
                  </div>
                  <div className="sg-worker-field">
                    <span className="sg-field-label">Max Concurrent Runs</span>
                    <span className="sg-field-val">Max parallel requests through this proxy (recommended: 2–5)</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="sg-worker-step">
              <div className="sg-step-badge" style={{background:'rgba(245,158,11,0.15)', color:'#fbbf24'}}>3</div>
              <div>
                <strong>Click Verify IP</strong>
                <p>Verify that the worker is using the correct proxy IP. If it matches the proxy IP → working properly.</p>
              </div>
            </div>
          </div>

          <div className="sg-note sg-note-warn">
            ⚠️ <strong>Warning:</strong> Each proxy should only be assigned to 1 worker. If multiple workers share the same proxy, the <em>maxConcurrentRuns</em> limit will be shared among them.
          </div>
        </div>
      ),
    },
    {
      icon: '🔄',
      title: 'Bước 5: Quản lý pool liên tục',
      titleEn: 'Step 5: Ongoing Pool Management',
      color: '#ec4899',
      content: (
        <div className="sg-step-body">
          <p className="sg-desc">Pool proxy cần được kiểm tra thường xuyên và thay mới khi có proxy lỗi.</p>

          <div className="sg-maintain-grid">
            <div className="sg-maintain-card">
              <div className="sg-maintain-icon">🔄</div>
              <strong>Làm mới Proxy Chết</strong>
              <p>Nhấn <strong>Refresh Dead</strong> — hệ thống tự động:</p>
              <ol>
                <li>Tìm các Network Profile pool đã lỗi</li>
                <li>Fetch proxy mới từ cùng nguồn</li>
                <li>Thay thế proxy chết bằng proxy mới</li>
              </ol>
            </div>
            <div className="sg-maintain-card">
              <div className="sg-maintain-icon">📋</div>
              <strong>Verify Workers định kỳ</strong>
              <p>Nhấn <strong>Verify All</strong> ở đầu trang để kiểm tra IP thực tế của tất cả worker.</p>
              <p>Worker có status → <strong>healthy</strong> là đang hoạt động bình thường.</p>
            </div>
            <div className="sg-maintain-card">
              <div className="sg-maintain-icon">📊</div>
              <strong>Score độ tin cậy</strong>
              <p>Hệ thống tự xếp hạng proxy theo:</p>
              <ul>
                <li>Uptime % × 2 điểm</li>
                <li>Test OK: +50 điểm</li>
                <li>Elite: +20 | Anonymous: +10</li>
                <li>Latency thấp: điểm cao hơn</li>
              </ul>
              <p style={{marginTop:6, fontSize:'0.8rem', color:'var(--text-secondary)'}}>Proxy score cao nhất luôn đứng đầu danh sách.</p>
            </div>
          </div>

          <div className="sg-note">
            💡 <strong>Khuyến nghị:</strong> Fetch mới + Test lại hằng ngày. Pool proxy miễn phí thường thay đổi nhanh. Giữ bà top N = 20–50 proxy để luôn có dự phòng.
          </div>
        </div>
      ),
      contentEn: (
        <div className="sg-step-body">
          <p className="sg-desc">The proxy pool should be regularly checked and refreshed when proxies fail.</p>

          <div className="sg-maintain-grid">
            <div className="sg-maintain-card">
              <div className="sg-maintain-icon">🔄</div>
              <strong>Refresh Dead Proxies</strong>
              <p>Click <strong>Refresh Dead</strong> — the system will automatically:</p>
              <ol>
                <li>Identify failed pool Network Profiles</li>
                <li>Fetch new proxies from the same sources</li>
                <li>Replace dead proxies with fresh ones</li>
              </ol>
            </div>
            <div className="sg-maintain-card">
              <div className="sg-maintain-icon">📋</div>
              <strong>Periodically Verify Workers</strong>
              <p>Click <strong>Verify All</strong> at the top of the page to check the actual IP of all workers.</p>
              <p>Workers with status → <strong>healthy</strong> are operating normally.</p>
            </div>
            <div className="sg-maintain-card">
              <div className="sg-maintain-icon">📊</div>
              <strong>Reliability Score</strong>
              <p>Proxies are ranked based on:</p>
              <ul>
                <li>Uptime % × 2 points</li>
                <li>Test OK: +50 points</li>
                <li>Elite: +20 | Anonymous: +10</li>
                <li>Low Latency: higher score</li>
              </ul>
              <p style={{marginTop:6, fontSize:'0.8rem', color:'var(--text-secondary)'}}>Highest-scoring proxies always stay at the top of the list.</p>
            </div>
          </div>

          <div className="sg-note">
            💡 <strong>Recommendation:</strong> Fetch new proxies and re-test daily. Free proxy pools change rapidly. Keep top N = 20–50 proxies for redundancy.
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="sg-overlay" onClick={onClose}>
      <div className="sg-modal" onClick={e => e.stopPropagation()}>
        <div className="sg-modal-header">
          <div>
            <h3 className="sg-modal-title">📖 {t('pf.guideTitle')}</h3>
            <p className="sg-modal-sub">{t('pf.guideSubtitle')}</p>
          </div>
          <button className="modal-close-btn" onClick={onClose}>x</button>
        </div>

        {/* Step Pills */}
        <div className="sg-step-pills">
          {steps.map((s, i) => (
            <button
              key={i}
              className={`sg-pill${activeStep === i ? ' sg-pill-active' : ''}`}
              style={activeStep === i ? { borderColor: s.color, color: s.color, background: `${s.color}18` } : {}}
              onClick={() => setActiveStep(i)}
            >
              <span>{s.icon}</span>
              <span className="sg-pill-label">{language === 'en' ? `Step ${i + 1}` : `B${i + 1}`}</span>
            </button>
          ))}
        </div>

        {/* Step Content */}
        <div className="sg-content">
          <div className="sg-step-header" style={{ borderLeftColor: steps[activeStep].color }}>
            <span className="sg-step-icon">{steps[activeStep].icon}</span>
            <div>
              <h4 className="sg-step-title">{language === 'en' ? steps[activeStep].titleEn : steps[activeStep].title}</h4>
            </div>
          </div>
          {language === 'en' ? (steps[activeStep].contentEn || steps[activeStep].content) : steps[activeStep].content}
        </div>

        {/* Nav */}
        <div className="sg-nav">
          <button className="btn secondary" onClick={() => setActiveStep(i => Math.max(0, i - 1))} disabled={activeStep === 0}>
            {t('pf.guidePrev')}
          </button>
          <div className="sg-dots">
            {steps.map((_, i) => (
              <button key={i} className={`sg-dot${activeStep === i ? ' sg-dot-active' : ''}`} onClick={() => setActiveStep(i)} />
            ))}
          </div>
          {activeStep < steps.length - 1 ? (
            <button className="btn" onClick={() => setActiveStep(i => i + 1)}>{t('pf.guideNext')}</button>
          ) : (
            <button className="btn" style={{ background: 'linear-gradient(135deg,#10b981,#0ea5e9)' }} onClick={onClose}>
              {t('pf.guideStart')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}


/* ─── Main Component ─────────────────────────────────────────────────────── */
export default function ProxyPoolManager({ onImportSuccess }: { onImportSuccess?: () => void }) {
  const { t } = useI18n();
  const [cfg, setCfg] = useState<FetcherConfig | null>(null);
  const [proxies, setProxies] = useState<FetchedProxy[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [inputTab, setInputTab] = useState<InputTab>('proxyscrape');
  const [fetching, setFetching] = useState(false);
  const [testing, setTesting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [healthChecking, setHealthChecking] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'info' | 'ok' | 'error' } | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [psCountry, setPsCountry] = useState('vn');
  const [customUrl, setCustomUrl] = useState('');
  const [manualText, setManualText] = useState('');
  const [singleProxy, setSingleProxy] = useState('');
  const msgTimer = useRef<any>(null);

  useEffect(() => { loadConfig(); loadProxies(); }, []);

  function flash(text: string, type: 'info' | 'ok' | 'error' = 'info') {
    setMsg({ text, type });
    clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMsg(null), 4000);
  }

  async function loadConfig() {
    try {
      const r = await fetch('/api/proxy-fetcher/config');
      const data = await r.json();
      setCfg(data);
      const ps = data.sources?.find((s: ProxySource) => s.type === 'proxyscrape' && s.enabled);
      if (ps?.country) setPsCountry(ps.country);
    } catch { /* ignore */ }
  }

  async function loadProxies() {
    try {
      const r = await fetch('/api/proxy-fetcher/proxies');
      const data = await r.json();
      if (Array.isArray(data.proxies)) setProxies(data.proxies);
    } catch { /* ignore */ }
  }

  async function saveConfig(patch: Partial<FetcherConfig>) {
    const r = await fetch('/api/proxy-fetcher/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await r.json();
    setCfg(data);
  }

  async function doFetch() {
    setFetching(true);
    setSelected(new Set());
    flash(t('pf.fetching'), 'info');
    try {
      // Build sources based on current inputTab
      let sources: ProxySource[] = [];
      if (inputTab === 'proxyscrape') {
        sources = [{ id: 'proxyscrape-vn', type: 'proxyscrape', name: 'ProxyScrape', enabled: true, country: psCountry }];
        await saveConfig({ sources });
      } else if (inputTab === 'url') {
        sources = [{ id: 'custom-url', type: 'url', name: 'Custom URL', enabled: true, url: customUrl }];
        await saveConfig({ sources });
      } else if (inputTab === 'manual') {
        sources = [{ id: 'manual', type: 'manual', name: 'Manual', enabled: true, rawContent: manualText }];
        await saveConfig({ sources });
      } else if (inputTab === 'single') {
        sources = [{ id: 'single', type: 'single', name: 'Single', enabled: true, singleProxy }];
        await saveConfig({ sources });
      }
      const r = await fetch('/api/proxy-fetcher/fetch', { method: 'POST' });
      const data = await r.json();
      setProxies(data.proxies || []);
      flash(`${t('pf.fetchOk')} ${data.total} proxies`, 'ok');
      // auto-test if enabled
      if (cfg?.autoTest && data.total > 0) {
        setTimeout(() => doTestAll(data.proxies), 800);
      }
    } catch (err) {
      flash(t('pf.fetchError'), 'error');
    } finally {
      setFetching(false);
    }
  }

  async function doTestAll(list?: FetchedProxy[]) {
    if (testing) return;
    setTesting(true);
    flash(t('pf.testing'), 'info');
    try {
      setProxies(prev => prev.map(p => ({ ...p, testStatus: 'testing' as TestStatus })));
      const r = await fetch('/api/proxy-fetcher/test-all', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await r.json();
      setProxies(data.proxies || []);
      const ok = (data.proxies || []).filter((p: FetchedProxy) => p.testStatus === 'ok').length;
      flash(`${t('pf.testOk')} ${ok}/${data.total}`, 'ok');
    } catch {
      flash(t('pf.testError'), 'error');
    } finally {
      setTesting(false);
    }
  }

  async function doTestSelected() {
    if (!selected.size || testing) return;
    setTesting(true);
    flash(t('pf.testing'), 'info');
    try {
      const proxyUrls = [...selected];
      setProxies(prev => prev.map(p => selected.has(p.proxy) ? { ...p, testStatus: 'testing' as TestStatus } : p));
      const r = await fetch('/api/proxy-fetcher/test', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proxies: proxyUrls }),
      });
      const data = await r.json();
      setProxies(prev => prev.map(p => {
        const res = data.results?.[p.proxy];
        if (!res) return p;
        return { ...p, testStatus: res.ok ? 'ok' : 'fail', testLatency: res.latency, testIp: res.ip, testError: res.error, testedAt: Date.now() };
      }));
      flash(t('pf.testOk'), 'ok');
    } catch {
      flash(t('pf.testError'), 'error');
    } finally {
      setTesting(false);
    }
  }

  async function doImport() {
    const toImport = proxies.filter(p => selected.has(p.proxy));
    if (!toImport.length) { flash(t('pf.selectFirst'), 'error'); return; }
    setImporting(true);
    try {
      const r = await fetch('/api/proxy-fetcher/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proxies: toImport, prefix: cfg?.profileNamePrefix }),
      });
      const data = await r.json();
      flash(`${t('pf.importOk')} ${data.total} profiles`, 'ok');
      setSelected(new Set());
      if (onImportSuccess) onImportSuccess();
    } catch {
      flash(t('pf.importError'), 'error');
    } finally {
      setImporting(false);
    }
  }

  async function doRefresh() {
    setRefreshing(true);
    flash(t('pf.refreshing'), 'info');
    try {
      const r = await fetch('/api/proxy-fetcher/refresh', { method: 'POST' });
      const data = await r.json();
      flash(data.message || `${t('pf.refreshOk')} ${data.replaced}`, 'ok');
      if (onImportSuccess) onImportSuccess();
    } catch {
      flash(t('pf.refreshError'), 'error');
    } finally {
      setRefreshing(false);
    }
  }

  async function doHealthCheck() {
    setHealthChecking(true);
    flash(t('pf.healthChecking'), 'info');
    try {
      const r = await fetch('/api/proxy-fetcher/health-check', { method: 'POST' });
      const data = await r.json();
      flash(`${t('pf.healthCheckOk')} checked=${data.checked} dead=${data.dead} replaced=${data.replaced}`, data.replaced > 0 ? 'ok' : 'info');
      if (data.replaced > 0 && onImportSuccess) onImportSuccess();
    } catch {
      flash(t('pf.healthCheckError'), 'error');
    } finally {
      setHealthChecking(false);
    }
  }

  function toggleSelect(proxy: string) {
    setSelected(prev => {
      const s = new Set(prev);
      s.has(proxy) ? s.delete(proxy) : s.add(proxy);
      return s;
    });
  }

  function selectAll() {
    setSelected(prev => prev.size === proxies.length ? new Set() : new Set(proxies.map(p => p.proxy)));
  }

  function selectGood() {
    setSelected(new Set(proxies.filter(p => p.testStatus === 'ok').map(p => p.proxy)));
  }

  if (!cfg) return <div className="muted" style={{ padding: 'var(--space-4)' }}>Loading proxy fetcher…</div>;

  return (
    <div className={`surface-card pf-container${!cfg.enabled ? ' pf-disabled' : ''}`}>
      {/* ── Setup Guide Modal ── */}
      {showGuide && <SetupGuide onClose={() => setShowGuide(false)} />}

      {/* ── Header ── */}
      <div className="surface-card-head pf-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <span className="pf-header-icon">🌐</span>
          <h3>{t('pf.title')}</h3>
          {cfg.lastFetchedAt && (
            <span className="muted" style={{ fontSize: '0.78rem' }}>
              {t('pf.lastFetch')}: {new Date(cfg.lastFetchedAt).toLocaleString()}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <label className="pf-toggle-wrap" title={t('pf.enableDisable')}>
            <input type="checkbox" checked={cfg.enabled}
              onChange={e => { const v = e.target.checked; setCfg(c => c ? { ...c, enabled: v } : c); saveConfig({ enabled: v }); }} />
            <span className="pf-toggle-label">{cfg.enabled ? t('common.enabled') : t('common.disabled')}</span>
          </label>
          <button className="btn secondary" style={{ fontSize: '0.8rem', padding: '5px 10px' }}
            onClick={() => setShowHelp(h => !h)}>?</button>
          <button className="btn secondary" style={{ fontSize: '0.8rem', padding: '5px 12px', background: 'linear-gradient(135deg,rgba(122,90,248,0.15),rgba(14,165,233,0.1))', border: '1px solid rgba(122,90,248,0.3)', color: 'var(--text-primary)' }}
            onClick={() => setShowGuide(true)}>📖 {t('pf.guideBtn')}</button>
          <button className="btn secondary" style={{ fontSize: '0.8rem', padding: '5px 10px' }}
            onClick={() => setShowConfig(s => !s)}>⚙ {t('pf.settings')}</button>
        </div>
      </div>

      {/* ── Help Panel ── */}
      {showHelp && (
        <div className="pf-help-panel">
          <h4>📖 {t('pf.helpTitle')}</h4>
          <div className="pf-help-grid">
            <div>
              <strong>ProxyScrape</strong>
              <p>{t('pf.helpPs')}</p>
            </div>
            <div>
              <strong>{t('pf.tabUrl')}</strong>
              <p>{t('pf.helpUrl')}</p>
              <code>https://example.com/proxies.json</code>
            </div>
            <div>
              <strong>{t('pf.tabManual')}</strong>
              <p>{t('pf.helpManual')}</p>
              <pre>{`# Text format (one per line):
socks5://1.2.3.4:1080
http://5.6.7.8:8080

# JSON format (proxyscrape compatible):
{"proxies":[{"ip":"...","port":1080,"protocol":"socks5"}]}

# CSV format:
ip,port,protocol
1.2.3.4,1080,socks5`}</pre>
            </div>
            <div>
              <strong>{t('pf.tabSingle')}</strong>
              <p>{t('pf.helpSingle')}</p>
              <code>socks5://username:password@host:port</code>
            </div>
          </div>
          <div className="pf-help-workflow">
            <strong>🔄 {t('pf.helpWorkflow')}</strong>
            <div className="pf-workflow-steps">
              {['Fetch', 'Auto-Test', 'Select Good', 'Import to Network Profiles', 'Use in Workers'].map((s, i) => (
                <React.Fragment key={i}>
                  <div className="pf-workflow-step">{i + 1}. {s}</div>
                  {i < 4 && <span className="pf-workflow-arrow">→</span>}
                </React.Fragment>
              ))}
            </div>
            <p style={{ marginTop: 'var(--space-2)', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {t('pf.helpRefresh')}
            </p>
          </div>
        </div>
      )}

      {/* ── Settings Panel ── */}
      {showConfig && (
        <div className="pf-settings-panel">
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <label className="field">
              <span>{t('pf.settingTestUrl')}</span>
              <input value={cfg.testUrl} onChange={e => setCfg(c => c ? { ...c, testUrl: e.target.value } : c)}
                onBlur={() => saveConfig({ testUrl: cfg.testUrl })} />
            </label>
            <label className="field">
              <span>{t('pf.settingTimeout')} (ms)</span>
              <input type="number" value={cfg.testTimeoutMs} min={1000} max={30000}
                onChange={e => setCfg(c => c ? { ...c, testTimeoutMs: +e.target.value } : c)}
                onBlur={() => saveConfig({ testTimeoutMs: cfg.testTimeoutMs })} />
            </label>
            <label className="field">
              <span>{t('pf.settingConcurrency')}</span>
              <input type="number" value={cfg.testConcurrency} min={1} max={50}
                onChange={e => setCfg(c => c ? { ...c, testConcurrency: +e.target.value } : c)}
                onBlur={() => saveConfig({ testConcurrency: cfg.testConcurrency })} />
            </label>
            <label className="field">
              <span>{t('pf.settingTopN')}</span>
              <input type="number" value={cfg.topN} min={1}
                onChange={e => setCfg(c => c ? { ...c, topN: +e.target.value } : c)}
                onBlur={() => saveConfig({ topN: cfg.topN })} />
            </label>
            <label className="field">
              <span>{t('pf.settingPrefix')}</span>
              <input value={cfg.profileNamePrefix}
                onChange={e => setCfg(c => c ? { ...c, profileNamePrefix: e.target.value } : c)}
                onBlur={() => saveConfig({ profileNamePrefix: cfg.profileNamePrefix })} />
            </label>
            <label className="field">
              <span>{t('pf.settingMinUptime')} (%)</span>
              <input type="number" value={cfg.filter.minUptime} min={0} max={100}
                onChange={e => setCfg(c => c ? { ...c, filter: { ...c.filter, minUptime: +e.target.value } } : c)}
                onBlur={() => saveConfig({ filter: cfg.filter })} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-4)', marginTop: 'var(--space-2)' }}>
            <label className="toggle-field">
              <input type="checkbox" checked={cfg.autoTest}
                onChange={e => { saveConfig({ autoTest: e.target.checked }); setCfg(c => c ? { ...c, autoTest: e.target.checked } : c); }} />
              <span>{t('pf.settingAutoTest')}</span>
            </label>
            <label className="toggle-field">
              <input type="checkbox" checked={cfg.autoRefresh}
                onChange={e => { saveConfig({ autoRefresh: e.target.checked }); setCfg(c => c ? { ...c, autoRefresh: e.target.checked } : c); }} />
              <span>{t('pf.settingAutoRefresh')}</span>
            </label>
            <label className="toggle-field">
              <input type="checkbox" checked={cfg.healthCheckEnabled}
                onChange={e => { saveConfig({ healthCheckEnabled: e.target.checked }); setCfg(c => c ? { ...c, healthCheckEnabled: e.target.checked } : c); }} />
              <span>{t('pf.settingHealthCheck')}</span>
            </label>
            {cfg.healthCheckEnabled && (
              <label className="field" style={{ minWidth: 140 }}>
                <span>{t('pf.settingHealthCheckInterval')} (min)</span>
                <input type="number" value={cfg.healthCheckIntervalMin} min={1} max={60}
                  onChange={e => setCfg(c => c ? { ...c, healthCheckIntervalMin: +e.target.value } : c)}
                  onBlur={() => saveConfig({ healthCheckIntervalMin: cfg.healthCheckIntervalMin })} />
              </label>
            )}
          </div>
        </div>
      )}

      {/* ── Source Tabs ── */}
      <div className="pf-source-tabs">
        {(['proxyscrape', 'url', 'manual', 'single'] as InputTab[]).map(tab => (
          <button key={tab} className={`pf-source-tab${inputTab === tab ? ' active' : ''}`}
            onClick={() => setInputTab(tab)} disabled={!cfg.enabled}>
            {tab === 'proxyscrape' && '🔗 '}
            {tab === 'url' && '🌐 '}
            {tab === 'manual' && '📋 '}
            {tab === 'single' && '🔌 '}
            {t(`pf.tab${tab.charAt(0).toUpperCase() + tab.slice(1)}`)}
          </button>
        ))}
      </div>

      {/* ── Source Input ── */}
      <div className="pf-source-input">
        {inputTab === 'proxyscrape' && (
          <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: 1, minWidth: 200 }}>
              <span>{t('pf.country')}</span>
              <select value={psCountry} onChange={e => setPsCountry(e.target.value)}>
                {COUNTRY_LIST.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </label>
            <div className="pf-filter-row">
              <label className="field">
                <span>{t('pf.filterAnonymity')}</span>
                <select value={cfg.filter.anonymity.join(',')}
                  onChange={e => { const v = e.target.value ? e.target.value.split(',') : []; const nf = { ...cfg.filter, anonymity: v }; setCfg(c => c ? { ...c, filter: nf } : c); saveConfig({ filter: nf }); }}>
                  <option value="">All</option>
                  <option value="elite">Elite only</option>
                  <option value="elite,anonymous">Elite + Anonymous</option>
                  <option value="anonymous">Anonymous only</option>
                </select>
              </label>
              <label className="field">
                <span>{t('pf.filterProtocol')}</span>
                <select value={cfg.filter.protocols.join(',')}
                  onChange={e => { const v = e.target.value ? e.target.value.split(',') : []; const nf = { ...cfg.filter, protocols: v }; setCfg(c => c ? { ...c, filter: nf } : c); saveConfig({ filter: nf }); }}>
                  <option value="">All</option>
                  <option value="http">HTTP only</option>
                  <option value="socks5">SOCKS5 only</option>
                  <option value="socks4">SOCKS4 only</option>
                  <option value="http,https">HTTP+HTTPS</option>
                  <option value="socks4,socks5">SOCKS4+5</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {inputTab === 'url' && (
          <label className="field">
            <span>{t('pf.sourceUrl')}</span>
            <input value={customUrl} onChange={e => setCustomUrl(e.target.value)}
              placeholder="https://api.example.com/proxies.json" />
          </label>
        )}

        {inputTab === 'manual' && (
          <label className="field">
            <span>{t('pf.manualInput')} <small>({t('pf.manualFormats')})</small></span>
            <textarea value={manualText} onChange={e => setManualText(e.target.value)}
              style={{ height: 100, fontFamily: 'monospace', fontSize: '0.82rem', resize: 'vertical' }}
              placeholder={`socks5://1.2.3.4:1080\nhttp://5.6.7.8:8080\n# or paste JSON / CSV`} />
          </label>
        )}

        {inputTab === 'single' && (
          <label className="field">
            <span>{t('pf.singleProxy')}</span>
            <input value={singleProxy} onChange={e => setSingleProxy(e.target.value)}
              placeholder="socks5://user:pass@host:port  or  http://host:port" />
          </label>
        )}
      </div>

      {/* ── Action Bar ── */}
      <div className="pf-action-bar">
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button className="btn pf-fetch-btn" onClick={doFetch} disabled={fetching || !cfg.enabled} id="pf-fetch-btn">
            {fetching ? <span className="capture-spinner-sm" /> : '⬇'}
            {fetching ? t('pf.fetching') : t('pf.fetch')}
          </button>
          <button className="btn secondary" onClick={() => doTestAll()} disabled={testing || !proxies.length || !cfg.enabled}>
            {testing ? <span className="capture-spinner-sm" style={{ borderTopColor: 'var(--color-accent)' }} /> : '🧪'}
            {testing ? t('pf.testing') : t('pf.testAll')}
          </button>
          <button className="btn secondary" onClick={doTestSelected} disabled={testing || !selected.size || !cfg.enabled}>
            🧪 {t('pf.testSelected')} {selected.size > 0 ? `(${selected.size})` : ''}
          </button>
          <button className="btn secondary" onClick={doRefresh} disabled={refreshing || !cfg.enabled}>
            {refreshing ? <span className="capture-spinner-sm" style={{ borderTopColor: 'var(--color-accent)' }} /> : '🔄'}
            {t('pf.refresh')}
          </button>
          <button className="btn secondary" onClick={doHealthCheck} disabled={healthChecking || !cfg.enabled}>
            {healthChecking ? <span className="capture-spinner-sm" style={{ borderTopColor: 'var(--color-accent)' }} /> : '💓'}
            {t('pf.healthCheck')}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          {proxies.length > 0 && (
            <>
              <button className="btn secondary" onClick={selectGood} style={{ fontSize: '0.82rem' }}>
                ✓ {t('pf.selectGood')}
              </button>
              <button className="btn secondary" onClick={selectAll} style={{ fontSize: '0.82rem' }}>
                {selected.size === proxies.length ? t('pf.deselectAll') : t('pf.selectAll')}
              </button>
            </>
          )}
          <button className="btn pf-import-btn" onClick={doImport} disabled={!selected.size || importing || !cfg.enabled}>
            {importing ? <span className="capture-spinner-sm" /> : '📥'}
            {t('pf.import')} {selected.size > 0 ? `(${selected.size})` : ''}
          </button>
        </div>
      </div>

      {/* ── Flash message ── */}
      {msg && (
        <div className={`validation-box status-${msg.type === 'ok' ? 'success' : msg.type === 'error' ? 'error' : 'info'}`}>
          {msg.text}
        </div>
      )}

      {/* ── Proxy Table ── */}
      {proxies.length > 0 && (
        <div className="table-wrap pf-table-wrap">
          <div className="pf-table-header">
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              {proxies.length} {t('pf.proxyCount')} •{' '}
              {proxies.filter(p => p.testStatus === 'ok').length} ✓ •{' '}
              {selected.size} {t('pf.selected')}
            </span>
          </div>
          <table className="data-table pf-table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input type="checkbox" checked={selected.size === proxies.length && proxies.length > 0}
                    onChange={selectAll} />
                </th>
                <th>{t('pf.colProtocol')}</th>
                <th>{t('pf.colProxy')}</th>
                <th>{t('pf.colCountry')}</th>
                <th>{t('pf.colAnonymity')}</th>
                <th>{t('pf.colUptime')}</th>
                <th>{t('pf.colAvgTimeout')}</th>
                <th>{t('pf.colTest')}</th>
              </tr>
            </thead>
            <tbody>
              {proxies.map(p => (
                <tr key={p.proxy}
                  className={`pf-row${selected.has(p.proxy) ? ' pf-row-selected' : ''}${p.testStatus === 'fail' ? ' pf-row-fail' : ''}${p.testStatus === 'ok' ? ' pf-row-ok' : ''}`}
                  onClick={() => toggleSelect(p.proxy)}>
                  <td onClick={e => e.stopPropagation()}>
                    <input type="checkbox" checked={selected.has(p.proxy)} onChange={() => toggleSelect(p.proxy)} />
                  </td>
                  <td><span className={`pf-proto-badge proto-${p.protocol}`}>{p.protocol}</span></td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}>{p.ip}:{p.port}</td>
                  <td>{p.country ? `${p.country}${p.city ? ` · ${p.city}` : ''}` : '—'}</td>
                  <td>
                    <span className={`pf-anon-badge anon-${(p.anonymity || 'unknown').toLowerCase()}`}>
                      {p.anonymity || '—'}
                    </span>
                  </td>
                  <td>{uptimeBar(p.uptime)}</td>
                  <td className="muted" style={{ fontSize: '0.82rem' }}>
                    {p.avgTimeout != null ? `${(p.avgTimeout / 1000).toFixed(1)}s` : '—'}
                  </td>
                  <td>{statusBadge(p.testStatus, p.testLatency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {proxies.length === 0 && !fetching && (
        <div className="pf-empty">
          <div style={{ fontSize: '2rem' }}>🔍</div>
          <p>{t('pf.empty')}</p>
        </div>
      )}
    </div>
  );
}
