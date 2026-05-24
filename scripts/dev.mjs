import { spawn } from 'node:child_process';

function spawnCommand(command, args) {
  if (process.platform === 'win32') {
    return spawn(process.env.ComSpec || 'cmd.exe', ['/c', command, ...args], {
      stdio: 'inherit',
      windowsHide: true
    });
  }

  return spawn(command, args, { stdio: 'inherit' });
}

async function hasRunningBackend() {
  try {
    const response = await fetch('http://127.0.0.1:8787/api/health', {
      signal: AbortSignal.timeout(1500)
    });
    if (!response.ok) {
      return false;
    }
    const body = await response.json();
    if (!('provider' in body)) {
      console.error('Port 8787 is running an old PanoraTime backend. Stop it with Ctrl+C, then run npm run dev again.');
      process.exit(1);
    }
    return true;
  } catch {
    return false;
  }
}

const children = [];

if (await hasRunningBackend()) {
  console.log('Reusing existing PanoraTime AI backend on http://127.0.0.1:8787');
} else {
  children.push(spawnCommand('node', ['server/index.mjs']));
}

children.push(spawnCommand('npm', ['run', 'dev:web']));

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
  process.exit(code);
}

for (const child of children) {
  child.on('exit', (code) => {
    if (code && code !== 0) {
      shutdown(code);
    }
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
