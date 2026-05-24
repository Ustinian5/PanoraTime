import type { AiHealth } from './aiHealth';

export type AiConfigInput = {
  apiKey: string;
  model: string;
  baseUrl?: string;
  provider?: 'openai' | 'ark';
};

export async function saveAiConfig(input: AiConfigInput, fetchImpl: typeof fetch = fetch): Promise<AiHealth> {
  const apiKey = input.apiKey.trim();
  const model = input.model.trim() || 'gpt-4.1-mini';
  const provider = input.provider || 'openai';
  const baseUrl = input.baseUrl?.trim() || (provider === 'ark' ? 'https://ark.cn-beijing.volces.com/api/v3' : '');

  if (!apiKey) {
    throw new Error(provider === 'ark' ? '请输入 Ark API Key' : '请输入 OpenAI API Key');
  }

  const response = await fetchImpl('/api/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey, model, baseUrl, provider })
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || '保存 AI 配置失败');
  }

  const health: AiHealth = {
    ok: Boolean(data.ok),
    model: String(data.model || model),
    provider: data.provider === 'ark' || data.provider === 'openai' ? data.provider : provider,
    baseUrlConfigured: Boolean(data.baseUrlConfigured),
    aiConfigured: Boolean(data.aiConfigured)
  };
  if (data.imageModel) {
    health.imageModel = String(data.imageModel);
  }
  return health;
}
