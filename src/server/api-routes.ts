import { type AlbumStore, InvalidNameError } from './album-store';
import type {
  EditResults,
  ItemStore,
  LocationEdit,
  TimeEdit
} from './item-store';
import type { OrsClient } from './ors-client';
import type { PhotosLibrary } from './photos-library';
import { trusted } from './trusted';
import { serveVideo } from './video-stream';

function serverError(context: string, err: unknown): Response {
  if (err instanceof InvalidNameError) {
    return new Response(err.message, { status: 400 });
  }
  console.error(`${context} error:`, err);
  return new Response('Internal server error', { status: 500 });
}

function ok() {
  return Response.json({ ok: true });
}

function notFound() {
  return new Response('Not found', { status: 404 });
}

/** Path parameters, already URI-decoded. */
type Params = Record<string, string>;

interface Route {
  method: string;
  /** Named groups become `params`. */
  pattern: RegExp;
  handle: (
    req: Request,
    params: Params
  ) => Promise<Response | null> | Response | null;
}

interface SetLocationsBody {
  edits: LocationEdit[];
  timeEdits?: TimeEdit[];
}

export type EditResultKind = 'location' | 'time';

export interface EditResultEvent {
  kind: EditResultKind;
  uuid: string;
  ok: boolean;
  error?: string;
}

interface ApiHandlerOptions {
  /**
   * Persist the view params for the open Library. A verb rather than the
   * Bundle store's path: `view` belongs to that store and nowhere else, and
   * the session reads it back through the mirror of this — leaving a path here
   * would enforce that on the read and merely hope for it on the write.
   */
  saveView: (params: unknown) => void;
  /** True exactly once per machine: the first ask, which also records it. */
  claimFirstRun: () => boolean;
  itemStore: ItemStore;
  photosLibrary: PhotosLibrary;
  albumStore: AlbumStore;
  orsClient: OrsClient;
  /** Optional per-edit callback fired during save-edits — used by the dev server for terminal output. */
  onEditResult?: (event: EditResultEvent) => void;
}

/**
 * Create the API route handler over one Library's stores. Nothing here holds a
 * path: album files reach the Bundle store through `albumStore`, the `view`
 * setting through `saveView`, and derived data and machine-scoped settings live
 * in roots this seam never sees (ADR-0015).
 */
export function createApiHandler(options: ApiHandlerOptions) {
  const {
    saveView,
    claimFirstRun,
    itemStore,
    photosLibrary,
    albumStore,
    orsClient,
    onEditResult
  } = options;

  function emitEditResults(results: EditResults) {
    if (onEditResult === undefined) return;
    const byKind: Array<[EditResultKind, EditResults['timeResults']]> = [
      ['location', results.locationResults],
      ['time', results.timeResults]
    ];
    for (const [kind, list] of byKind) {
      for (const r of list) onEditResult({ kind, ...r });
    }
  }

  async function saveEdits(req: Request): Promise<Response> {
    const body = trusted<SetLocationsBody>(await req.json());
    const locationEdits = Array.isArray(body.edits) ? body.edits : [];
    const timeEdits = Array.isArray(body.timeEdits) ? body.timeEdits : [];

    if (locationEdits.length === 0 && timeEdits.length === 0) {
      return new Response('No edits provided', { status: 400 });
    }

    const results = itemStore.applyEdits({ locationEdits, timeEdits });
    emitEditResults(results);

    const failures = [...results.locationResults, ...results.timeResults]
      .filter((r) => !r.ok)
      .map((r) => ({ uuid: r.uuid, error: r.error }));

    return Response.json({ ok: failures.length === 0, failures });
  }

  /** Serve an image via on-demand conversion + cache. */
  function serveImage(uuid: string, size: 'full' | 'thumb'): Response | null {
    try {
      const cachedPath = photosLibrary.resolveImagePath(uuid, size);
      if (cachedPath === null) return null;
      return new Response(Bun.file(cachedPath));
    } catch (err) {
      // Fall through to the static roots rather than fail the request.
      console.error(`[image-cache] Error resolving ${size}/${uuid}:`, err);
      return null;
    }
  }

  // Tried in order; the first route whose method and pattern match handles
  // the request.
  const routes: Route[] = [
    {
      method: 'GET',
      pattern: /^\/api\/items$/,
      handle: async () => {
        await itemStore.loaded;
        return Response.json(itemStore.getAll());
      }
    },
    {
      method: 'PUT',
      pattern: /^\/api\/view-state$/,
      handle: async (req) => {
        try {
          saveView(await req.json());
        } catch {
          return new Response('Bad request', { status: 400 });
        }
        return new Response(null, { status: 204 });
      }
    },
    // POST, not GET: asking is what uses the first run up.
    {
      method: 'POST',
      pattern: /^\/api\/first-run$/,
      handle: () => Response.json({ firstRun: claimFirstRun() })
    },
    { method: 'POST', pattern: /^\/api\/save-edits$/, handle: saveEdits },
    {
      method: 'POST',
      pattern: /^\/api\/route$/,
      handle: async (req) =>
        await orsClient.route(
          trusted<{
            coordinates: Array<[number, number]>;
            profile: string;
          }>(await req.json())
        )
    },
    {
      method: 'GET',
      pattern: /^\/api\/albums\/(?<album>[^/]+)\/route$/,
      handle: async (_req, { album }) => {
        const content = await albumStore.getRouteBytes(album!);
        if (content === null) return notFound();
        return new Response(content, {
          headers: { 'Content-Type': 'application/json' }
        });
      }
    },
    {
      method: 'PUT',
      pattern: /^\/api\/albums\/(?<album>[^/]+)\/route$/,
      handle: async (req, { album }) => {
        await albumStore.putRouteBytes(album!, await req.text());
        return ok();
      }
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/albums\/(?<album>[^/]+)\/route$/,
      handle: async (_req, { album }) => {
        await albumStore.deleteRoute(album!);
        return ok();
      }
    },
    {
      method: 'POST',
      pattern: /^\/api\/albums\/(?<album>.+)\/upload$/,
      handle: async (req, { album }) => {
        const files = await albumStore.uploadFiles(
          album!,
          await req.formData()
        );
        if (files.length === 0) {
          return new Response('No valid files (.gpx, .md) in upload', {
            status: 400
          });
        }
        return Response.json({ ok: true, files });
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/albums\/(?<album>[^/]+)\/files$/,
      handle: async (_req, { album }) =>
        Response.json(await albumStore.listFiles(album!))
    },
    {
      method: 'PUT',
      pattern:
        /^\/api\/albums\/(?<album>[^/]+)\/files\/(?<filename>[^/]+)\/visibility$/,
      handle: async (req, { album, filename }) => {
        const { visible } = trusted<{ visible: boolean }>(await req.json());
        albumStore.setFileVisibility(album!, filename!, visible);
        return ok();
      }
    },
    // Album directories are keyed by UUID, so the request path names no
    // directory. The bytes come back through the store, which also holds the
    // extension allowlist and the traversal guard.
    {
      method: 'GET',
      pattern: /^\/api\/albums\/(?<album>[^/]+)\/files\/(?<filename>[^/]+)$/,
      handle: async (_req, { album, filename }) => {
        const body = await albumStore.getFileBytes(album!, filename!);
        if (body === null) return notFound();
        return new Response(body, {
          headers: {
            'Content-Type': filename!.toLowerCase().endsWith('.gpx')
              ? 'application/gpx+xml; charset=utf-8'
              : 'text/markdown; charset=utf-8'
          }
        });
      }
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/albums\/(?<album>[^/]+)\/files\/(?<filename>[^/]+)$/,
      handle: async (_req, { album, filename }) => {
        await albumStore.deleteFile(album!, filename!);
        return ok();
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/metadata\/(?<id>[A-F0-9-]+)$/i,
      handle: (_req, { id }) => {
        const record = photosLibrary.getMetadata(id!);
        return record === null ? notFound() : Response.json(record);
      }
    },
    // On-demand image serving: /full/{uuid}.jpg and /thumb/{uuid}.jpg
    {
      method: 'GET',
      pattern: /^\/(?<size>full|thumb)\/(?<id>[A-F0-9-]+)\.jpg$/i,
      handle: (_req, { size, id }) =>
        serveImage(id!, size!.toLowerCase() === 'full' ? 'full' : 'thumb')
    },
    // Direct video streaming from the Photos library (range-aware)
    {
      method: 'GET',
      pattern: /^\/video\/(?<id>[A-F0-9-]+)$/i,
      handle: async (req, { id }) =>
        await serveVideo(photosLibrary.resolveVideoPath(id!), req)
    }
  ];

  function findRoute(req: Request, pathname: string) {
    for (const route of routes) {
      if (route.method !== req.method) continue;
      const match = route.pattern.exec(pathname);
      if (match !== null) return { route, groups: match.groups ?? {} };
    }
    return null;
  }

  /** Route an API request. Resolves to null if no API route matches the path. */
  async function routeApiRequest(
    req: Request,
    pathname: string
  ): Promise<Response | null> {
    const found = findRoute(req, pathname);
    if (found === null) return null;
    try {
      const params: Params = {};
      for (const [key, value] of Object.entries(found.groups)) {
        params[key] = decodeURIComponent(value);
      }
      return await found.route.handle(req, params);
    } catch (err) {
      return serverError(`${req.method} ${pathname}`, err);
    }
  }

  return { routeApiRequest };
}
