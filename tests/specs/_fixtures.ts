/**
 * The `test` every spec imports: Playwright's, with the page held offline.
 *
 * The basemaps are the only thing the client fetches from outside, and the
 * map's `load` event — what mounts every feature child, and so what every
 * spec's first assertion ends up waiting on — doesn't fire until the first
 * frame is drawn, tiles included. A CI runner that can't reach
 * mt0.google.com doesn't fail those requests, it leaves them hanging: the map
 * sits at the world view and `<photo-popup>`, `<map-fit>` and `<map-measure>`
 * never appear. See docs/gotchas.md.
 *
 * So the tile hosts answer from a checked-in PNG here, and anything else
 * off-origin is aborted rather than quietly served — a new external
 * dependency should fail loudly in the spec that added it, not hang the
 * suite. Specs register their own routes after this one, so `/api` stubs
 * still win.
 *
 * Each worker also starts its own `tests/server.ts`, on its own port and data
 * directory. Some specs write to that directory (a saved route, a file's
 * visibility, saved edits), so workers that shared one server would see each
 * other's writes mid-test. With a server each, the suite runs fully parallel.
 */

import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';

import { expect, test as base } from '@playwright/test';

const tile = readFileSync('tests/fixtures/tile.png');

const tileHosts = new Set([
  'mt0.google.com',
  'mt1.google.com',
  'mt2.google.com',
  'mt3.google.com',
  'avoin-karttakuva.maanmittauslaitos.fi'
]);

const basePort = Number(process.env.E2E_PORT ?? 4757);

interface E2EServer {
  url: string;
  dataDir: string;
}

// tests/server.ts logs this line once it serves.
async function listening(child: ChildProcess) {
  const stdout = child.stdout!;
  for await (const line of createInterface({ input: stdout })) {
    if (line.startsWith('E2E server listening')) {
      // Keep the pipe drained, so later output cannot fill it and stall the server.
      stdout.resume();
      return;
    }
  }
  throw new Error('tests/server.ts stopped before it served. See its stderr.');
}

export const test = base.extend<{ dataDir: string }, { server: E2EServer }>({
  server: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixture's dependencies from this pattern, so it must be one
    async ({}, use, workerInfo) => {
      const port = basePort + workerInfo.parallelIndex;
      const dataDir = `tests/output/data-${workerInfo.parallelIndex}`;
      // A fresh directory per run, so no state carries over from the last one.
      rmSync(dataDir, { recursive: true, force: true });
      const child = spawn('bun', ['tests/server.ts'], {
        env: { ...process.env, E2E_PORT: String(port), E2E_DATA_DIR: dataDir },
        stdio: ['ignore', 'pipe', 'inherit']
      });
      try {
        await listening(child);
        await use({ url: `http://127.0.0.1:${port}`, dataDir });
      } finally {
        child.kill();
      }
    },
    { scope: 'worker' }
  ],
  baseURL: async ({ server }, use) => {
    await use(server.url);
  },
  dataDir: async ({ server }, use) => {
    await use(server.dataDir);
  },
  page: async ({ page, baseURL }, use) => {
    const local = new URL(baseURL!).host;
    await page.route('**/*', async (route, request) => {
      const { host } = new URL(request.url());
      if (host === local) {
        await route.fallback();
      } else if (tileHosts.has(host)) {
        await route.fulfill({ contentType: 'image/png', body: tile });
      } else {
        await route.abort();
      }
    });
    await use(page);
  }
});

export { expect };
