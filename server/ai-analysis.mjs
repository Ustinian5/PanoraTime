const SCORE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    composition: { type: 'number', minimum: 0, maximum: 100 },
    light: { type: 'number', minimum: 0, maximum: 100 },
    subject: { type: 'number', minimum: 0, maximum: 100 },
    mood: { type: 'number', minimum: 0, maximum: 100 },
    share: { type: 'number', minimum: 0, maximum: 100 }
  },
  required: ['composition', 'light', 'subject', 'mood', 'share']
};

export const ANALYSIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    recommendations: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sliceId: { type: 'string' },
          score: { type: 'number', minimum: 0, maximum: 100 },
          title: { type: 'string' },
          reason: { type: 'string' },
          caption: { type: 'string' },
          tags: {
            type: 'array',
            minItems: 2,
            maxItems: 5,
            items: { type: 'string' }
          },
          metrics: SCORE_SCHEMA
        },
        required: ['sliceId', 'score', 'title', 'reason', 'caption', 'tags', 'metrics']
      }
    }
  },
  required: ['recommendations']
};

function candidateSummary(candidates) {
  return candidates
    .map(
      (candidate, index) =>
        `${index + 1}. ${candidate.id} / ${candidate.label} / yaw=${candidate.viewpoint.yaw}, pitch=${candidate.viewpoint.pitch}, fov=${candidate.viewpoint.fov}`
    )
    .join('\n');
}

function buildDirectorPrompt(candidates) {
  return (
    '你是全景照片取景导演。下面是一张 360° 全景图被投影后的多个平面候选切片。' +
    '请只基于这些候选切片，选出最适合生活记录、抖音/朋友圈/小红书分享的 Top 3。' +
    '评分重点：构图、光线、主体明确度、氛围、分享价值。必须返回候选 sliceId，不能编造不存在的 id。' +
    '只返回 JSON，不要返回 Markdown 或解释文字。JSON 格式为：' +
    '{"recommendations":[{"sliceId":"slice-000","score":95,"title":"标题","reason":"推荐理由","caption":"分享文案","tags":["标签1","标签2"],"metrics":{"composition":95,"light":94,"subject":93,"mood":92,"share":95}}]}。\n\n' +
    `候选列表：\n${candidateSummary(candidates)}`
  );
}

export function buildOpenAiRequest({ model, candidates }) {
  const content = [
    {
      type: 'input_text',
      text: buildDirectorPrompt(candidates)
    },
    ...candidates.flatMap((candidate) => [
      {
        type: 'input_text',
        text: `候选 ${candidate.id}：${candidate.label}，视角 yaw=${candidate.viewpoint.yaw}, pitch=${candidate.viewpoint.pitch}, fov=${candidate.viewpoint.fov}`
      },
      {
        type: 'input_image',
        image_url: candidate.image
      }
    ])
  ];

  return {
    model,
    input: [
      {
        role: 'user',
        content
      }
    ],
    text: {
      format: {
        type: 'json_schema',
        name: 'panoratime_viewpoint_recommendations',
        strict: true,
        schema: ANALYSIS_SCHEMA
      }
    },
    max_output_tokens: 1800
  };
}

export function buildChatCompletionsRequest({ model, candidates }) {
  const content = [
    {
      type: 'text',
      text: buildDirectorPrompt(candidates)
    },
    ...candidates.flatMap((candidate) => [
      {
        type: 'text',
        text: `候选 ${candidate.id}：${candidate.label}，视角 yaw=${candidate.viewpoint.yaw}, pitch=${candidate.viewpoint.pitch}, fov=${candidate.viewpoint.fov}`
      },
      {
        type: 'image_url',
        image_url: { url: candidate.image }
      }
    ])
  ];

  return {
    model,
    messages: [
      {
        role: 'user',
        content
      }
    ],
    response_format: { type: 'json_object' },
    max_tokens: 1800,
    temperature: 0.2
  };
}

function extractOutputText(response) {
  if (typeof response?.output_text === 'string') {
    return response.output_text;
  }

  if (typeof response?.choices?.[0]?.message?.content === 'string') {
    return response.choices[0].message.content;
  }

  const chunks = [];
  for (const item of response?.output ?? []) {
    for (const content of item.content ?? []) {
      if (typeof content.text === 'string') {
        chunks.push(content.text);
      }
    }
  }
  return chunks.join('\n').trim();
}

export function normalizeModelResponse(response) {
  const outputText = extractOutputText(response).replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '');
  if (!outputText) {
    throw new Error('模型没有返回文本结果');
  }

  const parsed = JSON.parse(outputText);
  if (!Array.isArray(parsed.recommendations)) {
    throw new Error('模型返回结构缺少 recommendations');
  }
  return parsed;
}

export function validateAnalyzePayload(payload) {
  if (!payload || !Array.isArray(payload.candidates)) {
    throw new Error('请求缺少 candidates');
  }
  if (payload.candidates.length < 3) {
    throw new Error('至少需要 3 张候选平面切片');
  }
  if (payload.candidates.length > 16) {
    throw new Error('候选切片过多，请限制在 16 张以内');
  }

  return payload.candidates.map((candidate) => {
    if (!candidate.id || !candidate.image || !candidate.viewpoint) {
      throw new Error('候选切片缺少 id、image 或 viewpoint');
    }
    if (!String(candidate.image).startsWith('data:image/')) {
      throw new Error('候选切片必须是 data:image 格式的平面图');
    }
    return {
      id: String(candidate.id),
      label: String(candidate.label || candidate.id),
      viewpoint: {
        yaw: Number(candidate.viewpoint.yaw),
        pitch: Number(candidate.viewpoint.pitch),
        fov: Number(candidate.viewpoint.fov)
      },
      image: String(candidate.image)
    };
  });
}

function trimTrailingSlash(value) {
  return String(value || '').replace(/\/+$/, '');
}

function shouldUseChatCompletions({ provider, baseUrl }) {
  return provider === 'ark' || !trimTrailingSlash(baseUrl).startsWith('https://api.openai.com');
}

export async function analyzeCandidatesWithOpenAi({
  candidates,
  apiKey,
  model,
  baseUrl = 'https://api.openai.com/v1',
  provider = 'openai',
  fetchImpl = fetch,
  timeoutMs = 60000
}) {
  if (!apiKey) {
    const error = new Error('缺少 API Key，请在 .env 中配置 OPENAI_API_KEY 或 ARK_API_KEY 后重启服务。');
    error.statusCode = 503;
    throw error;
  }

  const useChatCompletions = shouldUseChatCompletions({ provider, baseUrl });
  const request = useChatCompletions
    ? buildChatCompletionsRequest({ model, candidates })
    : buildOpenAiRequest({ model, candidates });
  const endpoint = `${trimTrailingSlash(baseUrl)}${useChatCompletions ? '/chat/completions' : '/responses'}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(request),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error('多模态 API 请求超时，请稍后重试或减少候选切片数量。');
      timeoutError.statusCode = 504;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }

  const body = await response.json().catch(async () => ({ error: { message: await response.text() } }));
  if (!response.ok) {
    const error = new Error(body?.error?.message || `多模态 API 请求失败：HTTP ${response.status}`);
    error.statusCode = response.status;
    throw error;
  }

  return normalizeModelResponse(body);
}
