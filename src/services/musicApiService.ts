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

export async function searchMusicBackend(
  query: string,
  filter: SearchCategory = 'all',
  signal?: AbortSignal
): Promise<ServerSearchResult> {
  const clean = query.trim();
  if (!clean) {
    return { query: '', source: 'empty', tracks: [], artists: [], albums: [], playlists: [] };
  }

  const url = `/api/search?q=${encodeURIComponent(clean)}&filter=${encodeURIComponent(filter)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Search request failed (${res.status})`);
  }
  return (await res.json()) as ServerSearchResult;
}

export async function fetchRelatedTracksBackend(
  videoId: string,
  signal?: AbortSignal
): Promise<Track[]> {
  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return [];
  try {
    const url = `/api/related?videoId=${encodeURIComponent(videoId)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as { tracks?: Track[] };
    return Array.isArray(data.tracks) ? data.tracks : [];
  } catch {
    return [];
  }
}
