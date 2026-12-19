import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Disc, Heart, ListMusic, MoreHorizontal, Play, Search, Trash2, User, X } from 'lucide-react';
import { AppRoute, compactToTrack, SearchCategory, Track } from '../types/music';
import { CURATED_TRACKS, MOOD_GENRES } from '../data/catalog';
import {
  prefetchTracks,
  RemoteAlbumResult,
  RemoteArtistResult,
  RemotePlaylistResult,
  searchMusicBackend,
} from '../services/musicApiService';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkImage } from './ArtworkImage';

interface SearchViewProps {
  initialQuery?: string;
  onNavigate: (route: AppRoute) => void;
  onOpenTrackMenu: (track: Track) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const SearchView: React.FC<SearchViewProps> = ({ initialQuery = '', onNavigate, onOpenTrackMenu }) => {
  const {
    playlists,
    likedSongs,
    likedTrackIds,
    toggleLikeTrack,
    searchHistory,
    addSearchHistory,
    deleteSearchHistoryItem,
    clearAllSearchHistory,
  } = useCloudLibrary();
  const { playTrack, currentTrack, audiusCatalog } = usePlayer();

  const [queryText, setQueryText] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<SearchCategory>('all');
  const [browseMode, setBrowseMode] = useState<'discover' | 'history'>('discover');

  const [remoteTracks, setRemoteTracks] = useState<Track[]>([]);
  const [remoteArtists, setRemoteArtists] = useState<RemoteArtistResult[]>([]);
  const [remoteAlbums, setRemoteAlbums] = useState<RemoteAlbumResult[]>([]);
  const [remotePlaylists, setRemotePlaylists] = useState<RemotePlaylistResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialQuery) setQueryText(initialQuery);
  }, [initialQuery]);

  const executeBackendSearch = useCallback(async (q: string, filter: SearchCategory) => {
    const clean = q.trim();
    if (!clean) {
      abortRef.current?.abort();
      setRemoteTracks([]);
      setRemoteArtists([]);
      setRemoteAlbums([]);
      setRemotePlaylists([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchError(null);

    try {
      const data = await searchMusicBackend(clean, filter, controller.signal);
      if (controller.signal.aborted) return;
      const nextTracks = Array.isArray(data.tracks) ? data.tracks : [];
      setRemoteTracks(nextTracks);
      setRemoteArtists(Array.isArray(data.artists) ? data.artists : []);
      setRemoteAlbums(Array.isArray(data.albums) ? data.albums : []);
      setRemotePlaylists(Array.isArray(data.playlists) ? data.playlists : []);
      setSearching(false);
      prefetchTracks(nextTracks, 5);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setSearching(false);
      setSearchError('Could not reach music search service. Showing local matches.');
    }
  }, []);

  // Debounced (~300ms) live search against /api/search
  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    const clean = queryText.trim();
    if (!clean) {
      executeBackendSearch('', activeTab);
      return;
    }
    setSearching(true);
    debounceRef.current = window.setTimeout(() => {
      executeBackendSearch(clean, activeTab);
    }, 300);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [queryText, activeTab, executeBackendSearch]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = queryText.trim();
    if (!clean) return;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    addSearchHistory(clean, activeTab);
    executeBackendSearch(clean, activeTab);
  };

  const handlePickMood = (moodQuery: string) => {
    setQueryText(moodQuery);
    addSearchHistory(moodQuery, 'all');
  };

  const qLower = queryText.trim().toLowerCase();

  // Local / library tracks matching query (merged at top before remote results)
  const localMatchingSongs = useMemo(() => {
    if (!qLower) return [];
    const likedTracks = likedSongs.map((s) => compactToTrack({ ...s, id: s.trackId }));
    const playlistTracks = playlists.flatMap((p) => p.tracks.map(compactToTrack));
    const pool = [...likedTracks, ...playlistTracks, ...CURATED_TRACKS, ...audiusCatalog];
    const unique = new Map<string, Track>();
    for (const t of pool) {
      const matches =
        t.title.toLowerCase().includes(qLower) ||
        t.artist.toLowerCase().includes(qLower) ||
        t.album.toLowerCase().includes(qLower) ||
        t.genre.toLowerCase().includes(qLower);
      if (matches && !unique.has(t.id)) {
        unique.set(t.id, t);
      }
    }
    return Array.from(unique.values());
  }, [qLower, likedSongs, playlists, audiusCatalog]);

  // Merge local/library songs at top, then deduplicated remote Innertube results
  const matchedSongs = useMemo(() => {
    const merged: Track[] = [];
    const seenKeys = new Set<string>();

    const pushIfNew = (t: Track) => {
      const key = t.youtubeId ? `yt:${t.youtubeId}` : `id:${t.id}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      merged.push(t);
    };

    localMatchingSongs.forEach(pushIfNew);
    remoteTracks.forEach(pushIfNew);
    return merged;
  }, [localMatchingSongs, remoteTracks]);

  const matchedArtists = useMemo(() => {
    if (!qLower) return [];
    const map = new Map<string, RemoteArtistResult>();
    remoteArtists.forEach((a) => {
      map.set(a.name.toLowerCase(), a);
    });
    matchedSongs.forEach((t) => {
      const key = t.artist.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: t.artist, artworkUrl: t.artworkUrl, subtitle: 'Artist', trackCount: 1 });
      }
    });
    return Array.from(map.values()).slice(0, 8);
  }, [qLower, remoteArtists, matchedSongs]);

  const matchedAlbums = useMemo(() => {
    if (!qLower) return [];
    const map = new Map<string, RemoteAlbumResult>();
    remoteAlbums.forEach((a) => {
      map.set(a.album.toLowerCase(), a);
    });
    matchedSongs.forEach((t) => {
      if (!t.album) return;
      const key = t.album.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { album: t.album, artist: t.artist, artworkUrl: t.artworkUrl });
      }
    });
    return Array.from(map.values()).slice(0, 8);
  }, [qLower, remoteAlbums, matchedSongs]);

  const matchedLocalPlaylists = useMemo(() => {
    if (!qLower) return [];
    return playlists.filter(
      (p) =>
        p.name.toLowerCase().includes(qLower) ||
        p.description.toLowerCase().includes(qLower) ||
        p.tracks.some((t) => t.title.toLowerCase().includes(qLower) || t.artist.toLowerCase().includes(qLower))
    );
  }, [playlists, qLower]);

  const tabs: { id: SearchCategory; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'songs', label: 'Songs' },
    { id: 'artists', label: 'Artists' },
    { id: 'albums', label: 'Albums' },
    { id: 'playlists', label: 'Playlists' },
  ];

  return (
    <div className="space-y-6 pb-8">
      {/* Search Input & Discover/History Switch */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <form onSubmit={handleSubmitSearch} className="relative flex-1 max-w-2xl">
            <Search className="w-5 h-5 text-[#B3B3B3] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="msp-search-input"
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search any song, artist, or album (e.g. Mayaavi, Arijit, Weeknd)..."
              maxLength={160}
              className="w-full h-12 pl-12 pr-11 rounded-full bg-[#242424] hover:bg-[#2a2a2a] focus:bg-[#2a2a2a] border border-transparent focus:border-white/25 text-sm text-white placeholder-[#9a9a9a] focus:outline-none transition-colors"
            />
            {queryText ? (
              <button
                type="button"
                onClick={() => setQueryText('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex items-center justify-center absolute right-4 top-1/2 -translate-y-1/2 w-6 h-6 rounded bg-[#181818] border border-white/15 text-[11px] font-mono text-[#9a9a9a] pointer-events-none">
                /
              </kbd>
            )}
          </form>

          {!qLower && (
            <div className="inline-flex items-center p-1 rounded-full bg-[#181818] border border-white/10 self-start sm:self-auto">
              <button
                onClick={() => setBrowseMode('discover')}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  browseMode === 'discover' ? 'bg-[#282828] text-white' : 'text-[#B3B3B3] hover:text-white'
                }`}
              >
                Discover
              </button>
              <button
                onClick={() => setBrowseMode('history')}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  browseMode === 'history' ? 'bg-[#282828] text-white' : 'text-[#B3B3B3] hover:text-white'
                }`}
              >
                Search History ({searchHistory.length})
              </button>
            </div>
          )}
        </div>

        {/* Category filter tabs when searching */}
        {qLower && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id ? 'bg-white text-black' : 'bg-[#282828] text-white hover:bg-[#333333]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Empty Search Query -> Discover Grid OR Search History */}
      {!qLower ? (
        browseMode === 'discover' ? (
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-white">Browse Mood & Genre</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {MOOD_GENRES.map((tile) => (
                <button
                  key={tile.id}
                  onClick={() => handlePickMood(tile.query)}
                  className="group relative h-32 sm:h-40 rounded-lg p-4 text-left overflow-hidden transition-transform hover:scale-[1.015] cursor-pointer"
                  style={{ backgroundColor: tile.color }}
                >
                  <span className="relative z-10 text-lg sm:text-xl font-extrabold text-white tracking-tight block max-w-[70%]">
                    {tile.name}
                  </span>
                  <div className="absolute -right-3 -bottom-3 w-24 h-24 sm:w-28 sm:h-28 rotate-[22deg] shadow-2xl rounded-md overflow-hidden opacity-90 group-hover:scale-105 transition-transform">
                    <ArtworkImage src={tile.artworkUrl} alt={tile.name} className="w-full h-full" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Recent Searches</h2>
              {searchHistory.length > 0 && (
                <button
                  onClick={clearAllSearchHistory}
                  className="text-xs font-semibold text-[#B3B3B3] hover:text-white transition-colors cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {searchHistory.length === 0 ? (
              <div className="bg-[#181818] rounded-xl p-10 text-center space-y-2 border border-white/5">
                <Clock className="w-8 h-8 text-[#727272] mx-auto" />
                <p className="text-sm font-semibold text-white">No recent searches</p>
                <p className="text-xs text-[#B3B3B3]">Your synced searches will appear here for one-tap access.</p>
              </div>
            ) : (
              <div className="divide-y divide-white/5 bg-[#181818] rounded-xl overflow-hidden">
                {searchHistory.map((item) => (
                  <div
                    key={item.searchId}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#242424] transition-colors"
                  >
                    <button
                      onClick={() => {
                        setQueryText(item.query);
                        setActiveTab(item.category);
                      }}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <Clock className="w-4 h-4 text-[#B3B3B3] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{item.query}</p>
                        <p className="text-xs text-[#727272] capitalize">{item.category}</p>
                      </div>
                    </button>
                    <button
                      onClick={() => deleteSearchHistoryItem(item.searchId)}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 cursor-pointer"
                      aria-label={`Delete search "${item.query}"`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      ) : (
        /* Active Search Results */
        <div className="space-y-8">
          {searchError && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3.5 py-2">
              {searchError}
            </p>
          )}

          {/* Songs */}
          {(activeTab === 'all' || activeTab === 'songs') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">Songs</h2>
                {!searching && matchedSongs.length > 0 && (
                  <span className="text-xs text-[#727272] tabular-nums">{matchedSongs.length} results</span>
                )}
              </div>

              {searching && matchedSongs.length === 0 ? (
                <div className="space-y-2" aria-busy="true" aria-label="Loading song results">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-[#181818]">
                      <div className="w-11 h-11 rounded-md bg-[#282828] animate-pulse shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-48 max-w-[65%] rounded bg-[#282828] animate-pulse" />
                        <div className="h-3 w-32 max-w-[45%] rounded bg-[#222222] animate-pulse" />
                      </div>
                      <div className="h-3 w-9 rounded bg-[#282828] animate-pulse hidden sm:block" />
                    </div>
                  ))}
                </div>
              ) : matchedSongs.length === 0 ? (
                <div className="bg-[#181818] rounded-xl p-8 text-center space-y-1.5 border border-white/5">
                  <p className="text-sm font-semibold text-white">No songs found for &ldquo;{queryText}&rdquo;</p>
                  <p className="text-xs text-[#B3B3B3]">Check the spelling or try searching by artist or movie name.</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {matchedSongs.slice(0, activeTab === 'songs' ? 25 : 10).map((track) => {
                    const isLiked = likedTrackIds.has(track.id);
                    const isCurrent = currentTrack?.id === track.id;
                    return (
                      <div
                        key={track.id}
                        onClick={() => {
                          addSearchHistory(queryText.trim(), activeTab);
                          playTrack(track, matchedSongs, { type: 'search', label: `Search · ${queryText}` });
                        }}
                        className="group flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-[#282828] transition-colors cursor-pointer"
                      >
                        <div className="relative w-11 h-11 shrink-0">
                          <ArtworkImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="w-11 h-11" />
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center rounded-md transition-opacity">
                            <Play className="w-4 h-4 fill-white text-white" />
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={`text-sm font-semibold truncate ${isCurrent ? 'text-[#1DB954]' : 'text-white'}`}>
                            {track.title}
                          </p>
                          <p className="text-xs text-[#B3B3B3] truncate">
                            {track.artist}
                            {track.album ? ` · ${track.album}` : ''}
                          </p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLikeTrack(track);
                          }}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
                          aria-label={isLiked ? 'Unlike song' : 'Like song'}
                        >
                          <Heart className={`w-4 h-4 ${isLiked ? 'fill-[#1DB954] text-[#1DB954]' : ''}`} />
                        </button>
                        <span className="text-xs font-mono tabular-nums text-[#B3B3B3] w-10 text-right hidden sm:inline">
                          {formatDuration(track.durationSec)}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenTrackMenu(track);
                          }}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
                          aria-label="Track options"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Artists */}
          {(activeTab === 'all' || activeTab === 'artists') && matchedArtists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {matchedArtists.map((art) => (
                  <button
                    key={art.name}
                    onClick={() => onNavigate({ view: 'artist', artistName: art.name })}
                    className="bg-[#181818] hover:bg-[#282828] rounded-lg p-4 text-left transition-colors cursor-pointer"
                  >
                    <ArtworkImage src={art.artworkUrl} alt={art.name} className="w-full aspect-square mb-3 shadow-lg" rounded="rounded-full" />
                    <p className="text-sm font-bold text-white truncate">{art.name}</p>
                    <p className="text-xs text-[#B3B3B3] mt-0.5 flex items-center gap-1 truncate">
                      <User className="w-3 h-3 shrink-0" />
                      {art.subtitle || 'Artist'}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Albums */}
          {(activeTab === 'all' || activeTab === 'albums') && matchedAlbums.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Albums</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {matchedAlbums.map((alb) => (
                  <button
                    key={`${alb.album}-${alb.artist}`}
                    onClick={() => onNavigate({ view: 'album', albumName: alb.album, artistName: alb.artist })}
                    className="bg-[#181818] hover:bg-[#282828] rounded-lg p-3.5 text-left transition-colors cursor-pointer"
                  >
                    <ArtworkImage src={alb.artworkUrl} alt={alb.album} className="w-full aspect-square mb-3" />
                    <p className="text-sm font-bold text-white truncate">{alb.album}</p>
                    <p className="text-xs text-[#B3B3B3] truncate mt-0.5 flex items-center gap-1">
                      <Disc className="w-3 h-3 shrink-0" />
                      {alb.artist}
                      {alb.year ? ` · ${alb.year}` : ''}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Playlists (Local + Remote YouTube Music Playlists) */}
          {(activeTab === 'all' || activeTab === 'playlists') && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Playlists</h2>
              {matchedLocalPlaylists.length === 0 && remotePlaylists.length === 0 ? (
                <p className="text-xs text-[#B3B3B3]">No matching playlists found.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {matchedLocalPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      onClick={() => onNavigate({ view: 'playlist', playlistId: pl.id })}
                      className="bg-[#181818] hover:bg-[#282828] rounded-lg p-3.5 text-left transition-colors cursor-pointer"
                    >
                      <ArtworkImage src={pl.coverUrl} alt={pl.name} className="w-full aspect-square mb-3" />
                      <p className="text-sm font-bold text-white truncate">{pl.name}</p>
                      <p className="text-xs text-[#B3B3B3] truncate mt-0.5">Your Library · {pl.tracks.length} songs</p>
                    </button>
                  ))}
                  {remotePlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      onClick={() => {
                        setQueryText(pl.name);
                        setActiveTab('songs');
                      }}
                      className="bg-[#181818] hover:bg-[#282828] rounded-lg p-3.5 text-left transition-colors cursor-pointer"
                    >
                      <ArtworkImage src={pl.artworkUrl} alt={pl.name} className="w-full aspect-square mb-3" />
                      <p className="text-sm font-bold text-white truncate">{pl.name}</p>
                      <p className="text-xs text-[#B3B3B3] truncate mt-0.5 flex items-center gap-1">
                        <ListMusic className="w-3 h-3 shrink-0" />
                        {pl.author}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
