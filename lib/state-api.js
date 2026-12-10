// Request handling for /api/state (decision 005). Works on Web Request/Response and takes the
// store as an argument, so it has no Vercel or Redis specifics and tests run without a network.

import { parseState } from '../app/storage.js';

export const MAX_BODY_BYTES = 262144;

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

const invalid = () => json(400, { error: 'invalid' });
const tooLarge = () => json(413, { error: 'too-large' });
const byteLength = (text) => new TextEncoder().encode(text).length;

async function get(store) {
  const { rev, stateText } = await store.read();
  return json(200, { rev, state: stateText === null ? null : JSON.parse(stateText) });
}

async function put(request, store) {
  const declared = Number(request.headers.get('content-length'));
  if (declared > MAX_BODY_BYTES) return tooLarge();
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return invalid();
  const text = await request.text();
  if (byteLength(text) > MAX_BODY_BYTES) return tooLarge();

  let baseRev;
  let state;
  try {
    const body = JSON.parse(text);
    if (body === null || typeof body !== 'object' || !Number.isSafeInteger(body.baseRev) || body.baseRev < 0) {
      return invalid();
    }
    baseRev = body.baseRev;
    // parseState checks the shape and migrates version 1 to the current version.
    state = parseState(JSON.stringify(body.state));
  } catch {
    return invalid();
  }
  if (state === null) return invalid();

  const result = await store.write(baseRev, JSON.stringify(state));
  if (result.ok) return json(200, { rev: result.rev });
  return json(409, { rev: result.rev, state: result.stateText === null ? null : JSON.parse(result.stateText) });
}

export async function handleState(request, store) {
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return json(405, { error: 'method-not-allowed' }, { allow: 'GET, PUT' });
  }
  if (!store) return json(503, { error: 'not-configured' });
  try {
    return request.method === 'GET' ? await get(store) : await put(request, store);
  } catch {
    return json(503, { error: 'storage' });
  }
}
