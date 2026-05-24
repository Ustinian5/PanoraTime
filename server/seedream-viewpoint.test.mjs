import { describe, expect, it } from 'vitest';
import {
  buildSeedreamRequest,
  generateBestViewpointWithSeedream,
  normalizeSeedreamResponse,
  validateSeedreamPayload
} from './seedream-viewpoint.mjs';

describe('Seedream viewpoint generation adapter', () => {
  it('builds an image generation request with the panorama image and flat-photo instruction', () => {
    const request = buildSeedreamRequest({
      model: 'doubao-seedream-4-0-250828',
      image: 'data:image/jpeg;base64,abc'
    });

    expect(request).toMatchObject({
      model: 'doubao-seedream-4-0-250828',
      image: 'data:image/jpeg;base64,abc',
      size: '1664x936',
      response_format: 'b64_json',
      watermark: false
    });
    expect(request.prompt).toContain('普通透视候选照片拼图');
    expect(request.prompt).toContain('不要保留候选拼图布局');
    expect(request.prompt).toContain('不要生成球形、鱼眼、小行星');
  });

  it('validates data URL and HTTP image inputs', () => {
    expect(validateSeedreamPayload({ image: 'data:image/png;base64,abc' })).toEqual({
      image: 'data:image/png;base64,abc'
    });
    expect(validateSeedreamPayload({ image: 'https://example.com/pano.jpg' })).toEqual({
      image: 'https://example.com/pano.jpg'
    });
    expect(() => validateSeedreamPayload({ image: 'not-an-image' })).toThrow('image 必须是 data:image');
  });

  it('normalizes b64_json image output to a data URL', async () => {
    await expect(normalizeSeedreamResponse({ data: [{ b64_json: 'abc' }] })).resolves.toBe('data:image/png;base64,abc');
  });

  it('posts to Ark images generations and returns a recommendation with generated flat image', async () => {
    let capturedUrl = '';
    let capturedRequest = null;
    const result = await generateBestViewpointWithSeedream({
      image: 'data:image/jpeg;base64,abc',
      apiKey: 'ark-test',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-seedream-4-0-250828',
      fetchImpl: async (url, init) => {
        capturedUrl = url;
        capturedRequest = JSON.parse(init.body);
        return {
          ok: true,
          async json() {
            return { data: [{ b64_json: 'generated' }] };
          }
        };
      }
    });

    expect(capturedUrl).toBe('https://ark.cn-beijing.volces.com/api/v3/images/generations');
    expect(capturedRequest.image).toBe('data:image/jpeg;base64,abc');
    expect(result.recommendations[0]).toMatchObject({
      sliceId: 'seedream-best-view',
      image: 'data:image/png;base64,generated'
    });
  });
});
