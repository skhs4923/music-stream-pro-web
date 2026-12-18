import { SearchCategory, Track } from '../types/music';

export interface RemoteArtistResult {
  name: string;
  artworkUrl: string;
  subtitle: string;
  trackCount: number;
}

export interface RemoteAlbumResult {
  album: string;
  artist: string;
  artworkUrl: string;
  year?: string;
}

export interface RemotePlaylistResult {
  id: string;
  name: string;
  author: string;
  artworkUrl: string;
  trackCount: string;
}

export interface ServerSearchResult {
  query: string;
  source: string;
  tracks: Track[];
  artists: RemoteArtistResult[];
  albums: RemoteAlbumResult[];
  playlists: RemotePlaylistResult[];
}

const CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;
const CLIENT_CACHE_MAX_ENTRIES = 120;

const searchCache = new Map<string, { expiresAt: number; data: ServerSearchResult }>();
const searchInFlight = new Map<string, Promise<ServerSearchResult>>();
const relatedCache = new Map<string, { expiresAt: number; data: Track[] }>();
const relatedInFlight = new Map<string, Promise<Track[]>>();
const resolvedTrackCache = new Map<string, Track>();
const prefetchedIds = new Set<string>();

function pruneMap<T>(map: Map<string, T>) {
  while (map.size > CLIENT_CACHE_MAX_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export async function searchMusicBackend(
  query: string,
  filter: SearchCategory = 'all',
  signal?: AbortSignal
): Promise<ServerSearchResult> {
  const clean = query.trim();
  if (!clean) {
    return { query: '', source: 'empty', tracks: [], artists: [], albums: [], playlists: [] };
  }

  const cacheKey = `${filter}:${clean.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (!signal) {
    const existing = searchInFlight.get(cacheKey);
    if (existing) return existing;
  }

  const url = `/api/search?q=${encodeURIComponent(clean)}&filter=${encodeURIComponent(filter)}`;
  const promise = (async () => {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Search request failed (${res.status})`);
    }
    const data = (await res.json()) as ServerSearchResult;
    searchCache.set(cacheKey, { expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, data });
    pruneMap(searchCache);
    return data;
  })().finally(() => {
    if (!signal) searchInFlight.delete(cacheKey);
  });

  if (!signal) searchInFlight.set(cacheKey, promise);
  return promise;
}

export async function fetchRelatedTracksBackend(
  videoId: string,
  signal?: AbortSignal
): Promise<Track[]> {
  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return [];
  const cached = relatedCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (!signal) {
    const existing = relatedInFlight.get(videoId);
    if (existing) return existing;
  }

  const promise = (async () => {
    try {
      const url = `/api/related?videoId=${encodeURIComponent(videoId)}`;
      const res = await fetch(url, { signal });
      if (!res.ok) return [];
      const data = (await res.json()) as { tracks?: Track[] };
      const tracks = Array.isArray(data.tracks) ? data.tracks : [];
      relatedCache.set(videoId, { expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, data: tracks });
      pruneMap(relatedCache);
      return tracks;
    } catch {
      return [];
    }
  })().finally(() => {
    if (!signal) relatedInFlight.delete(videoId);
  });

  if (!signal) relatedInFlight.set(videoId, promise);
  return promise;
}

function trackCacheKey(track: Pick<Track, 'id' | 'title' | 'artist'>): string {
  return track.id || `${track.title}::${track.artist}`.toLowerCase();
}

export function getCachedResolvedTrack(track: Track): Track | null {
  return resolvedTrackCache.get(trackCacheKey(track)) || null;
}

export async function resolveTrackPlayable(track: Track): Promise<Track | null> {
  if (track.youtubeId || track.streamUrl) return track;
  const key = trackCacheKey(track);
  const cached = resolvedTrackCache.get(key);
  if (cached) return cached;
  const q = `${track.title} ${track.artist}`.trim();
  if (!q) return null;
  try {
    const res = await searchMusicBackend(q, 'songs');
    const match = res.tracks.find((t) => Boolean(t.youtubeId || t.streamUrl));
    if (!match) return null;
    const merged: Track = {
      ...track,
      youtubeId: match.youtubeId || track.youtubeId,
      audiusId: match.audiusId || track.audiusId,
      streamUrl: match.streamUrl || track.streamUrl,
      artworkUrl: track.artworkUrl || match.artworkUrl,
      durationSec: track.durationSec || match.durationSec,
    };
    resolvedTrackCache.set(key, merged);
    pruneMap(resolvedTrackCache);
    return merged;
  } catch {
    return null;
  }
}

/**
 * Preloads metadata, artwork, missing YouTube IDs (for Spotify-imported tracks > index 36),
 * and related-track queues for the top [limit] tracks in Search, Home, or Playlists.
 */
export function prefetchTracks(tracks: Track[], limit = 5): void {
  if (!Array.isArray(tracks) || tracks.length === 0) return;
  const targets = tracks.slice(0, limit);
  for (const track of targets) {
    const key = trackCacheKey(track);
    if (!key || prefetchedIds.has(key)) continue;
    prefetchedIds.add(key);

    if (typeof window !== 'undefined' && track.artworkUrl) {
      const img = new Image();
      img.src = track.artworkUrl;
    }

    if (track.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(track.youtubeId)) {
      void fetchRelatedTracksBackend(track.youtubeId);
    } else if (!track.streamUrl) {
      void resolveTrackPlayable(track).then((resolved) => {
        if (resolved?.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(resolved.youtubeId)) {
          void fetchRelatedTracksBackend(resolved.youtubeId);
        }
      });
    }
  }
}
