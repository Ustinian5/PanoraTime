import { describe, expect, it, vi } from 'vitest';
import { getAiHealth } from './aiHealth';

describe('getAiHealth', () => {
  it('returns model and configured state from the local AI backend', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        model: 'gpt-4.1-mini',
        imageModel: 'doubao-seedream-4-0-250828',
        provider: 'openai',
        baseUrlConfigured: true,
        aiConfigured: true
      })
    })) as unknown as typeof fetch;

    await expect(getAiHealth(fetchMock)).resolves.toEqual({
      ok: true,
      model: 'gpt-4.1-mini',
      imageModel: 'doubao-seedream-4-0-250828',
      provider: 'openai',
      baseUrlConfigured: true,
      aiConfigured: true
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/health');
  });

  it('reports an unconfigured backend when the health request fails', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({})
    })) as unknown as typeof fetch;

    await expect(getAiHealth(fetchMock)).resolves.toEqual({
      ok: false,
      model: 'unknown',
      provider: 'unknown',
      baseUrlConfigured: false,
      aiConfigured: false
    });
  });
});
