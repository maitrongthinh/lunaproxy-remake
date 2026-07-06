import type { ProviderAccount, NetworkProfile } from './types';
import type { Provider, Account } from '../main/store/types';

export interface ProviderAdapter {
  chatCompletion(request: any): Promise<{ response: any; chatId?: string }>;
  mapModel?(model: string): string;
  getLastWireDebug?(): Record<string, any> | null;
  setProxy?(proxyUrl: string | undefined): Promise<void>;
}

interface CreateAdapterParams {
  providerId: string;
  account: ProviderAccount;
  settings?: Record<string, any>;
  networkProfile?: NetworkProfile;
}

export async function createAdapter(params: CreateAdapterParams): Promise<ProviderAdapter> {
  const { providerId, account, networkProfile } = params;

  if (networkProfile && networkProfile.mode !== 'direct' && networkProfile.mode !== 'worker-managed'
    && networkProfile.mode !== 'http-proxy' && networkProfile.mode !== 'socks5') {
    throw new Error(
      `Network profile mode "${networkProfile.mode}" is not supported.`,
    );
  }

  if (providerId === 'qwen-ai') {
    const provider: Provider = {
      id: 'qwen-ai',
      apiEndpoint: 'https://chat.qwen.ai',
      chatPath: '/api/v2/chat/completions',
    };
    const acc: Account = {
      id: account.id,
      providerId,
      name: account.name,
      credentials: account.credentials,
    };
    const mod = require('../main/proxy/adapters/qwen-ai');
    const adapter = new mod.QwenAiAdapter(provider, acc);
    // Apply proxy from network profile
    if (networkProfile?.proxyUrl && adapter.setProxy) {
      await adapter.setProxy(networkProfile.proxyUrl);
    }
    return adapter as ProviderAdapter;
  }

  throw new Error(`No adapter available for provider: ${providerId}`);
}
