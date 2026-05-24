import { describe, expect, it } from 'vitest';
import {
  analyzeCandidatesWithOpenAi,
  buildChatCompletionsRequest,
  buildOpenAiRequest,
  normalizeModelResponse
} from './ai-analysis.mjs';

describe('OpenAI analysis adapter', () => {
  it('builds a Responses API request with multimodal candidate images and structured JSON output', () => {
    const request = buildOpenAiRequest({
      model: 'gpt-4.1-mini',
      candidates: [
        {
          id: 'slice-000',
          label: '正前方视角',
          viewpoint: { yaw: 0, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,abc'
        }
      ]
    });

    expect(request.model).toBe('gpt-4.1-mini');
    expect(request.input[0].content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'input_text' }),
        expect.objectContaining({ type: 'input_image', image_url: 'data:image/png;base64,abc' })
      ])
    );
    expect(request.text.format.type).toBe('json_schema');
  });

  it('builds an OpenAI-compatible chat completions request for Ark-style vision models', () => {
    const request = buildChatCompletionsRequest({
      model: 'doubao-vision-model',
      candidates: [
        {
          id: 'slice-000',
          label: '正前方视角',
          viewpoint: { yaw: 0, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,abc'
        }
      ]
    });

    expect(request.model).toBe('doubao-vision-model');
    expect(request.messages[0].content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'text' }),
        expect.objectContaining({ type: 'image_url', image_url: { url: 'data:image/png;base64,abc' } })
      ])
    );
    expect(request.response_format).toEqual({ type: 'json_object' });
  });

  it('extracts structured recommendations from Responses API output text', () => {
    const response = {
      output: [
        {
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                recommendations: [
                  {
                    sliceId: 'slice-000',
                    score: 93,
                    title: '最佳视角',
                    reason: '构图完整。',
                    caption: '今天的光正好。',
                    tags: ['生活'],
                    metrics: { composition: 93, light: 92, subject: 90, mood: 94, share: 93 }
                  }
                ]
              })
            }
          ]
        }
      ]
    };

    expect(normalizeModelResponse(response).recommendations[0].sliceId).toBe('slice-000');
  });

  it('fails fast with service-unavailable status when the API key is missing', async () => {
    await expect(
      analyzeCandidatesWithOpenAi({
        apiKey: '',
        model: 'gpt-4.1-mini',
        candidates: [
          {
            id: 'slice-000',
            label: '正前方视角',
            viewpoint: { yaw: 0, pitch: 0, fov: 68 },
            image: 'data:image/png;base64,abc'
          }
        ],
        fetchImpl: async () => {
          throw new Error('fetch should not run');
        }
      })
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  it('posts candidate images to the OpenAI Responses API and normalizes the structured response', async () => {
    let capturedUrl = '';
    let capturedRequest = null;

    const result = await analyzeCandidatesWithOpenAi({
      apiKey: 'sk-test',
      model: 'gpt-4.1-mini',
      candidates: [
        {
          id: 'slice-000',
          label: '正前方视角',
          viewpoint: { yaw: 0, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,abc'
        },
        {
          id: 'slice-030',
          label: '右前 30 度',
          viewpoint: { yaw: 30, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,def'
        },
        {
          id: 'slice-060',
          label: '右前 60 度',
          viewpoint: { yaw: 60, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,ghi'
        }
      ],
      fetchImpl: async (url, init) => {
        capturedUrl = url;
        capturedRequest = JSON.parse(init.body);
        return {
          ok: true,
          async json() {
            return {
              output_text: JSON.stringify({
                recommendations: [
                  {
                    sliceId: 'slice-030',
                    score: 95,
                    title: '右前方的生活瞬间',
                    reason: '光线自然，主体明确。',
                    caption: '把这一刻切成一张值得分享的照片。',
                    tags: ['生活', '全景'],
                    metrics: { composition: 95, light: 94, subject: 91, mood: 93, share: 95 }
                  }
                ]
              })
            };
          }
        };
      }
    });

    expect(capturedUrl).toBe('https://api.openai.com/v1/responses');
    expect(capturedRequest.input[0].content).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'input_image', image_url: 'data:image/png;base64,def' })])
    );
    expect(result.recommendations[0].sliceId).toBe('slice-030');
  });

  it('uses a custom base URL with chat completions for Ark-compatible providers', async () => {
    let capturedUrl = '';

    await analyzeCandidatesWithOpenAi({
      apiKey: 'ark-test',
      model: 'doubao-vision-model',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      provider: 'ark',
      candidates: [
        {
          id: 'slice-000',
          label: '正前方视角',
          viewpoint: { yaw: 0, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,abc'
        },
        {
          id: 'slice-030',
          label: '右前 30 度',
          viewpoint: { yaw: 30, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,def'
        },
        {
          id: 'slice-060',
          label: '右前 60 度',
          viewpoint: { yaw: 60, pitch: 0, fov: 68 },
          image: 'data:image/png;base64,ghi'
        }
      ],
      fetchImpl: async (url) => {
        capturedUrl = url;
        return {
          ok: true,
          async json() {
            return {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      recommendations: [
                        {
                          sliceId: 'slice-000',
                          score: 91,
                          title: '正前方视角',
                          reason: '主体明确。',
                          caption: '记录这一刻。',
                          tags: ['全景', '生活'],
                          metrics: { composition: 91, light: 90, subject: 90, mood: 90, share: 91 }
                        }
                      ]
                    })
                  }
                }
              ]
            };
          }
        };
      }
    });

    expect(capturedUrl).toBe('https://ark.cn-beijing.volces.com/api/v3/chat/completions');
  });
});
