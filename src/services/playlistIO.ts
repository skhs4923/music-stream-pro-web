import { Playlist, PlaylistTrackCompact, clampString, sanitizeId } from '../types/music';
import { COVER_ART } from '../data/catalog';

export type PlaylistExportFormat = 'm3u' | 'json' | 'csv';

// Compatible with Music Stream Pro Android app playlist JSON schema
export interface AndroidCompatiblePlaylistJSON {
  format: 'music-stream-pro-playlist';
  version: number;
  exportedAt: string;
  playlist: {
    name: string;
    description: string;
    coverUrl: string;
    excludeFromTaste: boolean;
    tracks: PlaylistTrackCompact[];
  };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportPlaylistToString(playlist: Playlist, format: PlaylistExportFormat): string {
  if (format === 'json') {
    const payload: AndroidCompatiblePlaylistJSON = {
      format: 'music-stream-pro-playlist',
      version: 2,
      exportedAt: new Date().toISOString(),
      playlist: {
        name: playlist.name,
        description: playlist.description,
        coverUrl: playlist.coverUrl,
        excludeFromTaste: playlist.excludeFromTaste,
        tracks: playlist.tracks,
      },
    };
    return JSON.stringify(payload, null, 2);
  }

  if (format === 'csv') {
    const header = 'title,artist,album,genre,durationSec,youtubeId,audiusId,streamUrl,artworkUrl';
    const rows = playlist.tracks.map((t) =>
      [
        escapeCsvCell(t.title),
        escapeCsvCell(t.artist),
        escapeCsvCell(t.album),
        escapeCsvCell(t.genre),
        escapeCsvCell(t.durationSec),
        escapeCsvCell(t.youtubeId),
        escapeCsvCell(t.audiusId),
        escapeCsvCell(t.streamUrl),
        escapeCsvCell(t.artworkUrl),
      ].join(',')
    );
    return [header, ...rows].join('\n');
  }

  // M3U / M3U8 Extended Format
  const lines: string[] = [
    '#EXTM3U',
    `#PLAYLIST:${playlist.name}`,
    `#EXT-X-MSP-DESC:${playlist.description.replace(/\r?\n/g, ' ')}`,
  ];
  for (const t of playlist.tracks) {
    lines.push(`#EXTINF:${Math.round(t.durationSec || 180)},${t.artist} - ${t.title}`);
    if (t.youtubeId) {
      lines.push(`https://www.youtube.com/watch?v=${t.youtubeId}`);
    } else if (t.streamUrl) {
      lines.push(t.streamUrl);
    } else {
      lines.push(`msp://track/${t.id}`);
    }
  }
  return lines.join('\n');
}

export function downloadPlaylistFile(playlist: Playlist, format: PlaylistExportFormat) {
  const content = exportPlaylistToString(playlist, format);
  const mime =
    format === 'json'
      ? 'application/json'
      : format === 'csv'
      ? 'text/csv;charset=utf-8'
      : 'audio/x-mpegurl;charset=utf-8';
  const ext = format === 'm3u' ? 'm3u8' : format;
  const safeName = playlist.name.replace(/[^a-zA-Z0-9_\- ]/g, '').trim() || 'playlist';

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function extractYouTubeId(url: string): string {
  const match = url.match(/(?:v=|youtu\.be\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : '';
}

export interface ImportedPlaylistResult {
  name: string;
  description: string;
  tracks: PlaylistTrackCompact[];
}

export function parseImportedPlaylist(content: string, filename: string): ImportedPlaylistResult {
  const trimmed = content.trim();
  const baseName = filename.replace(/\.(m3u8?|json|csv)$/i, '').trim() || 'Imported Playlist';
  const covers = Object.values(COVER_ART);

  // 1. JSON format (Music Stream Pro Android / Web compatible)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const rawTracks: Record<string, unknown>[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.playlist?.tracks)
      ? parsed.playlist.tracks
      : Array.isArray(parsed?.tracks)
      ? parsed.tracks
      : [];

    const name = clampString(parsed?.playlist?.name || parsed?.name || baseName, 120) || baseName;
    const description = clampString(parsed?.playlist?.description || parsed?.description || 'Imported via JSON', 500);

    const tracks: PlaylistTrackCompact[] = rawTracks.slice(0, 200).map((t, idx) => ({
      id: sanitizeId(String(t.id || `imp_${Date.now()}_${idx}`), 'imp'),
      title: clampString(String(t.title || t.name || `Track ${idx + 1}`), 200),
      artist: clampString(String(t.artist || t.artistName || 'Unknown Artist'), 200),
      album: clampString(String(t.album || 'Imported'), 200),
      genre: clampString(String(t.genre || 'Music'), 80),
      durationSec: Math.max(0, Math.min(86400, Number(t.durationSec || t.duration || 180) || 180)),
      artworkUrl: clampString(String(t.artworkUrl || t.coverUrl || covers[idx % covers.length]), 600),
      youtubeId: clampString(String(t.youtubeId || t.videoId || ''), 64),
      audiusId: clampString(String(t.audiusId || ''), 64),
      streamUrl: clampString(String(t.streamUrl || t.url || ''), 600),
      accentColor: clampString(String(t.accentColor || '#1DB954'), 32),
    }));

    return { name, description, tracks };
  }

  // 2. M3U / M3U8 format
  if (trimmed.startsWith('#EXTM3U') || filename.toLowerCase().endsWith('.m3u') || filename.toLowerCase().endsWith('.m3u8')) {
    const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let name = baseName;
    let description = 'Imported from M3U playlist';
    const tracks: PlaylistTrackCompact[] = [];

    let pendingDuration = 180;
    let pendingArtist = 'Unknown Artist';
    let pendingTitle = '';

    for (const line of lines) {
      if (line.startsWith('#PLAYLIST:')) {
        name = clampString(line.slice(10).trim(), 120) || name;
      } else if (line.startsWith('#EXT-X-MSP-DESC:')) {
        description = clampString(line.slice(16).trim(), 500) || description;
      } else if (line.startsWith('#EXTINF:')) {
        const rest = line.slice(8);
        const commaIdx = rest.indexOf(',');
        const durPart = commaIdx >= 0 ? rest.slice(0, commaIdx) : rest;
        const metaPart = commaIdx >= 0 ? rest.slice(commaIdx + 1).trim() : '';
        pendingDuration = Math.max(0, parseInt(durPart, 10) || 180);
        const dashIdx = metaPart.indexOf(' - ');
        if (dashIdx >= 0) {
          pendingArtist = metaPart.slice(0, dashIdx).trim();
          pendingTitle = metaPart.slice(dashIdx + 3).trim();
        } else {
          pendingTitle = metaPart;
          pendingArtist = 'Unknown Artist';
        }
      } else if (!line.startsWith('#')) {
        const ytId = extractYouTubeId(line);
        const isHttp = /^https?:\/\//i.test(line);
        const idx = tracks.length;
        tracks.push({
          id: sanitizeId(`m3u_${Date.now()}_${idx}`, 'm3u'),
          title: clampString(pendingTitle || `Track ${idx + 1}`, 200),
          artist: clampString(pendingArtist || 'Unknown Artist', 200),
          album: 'Imported M3U',
          genre: 'Music',
          durationSec: Math.min(86400, pendingDuration),
          artworkUrl: covers[idx % covers.length],
          youtubeId: ytId,
          audiusId: '',
          streamUrl: !ytId && isHttp ? clampString(line, 600) : '',
          accentColor: '#1DB954',
        });
        pendingTitle = '';
        pendingArtist = 'Unknown Artist';
        pendingDuration = 180;
        if (tracks.length >= 200) break;
      }
    }

    return { name, description, tracks };
  }

  // 3. CSV format
  const csvLines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (csvLines.length === 0) {
    return { name: baseName, description: 'Imported CSV', tracks: [] };
  }

  const headers = parseCsvLine(csvLines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const hasHeader = headers.includes('title') || headers.includes('track') || headers.includes('name');
  const dataLines = hasHeader ? csvLines.slice(1) : csvLines;

  const colIdx = (names: string[], fallback: number) => {
    if (!hasHeader) return fallback;
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const titleCol = colIdx(['title', 'trackname', 'track', 'name'], 0);
  const artistCol = colIdx(['artist', 'artistname', 'artists'], 1);
  const albumCol = colIdx(['album', 'albumname'], 2);
  const genreCol = colIdx(['genre'], 3);
  const durCol = colIdx(['durationsec', 'duration', 'seconds'], 4);
  const ytCol = colIdx(['youtubeid', 'videoid', 'youtube'], 5);
  const audCol = colIdx(['audiusid'], 6);
  const urlCol = colIdx(['streamurl', 'url'], 7);
  const artCol = colIdx(['artworkurl', 'coverurl', 'artwork'], 8);

  const tracks: PlaylistTrackCompact[] = dataLines.slice(0, 200).map((row, idx) => {
    const cols = parseCsvLine(row);
    const rawYt = ytCol >= 0 ? cols[ytCol] || '' : '';
    const ytId = rawYt.length === 11 ? rawYt : extractYouTubeId(rawYt);
    return {
      id: sanitizeId(`csv_${Date.now()}_${idx}`, 'csv'),
      title: clampString((titleCol >= 0 ? cols[titleCol] : '') || `Track ${idx + 1}`, 200),
      artist: clampString((artistCol >= 0 ? cols[artistCol] : '') || 'Unknown Artist', 200),
      album: clampString((albumCol >= 0 ? cols[albumCol] : '') || 'Imported CSV', 200),
      genre: clampString((genreCol >= 0 ? cols[genreCol] : '') || 'Music', 80),
      durationSec: Math.max(0, Math.min(86400, Number(durCol >= 0 ? cols[durCol] : 180) || 180)),
      artworkUrl: clampString((artCol >= 0 ? cols[artCol] : '') || covers[idx % covers.length], 600),
      youtubeId: clampString(ytId, 64),
      audiusId: clampString(audCol >= 0 ? cols[audCol] || '' : '', 64),
      streamUrl: clampString(urlCol >= 0 ? cols[urlCol] || '' : '', 600),
      accentColor: '#1DB954',
    };
  });

  return { name: baseName, description: 'Imported from CSV spreadsheet', tracks };
}
