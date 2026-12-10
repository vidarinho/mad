// Vercel Function entry for /api/state. The logic lives in lib/ (Vercel makes every file in api/ a function).
// Without the Redis environment variables the endpoint answers 503 not-configured.

import { handleState } from '../lib/state-api.js';
import { redisStore } from '../lib/redis-store.js';

const { KV_REST_API_URL: url, KV_REST_API_TOKEN: token, VERCEL_ENV: env = 'development' } = process.env;
const store = url && token ? redisStore({ url, token, key: `mad:${env}:state` }) : null;

export default { fetch: (request) => handleState(request, store) };
