import { describe, expect, it, vi } from 'vitest';
import { saveAiConfig } from './aiConfig';

describe('saveAiConfig', () => {
  it('posts the local OpenAI configuration to the backend', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        model: 'gpt-4.1-mini',
        provider: 'openai',
        baseUrlConfigured: false,
        aiConfigured: true
      })
    })) as unknown as typeof fetch;

    await expect(saveAiConfig({ apiKey: 'sk-test', model: 'gpt-4.1-mini' }, fetchMock)).resolves.toEqual({
      ok: true,
      model: 'gpt-4.1-mini',
      provider: 'openai',
      baseUrlConfigured: false,
      aiConfigured: true
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'sk-test', model: 'gpt-4.1-mini', baseUrl: '', provider: 'openai' })
    });
  });

  it('posts Ark-compatible configuration to the backend', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
      ok: true,
      model: 'gpt-4.1-mini',
      imageModel: 'doubao-seedream-4-0-250828',
      provider: 'ark',
        baseUrlConfigured: true,
        aiConfigured: true
      })
    })) as unknown as typeof fetch;

    await expect(
      saveAiConfig(
        {
          apiKey: 'ark-test',
          model: 'doubao-seedream-4-0-250828',
          baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
          provider: 'ark'
        },
        fetchMock
      )
    ).resolves.toMatchObject({
      provider: 'ark',
      baseUrlConfigured: true,
      aiConfigured: true
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey: 'ark-test',
        model: 'doubao-seedream-4-0-250828',
        baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
        provider: 'ark'
      })
    });
  });

  it('rejects empty API keys before sending them to the backend', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(saveAiConfig({ apiKey: '', model: 'gpt-4.1-mini' }, fetchMock)).rejects.toThrow('请输入 OpenAI API Key');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
