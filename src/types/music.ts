export interface Track {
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
  credits?: {
    performedBy: string[];
    writtenBy: string[];
    producedBy: string[];
    label?: string;
    year?: number;
  };
  isNonLatin?: boolean;
  sampleLyrics?: string;
}

export interface UserSettings {
  playbackSpeed: number;
  autoplay: boolean;
  smartShuffle: boolean;
  crossfadeSec: number;
  romanizeLyrics: boolean;
  eqPreset: string;
  equalizerGains: number[]; // 5-band: 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz
  preferAudiusEngine: boolean;
  volume: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  playbackSpeed: 1,
  autoplay: true,
  smartShuffle: false,
  crossfadeSec: 0,
  romanizeLyrics: false,
  eqPreset: 'Flat',
  equalizerGains: [0, 0, 0, 0, 0],
  preferAudiusEngine: false,
  volume: 0.85,
};

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  followedArtists: string[];
  hiddenTrackIds: string[];
  tasteExcludedTrackIds: string[];
  tasteExcludedPlaylistIds: string[];
  settings: UserSettings;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlaylistTrackCompact {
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
}

export interface Playlist {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  coverUrl: string;
  coverGradient: string;
  folderId: string;
  excludeFromTaste: boolean;
  tracks: PlaylistTrackCompact[];
  hiddenTrackIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlaylistFolder {
  id: string;
  ownerId: string;
  name: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LikedSongRecord {
  trackId: string;
  ownerId: string;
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
  likedAt?: unknown;
}

export interface ListeningHistoryEntry {
  entryId: string;
  ownerId: string;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSec: number;
  listenedSec: number;
  artworkUrl: string;
  youtubeId: string;
  audiusId: string;
  streamUrl: string;
  accentColor: string;
  monthKey: string;
  playedAt?: unknown;
}

export type SearchCategory = 'all' | 'songs' | 'artists' | 'albums' | 'playlists';

export interface SearchHistoryEntry {
  searchId: string;
  ownerId: string;
  query: string;
  category: SearchCategory;
  searchedAt?: unknown;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type SleepTimerMode =
  | { type: 'off' }
  | { type: 'end_of_track' }
  | { type: 'countdown'; endsAtMs: number; label: string };

export type AppRoute =
  | { view: 'home' }
  | { view: 'search'; initialQuery?: string }
  | { view: 'library' }
  | { view: 'liked' }
  | { view: 'recents' }
  | { view: 'capsule' }
  | { view: 'playlist'; playlistId: string }
  | { view: 'album'; albumName: string; artistName?: string }
  | { view: 'artist'; artistName: string }
  | { view: 'radio'; seedTrack: Track }
  | { view: 'settings' };

// Blueprint-synchronized sanitization helpers (Validation Synchronicity)
export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  if (cleaned.length > 0 && ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 128);
}

export function clampString(val: string | undefined | null, maxLen: number): string {
  if (!val) return '';
  return String(val).trim().slice(0, maxLen);
}

export function toCompactTrack(track: Track): PlaylistTrackCompact {
  return {
    id: sanitizeId(track.id, 'trk'),
    title: clampString(track.title, 200) || 'Untitled Track',
    artist: clampString(track.artist, 200) || 'Unknown Artist',
    album: clampString(track.album, 200),
    genre: clampString(track.genre, 80) || 'Pop',
    durationSec: Math.max(0, Math.min(86400, Math.round(track.durationSec || 0))),
    artworkUrl: clampString(track.artworkUrl, 600),
    youtubeId: clampString(track.youtubeId, 64),
    audiusId: clampString(track.audiusId, 64),
    streamUrl: clampString(track.streamUrl, 600),
    accentColor: clampString(track.accentColor, 32) || '#1DB954',
  };
}

export function compactToTrack(c: PlaylistTrackCompact): Track {
  return {
    ...c,
    credits: {
      performedBy: [c.artist],
      writtenBy: [c.artist],
      producedBy: ['Studio Collective'],
      year: 2025,
    },
  };
}

export function getCurrentMonthKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
