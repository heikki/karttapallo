import { describe, expect, test } from 'bun:test';

import { albumUrl } from './album-files';

describe('albumUrl', () => {
  test('encodes the album and every part on its own', () => {
    expect(albumUrl('Kemiö / Karuna', 'files', 'a b.gpx', 'visibility')).toBe(
      '/api/albums/Kemi%C3%B6%20%2F%20Karuna/files/a%20b.gpx/visibility'
    );
  });
});
