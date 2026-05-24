import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createServer as createNetServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function pickPort(preferred) {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', () => {
      const fallback = createNetServer();
      fallback.once('error', reject);
      fallback.listen(0, '127.0.0.1', () => {
        const address = fallback.address();
        fallback.close(() => resolve(address.port));
      });
    });
    server.listen(preferred, '127.0.0.1', () => {
      server.close(() => resolve(preferred));
    });
  });
}

const apiPort = Number(process.env.PANORATIME_VERIFY_API_PORT || 0) || (await pickPort(8791));
const webPort = Number(process.env.PANORATIME_VERIFY_WEB_PORT || 0) || (await pickPort(5174));
const appUrl = `http://127.0.0.1:${webPort}/`;
const healthUrl = `http://127.0.0.1:${apiPort}/api/health`;
const children = [];
let staticServer = null;

function spawnLocal(command, args, options = {}) {
  const executable = process.platform === 'win32' && ['npm', 'npx'].includes(command)
    ? process.env.ComSpec || 'cmd.exe'
    : command;
  const finalArgs = process.platform === 'win32' && ['npm', 'npx'].includes(command)
    ? ['/c', command, ...args]
    : args;
  const child = spawn(executable, finalArgs, {
    cwd: process.cwd(),
    env: process.env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options
  });
  children.push(child);
  child.stdout.on('data', (data) => process.stdout.write(`[${command}] ${data}`));
  child.stderr.on('data', (data) => process.stderr.write(`[${command}] ${data}`));
  return child;
}

function cleanup() {
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
  if (staticServer) {
    staticServer.close();
  }
}

function contentType(filePath) {
  const ext = extname(filePath);
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js') return 'text/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

async function proxyApi(request, response) {
  const target = `http://127.0.0.1:${apiPort}${request.url}`;
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const apiResponse = await fetch(target, {
    method: request.method,
    headers: { 'Content-Type': request.headers['content-type'] || 'application/json' },
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined
  });
  response.writeHead(apiResponse.status, Object.fromEntries(apiResponse.headers.entries()));
  response.end(Buffer.from(await apiResponse.arrayBuffer()));
}

async function startStaticServer() {
  const distRoot = resolve('dist');
  await stat(join(distRoot, 'index.html'));
  staticServer = createHttpServer(async (request, response) => {
    try {
      if ((request.url || '').startsWith('/api/')) {
        await proxyApi(request, response);
        return;
      }
      const pathname = decodeURIComponent(new URL(request.url || '/', appUrl).pathname);
      const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      let filePath = resolve(distRoot, relativePath);
      if (!filePath.startsWith(distRoot)) {
        response.writeHead(403);
        response.end('Forbidden');
        return;
      }
      try {
        await stat(filePath);
      } catch {
        filePath = join(distRoot, 'index.html');
      }
      response.writeHead(200, { 'Content-Type': contentType(filePath) });
      response.end(await readFile(filePath));
    } catch (error) {
      response.writeHead(500);
      response.end(error instanceof Error ? error.message : 'Static server error');
    }
  });

  await new Promise((resolveListen) => staticServer.listen(webPort, '127.0.0.1', resolveListen));
  console.log(`Static dist server ready at ${appUrl}`);
}

async function waitForHttp(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return response;
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
      continue;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function checkHealth() {
  const response = await fetch(healthUrl);
  if (!response.ok) {
    throw new Error(`AI server health check failed: HTTP ${response.status}`);
  }
  return response.json();
}

async function imageDimensions(page, selector) {
  return page.locator(selector).evaluate(async (image) => ({
    width: image.naturalWidth,
    height: image.naturalHeight
  }));
}

process.on('exit', cleanup);
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(143);
});

spawnLocal('node', ['server/index.mjs'], {
  env: { ...process.env, PORT: String(apiPort) }
});
await waitForHttp(healthUrl);

const health = await checkHealth();
if (!health.aiConfigured) {
  console.log('SKIPPED: ARK_API_KEY or OPENAI_API_KEY is not configured. Real multimodal verification requires .env.');
  process.exit(0);
}
if (!health.provider) {
  throw new Error(`Backend health response is missing provider: ${JSON.stringify(health)}`);
}

await startStaticServer();
await waitForHttp(appUrl);

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '使用 Demo' }).first().click();
  await page.waitForSelector('canvas');
  await page.getByRole('button', { name: 'AI 寻找最美视角' }).click();
  const outcome = await Promise.race([
    page.waitForSelector('.recommendation-card', { timeout: 120000 }).then(() => 'recommendations'),
    page.waitForSelector('.error-box', { timeout: 120000 }).then(() => 'error')
  ]);
  if (outcome === 'error') {
    const errorText = await page.locator('.error-box').innerText();
    throw new Error(`Real AI analysis failed in UI: ${errorText}`);
  }

  const cards = await page.locator('.recommendation-card').count();
  if (cards !== 1) {
    throw new Error(`Expected 1 real Seedream recommendation, got ${cards}`);
  }

  const dimensions = await imageDimensions(page, '.share-image-wrap img');
  if (dimensions.width !== 1280 || dimensions.height !== 720) {
    throw new Error(`Expected selected planar slice to be 1280x720, got ${JSON.stringify(dimensions)}`);
  }

  await page.getByRole('button', { name: '下载最美视角切片' }).click();
  const filename = 'PanoraTime-Slice-Top1-seedream-best-view.png';

  console.log(
    JSON.stringify(
      { ok: true, provider: health.provider, model: health.imageModel || health.model, cards, dimensions, filename },
      null,
      2
    )
  );
} finally {
  await browser.close();
  cleanup();
}
