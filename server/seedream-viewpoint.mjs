const DEFAULT_SEEDREAM_MODEL = 'doubao-seedream-4-0-250828';

export function buildSeedreamPrompt() {
  return [
    '输入图是一组从 360° 全景照片中预先投影出来的普通透视候选照片拼图，每个小图都已经是无鱼眼的平面视角。',
    '请像生活记录摄影师一样，从这些候选照片中选择最有故事感、构图最好、光线最舒服的一个视角，并把它优化成一张完整的普通平面照片。',
    '输出必须只包含最终照片本身，不要保留候选拼图布局，不要出现网格边框，不要出现多宫格，不要复制候选图之间的接缝。',
    '不要生成球形、鱼眼、小行星、广角拉伸或 360° 展开效果；保持自然相机透视、垂直线稳定、画面边缘不弯曲。',
    '画面比例为 16:9，适合朋友圈、小红书、抖音封面分享。',
    '优先保留真实场景主体、环境氛围和生活感；不要添加原图中不存在的关键物体。'
  ].join('\n');
}

export function buildSeedreamRequest({ model = DEFAULT_SEEDREAM_MODEL, image, responseFormat = 'b64_json' }) {
  return {
    model,
    prompt: buildSeedreamPrompt(),
    size: '1664x936',
    response_format: responseFormat,
    image,
    watermark: false
  };
}

export function validateSeedreamPayload(payload) {
  const image = String(payload?.image || '').trim();
  if (!image) {
    throw new Error('请求缺少全景图片 image');
  }
  if (!image.startsWith('data:image/') && !/^https?:\/\//i.test(image)) {
    throw new Error('image 必须是 data:image 或可访问的图片 URL');
  }
  return { image };
}

function trimTrailingSlash(value) {
  return String(value || '').replace(/\/+$/, '');
}

function mimeFromContentType(contentType) {
  if (contentType?.includes('jpeg') || contentType?.includes('jpg')) {
    return 'image/jpeg';
  }
  if (contentType?.includes('webp')) {
    return 'image/webp';
  }
  return 'image/png';
}

async function urlToDataUrl(url, fetchImpl) {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Seedream 返回图片 URL，但后端下载失败：HTTP ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const contentType = mimeFromContentType(response.headers?.get?.('content-type') || '');
  return `data:${contentType};base64,${Buffer.from(arrayBuffer).toString('base64')}`;
}

export async function normalizeSeedreamResponse(body, fetchImpl = fetch) {
  const first = body?.data?.[0] || body?.result?.data?.[0] || body?.images?.[0] || null;
  const b64 = first?.b64_json || first?.b64 || first?.image_base64;
  if (typeof b64 === 'string' && b64.length > 0) {
    return b64.startsWith('data:image/') ? b64 : `data:image/png;base64,${b64}`;
  }

  const url = first?.url || first?.image_url || first;
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    return urlToDataUrl(url, fetchImpl);
  }

  throw new Error('Seedream 没有返回可用图片');
}

export async function generateBestViewpointWithSeedream({
  image,
  apiKey,
  baseUrl = 'https://ark.cn-beijing.volces.com/api/v3',
  model = DEFAULT_SEEDREAM_MODEL,
  fetchImpl = fetch,
  timeoutMs = 120000
}) {
  if (!apiKey) {
    const error = new Error('缺少 ARK_API_KEY，请在 .env 中配置后重启服务。');
    error.statusCode = 503;
    throw error;
  }

  const endpoint = `${trimTrailingSlash(baseUrl)}/images/generations`;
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
      body: JSON.stringify(buildSeedreamRequest({ model, image })),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error('Seedream 生成最美平面图超时，请稍后重试或降低输入图片分辨率。');
      timeoutError.statusCode = 504;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }

  const body = await response.json().catch(async () => ({ error: { message: await response.text() } }));
  if (!response.ok) {
    const error = new Error(body?.error?.message || `Seedream 请求失败：HTTP ${response.status}`);
    error.statusCode = response.status;
    throw error;
  }

  const imageDataUrl = await normalizeSeedreamResponse(body, fetchImpl);
  return {
    recommendations: [
      {
        sliceId: 'seedream-best-view',
        score: 96,
        title: 'AI 选出的最美视角',
        reason: 'Seedream 4.0 已从全景图中重新取景，生成自然透视的生活记录平面图。',
        caption: '一张全景照片里，也藏着一个刚刚好的瞬间。',
        tags: ['全景拾光', 'AI取景', '生活记录'],
        metrics: { composition: 96, light: 94, subject: 93, mood: 95, share: 96 },
        image: imageDataUrl
      }
    ]
  };
}
