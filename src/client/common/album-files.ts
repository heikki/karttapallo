/**
 * Client side of the album API: the files beside an album (GPX tracks, notes)
 * and its saved Photo Route. Every request names the album by title.
 */

import { trusted } from './trusted';

export interface AlbumFile {
  name: string;
  visible: boolean;
}

/** `/api/albums/<album>/<parts…>`, each segment URI-encoded. */
export function albumUrl(album: string, ...parts: string[]) {
  return ['/api/albums', ...[album, ...parts].map(encodeURIComponent)].join(
    '/'
  );
}

/** The album's files, or none when the request fails. */
export async function listFiles(album: string): Promise<AlbumFile[]> {
  try {
    const res = await fetch(albumUrl(album, 'files'));
    return res.ok ? trusted<AlbumFile[]>(await res.json()) : [];
  } catch {
    return [];
  }
}

/** One file's text, or null when it can't be read. */
export async function readFile(
  album: string,
  name: string
): Promise<string | null> {
  try {
    const res = await fetch(albumUrl(album, 'files', name));
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/** Each write below resolves to whether the server accepted it. */
async function send(url: string, init: RequestInit, what: string) {
  try {
    return (await fetch(url, init)).ok;
  } catch (err) {
    console.error(`${what} failed:`, err);
    return false;
  }
}

export async function setFileVisible(
  album: string,
  name: string,
  visible: boolean
) {
  return await send(
    albumUrl(album, 'files', name, 'visibility'),
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visible })
    },
    'Toggle visibility'
  );
}

export async function deleteFile(album: string, name: string) {
  return await send(
    albumUrl(album, 'files', name),
    { method: 'DELETE' },
    'Delete'
  );
}

export async function uploadFiles(album: string, files: FileList) {
  const body = new FormData();
  for (const file of files) body.append('file', file);
  return await send(
    albumUrl(album, 'upload'),
    { method: 'POST', body },
    'Upload'
  );
}
