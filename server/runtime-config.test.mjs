import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getRuntimeConfig, parseDotEnv, writeRuntimeConfig } from './runtime-config.mjs';

describe('runtime config', () => {
  it('parses quoted and unquoted env values', () => {
    expect(parseDotEnv('OPENAI_API_KEY="sk-test"\nOPENAI_MODEL=gpt-4.1-mini')).toEqual({
      OPENAI_API_KEY: 'sk-test',
      OPENAI_MODEL: 'gpt-4.1-mini'
    });
  });

  it('reads OPENAI_API_KEY from .env without requiring process restart', () => {
    const root = mkdtempSync(join(tmpdir(), 'panoratime-env-'));
    writeFileSync(join(root, '.env'), 'OPENAI_API_KEY=sk-file\nOPENAI_MODEL=gpt-4.1-mini\n');

    expect(getRuntimeConfig({ root, env: {} })).toMatchObject({
      apiKey: 'sk-file',
      model: 'gpt-4.1-mini',
      provider: 'openai'
    });
  });

  it('reads Ark-compatible env names for Volcengine deployments', () => {
    const root = mkdtempSync(join(tmpdir(), 'panoratime-env-'));
    writeFileSync(
      join(root, '.env'),
      'ARK_API_KEY=ark-file\nARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3\nARK_MODEL=doubao-seedream-4-0-250828\n'
    );

    expect(getRuntimeConfig({ root, env: {} })).toMatchObject({
      apiKey: 'ark-file',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      imageModel: 'doubao-seedream-4-0-250828',
      provider: 'ark'
    });
  });

  it('uses a Seedream image model when legacy OPENAI env names contain Seedream', () => {
    const root = mkdtempSync(join(tmpdir(), 'panoratime-env-'));
    writeFileSync(join(root, '.env'), 'OPENAI_API_KEY=ark-file\nOPENAI_MODEL=doubao-seedream-4-0-250828\n');

    expect(getRuntimeConfig({ root, env: {} })).toMatchObject({
      apiKey: 'ark-file',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      imageModel: 'doubao-seedream-4-0-250828',
      provider: 'ark'
    });
  });

  it('lets process env override .env for deployment', () => {
    const root = mkdtempSync(join(tmpdir(), 'panoratime-env-'));
    writeFileSync(join(root, '.env'), 'OPENAI_API_KEY=sk-file\nOPENAI_MODEL=gpt-4.1-mini\n');

    expect(getRuntimeConfig({ root, env: { OPENAI_API_KEY: 'sk-process', OPENAI_MODEL: 'gpt-4.1' } })).toMatchObject({
      apiKey: 'sk-process',
      model: 'gpt-4.1'
    });
  });

  it('writes local OpenAI configuration to .env for the demo app', () => {
    const root = mkdtempSync(join(tmpdir(), 'panoratime-env-'));

    writeRuntimeConfig({
      root,
      openAiApiKey: 'sk-local',
      openAiModel: 'gpt-4.1-mini'
    });

    expect(readFileSync(join(root, '.env'), 'utf8')).toBe('OPENAI_API_KEY=sk-local\nOPENAI_MODEL=gpt-4.1-mini\n');
    expect(getRuntimeConfig({ root, env: {} }).apiKey).toBe('sk-local');
  });
});
