import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_ARK_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';
const DEFAULT_OPENAI_MODEL = 'gpt-4.1-mini';
const DEFAULT_ARK_IMAGE_MODEL = 'doubao-seedream-4-0-250828';

function isImageGenerationModel(model) {
  return /seedream/i.test(String(model || ''));
}

export function parseDotEnv(content) {
  const values = {};
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!match) {
      continue;
    }
    values[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return values;
}

export function readDotEnv(root = process.cwd()) {
  const envPath = join(root, '.env');
  if (!existsSync(envPath)) {
    return {};
  }
  return parseDotEnv(readFileSync(envPath, 'utf8'));
}

export function getRuntimeConfig({ root = process.cwd(), env = process.env } = {}) {
  const fileEnv = readDotEnv(root);
  const openAiBaseUrl = env.OPENAI_BASE_URL || fileEnv.OPENAI_BASE_URL || '';
  const openAiModel = env.OPENAI_MODEL || fileEnv.OPENAI_MODEL || '';
  const arkModel = env.ARK_MODEL || fileEnv.ARK_MODEL || '';
  const arkAnalysisModel = env.ARK_ANALYSIS_MODEL || fileEnv.ARK_ANALYSIS_MODEL || env.ARK_VISION_MODEL || fileEnv.ARK_VISION_MODEL || '';
  const hasArkCompatibleOpenAiConfig =
    /ark|volces/i.test(openAiBaseUrl) || /doubao|seedream/i.test(openAiModel);
  const hasArkConfig = Boolean(
    env.ARK_API_KEY ||
      fileEnv.ARK_API_KEY ||
      env.ARK_MODEL ||
      fileEnv.ARK_MODEL ||
      env.ARK_BASE_URL ||
      fileEnv.ARK_BASE_URL ||
      hasArkCompatibleOpenAiConfig
  );
  const provider = hasArkConfig ? 'ark' : 'openai';

  if (provider === 'ark') {
    const configuredModel = arkAnalysisModel || arkModel || openAiModel;
    return {
      apiKey: env.ARK_API_KEY || fileEnv.ARK_API_KEY || env.OPENAI_API_KEY || fileEnv.OPENAI_API_KEY || '',
      baseUrl: env.ARK_BASE_URL || fileEnv.ARK_BASE_URL || openAiBaseUrl || DEFAULT_ARK_BASE_URL,
      model: configuredModel && !isImageGenerationModel(configuredModel) ? configuredModel : DEFAULT_OPENAI_MODEL,
      imageModel: isImageGenerationModel(arkModel || openAiModel) ? arkModel || openAiModel : DEFAULT_ARK_IMAGE_MODEL,
      provider
    };
  }

  return {
    apiKey: env.OPENAI_API_KEY || fileEnv.OPENAI_API_KEY || '',
    baseUrl: env.OPENAI_BASE_URL || fileEnv.OPENAI_BASE_URL || DEFAULT_OPENAI_BASE_URL,
    model: env.OPENAI_MODEL || fileEnv.OPENAI_MODEL || DEFAULT_OPENAI_MODEL,
    provider
  };
}

export function writeRuntimeConfig({
  root = process.cwd(),
  openAiApiKey,
  openAiModel,
  apiKey: rawApiKey,
  model: rawModel,
  baseUrl: rawBaseUrl,
  provider: rawProvider = 'openai'
}) {
  const provider = rawProvider === 'ark' ? 'ark' : 'openai';
  const apiKey = String(rawApiKey || openAiApiKey || '').trim();
  const model = String(rawModel || openAiModel || (provider === 'ark' ? DEFAULT_ARK_IMAGE_MODEL : DEFAULT_OPENAI_MODEL)).trim();
  const baseUrl = String(rawBaseUrl || (provider === 'ark' ? DEFAULT_ARK_BASE_URL : '')).trim();

  if (!apiKey) {
    throw new Error(provider === 'ark' ? 'ARK_API_KEY 不能为空' : 'OPENAI_API_KEY 不能为空');
  }

  const envPath = join(root, '.env');
  if (provider === 'ark') {
    writeFileSync(envPath, `ARK_API_KEY=${apiKey}\nARK_BASE_URL=${baseUrl || DEFAULT_ARK_BASE_URL}\nARK_MODEL=${model}\n`, 'utf8');
  } else if (baseUrl) {
    writeFileSync(envPath, `OPENAI_API_KEY=${apiKey}\nOPENAI_BASE_URL=${baseUrl}\nOPENAI_MODEL=${model}\n`, 'utf8');
  } else {
    writeFileSync(envPath, `OPENAI_API_KEY=${apiKey}\nOPENAI_MODEL=${model}\n`, 'utf8');
  }
  return getRuntimeConfig({ root, env: {} });
}
