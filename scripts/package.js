// Copies app/ to dist/ so the folder can be uploaded to any static host.
import { cpSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const src = fileURLToPath(new URL('app/', root));
const out = fileURLToPath(new URL('dist/', root));

if (!existsSync(src + 'index.html')) {
  console.error('app/index.html not found');
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
cpSync(src, out, { recursive: true });
console.log('Packaged app/ to dist/');
