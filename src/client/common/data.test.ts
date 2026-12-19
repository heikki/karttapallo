// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';

import {
  albumOptions,
  cameraOptions,
  filteredPhotos,
  filters,
  photos,
  photosForSearch,
  resetFilters,
  revealPhoto,
  setAlbum,
  setCamera,
  setSearch,
  setYear,
  soloGps,
  soloMedia,
  toggleGps,
  toggleMedia,
  yearOptions
} from './data';
import type { Photo } from './types';
import { flushUrl } from './url-state';

function photo(overrides: Partial<Photo> = {}): Photo {
  return {
    uuid: 'p1',
    type: 'photo',
    full: 'full/p1.jpg',
    thumb: 'thumb/p1.jpg',
    lat: 60.17,
    lon: 24.94,
    date: '2024:06:01 12:00:00',
    tz: '+03:00',
    camera: 'iPhone 15',
    gps: 'exif',
    gps_accuracy: 5,
    albums: ['Helsinki'],
    place: [],
    description: [],
    labels: [],
    ...overrides
  };
}

async function flush() {
  await Promise.resolve();
}

beforeEach(async () => {
  photos.set([]);
  resetFilters();
  await flush();
});

describe('filteredPhotos', () => {
  test('returns all photos with default filters', () => {
    photos.set([photo({ uuid: 'a' }), photo({ uuid: 'b', gps: 'user' })]);
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['a', 'b']);
  });

  test('excludes gps=null photos when "none" is not in the gps filter', () => {
    photos.set([photo({ uuid: 'a' }), photo({ uuid: 'b', gps: null })]);
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['a']);
  });

  test('includes gps=null photos when "none" is added', () => {
    photos.set([photo({ uuid: 'a' }), photo({ uuid: 'b', gps: null })]);
    toggleGps('none');
    expect(
      filteredPhotos
        .get()
        .map((p) => p.uuid)
        .sort()
    ).toEqual(['a', 'b']);
  });

  test('filters videos out when soloGps is irrelevant — media filter wins', () => {
    photos.set([
      photo({ uuid: 'a', type: 'photo' }),
      photo({ uuid: 'b', type: 'video' })
    ]);
    soloMedia('photo');
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['a']);
  });

  test('year filter narrows by getYear()', () => {
    photos.set([
      photo({ uuid: 'a', date: '2023:01:01 00:00:00' }),
      photo({ uuid: 'b', date: '2024:01:01 00:00:00' })
    ]);
    setYear('2024');
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['b']);
  });

  test('album filter narrows by membership', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'] }),
      photo({ uuid: 'b', albums: ['Tampere'] })
    ]);
    setAlbum('Tampere');
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['b']);
  });

  test('album filter treats empty albums as "(no album)"', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'] }),
      photo({ uuid: 'b', albums: [] })
    ]);
    setAlbum('(no album)');
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['b']);
  });

  test('camera filter treats null camera as "(unknown)"', () => {
    photos.set([
      photo({ uuid: 'a', camera: 'iPhone 15' }),
      photo({ uuid: 'b', camera: null })
    ]);
    setCamera('(unknown)');
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['b']);
  });

  test('empty gps array filters everything out', () => {
    photos.set([photo()]);
    toggleGps('exif');
    toggleGps('inferred');
    toggleGps('user');
    expect(filteredPhotos.get()).toHaveLength(0);
  });
});

describe('option cascades', () => {
  test('albumOptions are unique album names from the year-filtered set', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Tampere', 'Lahti'] }),
      photo({ uuid: 'b', albums: ['Helsinki'] }),
      photo({ uuid: 'c', albums: ['Helsinki'] })
    ]);
    expect(albumOptions.get()).toEqual(['Tampere', 'Lahti', 'Helsinki']);
  });

  test('albumOptions lead with the albums named by number', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'] }),
      photo({ uuid: 'b', albums: ['2023 Kuusamo'] }),
      photo({ uuid: 'c', albums: ['2024 Lappi'] }),
      photo({ uuid: 'd', albums: [] })
    ]);
    expect(albumOptions.get()).toEqual([
      '2024 Lappi',
      '2023 Kuusamo',
      'Helsinki',
      '(no album)'
    ]);
  });

  test('albumOptions narrow when year is set', () => {
    photos.set([
      photo({
        uuid: 'a',
        date: '2023:01:01 00:00:00',
        albums: ['Old']
      }),
      photo({
        uuid: 'b',
        date: '2024:01:01 00:00:00',
        albums: ['New']
      })
    ]);
    setYear('2024');
    expect(albumOptions.get()).toEqual(['New']);
  });

  test('cameraOptions narrow when album is set', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'], camera: 'iPhone' }),
      photo({ uuid: 'b', albums: ['Tampere'], camera: 'Sony' })
    ]);
    setAlbum('Helsinki');
    expect(cameraOptions.get()).toEqual(['iPhone']);
  });

  test('albumOptions includes "(no album)" when albumless photos exist', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'] }),
      photo({ uuid: 'b', albums: [] })
    ]);
    expect(albumOptions.get()).toEqual(['Helsinki', '(no album)']);
  });

  test('albumOptions excludes "(no album)" when every photo has an album', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'] }),
      photo({ uuid: 'b', albums: ['Tampere'] })
    ]);
    expect(albumOptions.get()).toEqual(['Tampere', 'Helsinki']);
  });

  test('yearOptions are unique years newest first, skipping undated photos', () => {
    photos.set([
      photo({ uuid: 'a', date: '2024:01:01 00:00:00' }),
      photo({ uuid: 'b', date: '2019:01:01 00:00:00' }),
      photo({ uuid: 'c', date: '2024:07:01 00:00:00' }),
      photo({ uuid: 'd', date: '' })
    ]);
    expect(yearOptions.get()).toEqual(['2024', '2019']);
  });

  test('an active search narrows every select below it', () => {
    photos.set([
      photo({
        uuid: 'a',
        date: '2019:01:01 00:00:00',
        place: ['Näätämö'],
        albums: ['Lappi'],
        camera: 'iPhone'
      }),
      photo({
        uuid: 'b',
        date: '2024:01:01 00:00:00',
        place: ['Kuhmo'],
        albums: ['Kainuu'],
        camera: 'Sony'
      })
    ]);
    setSearch('Näätämö');
    expect(yearOptions.get()).toEqual(['2019']);
    expect(albumOptions.get()).toEqual(['Lappi']);
    expect(cameraOptions.get()).toEqual(['iPhone']);
  });

  test('clearing the search restores the full option lists', () => {
    photos.set([
      photo({ uuid: 'a', place: ['Näätämö'], albums: ['Lappi'] }),
      photo({ uuid: 'b', place: ['Kuhmo'], albums: ['Kainuu'] })
    ]);
    setSearch('Näätämö');
    expect(albumOptions.get()).toEqual(['Lappi']);
    setSearch('');
    expect(albumOptions.get()).toEqual(['Lappi', 'Kainuu']);
  });

  test('cameraOptions narrow to albumless photos when album is "(no album)"', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'], camera: 'iPhone' }),
      photo({ uuid: 'b', albums: [], camera: 'Sony' })
    ]);
    setAlbum('(no album)');
    expect(cameraOptions.get()).toEqual(['Sony']);
  });
});

describe('photosForSearch', () => {
  test('ignores the selects, so no select can hide a term', () => {
    photos.set([
      photo({ uuid: 'a', date: '2019:01:01 00:00:00', albums: ['Lappi'] }),
      photo({ uuid: 'b', date: '2024:01:01 00:00:00', albums: ['Kainuu'] })
    ]);
    setYear('2019');
    setAlbum('Lappi');
    expect(photosForSearch.get().map((p) => p.uuid)).toEqual(['a', 'b']);
  });

  test('honours gps and media, which decide what the map can plot', () => {
    photos.set([
      photo({ uuid: 'a' }),
      photo({ uuid: 'b', gps: null }),
      photo({ uuid: 'c', type: 'video' })
    ]);
    expect(photosForSearch.get().map((p) => p.uuid)).toEqual(['a', 'c']);
    toggleMedia('video');
    expect(photosForSearch.get().map((p) => p.uuid)).toEqual(['a']);
  });
});

describe('cascade on verb', () => {
  test('setYear clears album that no longer exists in the new year', () => {
    photos.set([
      photo({
        uuid: 'a',
        date: '2023:01:01 00:00:00',
        albums: ['Old']
      }),
      photo({
        uuid: 'b',
        date: '2024:01:01 00:00:00',
        albums: ['New']
      })
    ]);
    setAlbum('Old');
    expect(filters.get().album).toBe('Old');
    setYear('2024');
    expect(filters.get().album).toBe('all');
  });

  test('setAlbum clears camera that no longer exists in the new album', () => {
    photos.set([
      photo({ uuid: 'a', albums: ['Helsinki'], camera: 'iPhone' }),
      photo({ uuid: 'b', albums: ['Tampere'], camera: 'Sony' })
    ]);
    setCamera('Sony');
    expect(filters.get().camera).toBe('Sony');
    setAlbum('Helsinki');
    expect(filters.get().camera).toBe('all');
  });

  test('setSearch clears the selects below it, even ones the term covers', () => {
    photos.set([
      photo({
        uuid: 'a',
        date: '2019:01:01 00:00:00',
        place: ['Näätämö'],
        albums: ['Lappi'],
        camera: 'iPhone'
      }),
      photo({
        uuid: 'b',
        date: '2019:02:01 00:00:00',
        place: ['Näätämö'],
        albums: ['Kainuu'],
        camera: 'Sony'
      })
    ]);
    setYear('2019');
    setAlbum('Kainuu');
    setCamera('Sony');
    // Kainuu holds a Näätämö photo, so the cascade alone would have kept it —
    // and shown 1 of the 2 the suggestion counted.
    setSearch('Näätämö');
    expect(filters.get()).toMatchObject({
      search: 'Näätämö',
      year: 'all',
      album: 'all',
      camera: 'all'
    });
    expect(filteredPhotos.get()).toHaveLength(2);
  });

  test('clearing the search leaves the selects alone', () => {
    photos.set([
      photo({ uuid: 'a', place: ['Näätämö'], albums: ['Lappi'] }),
      photo({ uuid: 'b', place: ['Kuhmo'], albums: ['Kainuu'] })
    ]);
    setSearch('Näätämö');
    setAlbum('Lappi');
    setSearch('');
    expect(filters.get()).toMatchObject({ search: '', album: 'Lappi' });
  });

  test('a term the multi-select filters hide is kept, and shows nothing', () => {
    photos.set([
      photo({ uuid: 'a', type: 'video', place: ['Näätämö'] }),
      photo({ uuid: 'b', place: ['Kuhmo'] })
    ]);
    setSearch('Näätämö');
    toggleMedia('video');
    expect(filters.get().search).toBe('Näätämö');
    expect(filteredPhotos.get()).toEqual([]);
  });

  test('a term no photo in the library carries is dropped', () => {
    photos.set([photo({ uuid: 'a', place: ['Kuhmo'] })]);
    setSearch('Näätämö');
    expect(filters.get().search).toBe('');
  });
});

describe('verbs', () => {
  test('toggleGps adds and removes the value', () => {
    toggleGps('none');
    expect(filters.get().gps).toContain('none');
    toggleGps('none');
    expect(filters.get().gps).not.toContain('none');
  });

  test('soloGps swaps to single value, then restores defaults on second call', () => {
    soloGps('user');
    expect(filters.get().gps).toEqual(['user']);
    soloGps('user');
    expect(filters.get().gps.sort()).toEqual(['exif', 'inferred', 'user']);
  });

  test('toggleMedia removes and re-adds the value', () => {
    toggleMedia('video');
    expect(filters.get().media).toEqual(['photo']);
    toggleMedia('video');
    expect(filters.get().media.sort()).toEqual(['photo', 'video']);
  });

  test('revealPhoto exposes a photo the default GPS filter hides', () => {
    const target = photo({ uuid: 'lost', gps: null, lat: null, lon: null });
    photos.set([photo({ uuid: 'a' }), target]);
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['a']);

    revealPhoto(target);
    expect(filteredPhotos.get().map((p) => p.uuid)).toContain('lost');
  });

  test('revealPhoto widens every filter that hides the photo', () => {
    const target = photo({
      uuid: 'target',
      type: 'video',
      gps: null,
      date: '2019:07:14 13:22:00',
      camera: 'Canon EOS',
      albums: ['Iceland']
    });
    photos.set([photo({ uuid: 'a' }), target]);
    setYear('2024');
    setAlbum('Helsinki');
    setCamera('iPhone 15');
    soloMedia('photo');
    soloGps('exif');

    revealPhoto(target);
    expect(filteredPhotos.get().map((p) => p.uuid)).toContain('target');
  });

  test('revealPhoto leaves filters the photo already passes alone', () => {
    const target = photo({ uuid: 'target', albums: ['Helsinki'] });
    photos.set([target, photo({ uuid: 'other', albums: ['Iceland'] })]);
    setAlbum('Helsinki');
    soloGps('exif');

    revealPhoto(target);
    const f = filters.get();
    expect(f.album).toBe('Helsinki');
    expect(f.gps).toEqual(['exif']);
    expect(filteredPhotos.get().map((p) => p.uuid)).toEqual(['target']);
  });

  test('resetFilters returns every field to its default', () => {
    setYear('2024');
    setAlbum('Helsinki');
    soloGps('user');
    soloMedia('video');
    resetFilters();
    const f = filters.get();
    expect(f.year).toBe('all');
    expect(f.album).toBe('all');
    expect(f.camera).toBe('all');
    expect(f.gps.sort()).toEqual(['exif', 'inferred', 'user']);
    expect(f.media.sort()).toEqual(['photo', 'video']);
  });
});

describe('URL', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    // A URL flush also saves the view to the server.
    globalThis.fetch = mock(() =>
      Promise.resolve(new Response(null, { status: 204 }))
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    flushUrl();
    globalThis.fetch = originalFetch;
  });

  function urlParam(key: string) {
    flushUrl();
    return new URLSearchParams(location.search).get(key);
  }

  test('keeps a gps selection of all four values', async () => {
    toggleGps('none');
    await flush();
    expect(urlParam('gps')).toBe('exif,inferred,user,none');
  });

  test('omits the default gps selection', async () => {
    toggleGps('none');
    await flush();
    resetFilters();
    await flush();
    expect(urlParam('gps')).toBeNull();
  });
});
