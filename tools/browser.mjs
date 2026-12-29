// Shared by the developer tools: finds Playwright (project or global install) and
// starts Chrome with a software GPU, so visuals can be checked on any machine.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export function need(name) {
  const roots = [import.meta.url];
  try { roots.push(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'x.js')); } catch { /* no npm */ }
  for (const r of [...roots, ...(process.env.NODE_PATH || '').split(':').filter(Boolean).map((p) => join(p, 'x.js'))]) { try { return createRequire(r)(name); } catch { /* next */ } }
  throw new Error(`This tool needs "${name}": npm install --no-save ${name}`);
}
export function launch(extra = []) {
  const path = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  return need('playwright').chromium.launch({ ...(path ? { executablePath: path } : { channel: 'chrome' }), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...extra] });
}
