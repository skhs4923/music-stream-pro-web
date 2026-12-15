import { Track, sanitizeId } from '../types/music';
import { COVER_ART } from '../data/catalog';

const AUDIUS_HOSTS = [
  'https://discoveryprovider.audius.co',
  'https://discoveryprovider2.audius.co',
  'https://audius-discovery-1.cultur3stake.com',
];

let cachedHost: string | null = null;

async function getAudiusHost(): Promise<string> {
  if (cachedHost) return cachedHost;
  try {
    const res = await fetch('https://api.audius.co', { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.data) && json.data.length > 0) {
        cachedHost = json.data[0];
        return cachedHost!;
      }
    }
  } catch {
    // Fallback to known public discovery hosts
  }
  cachedHost = AUDIUS_HOSTS[0];
  return cachedHost;
}

interface AudiusRawTrack {
  id: string;
  title?: string;
  genre?: string;
  duration?: number;
  artwork?: {
    '480x480'?: string;
    '150x150'?: string;
    '1000x1000'?: string;
  };
  user?: {
    name?: string;
    handle?: string;
  };
  release_date?: string;
}

const FALLBACK_COVERS = Object.values(COVER_ART);

function mapAudiusTrack(item: AudiusRawTrack, host: string, idx: number): Track {
  const artwork =
    item.artwork?.['480x480'] ||
    item.artwork?.['1000x1000'] ||
    item.artwork?.['150x150'] ||
    FALLBACK_COVERS[idx % FALLBACK_COVERS.length];

  const artistName = item.user?.name || item.user?.handle || 'Audius Artist';
  const accentColors = ['#1DB954', '#0d9488', '#d97706', '#2563eb', '#9333ea', '#be123c'];

  return {
    id: sanitizeId(`aud_${item.id}`, 'aud'),
    title: item.title || 'Untitled Track',
    artist: artistName,
    album: item.genre ? `${item.genre} Singles` : 'Audius Stream',
    genre: item.genre || 'Electronic',
    durationSec: typeof item.duration === 'number' && item.duration > 0 ? item.duration : 180,
    artworkUrl: artwork,
    youtubeId: '',
    audiusId: item.id,
    streamUrl: `${host}/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=MusicStreamPro`,
    accentColor: accentColors[idx % accentColors.length],
    credits: {
      performedBy: [artistName],
      writtenBy: [artistName],
      producedBy: ['Independent Release'],
      label: 'Audius Open Network',
      year: item.release_date ? new Date(item.release_date).getFullYear() || 2025 : 2025,
    },
  };
}

export async function searchAudiusTracks(query: string, limitCount = 15): Promise<Track[]> {
  if (!query.trim()) return [];
  const host = await getAudiusHost();
  try {
    const url = `${host}/v1/tracks/search?query=${encodeURIComponent(query.trim())}&limit=${limitCount}&app_name=MusicStreamPro`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const json = await res.json();
    if (!Array.isArray(json.data)) return [];
    return json.data.map((item: AudiusRawTrack, idx: number) => mapAudiusTrack(item, host, idx));
  } catch {
    return [];
  }
}

export async function fetchAudiusTrending(limitCount = 12): Promise<Track[]> {
  const host = await getAudiusHost();
  try {
    const url = `${host}/v1/tracks/trending?limit=${limitCount}&app_name=MusicStreamPro`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const json = await res.json();
    if (!Array.isArray(json.data)) return [];
    return json.data.map((item: AudiusRawTrack, idx: number) => mapAudiusTrack(item, host, idx));
  } catch {
    return [];
  }
}
