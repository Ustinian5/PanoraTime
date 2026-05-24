export type AiHealth = {
  ok: boolean;
  model: string;
  imageModel?: string;
  provider: 'openai' | 'ark' | 'unknown';
  baseUrlConfigured: boolean;
  aiConfigured: boolean;
};

export async function getAiHealth(fetchImpl: typeof fetch = fetch): Promise<AiHealth> {
  try {
    const response = await fetchImpl('/api/health');
    if (!response.ok) {
      return { ok: false, model: 'unknown', provider: 'unknown', baseUrlConfigured: false, aiConfigured: false };
    }
    const data = await response.json();
    const health: AiHealth = {
      ok: Boolean(data.ok),
      model: String(data.model || 'unknown'),
      provider: data.provider === 'ark' || data.provider === 'openai' ? data.provider : 'unknown',
      baseUrlConfigured: Boolean(data.baseUrlConfigured),
      aiConfigured: Boolean(data.aiConfigured)
    };
    if (data.imageModel) {
      health.imageModel = String(data.imageModel);
    }
    return health;
  } catch {
    return { ok: false, model: 'unknown', provider: 'unknown', baseUrlConfigured: false, aiConfigured: false };
  }
}
