import type { Express, Request, Response } from 'express';
import { handleBugReportRequest } from './bugReport.ts';

// =========================================================================
// Types (erasable TS syntax for tsx, native Node, and Vercel serverless)
// =========================================================================
export interface NormalizedTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSec: number;
  artworkUrl: string;
  youtubeId: string;
  audiusId: string;
  streamUrl: string;
  accentColor: string;
  credits: {
    performedBy: string[];
    writtenBy: string[];
    producedBy: string[];
    label: string;
    year: number;
  };
}

export interface NormalizedArtist {
  name: string;
  artworkUrl: string;
  subtitle: string;
  trackCount: number;
}

export interface NormalizedAlbum {
  album: string;
  artist: string;
  artworkUrl: string;
  year?: string;
}

export interface NormalizedPlaylist {
  id: string;
  name: string;
  author: string;
  artworkUrl: string;
  trackCount: string;
}

export interface SearchApiResponse {
  query: string;
  source: string;
  tracks: NormalizedTrack[];
  artists: NormalizedArtist[];
  albums: NormalizedAlbum[];
  playlists: NormalizedPlaylist[];
}

// =========================================================================
// Security & Parsing Helpers
// =========================================================================
const VALID_FILTERS = new Set(['all', 'songs', 'artists', 'albums', 'playlists']);
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const ACCENT_PALETTE = ['#1DB954', '#0d9488', '#d97706', '#2563eb', '#9333ea', '#e11d48', '#ea580c'];
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

function pickAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return ACCENT_PALETTE[Math.abs(hash) % ACCENT_PALETTE.length];
}

function safeHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) return trimmed.replace(/^http:\/\//, 'https://');
  return '';
}

function upgradeThumbnail(url: string, videoId?: string): string {
  const safe = safeHttpsUrl(url);
  if (safe.includes('lh3.googleusercontent.com') || safe.includes('yt3.ggpht.com')) {
    return safe.replace(/=w\d+-h\d+[^&]*/i, '=w544-h544-l90-rj');
  }
  if (safe) return safe;
  if (videoId && VIDEO_ID_REGEX.test(videoId)) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }
  return '';
}

function parseDurationSec(text: string | undefined): number {
  if (!text) return 0;
  const match = text.match(/(\d+):(\d{2})(?::(\d{2}))?/);
  if (!match) return 0;
  if (match[3] !== undefined) {
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function joinRuns(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return '';
  const record = obj as { simpleText?: string; runs?: { text?: string }[] };
  if (typeof record.simpleText === 'string') return record.simpleText.trim();
  if (Array.isArray(record.runs)) {
    return record.runs.map((r) => r?.text ?? '').join('').trim();
  }
  return '';
}

function pickBestThumbnail(thumbnailsObj: unknown, videoId?: string): string {
  if (!thumbnailsObj || typeof thumbnailsObj !== 'object') {
    return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  }
  const container = thumbnailsObj as {
    thumbnails?: { url?: string; width?: number }[];
    musicThumbnailRenderer?: { thumbnail?: { thumbnails?: { url?: string; width?: number }[] } };
  };
  const list =
    container.thumbnails ||
    container.musicThumbnailRenderer?.thumbnail?.thumbnails ||
    [];
  if (Array.isArray(list) && list.length > 0) {
    const best = list[list.length - 1];
    return upgradeThumbnail(best?.url || '', videoId);
  }
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `trk_${Date.now()}`;
}

function cleanArtistName(raw: string): string {
  return (
    raw
      .replace(/\s*-\s*Topic$/i, '')
      .replace(/\s*Official$/i, '')
      .trim()
      .slice(0, 200) || 'YouTube Artist'
  );
}

function collectNodesByKey(
  root: unknown,
  targetKey: string,
  out: Record<string, unknown>[] = [],
  depth = 0
): Record<string, unknown>[] {
  if (!root || typeof root !== 'object' || depth > 24) return out;
  if (Array.isArray(root)) {
    for (const item of root) collectNodesByKey(item, targetKey, out, depth + 1);
    return out;
  }
  const obj = root as Record<string, unknown>;
  if (obj[targetKey] && typeof obj[targetKey] === 'object') {
    out.push(obj[targetKey] as Record<string, unknown>);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectNodesByKey(val, targetKey, out, depth + 1);
    }
  }
  return out;
}

function extractYtInitialData(html: string): Record<string, unknown> | null {
  const patterns = [
    /var ytInitialData = (\{.+?\});<\/script>/,
    /window\["ytInitialData"\] = (\{.+?\});/,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      try {
        return JSON.parse(m[1]) as Record<string, unknown>;
      } catch {
        // try next pattern
      }
    }
  }
  return null;
}

// =========================================================================
// Bounded TTL Cache (5 minutes, max 200 entries)
// =========================================================================
const responseCache = new Map<string, { expiresAt: number; data: unknown }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

function cacheGet<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function cacheSet(key: string, data: unknown): void {
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const firstKey = responseCache.keys().next().value;
    if (firstKey) responseCache.delete(firstKey);
  }
  responseCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

// =========================================================================
// Provider 1: YouTube Music Innertube (WEB_REMIX)
// =========================================================================
const YTM_FILTER_PARAMS: Record<string, string> = {
  songs: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
  artists: 'EgWKAQIgAWoMEAMQBBAJEAoQBRAV',
  albums: 'EgWKAQIYAWoMEAMQBBAJEAoQBRAV',
  playlists: 'EgeKAQQoAEABagwQAxAEEAkQChAFEBU%3D',
};

function parseYtmResponsiveItem(item: Record<string, unknown>): {
  track?: NormalizedTrack;
  artist?: NormalizedArtist;
  album?: NormalizedAlbum;
  playlist?: NormalizedPlaylist;
} {
  const flexCols = Array.isArray(item.flexColumns)
    ? (item.flexColumns as { musicResponsiveListItemFlexColumnRenderer?: { text?: unknown } }[])
    : [];

  const titleText = joinRuns(flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
  const subTextRaw = joinRuns(flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
  const subParts = subTextRaw
    .split(/\s*[•·]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  let videoId = '';
  const playlistItemData = item.playlistItemData as { videoId?: string } | undefined;
  if (playlistItemData?.videoId && VIDEO_ID_REGEX.test(playlistItemData.videoId)) {
    videoId = playlistItemData.videoId;
  }
  if (!videoId) {
    const watchEndpoints = collectNodesByKey(item, 'watchEndpoint');
    for (const ep of watchEndpoints) {
      if (typeof ep.videoId === 'string' && VIDEO_ID_REGEX.test(ep.videoId)) {
        videoId = ep.videoId;
        break;
      }
    }
  }

  const artworkUrl = pickBestThumbnail(item.thumbnail, videoId);

  if (videoId && titleText) {
    let durationSec = 0;
    const filteredMeta: string[] = [];
    for (const part of subParts) {
      if (/^(song|video|single|ep)$/i.test(part)) continue;
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(part)) {
        durationSec = parseDurationSec(part);
        continue;
      }
      if (/views|plays/i.test(part)) continue;
      filteredMeta.push(part);
    }
    const artist = cleanArtistName(filteredMeta[0] || 'YouTube Music Artist');
    const album = filteredMeta[1] || `${titleText} - Single`;

    return {
      track: {
        id: sanitizeId(`yt_${videoId}`),
        title: titleText.slice(0, 200),
        artist,
        album: album.slice(0, 200),
        genre: 'Music',
        durationSec: durationSec || 210,
        artworkUrl,
        youtubeId: videoId,
        audiusId: '',
        streamUrl: '',
        accentColor: pickAccent(videoId),
        credits: {
          performedBy: artist.split(/,|&|feat\.|ft\./i).map((s) => s.trim()).filter(Boolean).slice(0, 4),
          writtenBy: [artist],
          producedBy: ['Official Release'],
          label: 'YouTube Music',
          year: new Date().getFullYear(),
        },
      },
    };
  }

  const nav = item.navigationEndpoint as { browseEndpoint?: { browseId?: string } } | undefined;
  const browseId = nav?.browseEndpoint?.browseId || '';
  const firstTag = (subParts[0] || '').toLowerCase();

  if ((firstTag === 'artist' || browseId.startsWith('UC')) && titleText) {
    return {
      artist: {
        name: titleText,
        artworkUrl,
        subtitle: subParts.slice(1).join(' · ') || 'Artist',
        trackCount: 0,
      },
    };
  }

  if ((firstTag === 'album' || firstTag === 'single' || firstTag === 'ep' || browseId.startsWith('MPRE')) && titleText) {
    return {
      album: {
        album: titleText,
        artist: subParts[1] || 'Various Artists',
        artworkUrl,
        year: subParts.find((p) => /^\d{4}$/.test(p)),
      },
    };
  }

  if ((firstTag.includes('playlist') || browseId.startsWith('VL') || browseId.startsWith('RDCLAK')) && titleText) {
    return {
      playlist: {
        id: sanitizeId(browseId || titleText),
        name: titleText,
        author: subParts[1] || 'YouTube Music',
        artworkUrl,
        trackCount: subParts[2] || 'Playlist',
      },
    };
  }

  return {};
}

let ytmSearchCooldownUntilMs = 0;
const YTM_COOLDOWN_MS = 10 * 60 * 1000;

async function searchYouTubeMusicInnertube(query: string, filter: string): Promise<SearchApiResponse> {
  if (Date.now() < ytmSearchCooldownUntilMs) {
    throw new Error('YTM search temporarily in cooldown');
  }
  const body: Record<string, unknown> = {
    context: {
      client: {
        clientName: 'WEB_REMIX',
        clientVersion: '1.20250303.01.00',
        hl: 'en',
        gl: 'IN',
      },
    },
    query,
  };

  if (filter !== 'all' && YTM_FILTER_PARAMS[filter]) {
    body.params = YTM_FILTER_PARAMS[filter];
  }

  const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': BROWSER_UA,
      Origin: 'https://music.youtube.com',
      Referer: 'https://music.youtube.com/',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3500),
  });

  if (!res.ok) {
    if (res.status === 403 || res.status === 429) {
      ytmSearchCooldownUntilMs = Date.now() + YTM_COOLDOWN_MS;
    }
    throw new Error(`YTM search HTTP ${res.status}`);
  }

  const json = await res.json();
  const tracks: NormalizedTrack[] = [];
  const artists: NormalizedArtist[] = [];
  const albums: NormalizedAlbum[] = [];
  const playlists: NormalizedPlaylist[] = [];
  const seenVideoIds = new Set<string>();
  const seenArtists = new Set<string>();
  const seenAlbums = new Set<string>();

  const cardShelves = collectNodesByKey(json, 'musicCardShelfRenderer');
  for (const card of cardShelves) {
    const title = joinRuns(card.title);
    const subtitle = joinRuns(card.subtitle);
    const subParts = subtitle.split(/\s*[•·]\s*/).map((s) => s.trim()).filter(Boolean);
    const watchEndpoints = collectNodesByKey(card, 'watchEndpoint');
    const videoId = watchEndpoints.find((ep) => typeof ep.videoId === 'string' && VIDEO_ID_REGEX.test(ep.videoId))
      ?.videoId as string | undefined;
    const artworkUrl = pickBestThumbnail(card.thumbnail, videoId);

    if (videoId && title && !seenVideoIds.has(videoId)) {
      seenVideoIds.add(videoId);
      const durationStr = subParts.find((p) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(p));
      const cleanMeta = subParts.filter(
        (p) => !/^(song|video|single|ep)$/i.test(p) && p !== durationStr && !/views|plays/i.test(p)
      );
      const artist = cleanArtistName(cleanMeta[0] || 'YouTube Music Artist');
      tracks.push({
        id: sanitizeId(`yt_${videoId}`),
        title: title.slice(0, 200),
        artist,
        album: (cleanMeta[1] || `${title} - Single`).slice(0, 200),
        genre: 'Music',
        durationSec: parseDurationSec(durationStr) || 210,
        artworkUrl,
        youtubeId: videoId,
        audiusId: '',
        streamUrl: '',
        accentColor: pickAccent(videoId),
        credits: {
          performedBy: artist.split(/,|&|feat\.|ft\./i).map((s) => s.trim()).filter(Boolean).slice(0, 4),
          writtenBy: [artist],
          producedBy: ['Official Release'],
          label: 'YouTube Music',
          year: new Date().getFullYear(),
        },
      });
    }
  }

  const listItems = collectNodesByKey(json, 'musicResponsiveListItemRenderer');
  for (const item of listItems) {
    const parsed = parseYtmResponsiveItem(item);
    if (parsed.track && !seenVideoIds.has(parsed.track.youtubeId)) {
      seenVideoIds.add(parsed.track.youtubeId);
      tracks.push(parsed.track);
    }
    if (parsed.artist && !seenArtists.has(parsed.artist.name.toLowerCase())) {
      seenArtists.add(parsed.artist.name.toLowerCase());
      artists.push(parsed.artist);
    }
    if (parsed.album && !seenAlbums.has(parsed.album.album.toLowerCase())) {
      seenAlbums.add(parsed.album.album.toLowerCase());
      albums.push(parsed.album);
    }
    if (parsed.playlist) {
      playlists.push(parsed.playlist);
    }
  }

  return {
    query,
    source: 'youtube_music',
    tracks: tracks.slice(0, 25),
    artists: artists.slice(0, 10),
    albums: albums.slice(0, 10),
    playlists: playlists.slice(0, 10),
  };
}

// =========================================================================
// Provider 2: YouTube Web Results (`ytInitialData`) — Reliable on Cloud/Vercel
// =========================================================================
async function searchYouTubeWebPage(query: string, filter: string): Promise<SearchApiResponse> {
  const searchTerm =
    filter === 'albums'
      ? `${query} full album`
      : filter === 'playlists'
      ? `${query} songs playlist`
      : filter === 'artists'
      ? `${query} artist songs`
      : `${query} song`;

  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTerm)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) {
    throw new Error(`YouTube results HTTP ${res.status}`);
  }

  const html = await res.text();
  const data = extractYtInitialData(html);
  if (!data) {
    throw new Error('ytInitialData not found in YouTube results');
  }

  const tracks: NormalizedTrack[] = [];
  const artists: NormalizedArtist[] = [];
  const albums: NormalizedAlbum[] = [];
  const playlists: NormalizedPlaylist[] = [];
  const seenVideoIds = new Set<string>();
  const seenArtists = new Set<string>();
  const seenPlaylists = new Set<string>();

  const videoRenderers = collectNodesByKey(data, 'videoRenderer');
  for (const v of videoRenderers) {
    const videoId = typeof v.videoId === 'string' ? v.videoId : '';
    if (!VIDEO_ID_REGEX.test(videoId) || seenVideoIds.has(videoId)) continue;
    const title = joinRuns(v.title);
    if (!title) continue;
    const durationText = joinRuns(v.lengthText);
    const durationSec = parseDurationSec(durationText);
    if (!durationText && tracks.length >= 8) continue;

    seenVideoIds.add(videoId);
    const artist = cleanArtistName(joinRuns(v.ownerText) || joinRuns(v.longBylineText) || 'YouTube Artist');
    const artworkUrl = pickBestThumbnail(v.thumbnail, videoId);

    tracks.push({
      id: sanitizeId(`yt_${videoId}`),
      title: title.slice(0, 200),
      artist,
      album: `${title.split(/[|\-(]/)[0].trim().slice(0, 60) || title.slice(0, 60)} · Single`,
      genre: 'Music',
      durationSec: durationSec || 210,
      artworkUrl,
      youtubeId: videoId,
      audiusId: '',
      streamUrl: '',
      accentColor: pickAccent(videoId),
      credits: {
        performedBy: artist.split(/,|&|feat\.|ft\./i).map((s) => s.trim()).filter(Boolean).slice(0, 4),
        writtenBy: [artist],
        producedBy: ['Official Channel'],
        label: artist,
        year: new Date().getFullYear(),
      },
    });
    if (tracks.length >= 22) break;
  }

  const channels = collectNodesByKey(data, 'channelRenderer');
  for (const ch of channels) {
    const name = cleanArtistName(joinRuns(ch.title));
    if (!name || seenArtists.has(name.toLowerCase())) continue;
    seenArtists.add(name.toLowerCase());
    artists.push({
      name,
      artworkUrl: pickBestThumbnail(ch.thumbnail),
      subtitle: joinRuns(ch.subscriberCountText) || 'Artist',
      trackCount: 0,
    });
    if (artists.length >= 8) break;
  }

  const plRenderers = collectNodesByKey(data, 'playlistRenderer');
  for (const pl of plRenderers) {
    const pid = typeof pl.playlistId === 'string' ? pl.playlistId : '';
    const title = joinRuns(pl.title);
    if (!title || seenPlaylists.has(title.toLowerCase())) continue;
    seenPlaylists.add(title.toLowerCase());
    const thumbs = Array.isArray(pl.thumbnails) ? pl.thumbnails[0] : pl.thumbnail;
    playlists.push({
      id: sanitizeId(`ytpl_${pid || title}`),
      name: title.slice(0, 120),
      author: cleanArtistName(joinRuns(pl.shortBylineText) || joinRuns(pl.longBylineText) || 'YouTube Music'),
      artworkUrl: pickBestThumbnail(thumbs),
      trackCount: `${String(pl.videoCount || '')} songs`.trim(),
    });
    if (playlists.length >= 8) break;
  }

  return {
    query,
    source: 'youtube_web',
    tracks,
    artists,
    albums,
    playlists,
  };
}

// =========================================================================
// Provider 3: YouTube Standard Innertube JSON POST Fallback
// =========================================================================
async function searchYouTubeWebInnertube(query: string): Promise<NormalizedTrack[]> {
  const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': BROWSER_UA,
      Origin: 'https://www.youtube.com',
      Referer: 'https://www.youtube.com/',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250303.01.00',
          hl: 'en',
          gl: 'IN',
        },
      },
      query: `${query} song audio`,
    }),
    signal: AbortSignal.timeout(3500),
  });

  if (!res.ok) {
    throw new Error(`YT Web Innertube HTTP ${res.status}`);
  }

  const json = await res.json();
  const renderers = collectNodesByKey(json, 'videoRenderer');
  const tracks: NormalizedTrack[] = [];
  const seen = new Set<string>();

  for (const v of renderers) {
    const videoId = typeof v.videoId === 'string' ? v.videoId : '';
    if (!VIDEO_ID_REGEX.test(videoId) || seen.has(videoId)) continue;
    const title = joinRuns(v.title);
    if (!title) continue;
    seen.add(videoId);

    const artist = cleanArtistName(joinRuns(v.ownerText) || joinRuns(v.longBylineText) || 'YouTube Artist');
    const durationSec = parseDurationSec(joinRuns(v.lengthText)) || 210;
    const artworkUrl = pickBestThumbnail(v.thumbnail, videoId);

    tracks.push({
      id: sanitizeId(`yt_${videoId}`),
      title: title.slice(0, 200),
      artist,
      album: 'YouTube Audio',
      genre: 'Music',
      durationSec,
      artworkUrl,
      youtubeId: videoId,
      audiusId: '',
      streamUrl: '',
      accentColor: pickAccent(videoId),
      credits: {
        performedBy: [artist],
        writtenBy: [artist],
        producedBy: ['Official Channel'],
        label: 'YouTube',
        year: new Date().getFullYear(),
      },
    });
    if (tracks.length >= 20) break;
  }

  return tracks;
}

// =========================================================================
// Provider 4: iTunes Search API Fallback
// =========================================================================
async function searchItunesFallback(query: string): Promise<NormalizedTrack[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=IN&media=music&entity=song&limit=15`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return [];
  const json = (await res.json()) as { results?: Record<string, unknown>[] };
  if (!Array.isArray(json.results)) return [];

  return json.results.map((r) => {
    const trackId = String(r.trackId || Math.random().toString(36).slice(2));
    const art = safeHttpsUrl(String(r.artworkUrl100 || '')).replace('100x100bb', '500x500bb');
    const artist = String(r.artistName || 'Unknown Artist');
    const title = String(r.trackName || 'Untitled Track');
    const album = String(r.collectionName || 'Single');
    const genre = String(r.primaryGenreName || 'Music');
    const durationSec = Math.round(Number(r.trackTimeMillis || 180000) / 1000);
    const previewUrl = safeHttpsUrl(String(r.previewUrl || ''));

    return {
      id: sanitizeId(`itunes_${trackId}`),
      title: title.slice(0, 200),
      artist: artist.slice(0, 200),
      album: album.slice(0, 200),
      genre: genre.slice(0, 80),
      durationSec: durationSec || 180,
      artworkUrl: art,
      youtubeId: '',
      audiusId: '',
      streamUrl: previewUrl,
      accentColor: pickAccent(trackId),
      credits: {
        performedBy: [artist],
        writtenBy: [artist],
        producedBy: ['Studio Release'],
        label: album,
        year: r.releaseDate ? new Date(String(r.releaseDate)).getFullYear() || 2025 : 2025,
      },
    };
  });
}

// =========================================================================
// Related / Song Radio: YTM `next` + YouTube Mix `watch?v=...&list=RD...`
// =========================================================================
function parsePlaylistPanelTracks(json: unknown, seedVideoId: string): NormalizedTrack[] {
  const items = collectNodesByKey(json, 'playlistPanelVideoRenderer');
  const tracks: NormalizedTrack[] = [];
  const seen = new Set<string>([seedVideoId]);

  for (const item of items) {
    const vid = typeof item.videoId === 'string' ? item.videoId : '';
    if (!VIDEO_ID_REGEX.test(vid) || seen.has(vid)) continue;
    const title = joinRuns(item.title);
    if (!title) continue;
    seen.add(vid);

    const byline = joinRuns(item.longBylineText) || joinRuns(item.shortBylineText);
    const parts = byline.split(/\s*[•·]\s*/).map((s) => s.trim()).filter(Boolean);
    const artist = cleanArtistName(parts[0] || 'YouTube Music Artist');
    const album =
      parts[1] && !/^\d{4}$/.test(parts[1])
        ? parts[1]
        : `${title.split(/[|\-(]/)[0].trim().slice(0, 50)} · Radio`;
    const durationSec = parseDurationSec(joinRuns(item.lengthText)) || 210;
    const artworkUrl = pickBestThumbnail(item.thumbnail, vid);

    tracks.push({
      id: sanitizeId(`yt_${vid}`),
      title: title.slice(0, 200),
      artist,
      album: album.slice(0, 200),
      genre: 'Song Radio',
      durationSec,
      artworkUrl,
      youtubeId: vid,
      audiusId: '',
      streamUrl: '',
      accentColor: pickAccent(vid),
      credits: {
        performedBy: artist.split(/,|&|feat\.|ft\./i).map((s) => s.trim()).filter(Boolean).slice(0, 4),
        writtenBy: [artist],
        producedBy: ['Official Release'],
        label: 'YouTube Music Radio',
        year: new Date().getFullYear(),
      },
    });
    if (tracks.length >= 22) break;
  }

  return tracks;
}

async function fetchYouTubeMusicNext(videoId: string): Promise<NormalizedTrack[]> {
  const res = await fetch('https://music.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': BROWSER_UA,
      Origin: 'https://music.youtube.com',
      Referer: 'https://music.youtube.com/',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: '1.20250303.01.00',
          hl: 'en',
          gl: 'IN',
        },
      },
      videoId,
      playlistId: `RDAMVM${videoId}`,
      isAudioOnly: true,
    }),
    signal: AbortSignal.timeout(3500),
  });

  if (!res.ok) {
    throw new Error(`YTM next HTTP ${res.status}`);
  }

  const json = await res.json();
  return parsePlaylistPanelTracks(json, videoId);
}

async function fetchYouTubeRadioMixPage(videoId: string): Promise<NormalizedTrack[]> {
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&list=RD${encodeURIComponent(videoId)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) {
    throw new Error(`YouTube RD mix HTTP ${res.status}`);
  }

  const html = await res.text();
  const data = extractYtInitialData(html);
  if (!data) return [];

  const mixTracks = parsePlaylistPanelTracks(data, videoId);
  if (mixTracks.length >= 6) {
    return mixTracks;
  }

  const seen = new Set<string>([videoId, ...mixTracks.map((t) => t.youtubeId)]);
  const combined = [...mixTracks];

  const compact = collectNodesByKey(data, 'compactVideoRenderer');
  for (const item of compact) {
    const vid = typeof item.videoId === 'string' ? item.videoId : '';
    if (!VIDEO_ID_REGEX.test(vid) || seen.has(vid)) continue;
    const title = joinRuns(item.title);
    if (!title) continue;
    seen.add(vid);
    const artist = cleanArtistName(joinRuns(item.longBylineText) || joinRuns(item.shortBylineText) || 'YouTube Artist');
    combined.push({
      id: sanitizeId(`yt_${vid}`),
      title: title.slice(0, 200),
      artist,
      album: 'Song Radio',
      genre: 'Song Radio',
      durationSec: parseDurationSec(joinRuns(item.lengthText)) || 210,
      artworkUrl: pickBestThumbnail(item.thumbnail, vid),
      youtubeId: vid,
      audiusId: '',
      streamUrl: '',
      accentColor: pickAccent(vid),
      credits: {
        performedBy: [artist],
        writtenBy: [artist],
        producedBy: ['Official Channel'],
        label: 'YouTube',
        year: new Date().getFullYear(),
      },
    });
    if (combined.length >= 20) break;
  }

  const lockups = collectNodesByKey(data, 'lockupViewModel');
  for (const l of lockups) {
    const vid = typeof l.contentId === 'string' ? l.contentId : '';
    if (!VIDEO_ID_REGEX.test(vid) || seen.has(vid)) continue;
    const meta = l.metadata as {
      lockupMetadataViewModel?: {
        title?: { content?: string };
        metadata?: {
          contentMetadataViewModel?: {
            metadataRows?: { metadataParts?: { text?: { content?: string } }[] }[];
          };
        };
      };
    } | undefined;
    const title = meta?.lockupMetadataViewModel?.title?.content || '';
    if (!title) continue;
    seen.add(vid);
    const artistRaw =
      meta?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text
        ?.content || 'YouTube Artist';
    const artist = cleanArtistName(artistRaw);
    combined.push({
      id: sanitizeId(`yt_${vid}`),
      title: title.slice(0, 200),
      artist,
      album: 'Song Radio',
      genre: 'Song Radio',
      durationSec: 215,
      artworkUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      youtubeId: vid,
      audiusId: '',
      streamUrl: '',
      accentColor: pickAccent(vid),
      credits: {
        performedBy: [artist],
        writtenBy: [artist],
        producedBy: ['Official Channel'],
        label: 'YouTube',
        year: new Date().getFullYear(),
      },
    });
    if (combined.length >= 20) break;
  }

  return combined;
}

// =========================================================================
// Express Route Handlers (standalone, zero Vite dependencies)
// =========================================================================
export async function handleSearchRequest(req: Request, res: Response) {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 160) : '';
  const rawFilter = typeof req.query.filter === 'string' ? req.query.filter.toLowerCase() : 'all';
  const filter = VALID_FILTERS.has(rawFilter) ? rawFilter : 'all';

  if (!rawQuery) {
    return res.json({
      query: '',
      source: 'empty',
      tracks: [],
      artists: [],
      albums: [],
      playlists: [],
    } satisfies SearchApiResponse);
  }

  const cacheKey = `search:${filter}:${rawQuery.toLowerCase()}`;
  const cached = cacheGet<SearchApiResponse>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  let result: SearchApiResponse = {
    query: rawQuery,
    source: 'none',
    tracks: [],
    artists: [],
    albums: [],
    playlists: [],
  };

  // 1. Primary: YouTube Music Innertube (WEB_REMIX)
  try {
    result = await searchYouTubeMusicInnertube(rawQuery, filter);
  } catch {
    // Fall through cleanly to YouTube Web results
  }

  // 2. Fallback: YouTube Web Results (`ytInitialData`) — real playable YouTube video IDs
  if (result.tracks.length < 4) {
    try {
      const webPageRes = await searchYouTubeWebPage(rawQuery, filter);
      const existingIds = new Set(result.tracks.map((t) => t.youtubeId));
      for (const t of webPageRes.tracks) {
        if (!existingIds.has(t.youtubeId)) {
          result.tracks.push(t);
          existingIds.add(t.youtubeId);
        }
      }
      if (result.artists.length === 0) result.artists = webPageRes.artists;
      if (result.playlists.length === 0) result.playlists = webPageRes.playlists;
      if (result.source === 'none' && webPageRes.tracks.length > 0) {
        result.source = webPageRes.source;
      }
    } catch {
      // Fall through to YouTube Web Innertube JSON
    }
  }

  // 3. Fallback: YouTube Web Innertube JSON POST
  if (result.tracks.length === 0) {
    try {
      const webTracks = await searchYouTubeWebInnertube(rawQuery);
      if (webTracks.length > 0) {
        result.tracks = webTracks;
        result.source = 'youtube_innertube_web';
      }
    } catch {
      // Fall through to iTunes
    }
  }

  // 4. Fallback: iTunes Search API
  if (result.tracks.length === 0) {
    try {
      const itunesTracks = await searchItunesFallback(rawQuery);
      if (itunesTracks.length > 0) {
        result.tracks = itunesTracks;
        result.source = 'itunes';
      }
    } catch {
      // Return empty gracefully
    }
  }

  // Derive artists & albums shelves from tracks if empty
  if (result.artists.length === 0 && result.tracks.length > 0) {
    const seenA = new Map<string, NormalizedArtist>();
    for (const t of result.tracks) {
      const key = t.artist.toLowerCase();
      const existing = seenA.get(key);
      if (existing) existing.trackCount += 1;
      else {
        seenA.set(key, {
          name: t.artist,
          artworkUrl: t.artworkUrl,
          subtitle: 'Artist',
          trackCount: 1,
        });
      }
    }
    result.artists = Array.from(seenA.values()).slice(0, 8);
  }

  if (result.albums.length === 0 && result.tracks.length > 0) {
    const seenAlb = new Set<string>();
    for (const t of result.tracks) {
      if (!t.album || seenAlb.has(t.album.toLowerCase())) continue;
      seenAlb.add(t.album.toLowerCase());
      result.albums.push({
        album: t.album,
        artist: t.artist,
        artworkUrl: t.artworkUrl,
      });
      if (result.albums.length >= 8) break;
    }
  }

  cacheSet(cacheKey, result);
  return res.json(result);
}

export async function handleRelatedRequest(req: Request, res: Response) {
  const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
  if (!VIDEO_ID_REGEX.test(videoId)) {
    return res.status(400).json({ error: 'Invalid or missing 11-character videoId', tracks: [] });
  }

  const cacheKey = `related:${videoId}`;
  const cached = cacheGet<{ videoId: string; source: string; tracks: NormalizedTrack[] }>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  let tracks: NormalizedTrack[] = [];
  let source = 'youtube_music';

  // 1. Primary: YouTube Music Innertube `next` (RDAMVM automix)
  try {
    tracks = await fetchYouTubeMusicNext(videoId);
  } catch {
    // Fall through cleanly to YouTube RD Mix
  }

  // 2. Fallback: YouTube Official Radio Mix (`watch?v=<id>&list=RD<id>`)
  if (tracks.length < 4) {
    try {
      const mixTracks = await fetchYouTubeRadioMixPage(videoId);
      const seen = new Set(tracks.map((t) => t.youtubeId));
      for (const t of mixTracks) {
        if (!seen.has(t.youtubeId)) {
          tracks.push(t);
          seen.add(t.youtubeId);
        }
      }
      if (tracks.length > 0) {
        source = 'youtube_radio_mix';
      }
    } catch {
      // Return whatever was gathered
    }
  }

  const payload = { videoId, source, tracks: tracks.slice(0, 20) };
  cacheSet(cacheKey, payload);
  return res.json(payload);
}

function extractSpotifyPlaylistId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/(?:open\.spotify\.com\/(?:embed\/)?playlist\/|spotify:playlist:)([A-Za-z0-9]+)/);
  if (m && m[1]) return m[1];
  if (/^[A-Za-z0-9]{15,32}$/.test(trimmed)) return trimmed;
  return null;
}

export async function handleSpotifyImportRequest(req: Request, res: Response) {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const playlistId = extractSpotifyPlaylistId(rawUrl);
  if (!playlistId) {
    return res.status(400).json({ error: 'Invalid Spotify playlist URL' });
  }

  try {
    const embedResp = await fetch(`https://open.spotify.com/embed/playlist/${playlistId}`, {
      headers: { 'User-Agent': BROWSER_UA },
    });
    if (!embedResp.ok) {
      return res.status(502).json({ error: `Spotify returned HTTP ${embedResp.status}` });
    }
    const html = await embedResp.text();
    const nextDataMatch = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!nextDataMatch || !nextDataMatch[1]) {
      return res.status(422).json({ error: 'Could not parse Spotify playlist metadata (ensure playlist is public)' });
    }
    const nextData = JSON.parse(nextDataMatch[1]);
    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity || !Array.isArray(entity.trackList)) {
      return res.status(404).json({ error: 'Spotify playlist is private or unavailable' });
    }

    const playlistName: string = (entity.name || entity.title || 'Spotify Playlist').toString().trim();
    const rawTracks: Array<{ title?: string; subtitle?: string; duration?: number }> = [...entity.trackList];

    // Spotify's /embed/playlist/ HTML caps trackList at 100 items.
    // Paginate remaining tracks via Spotify's Pathfinder API using the anonymous embed session token.
    const accessToken: string = (
      nextData?.props?.pageProps?.state?.settings?.session?.accessToken || ''
    ).toString().trim();

    if (entity.trackList.length >= 100 && accessToken) {
      try {
        const extra = await fetchRemainingSpotifyTracksViaPathfinder(
          playlistId,
          accessToken,
          entity.trackList.length,
        );
        rawTracks.push(...extra);
      } catch {
        // Keep the first 100 tracks if Pathfinder pagination is unavailable
      }
    }

    const resolvedTracks: NormalizedTrack[] = [];
    const resolveLimit = Math.min(rawTracks.length, 36);
    const BATCH = 6;

    for (let i = 0; i < rawTracks.length; i += BATCH) {
      const slice = rawTracks.slice(i, i + BATCH);
      const batchResults = await Promise.all(
        slice.map(async (item, offset) => {
          const idx = i + offset;
          const title = (item.title || '').toString().trim();
          const artist = (item.subtitle || 'Unknown Artist').toString().trim();
          const durationSec = typeof item.duration === 'number' && item.duration > 0 ? Math.round(item.duration / 1000) : 180;
          if (!title) return null;

          if (idx < resolveLimit) {
            try {
              const yt = await searchYouTubeMusicInnertube(`${title} ${artist}`, 'songs');
              const match = yt.tracks[0];
              if (match && match.youtubeId) {
                return {
                  ...match,
                  title: match.title || title,
                  artist: match.artist || artist,
                  album: match.album || playlistName,
                };
              }
            } catch {
              // Fallback to metadata-only entry below
            }
          }

          return {
            id: `sp_${playlistId}_${idx}`,
            title,
            artist,
            album: playlistName,
            genre: 'Spotify Import',
            durationSec,
            artworkUrl: '',
            youtubeId: '',
            audiusId: '',
            streamUrl: '',
            accentColor: pickAccent(`${title}-${artist}`),
            credits: {
              performedBy: [artist],
              writtenBy: [],
              producedBy: [],
              label: 'Spotify Import',
              year: new Date().getFullYear(),
            },
          } satisfies NormalizedTrack;
        }),
      );
      for (const t of batchResults) {
        if (t) resolvedTracks.push(t);
      }
    }

    return res.json({
      name: playlistName,
      playlistId,
      tracks: resolvedTracks,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Spotify import failed';
    return res.status(500).json({ error: msg });
  }
}

async function fetchRemainingSpotifyTracksViaPathfinder(
  playlistId: string,
  accessToken: string,
  startOffset: number,
): Promise<Array<{ title?: string; subtitle?: string; duration?: number }>> {
  const out: Array<{ title?: string; subtitle?: string; duration?: number }> = [];
  const pageSize = 100;
  let offset = startOffset;
  let totalCount = Number.MAX_SAFE_INTEGER;

  while (offset < totalCount && offset < 5000) {
    const resp = await fetch('https://api-partner.spotify.com/pathfinder/v1/query', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_UA,
        'app-platform': 'WebPlayer',
      },
      body: JSON.stringify({
        operationName: 'fetchPlaylistContents',
        variables: {
          uri: `spotify:playlist:${playlistId}`,
          offset,
          limit: pageSize,
        },
        extensions: {
          persistedQuery: {
            version: 1,
            sha256Hash: '7982b11e21535cd2594badc40030b745671b61a1fa66766e569d45e6364f3422',
          },
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) break;
    const json = (await resp.json()) as {
      data?: {
        playlistV2?: {
          content?: {
            totalCount?: number;
            items?: Array<{
              itemV2?: {
                data?: {
                  name?: string;
                  artists?: { items?: Array<{ profile?: { name?: string } }> };
                  trackDuration?: { totalMilliseconds?: number };
                };
              };
            }>;
          };
        };
      };
    };
    const content = json?.data?.playlistV2?.content;
    if (!content) break;
    if (typeof content.totalCount === 'number' && content.totalCount > 0) {
      totalCount = content.totalCount;
    }
    const items = Array.isArray(content.items) ? content.items : [];
    if (items.length === 0) break;

    for (const item of items) {
      const td = item?.itemV2?.data;
      const title = (td?.name || '').toString().trim();
      if (!title) continue;
      const artist = Array.isArray(td?.artists?.items)
        ? td.artists.items
            .map((a) => (a?.profile?.name || '').toString().trim())
            .filter(Boolean)
            .join(', ')
        : '';
      const duration = typeof td?.trackDuration?.totalMilliseconds === 'number'
        ? td.trackDuration.totalMilliseconds
        : 0;
      out.push({ title, subtitle: artist, duration });
    }
    offset += items.length;
  }

  return out;
}

// =========================================================================
// Multi-Provider Lyrics Endpoint (/api/lyrics)
// =========================================================================
interface ServerLyricsCandidate {
  id?: number;
  trackName?: string;
  name?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

interface ServerLyricsPayload {
  provider: 'LRCLIB' | 'YT Music' | 'YouTube' | 'Lyrics.ovh' | 'None';
  synced: boolean;
  rawLrc?: string;
  plainLyrics?: string;
  matchedDurationSec?: number;
}

const SERVER_LYRICS_CACHE = new Map<string, { expiresAt: number; payload: ServerLyricsPayload }>();
const SERVER_LYRICS_TTL_MS = 30 * 60 * 1000;

function normalizeLyricsQuery(rawTitle: string, rawArtist: string): {
  cleanTitle: string;
  cleanArtist: string;
  simpleTitle: string;
  primaryArtist: string;
} {
  const bracketNoise =
    /[\(\[\{]\s*(?:official\s*(?:music\s*)?(?:video|audio|lyric(?:al)?\s*video|visualizer|hd|4k)?|lyric(?:s|al)?(?:\s*video)?|full\s*(?:video|song|audio)|video\s*song|audio\s*song|audio\s*only|music\s*video|visualizer|hd|4k|hq|remaster(?:ed)?(?:\s*\d{4})?|live(?:\s*performance)?|explicit|clean|slowed|reverb|sped\s*up|from\s*["'“”]?[^)\]}]*["'“”]?|feat\.?[^)\]}]*|ft\.?[^)\]}]*|featuring[^)\]}]*)\s*[\)\]\}]/gi;
  let cleanTitle = rawTitle.trim();
  for (let i = 0; i < 3; i++) {
    cleanTitle = cleanTitle.replace(bracketNoise, ' ');
  }
  cleanTitle = cleanTitle
    .replace(/(?:\s*[-–—|•]\s*|\s+)from\s+["'“”][^"'“”]+["'“”]/gi, ' ')
    .replace(/\s*\|.*$/, ' ')
    .replace(/\s*[-–—]\s*(?:official\s*(?:video|audio|music\s*video)|lyric(?:s|al)?(?:\s*video)?|full\s*(?:video|song)|video\s*song|hd|4k|topic)\s*$/gi, ' ')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/gi, ' ')
    .replace(/[•★☆♪♫~]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^[\-–—:"']+|[\-–—:"']+$/g, '');
  if (!cleanTitle) cleanTitle = rawTitle.trim();

  let cleanArtist = rawArtist
    .trim()
    .replace(/\s*(?:-\s*topic|vevo|official)\s*$/gi, ' ')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/gi, ' ')
    .replace(/[•★☆♪♫~]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^[\-–—,]+|[\-–—,]+$/g, '');
  if (/^(unknown artist|various artists)$/i.test(cleanArtist)) {
    cleanArtist = '';
  }

  const simpleTitle =
    cleanTitle
      .split(/\s+[-–—/]\s+/)[0]
      .replace(/\([^)]*\)|\[[^\]]*]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim() || cleanTitle;

  const primaryArtist =
    cleanArtist
      .split(/\s*(?:,|&|;|\/|\bx\b)\s*/i)
      .map((s) => s.trim())
      .find(Boolean) || '';

  return { cleanTitle, cleanArtist, simpleTitle, primaryArtist };
}

function foldTranslitVowels(input: string): string {
  return input
    .toLowerCase()
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/ii+/g, 'i')
    .replace(/uu+/g, 'u')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/sh/g, 's')
    .replace(/v/g, 'w')
    .replace(/[^a-z0-9\u0900-\u0d7f\u3040-\u9fff\uac00-\ud7af\s]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function buildCompactVowelVariant(text: string): string {
  return text
    .replace(/aa/gi, 'a')
    .replace(/ee/gi, 'e')
    .replace(/oo/gi, 'o')
    .replace(/ii/gi, 'i')
    .replace(/uu/gi, 'u')
    .trim();
}

function tokenJaccard(a: string, b: string): number {
  const ta = new Set(foldTranslitVowels(a).split(/\s+/).filter((t) => t.length >= 2));
  const tb = new Set(foldTranslitVowels(b).split(/\s+/).filter((t) => t.length >= 2));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const tok of ta) {
    if (tb.has(tok)) inter++;
  }
  return inter / Math.max(1, ta.size + tb.size - inter);
}

const UNWANTED_VARIANT_WORDS = [
  'mashup', 'remix', 'slowed', 'reverb', 'sped up', 'lofi', 'lo-fi',
  '8d', 'karaoke', 'instrumental', 'cover', 'medley', 'ringtone', 'status',
  'tribute', 'parody', 'live', 'unplugged', 'acoustic',
];

function evaluateLrcQuality(rawLrc: string | null | undefined, targetDurationSec: number): { valid: boolean; bonus: number } {
  if (!rawLrc || !rawLrc.trim()) return { valid: false, bonus: -100 };
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const times: number[] = [];
  for (const line of rawLrc.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const matches = [...trimmed.matchAll(timeRegex)];
    if (matches.length === 0) continue;
    const text = trimmed.replace(timeRegex, '').trim();
    if (!text) continue;
    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const frac = parseInt((m[3] || '0').padEnd(3, '0').slice(0, 3), 10) / 1000;
      times.push(mins * 60 + secs + frac);
    }
  }
  if (times.length < 4) return { valid: false, bonus: -80 };
  times.sort((a, b) => a - b);

  // Check duplicate / zeroed timestamps
  const uniqueCount = new Set(times.map((t) => Math.round(t * 2))).size;
  if (uniqueCount < times.length * 0.5) return { valid: false, bonus: -90 };

  // Check bunched/machine-generated timestamps (e.g. 02:34.94, 02:35.22, 02:35.83)
  let tinyGaps = 0;
  for (let i = 1; i < times.length; i++) {
    if (times[i] - times[i - 1] < 0.55) tinyGaps++;
  }
  const tinyGapRatio = tinyGaps / Math.max(1, times.length - 1);
  if (tinyGapRatio > 0.35) return { valid: false, bonus: -90 };

  let bonus = 35;
  if (tinyGapRatio > 0.15) bonus -= 20;

  const first = times[0];
  const last = times[times.length - 1];
  const span = last - first;
  if (targetDurationSec > 45) {
    // Reject LRCs that start halfway through the track (like mashup/excerpt uploads)
    if (first > targetDurationSec * 0.42) return { valid: false, bonus: -85 };
    if (first > targetDurationSec * 0.28) bonus -= 25;
    if (span < targetDurationSec * 0.22) return { valid: false, bonus: -75 };
    if (span < targetDurationSec * 0.40) bonus -= 20;
    if (span >= targetDurationSec * 0.55) bonus += 10;
  }
  if (times.length >= 12) bonus += 8;
  return { valid: true, bonus };
}

function scoreLrcLibCandidate(
  cand: ServerLyricsCandidate,
  targetTitle: string,
  targetArtist: string,
  targetDurationSec: number
): number {
  const candTitle = (cand.trackName || cand.name || '').trim();
  const candArtist = (cand.artistName || '').trim();
  const foldedTargetTitle = foldTranslitVowels(targetTitle);
  const foldedCandTitle = foldTranslitVowels(candTitle);
  if (!foldedCandTitle) return -1000;

  let titleScore = tokenJaccard(targetTitle, candTitle);
  let exactTitleBonus = 0;
  const compactTargetT = foldedTargetTitle.replace(/\s+/g, '');
  const compactCandT = foldedCandTitle.replace(/\s+/g, '');
  if (foldedCandTitle === foldedTargetTitle || (compactCandT && compactCandT === compactTargetT)) {
    titleScore = 1.0;
    exactTitleBonus = 22;
  } else if (
    foldedTargetTitle.length >= 3 &&
    (foldedCandTitle.includes(foldedTargetTitle) ||
      foldedTargetTitle.includes(foldedCandTitle) ||
      (compactCandT.length >= 5 && (compactTargetT.includes(compactCandT) || compactCandT.includes(compactTargetT))))
  ) {
    titleScore = Math.max(titleScore, 0.78);
  }
  if (titleScore < 0.25) return -1000;

  // Penalize mashups, remixes, slowed/reverb, covers, live versions unless requested
  const lowerTarget = targetTitle.toLowerCase();
  const lowerCand = candTitle.toLowerCase();
  let variantPenalty = 0;
  for (const word of UNWANTED_VARIANT_WORDS) {
    const regex = new RegExp(`\\b${word}\\b`, 'i');
    if (regex.test(lowerCand) && !regex.test(lowerTarget)) {
      variantPenalty -= 45;
      break;
    }
  }

  let artistScore = 0.5;
  if (targetArtist) {
    const fTargetA = foldTranslitVowels(targetArtist);
    const fCandA = foldTranslitVowels(candArtist);
    if (fCandA && (fCandA === fTargetA || fCandA.includes(fTargetA) || fTargetA.includes(fCandA))) {
      artistScore = 1.0;
    } else {
      artistScore = tokenJaccard(targetArtist, candArtist);
    }
  }

  const candDur = typeof cand.duration === 'number' ? cand.duration : 0;
  let durationScore = 0;
  // 210s is the search-parser fallback placeholder when YouTube doesn't include length; don't over-penalize it
  if (targetDurationSec > 10 && targetDurationSec !== 210 && candDur > 10) {
    const delta = Math.abs(candDur - targetDurationSec);
    if (delta <= 3) durationScore = 45;
    else if (delta <= 8) durationScore = 32;
    else if (delta <= 15) durationScore = 16;
    else if (delta <= 25) durationScore = 4;
    else if (delta <= 40) durationScore = -20;
    else durationScore = -60;
  }

  const lrcEval = evaluateLrcQuality(cand.syncedLyrics, candDur > 10 ? candDur : targetDurationSec);
  const syncedScore = lrcEval.valid
    ? lrcEval.bonus
    : cand.plainLyrics?.trim()
    ? 8
    : -1000;

  return titleScore * 55 + exactTitleBonus + variantPenalty + artistScore * 30 + durationScore + syncedScore;
}

function extractYtmLyricsBrowseId(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = extractYtmLyricsBrowseId(item);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj.browseId === 'string' && obj.browseId.startsWith('MPLYt_')) {
    return obj.browseId;
  }
  for (const val of Object.values(obj)) {
    const found = extractYtmLyricsBrowseId(val);
    if (found) return found;
  }
  return null;
}

function extractYtmDescriptionLyrics(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = extractYtmDescriptionLyrics(item);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const shelf = obj.musicDescriptionShelfRenderer as {
    description?: { runs?: Array<{ text?: string }> };
  } | undefined;
  if (shelf?.description?.runs?.length) {
    const text = shelf.description.runs.map((r) => r.text || '').join('').trim();
    if (text && !/^lyrics not available$/i.test(text)) return text;
  }
  for (const val of Object.values(obj)) {
    const found = extractYtmDescriptionLyrics(val);
    if (found) return found;
  }
  return null;
}

function extractYtmTimedLyricsLrc(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = extractYtmTimedLyricsLrc(item);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const timedData = obj.timedLyricsData;
  if (Array.isArray(timedData) && timedData.length > 0) {
    const lines: string[] = [];
    for (const row of timedData) {
      const r = row as {
        lyricLine?: string;
        cueRange?: { startTimeMilliseconds?: string | number };
      };
      const text = (r.lyricLine || '').trim();
      const startMs = Number(r.cueRange?.startTimeMilliseconds);
      if (!text || !Number.isFinite(startMs) || startMs < 0) continue;
      const mins = Math.floor(startMs / 60000);
      const secs = Math.floor((startMs % 60000) / 1000);
      const cs = Math.floor((startMs % 1000) / 10);
      lines.push(
        `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}]${text}`
      );
    }
    if (lines.length > 0) return lines.join('\n');
  }
  for (const val of Object.values(obj)) {
    const found = extractYtmTimedLyricsLrc(val);
    if (found) return found;
  }
  return null;
}

async function fetchYtmLyricsServer(videoId: string): Promise<ServerLyricsPayload | null> {
  if (!VIDEO_ID_REGEX.test(videoId)) return null;
  const ctx = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250101.01.00', hl: 'en', gl: 'US' } };
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': BROWSER_UA,
    Origin: 'https://music.youtube.com',
    Referer: 'https://music.youtube.com/',
    'X-YouTube-Client-Name': '67',
    'X-YouTube-Client-Version': '1.20250101.01.00',
  };
  try {
    const nextResp = await fetch('https://music.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      headers,
      body: JSON.stringify({ videoId, isAudioOnly: true, context: ctx }),
      signal: AbortSignal.timeout(3500),
    });
    if (!nextResp.ok) return null;
    const nextJson = await nextResp.json();
    const browseId = extractYtmLyricsBrowseId(nextJson);
    if (!browseId) return null;

    const browseResp = await fetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers,
      body: JSON.stringify({ browseId, context: ctx }),
      signal: AbortSignal.timeout(3500),
    });
    if (!browseResp.ok) return null;
    const browseJson = await browseResp.json();

    const timedLrc = extractYtmTimedLyricsLrc(browseJson);
    if (timedLrc) {
      return { provider: 'YT Music', synced: true, rawLrc: timedLrc };
    }
    const plain = extractYtmDescriptionLyrics(browseJson);
    if (plain) {
      return { provider: 'YT Music', synced: false, plainLyrics: plain };
    }
  } catch {
    // ignore and continue fallback
  }
  return null;
}

async function fetchTimedTextServer(videoId: string): Promise<ServerLyricsPayload | null> {
  if (!VIDEO_ID_REGEX.test(videoId)) return null;
  try {
    const listResp = await fetch(`https://www.youtube.com/api/timedtext?type=list&v=${encodeURIComponent(videoId)}`, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(4500),
    });
    if (!listResp.ok) return null;
    const xml = await listResp.text();
    const tracks: Array<{ lang: string; name: string; kind: string }> = [];
    const trackRegex = /<track\b([^>]+)\/?>/gi;
    let m: RegExpExecArray | null;
    while ((m = trackRegex.exec(xml)) !== null) {
      const attrs = m[1];
      const lang = /lang_code="([^"]*)"/i.exec(attrs)?.[1] || '';
      const name = /name="([^"]*)"/i.exec(attrs)?.[1] || '';
      const kind = /kind="([^"]*)"/i.exec(attrs)?.[1] || '';
      if (lang) tracks.push({ lang, name, kind });
    }
    if (tracks.length === 0) return null;
    tracks.sort((a, b) => {
      const score = (t: { lang: string; name: string; kind: string }) =>
        (t.kind !== 'asr' ? 100 : 0) + (/lyric|music/i.test(t.name) ? 50 : 0) + (/^(hi|kn|ta|te|en)$/i.test(t.lang) ? 10 : 0);
      return score(b) - score(a);
    });
    for (const t of tracks.slice(0, 2)) {
      const params = new URLSearchParams({ v: videoId, lang: t.lang, fmt: 'json3' });
      if (t.name) params.set('name', t.name);
      if (t.kind) params.set('kind', t.kind);
      const capResp = await fetch(`https://www.youtube.com/api/timedtext?${params.toString()}`, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: AbortSignal.timeout(4500),
      });
      if (!capResp.ok) continue;
      const json = (await capResp.json()) as {
        events?: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }>;
      };
      const events = json?.events;
      if (!Array.isArray(events)) continue;
      const lrcLines: string[] = [];
      for (const ev of events) {
        if (typeof ev.tStartMs !== 'number' || !Array.isArray(ev.segs)) continue;
        const text = ev.segs.map((s) => (s.utf8 || '').replace(/\n/g, ' ')).join('').trim();
        if (!text) continue;
        const ms = Math.max(0, ev.tStartMs);
        const mins = Math.floor(ms / 60000);
        const secs = Math.floor((ms % 60000) / 1000);
        const cs = Math.floor((ms % 1000) / 10);
        lrcLines.push(
          `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}]${text}`
        );
      }
      if (lrcLines.length > 0) {
        return { provider: 'YouTube', synced: true, rawLrc: lrcLines.join('\n') };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function handleLyricsRequest(req: Request, res: Response): Promise<void> {
  const rawTitle = String(req.query.title || '').trim();
  const rawArtist = String(req.query.artist || '').trim();
  const videoId = String(req.query.videoId || '').trim();
  const durationSec = Math.max(0, Number(req.query.duration) || 0);

  if (!rawTitle) {
    res.status(400).json({ error: 'Missing title query param' });
    return;
  }

  const cacheKey = `${videoId}|${foldTranslitVowels(rawTitle)}|${foldTranslitVowels(rawArtist)}|${Math.round(durationSec / 5)}`;
  const cached = SERVER_LYRICS_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.payload);
    return;
  }

  const norm = normalizeLyricsQuery(rawTitle, rawArtist);
  const compactTitle = buildCompactVowelVariant(norm.simpleTitle);
  const headers = { 'User-Agent': 'MusicStreamPro/1.0 (Web)' };

  // Build up to 4 high-signal unique search queries (incl. vowel-folded & joined-word forms)
  const titleWords = norm.simpleTitle.split(/\s+/).filter((w) => w.length >= 2);
  const joinedFirstTwo = titleWords.length >= 2 ? `${titleWords[0]}${titleWords[1]}` : '';
  const joinedAll = titleWords.length >= 2 && titleWords.length <= 4 ? titleWords.join('') : '';
  const queries = Array.from(
    new Set(
      [
        `${norm.simpleTitle} ${norm.primaryArtist}`.trim(),
        norm.simpleTitle,
        compactTitle && compactTitle !== norm.simpleTitle ? `${compactTitle} ${norm.primaryArtist}`.trim() : '',
        joinedFirstTwo,
        joinedAll && joinedAll !== joinedFirstTwo ? joinedAll : '',
      ].filter((q) => q.length >= 2)
    )
  ).slice(0, 4);

  // 1. Run LRCLIB exact /api/get + all /api/search variants in PARALLEL (3.5s timeout each)
  //    so long/unmatched YouTube titles never cause 15-60s sequential Vercel timeouts.
  const lrcTasks: Array<Promise<{ kind: 'get' | 'search'; data: unknown } | null>> = [];
  if (norm.cleanArtist) {
    const getParams = new URLSearchParams({
      artist_name: norm.cleanArtist,
      track_name: norm.cleanTitle,
    });
    if (durationSec > 10 && durationSec !== 210) getParams.set('duration', String(Math.round(durationSec)));
    lrcTasks.push(
      fetch(`https://lrclib.net/api/get?${getParams.toString()}`, {
        headers,
        signal: AbortSignal.timeout(3500),
      })
        .then(async (r) => (r.ok ? { kind: 'get' as const, data: await r.json() } : null))
        .catch(() => null)
    );
  }
  for (const q of queries) {
    lrcTasks.push(
      fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
        headers,
        signal: AbortSignal.timeout(3500),
      })
        .then(async (r) => (r.ok ? { kind: 'search' as const, data: await r.json() } : null))
        .catch(() => null)
    );
  }

  let bestPlainFallback: ServerLyricsPayload | null = null;
  let bestCandidate: { score: number; cand: ServerLyricsCandidate } | null = null;
  const settled = await Promise.all(lrcTasks);

  for (const item of settled) {
    if (!item) continue;
    if (item.kind === 'get') {
      const data = item.data as ServerLyricsCandidate;
      const evalRes = evaluateLrcQuality(data?.syncedLyrics, data?.duration || durationSec);
      if (evalRes.valid && data?.syncedLyrics?.trim()) {
        const payload: ServerLyricsPayload = {
          provider: 'LRCLIB',
          synced: true,
          rawLrc: data.syncedLyrics,
          matchedDurationSec: typeof data.duration === 'number' ? data.duration : undefined,
        };
        SERVER_LYRICS_CACHE.set(cacheKey, { expiresAt: Date.now() + SERVER_LYRICS_TTL_MS, payload });
        res.json(payload);
        return;
      }
      if (data?.plainLyrics?.trim() && !bestPlainFallback) {
        bestPlainFallback = { provider: 'LRCLIB', synced: false, plainLyrics: data.plainLyrics };
      }
    } else if (Array.isArray(item.data)) {
      for (const cand of item.data as ServerLyricsCandidate[]) {
        const score = scoreLrcLibCandidate(cand, norm.simpleTitle, norm.primaryArtist || norm.cleanArtist, durationSec);
        if (score < 20) continue;
        if (!bestCandidate || score > bestCandidate.score) {
          bestCandidate = { score, cand };
        }
      }
    }
  }

  const bestCandEval = evaluateLrcQuality(
    bestCandidate?.cand.syncedLyrics,
    bestCandidate?.cand.duration || durationSec
  );
  if (bestCandidate?.cand.syncedLyrics?.trim() && bestCandEval.valid) {
    const payload: ServerLyricsPayload = {
      provider: 'LRCLIB',
      synced: true,
      rawLrc: bestCandidate.cand.syncedLyrics,
      matchedDurationSec:
        typeof bestCandidate.cand.duration === 'number' ? bestCandidate.cand.duration : undefined,
    };
    SERVER_LYRICS_CACHE.set(cacheKey, { expiresAt: Date.now() + SERVER_LYRICS_TTL_MS, payload });
    res.json(payload);
    return;
  }
  if (bestCandidate?.cand.plainLyrics?.trim() && !bestPlainFallback) {
    bestPlainFallback = {
      provider: 'LRCLIB',
      synced: false,
      plainLyrics: bestCandidate.cand.plainLyrics,
    };
  }

  // 2. Run YouTube Music Innertube + TimedText in parallel if LRCLIB had no synced hit
  if (videoId) {
    const [ytm, ytCap] = await Promise.all([
      fetchYtmLyricsServer(videoId),
      fetchTimedTextServer(videoId),
    ]);
    if (ytm?.synced) {
      SERVER_LYRICS_CACHE.set(cacheKey, { expiresAt: Date.now() + SERVER_LYRICS_TTL_MS, payload: ytm });
      res.json(ytm);
      return;
    }
    if (ytCap?.synced) {
      SERVER_LYRICS_CACHE.set(cacheKey, { expiresAt: Date.now() + SERVER_LYRICS_TTL_MS, payload: ytCap });
      res.json(ytCap);
      return;
    }
    if (ytm && !bestPlainFallback) {
      bestPlainFallback = ytm;
    }
  }

  // 5. Return plain LRCLIB / YTM lyrics if we already found them
  if (bestPlainFallback) {
    SERVER_LYRICS_CACHE.set(cacheKey, { expiresAt: Date.now() + SERVER_LYRICS_TTL_MS, payload: bestPlainFallback });
    res.json(bestPlainFallback);
    return;
  }

  // 6. Lyrics.ovh public plain-lyrics fallback (parallel, tight 3.5s timeout)
  const ovhPairs = Array.from(
    new Set(
      [
        norm.cleanArtist && norm.cleanTitle ? `${norm.cleanArtist}|||${norm.cleanTitle}` : '',
        norm.primaryArtist && norm.simpleTitle ? `${norm.primaryArtist}|||${norm.simpleTitle}` : '',
        norm.primaryArtist && compactTitle ? `${norm.primaryArtist}|||${compactTitle}` : '',
      ].filter(Boolean)
    )
  ).slice(0, 2);
  const ovhResults = await Promise.all(
    ovhPairs.map(async (pair) => {
      const [a, t] = pair.split('|||');
      try {
        const r = await fetch(`https://api.lyrics.ovh/v1/${encodeURIComponent(a)}/${encodeURIComponent(t)}`, {
          signal: AbortSignal.timeout(3500),
        });
        if (!r.ok) return null;
        const data = (await r.json()) as { lyrics?: string };
        const cleaned = (data?.lyrics || '')
          .replace(/\r\n/g, '\n')
          .split('\n')
          .filter((line, idx) => !(idx === 0 && /^paroles de la chanson/i.test(line)))
          .join('\n')
          .trim();
        return cleaned || null;
      } catch {
        return null;
      }
    })
  );
  const ovhHit = ovhResults.find(Boolean);
  if (ovhHit) {
    const payload: ServerLyricsPayload = { provider: 'Lyrics.ovh', synced: false, plainLyrics: ovhHit };
    SERVER_LYRICS_CACHE.set(cacheKey, { expiresAt: Date.now() + SERVER_LYRICS_TTL_MS, payload });
    res.json(payload);
    return;
  }

  res.json({ provider: 'None', synced: false });
}

export function registerMusicApiRoutes(app: Express): void {
  app.get('/api/search', handleSearchRequest);
  app.get('/api/related', handleRelatedRequest);
  app.get('/api/import-spotify', handleSpotifyImportRequest);
  app.get('/api/lyrics', handleLyricsRequest);
  app.post('/api/report-bug', handleBugReportRequest);
}
