import { describe, expect, test } from 'bun:test';

import {
  enterUrl,
  newWindowKey,
  windowLoader,
  windowOnly
} from './window-only';

const base = 'http://127.0.0.1:4000';
const key = newWindowKey();
const fetch = windowOnly(
  key,
  async () => await Promise.resolve(new Response('app'))
);

describe('windowOnly', () => {
  test('lets the window in with its key, on the view it was opened for', async () => {
    const entered = await fetch(
      new Request(enterUrl(`${base}?id=abc&focus=1`, key))
    );
    expect(entered.status).toBe(303);
    expect(entered.headers.get('location')).toBe('/?id=abc&focus=1');
    const cookie = entered.headers.get('set-cookie')!.split(';')[0]!;

    const page = await fetch(
      new Request(`${base}/?id=abc`, { headers: { cookie } })
    );
    expect(page.status).toBe(200);
    expect(await page.text()).toBe('app');
  });

  test('sends the window nowhere but this server', async () => {
    const away = new URL(enterUrl(base, key));
    away.searchParams.set('next', '//example.com/x');
    const entered = await fetch(new Request(away));
    expect(entered.headers.get('location')).toBe('/');
  });

  test('turns away a request without the cookie, or with another key', async () => {
    expect((await fetch(new Request(`${base}/`))).status).toBe(403);
    expect(
      (await fetch(new Request(enterUrl(base, newWindowKey())))).status
    ).toBe(403);
    const stale = `karttapallo-window=${newWindowKey()}`;
    const req = new Request(`${base}/`, { headers: { cookie: stale } });
    expect((await fetch(req)).status).toBe(403);
  });

  // The launcher reloads the window when the rebuild changes the items. That
  // reload can replace the first load before /enter sets the cookie.
  test('lets a reload in before the window has a cookie', async () => {
    const loaded: string[] = [];
    const load = windowLoader(key, (url) => loaded.push(url));
    load(`${base}?id=abc`);

    const entered = await fetch(new Request(loaded[0]!));
    expect(entered.status).toBe(303);
    expect(entered.headers.get('location')).toBe('/?id=abc');
  });
});
