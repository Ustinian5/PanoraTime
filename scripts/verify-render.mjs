import { chromium } from 'playwright';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createServer as createNetServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const demoPanoramaPath = resolve('public/demo-panorama.svg');
let staticServer = null;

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

const webPort = Number(process.env.PANORATIME_VERIFY_WEB_PORT || 0) || (await pickPort(5174));
const url = `http://127.0.0.1:${webPort}/`;

function cleanup() {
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

async function startStaticServer() {
  const distRoot = resolve('dist');
  await stat(join(distRoot, 'index.html'));
  staticServer = createHttpServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url || '/', url).pathname);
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
  console.log(`Static dist server ready at ${url}`);
}

async function waitForHttp(targetUrl, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const response = await fetch(targetUrl).catch(() => null);
    if (response?.ok) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${targetUrl}`);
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

async function canvasStats(page) {
  return page.evaluate(async () => {
    const canvas = document.querySelector('canvas');
    if (!canvas) {
      return { ok: false, reason: 'missing canvas' };
    }
    const dataUrl = canvas.toDataURL('image/png');
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = dataUrl;
    });
    const probe = document.createElement('canvas');
    probe.width = 24;
    probe.height = 24;
    const context = probe.getContext('2d');
    if (!context) {
      return { ok: false, reason: 'missing 2d context' };
    }
    context.drawImage(image, 0, 0, probe.width, probe.height);
    const pixels = context.getImageData(0, 0, probe.width, probe.height).data;
    const colors = new Set();
    for (let i = 0; i < pixels.length; i += 16) {
      colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
    }
    return {
      ok: dataUrl.length > 12000 && colors.size > 12,
      width: canvas.width,
      height: canvas.height,
      dataUrlLength: dataUrl.length,
      sampledColors: colors.size
    };
  });
}

async function imageDimensions(page, selector) {
  return page.locator(selector).evaluate(async (image) => ({
    width: image.naturalWidth,
    height: image.naturalHeight
  }));
}

async function verifyViewport(browser, name, viewport) {
  console.log(`Verifying ${name}`);
  const page = await browser.newPage({ viewport, acceptDownloads: true });
  const intercepted = [];
  await page.route('**/api/health', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        model: 'gpt-4.1-mini',
        imageModel: 'doubao-seedream-4-0-250828',
        provider: 'ark',
        aiConfigured: true
      })
    });
  });

  await page.route('**/api/seedream-viewpoint', async (route) => {
    const payload = route.request().postDataJSON();
    if (!String(payload.image || '').startsWith('data:image/jpeg;base64,')) {
      throw new Error(`${name} did not send a compressed panorama data URL to Seedream`);
    }
    const inputDimensions = await page.evaluate(async (src) => {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = src;
      });
      return { width: image.naturalWidth, height: image.naturalHeight };
    }, payload.image);
    if (inputDimensions.width !== 2048 || inputDimensions.height !== 864) {
      throw new Error(`${name} did not send the perspective candidate sheet to Seedream: ${JSON.stringify(inputDimensions)}`);
    }

    const generatedImage = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('missing 2d context');
      }
      context.fillStyle = '#eef7ff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#4f46e5';
      context.fillRect(120, 120, 520, 320);
      context.fillStyle = '#f59e0b';
      context.fillRect(640, 280, 420, 180);
      return canvas.toDataURL('image/png');
    });

    intercepted.push(payload.image);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        recommendations: [
          {
            sliceId: 'seedream-best-view',
            score: 96,
            title: 'Seedream 生成视角',
            reason: '这是浏览器验证阶段返回的 Seedream 结构化结果，用于确认平面切片闭环。',
            caption: '全景中的美好瞬间已经转换为可分享平面图。',
            tags: ['全景拾光', '平面切片', 'AI取景'],
            metrics: { composition: 95, light: 92, subject: 90, mood: 94, share: 93 },
            image: generatedImage
          }
        ]
      })
    });
  });

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  if (name === 'desktop') {
    await page.locator('input[type="file"]').setInputFiles(demoPanoramaPath);
    await page.getByText('已识别为 4096 x 2048 的 2:1 全景导出图').waitFor({ timeout: 5000 });
  } else {
    await page.getByRole('button', { name: '使用 Demo' }).first().click();
  }
  await page.waitForSelector('canvas');
  await page.waitForTimeout(900);
  const stats = await canvasStats(page);
  if (!stats.ok) {
    throw new Error(`${name} canvas verification failed: ${JSON.stringify(stats)}`);
  }
  await page.getByRole('button', { name: 'AI 寻找最美视角' }).click();
  console.log(`${name}: clicked analysis`);
  await page.waitForSelector('.recommendation-card', { timeout: 8000 });
  console.log(`${name}: recommendation rendered`);
  const cards = await page.locator('.recommendation-card').count();
  if (cards !== 1) {
    throw new Error(`${name} expected 1 Seedream recommendation, got ${cards}`);
  }
  if (intercepted.length !== 1) {
    throw new Error(`${name} did not send the panorama to Seedream`);
  }
  await page.getByRole('button', { name: '下载最美视角切片' }).waitFor({ timeout: 5000 });
  const sliceDimensions = await imageDimensions(page, '.share-image-wrap img');
  if (sliceDimensions.width !== 1280 || sliceDimensions.height !== 720) {
    throw new Error(`${name} direct slice output is not planar 1280x720: ${JSON.stringify(sliceDimensions)}`);
  }
  const sharePreviewDimensions = await page.locator('.share-image-wrap img').evaluate(async (element) => {
    const image = element;
    return { width: image.naturalWidth, height: image.naturalHeight };
  });
  if (sharePreviewDimensions.width !== 1280 || sharePreviewDimensions.height !== 720) {
    throw new Error(`${name} selected slice preview is not 1280x720: ${JSON.stringify(sharePreviewDimensions)}`);
  }
  await page.getByRole('button', { name: '生成分享卡片' }).click();
  await page.waitForSelector('.card-preview img', { timeout: 5000 });
  const screenshot = await page.screenshot({ fullPage: true });
  await writeFile(`verification-${name}.png`, screenshot);
  await page.close();
  return { name, stats, cards };
}

await startStaticServer();
await waitForHttp(url);

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
try {
  const results = [];
  results.push(await verifyViewport(browser, 'desktop', { width: 1440, height: 1000 }));
  results.push(await verifyViewport(browser, 'mobile', { width: 390, height: 844 }));
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  cleanup();
}
