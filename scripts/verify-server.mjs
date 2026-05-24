const url = 'http://127.0.0.1:8787/api/health';
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 3000);

try {
  const response = await fetch(url, { signal: controller.signal });
  const body = await response.json();
  if (!response.ok || !body.ok) {
    throw new Error(`AI server health check failed: ${JSON.stringify(body)}`);
  }
  console.log(JSON.stringify(body, null, 2));
} finally {
  clearTimeout(timer);
}
