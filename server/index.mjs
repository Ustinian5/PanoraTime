import http from 'node:http';
import { analyzeCandidatesWithOpenAi, validateAnalyzePayload } from './ai-analysis.mjs';
import { getRuntimeConfig, writeRuntimeConfig } from './runtime-config.mjs';
import { generateBestViewpointWithSeedream, validateSeedreamPayload } from './seedream-viewpoint.mjs';

const port = Number(process.env.PORT || 8787);
const root = process.cwd();

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 25 * 1024 * 1024) {
        reject(new Error('请求体过大，请降低输入图片分辨率。'));
        request.destroy();
      }
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        reject(new Error('请求 JSON 格式不正确'));
      }
    });
    request.on('error', reject);
  });
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  });
  response.end(JSON.stringify(payload));
}

function configHealth(config) {
  return {
    ok: true,
    model: config.model,
    imageModel: config.imageModel,
    provider: config.provider,
    baseUrlConfigured: Boolean(config.baseUrl),
    aiConfigured: Boolean(config.apiKey)
  };
}

const server = http.createServer(async (request, response) => {
  const config = getRuntimeConfig({ root });

  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {});
    return;
  }

  if (request.url === '/api/health') {
    sendJson(response, 200, configHealth(config));
    return;
  }

  if (request.method === 'POST' && request.url === '/api/config') {
    try {
      const payload = await readJson(request);
      const nextConfig = writeRuntimeConfig({
        root,
        apiKey: payload.apiKey,
        model: payload.model || 'gpt-4.1-mini',
        baseUrl: payload.baseUrl,
        provider: payload.provider
      });
      sendJson(response, 200, configHealth(nextConfig));
    } catch (error) {
      sendJson(response, 400, { error: error instanceof Error ? error.message : '保存 AI 配置失败' });
    }
    return;
  }

  if (request.method === 'POST' && request.url === '/api/analyze-viewpoints') {
    try {
      const payload = await readJson(request);
      const candidates = validateAnalyzePayload(payload);
      const result = await analyzeCandidatesWithOpenAi({
        candidates,
        apiKey: config.apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
        provider: config.provider
      });
      sendJson(response, 200, result);
    } catch (error) {
      console.error('[PanoraTime AI] analyze-viewpoints failed:', error instanceof Error ? error.message : error);
      sendJson(response, error?.statusCode || 400, { error: error instanceof Error ? error.message : 'AI 分析失败' });
    }
    return;
  }

  if (request.method === 'POST' && request.url === '/api/seedream-viewpoint') {
    try {
      const payload = await readJson(request);
      const { image } = validateSeedreamPayload(payload);
      const result = await generateBestViewpointWithSeedream({
        image,
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        model: config.imageModel || config.model
      });
      sendJson(response, 200, result);
    } catch (error) {
      console.error('[PanoraTime AI] seedream-viewpoint failed:', error instanceof Error ? error.message : error);
      sendJson(response, error?.statusCode || 400, { error: error instanceof Error ? error.message : 'Seedream 生成失败' });
    }
    return;
  }

  sendJson(response, 404, { error: 'Not found' });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`PanoraTime AI server listening on http://127.0.0.1:${port}`);
});
