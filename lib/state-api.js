// Request handling for /api/state (decisions 005 and 006, spec 015). Works on Web Request/Response and takes the
// store and the guard (passcode, wrong-code counter) as arguments, so it has no Vercel or Redis
// specifics and tests run without a network.

import { createHash, timingSafeEqual } from 'node:crypto';
import { parseState } from '../app/storage.js';
import { STATE_VERSION, toPublicState } from '../app/model.js';

export const MAX_BODY_BYTES = 262144;
export const CODE_HEADER = 'x-mad-code';
export const MAX_WRONG_CODES = 10; // per IP, per 15 minutes (the window is the limiter's)

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

const invalid = () => json(400, { error: 'invalid' });
const tooLarge = () => json(413, { error: 'too-large' });
const byteLength = (text) => new TextEncoder().encode(text).length;

// Hashing both sides gives equal lengths, so the compare takes the same time for any input.
const digest = (text) => createHash('sha256').update(text).digest();
const sameCode = (given, expected) => timingSafeEqual(digest(given), digest(expected));

// On Vercel the edge sets x-forwarded-for itself, so its first entry is the client (decision 006).
export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0].trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown';
}

// Returns a refusal Response, or the access that the request has: 'admin' (the correct code) or 'public'.
// 'public' is only a GET without a code: it gets the scores and no expenses (spec 015). Everything else needs the code.
// Fails closed: no passcode on the server, or a counter that cannot be read, means no admin access.
async function authorize(request, { passcode, limiter }) {
  const given = (request.headers.get(CODE_HEADER) ?? '').trim();
  if (given === '' && request.method === 'GET') return 'public'; // not a guess, so not counted and not limited
  const expected = typeof passcode === 'string' ? passcode.trim() : '';
  if (expected === '') return json(503, { error: 'not-set-up' });
  const ip = clientIp(request);
  if (limiter && (await limiter.count(ip)) >= MAX_WRONG_CODES) return json(429, { error: 'too-many-tries' });
  if (given !== '' && sameCode(given, expected)) return 'admin';
  // Only a wrong code is a guess. A PUT with no code (an old page) is not counted.
  if (given !== '' && limiter && (await limiter.add(ip)) > MAX_WRONG_CODES) return json(429, { error: 'too-many-tries' });
  return json(401, { error: 'unauthorized' });
}

// The public answer has no expense data at all: it is cut here, before the response is built.
async function get(store, access) {
  const { rev, stateText } = await store.read();
  if (stateText === null) return json(200, { rev, state: null });
  const state = JSON.parse(stateText);
  return json(200, { rev, state: access === 'admin' ? state : toPublicState(state) });
}

async function put(request, store) {
  const declared = Number(request.headers.get('content-length'));
  if (declared > MAX_BODY_BYTES) return tooLarge();
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return invalid();
  const text = await request.text();
  if (byteLength(text) > MAX_BODY_BYTES) return tooLarge();

  let baseRev;
  let state;
  let version;
  try {
    const body = JSON.parse(text);
    if (body === null || typeof body !== 'object' || !Number.isSafeInteger(body.baseRev) || body.baseRev < 0) {
      return invalid();
    }
    baseRev = body.baseRev;
    // An old cached app reads the current version as empty, so its save would wipe the rankings.
    // Only the current version is accepted; the new app migrates old data before it uploads.
    version = body.state?.version;
    // parseState checks the shape.
    state = parseState(JSON.stringify(body.state));
  } catch {
    return invalid();
  }
  if (state === null) return invalid();
  if (version !== STATE_VERSION) return json(400, { error: 'old-version' });

  const result = await store.write(baseRev, JSON.stringify(state));
  if (result.ok) return json(200, { rev: result.rev });
  return json(409, { rev: result.rev, state: result.stateText === null ? null : JSON.parse(result.stateText) });
}

export async function handleState(request, store, guard = {}) {
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return json(405, { error: 'method-not-allowed' }, { allow: 'GET, PUT' });
  }
  try {
    // The code is checked before the body or the storage is read.
    const access = await authorize(request, guard);
    if (access instanceof Response) return access;
    if (!store) return json(503, { error: 'not-configured' });
    return request.method === 'GET' ? await get(store, access) : await put(request, store);
  } catch {
    return json(503, { error: 'storage' });
  }
}
