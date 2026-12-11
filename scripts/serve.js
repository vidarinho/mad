// Dev server for the app/ folder. Needed because ES modules do not load from file://.
// Also serves /api/state from an in-memory store (data is lost on restart), guarded by MAD_PASSCODE like
// on Vercel (without it the app is read-only and unlock says "not set up"). Set MAD_LOCAL_ONLY=1 to leave the route out and check
// local-only mode. Not for production: Vercel runs api/state.js.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleState, MAX_BODY_BYTES } from '../lib/state-api.js';
import { memoryLimiter, memoryStore } from '../lib/memory-store.js';

const root = resolve(fileURLToPath(new URL('../app', import.meta.url)));
const port = Number(process.env.PORT) || 8080;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
};

const store = process.env.MAD_LOCAL_ONLY === '1' ? null : memoryStore();
const guard = { passcode: process.env.MAD_PASSCODE, limiter: memoryLimiter() };

// Reads the body but stops after MAX_BODY_BYTES + 1 bytes; handleState answers 413 for that.
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > MAX_BODY_BYTES) break;
  }
  return Buffer.concat(chunks);
}

async function serveApi(req, res) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(name, value);
  }
  // No proxy in front of this server, so the socket address is the client (a sent header could be faked).
  headers.set('x-forwarded-for', req.socket.remoteAddress ?? 'unknown');
  const init = { method: req.method, headers };
  if (req.method === 'PUT') init.body = await readBody(req);
  const response = await handleState(new Request('http://localhost/api/state', init), store, guard);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (store && path === '/api/state') return await serveApi(req, res);
    const file = resolve(join(root, normalize(path === '/' ? '/index.html' : path)));
    const type = types[extname(file)];
    if (req.method !== 'GET' || !file.startsWith(root + sep) || !type) throw new Error('not found');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(port, '0.0.0.0', () => {
  if (store && !process.env.MAD_PASSCODE?.trim()) {
    console.log('MAD_PASSCODE is not set: the app will say the code is not set up. Start with MAD_PASSCODE=123456 npm start');
  }
  console.log(`Score tracker running:\n  http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  http://${a.address}:${port}  (same Wi-Fi)`);
    }
  }
});
