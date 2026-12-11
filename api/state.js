// Vercel Function entry for /api/state. The logic lives in lib/ (Vercel makes every file in api/ a function).
// Without the Redis environment variables the endpoint answers 503 not-configured. Without MAD_PASSCODE the public
// read (scores, no expenses) still works and every other request answers 503 not-set-up (decision 006, spec 015).

import { handleState } from '../lib/state-api.js';
import { redisLimiter, redisStore } from '../lib/redis-store.js';

const { KV_REST_API_URL: url, KV_REST_API_TOKEN: token, VERCEL_ENV: env = 'development', MAD_PASSCODE: passcode } = process.env;
const store = url && token ? redisStore({ url, token, key: `mad:${env}:state` }) : null;
const limiter = url && token ? redisLimiter({ url, token, prefix: `mad:${env}:fail` }) : null;

export default { fetch: (request) => handleState(request, store, { passcode, limiter }) };
