import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Download,
  Eye,
  EyeOff,
  Heart,
  HeartHandshake,
  Loader2,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Radio,
  Shuffle,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AppRoute, compactToTrack, Playlist, Track } from '../types/music';
import { CURATED_TRACKS } from '../data/catalog';
import { prefetchTracks, searchMusicBackend } from '../services/musicApiService';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkImage } from './ArtworkImage';

interface CollectionDetailViewProps {
  route: Exclude<AppRoute, { view: 'home' } | { view: 'search' } | { view: 'library' } | { view: 'capsule' } | { view: 'settings' }>;
  onNavigate: (route: AppRoute) => void;
  onOpenTrackMenu: (track: Track, playlistContextId?: string) => void;
  onEditPlaylist: (playlist: Playlist) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const CollectionDetailView: React.FC<CollectionDetailViewProps> = ({
  route,
  onNavigate,
  onOpenTrackMenu,
  onEditPlaylist,
}) => {
  const {
    playlists,
    likedSongs,
    likedTrackIds,
    history,
    followedArtists,
    toggleLikeTrack,
    bulkLikeTracks,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    toggleHideTrackInPlaylist,
    toggleExcludePlaylistFromTaste,
    toggleFollowArtist,
    clearHistory,
    exportPlaylist,
  } = useCloudLibrary();
  const { playTrack, currentTrack, startSongRadio, queue, audiusCatalog } = usePlayer();

  const [showHidden, setShowHidden] = useState(false);
  const [showAddTracksDrawer, setShowAddTracksDrawer] = useState(false);
  const [showHeartPlusModal, setShowHeartPlusModal] = useState(false);
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const [fetchedCollectionTracks, setFetchedCollectionTracks] = useState<Track[]>([]);
  const [loadingCollection, setLoadingCollection] = useState(false);

  const allCatalog = useMemo(() => [...CURATED_TRACKS, ...audiusCatalog], [audiusCatalog]);

  // Fetch real tracks from /api/search when viewing a global Artist or Album not in local catalog
  useEffect(() => {
    if (route.view !== 'artist' && route.view !== 'album') {
      setFetchedCollectionTracks([]);
      setLoadingCollection(false);
      return;
    }

    const queryTarget =
      route.view === 'artist'
        ? route.artistName
        : `${route.albumName} ${route.artistName || ''}`.trim();

    const localHits =
      route.view === 'artist'
        ? allCatalog.filter((t) => t.artist.toLowerCase() === route.artistName.toLowerCase())
        : allCatalog.filter((t) => t.album.toLowerCase() === route.albumName.toLowerCase());

    if (localHits.length >= 2 || !queryTarget) {
      setFetchedCollectionTracks([]);
      setLoadingCollection(false);
      return;
    }

    const controller = new AbortController();
    setLoadingCollection(true);
    searchMusicBackend(queryTarget, 'songs', controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setFetchedCollectionTracks(res.tracks || []);
          setLoadingCollection(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadingCollection(false);
      });

    return () => controller.abort();
  }, [route, allCatalog]);

  // Resolve view metadata & track list
  const resolved = useMemo(() => {
    if (route.view === 'playlist') {
      const pl = playlists.find((p) => p.id === route.playlistId);
      if (!pl) return null;
      const tracks = pl.tracks.map(compactToTrack);
      return {
        kind: 'Playlist',
        title: pl.name,
        subtitle: pl.description || 'Personal cloud-synced playlist',
        artworkUrl: pl.coverUrl,
        accentColor: '#1DB954',
        tracks,
        playlist: pl,
      };
    }

    if (route.view === 'liked') {
      const tracks = likedSongs.map((s) =>
        CURATED_TRACKS.find((t) => t.id === s.trackId) || compactToTrack({ ...s, id: s.trackId })
      );
      return {
        kind: 'Playlist',
        title: 'Liked Songs',
        subtitle: 'Your favorite tracks synced across devices · Use Heart+ to bulk-like songs',
        artworkUrl: '',
        accentColor: '#4f46e5',
        tracks,
        playlist: null,
      };
    }

    if (route.view === 'recents') {
      const tracks = history.map((h) =>
        CURATED_TRACKS.find((t) => t.id === h.trackId) || compactToTrack({ ...h, id: h.trackId })
      );
      return {
        kind: 'History',
        title: 'Recently Played',
        subtitle: 'Your synced listening timeline across Music Stream Pro',
        artworkUrl: tracks[0]?.artworkUrl || '',
        accentColor: '#0d9488',
        tracks,
        playlist: null,
      };
    }

    if (route.view === 'album') {
      const localTracks = allCatalog.filter((t) => t.album.toLowerCase() === route.albumName.toLowerCase());
      const tracks = localTracks.length > 0 ? localTracks : fetchedCollectionTracks;
      return {
        kind: 'Album',
        title: route.albumName,
        subtitle: route.artistName || tracks[0]?.artist || 'Studio Album',
        artworkUrl: tracks[0]?.artworkUrl || '',
        accentColor: tracks[0]?.accentColor || '#1DB954',
        tracks,
        playlist: null,
      };
    }

    if (route.view === 'artist') {
      const localTracks = allCatalog.filter((t) => t.artist.toLowerCase() === route.artistName.toLowerCase());
      const tracks = localTracks.length > 0 ? localTracks : fetchedCollectionTracks;
      return {
        kind: 'Artist',
        title: route.artistName,
        subtitle: `${tracks.length} playable tracks`,
        artworkUrl: tracks[0]?.artworkUrl || '',
        accentColor: tracks[0]?.accentColor || '#1DB954',
        tracks,
        playlist: null,
      };
    }

    if (route.view === 'radio') {
      const tracks = queue.length > 0 ? queue : [route.seedTrack, ...CURATED_TRACKS.slice(0, 6)];
      return {
        kind: 'Song Radio',
        title: `${route.seedTrack.title} Radio`,
        subtitle: `Endless mix seeded from ${route.seedTrack.artist} · ${route.seedTrack.genre}`,
        artworkUrl: route.seedTrack.artworkUrl,
        accentColor: route.seedTrack.accentColor,
        tracks,
        playlist: null,
      };
    }

    return null;
  }, [route, playlists, likedSongs, history, allCatalog, queue, fetchedCollectionTracks]);

  // Preload top 5 tracks whenever a playlist, album, artist, liked list, or radio view opens
  useEffect(() => {
    if (resolved?.tracks && resolved.tracks.length > 0) {
      prefetchTracks(resolved.tracks, 5);
    }
  }, [resolved?.title, resolved?.tracks]);

  if (!resolved) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-base font-semibold text-white">Collection not found</p>
        <button
          onClick={() => onNavigate({ view: 'library' })}
          className="px-4 py-2 rounded-full bg-[#282828] text-sm text-white hover:bg-[#343434] cursor-pointer"
        >
          Return to Library
        </button>
      </div>
    );
  }

  const pl = resolved.playlist;
  const hiddenSet = new Set(pl?.hiddenTrackIds || []);
  const visibleTracks = pl
    ? showHidden
      ? resolved.tracks
      : resolved.tracks.filter((t) => !hiddenSet.has(t.id))
    : resolved.tracks;

  const isFollowingArtist = route.view === 'artist' && followedArtists.includes(resolved.title);

  const handleBulkSubmit = async () => {
    const picks = allCatalog.filter((t) => selectedBulkIds.includes(t.id));
    await bulkLikeTracks(picks);
    setSelectedBulkIds([]);
    setShowHeartPlusModal(false);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Back button */}
      <button
        onClick={() => onNavigate({ view: route.view === 'playlist' || route.view === 'liked' || route.view === 'recents' ? 'library' : 'home' })}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B3B3B3] hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {/* Hero Header */}
      <div
        className="rounded-xl p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end gap-5"
        style={{
          background: `linear-gradient(180deg, ${resolved.accentColor}55 0%, #181818 100%)`,
        }}
      >
        {route.view === 'liked' ? (
          <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-lg bg-gradient-to-br from-indigo-500 via-purple-600 to-emerald-400 flex items-center justify-center shadow-2xl shrink-0">
            <Heart className="w-16 h-16 fill-white text-white" />
          </div>
        ) : (
          <ArtworkImage
            src={resolved.artworkUrl}
            alt={resolved.title}
            accentColor={resolved.accentColor}
            className="w-36 h-36 sm:w-44 sm:h-44 shadow-2xl"
            rounded={route.view === 'artist' ? 'rounded-full' : 'rounded-lg'}
          />
        )}

        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs font-semibold text-white/80">{resolved.kind}</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">{resolved.title}</h1>
          <p className="text-sm text-white/75 max-w-2xl">{resolved.subtitle}</p>
          <p className="text-xs text-white/60 tabular-nums">
            {visibleTracks.length} {visibleTracks.length === 1 ? 'song' : 'songs'}
            {pl && pl.hiddenTrackIds.length > 0 ? ` · ${pl.hiddenTrackIds.length} hidden` : ''}
            {pl && pl.excludeFromTaste ? ' · Excluded from taste profile' : ''}
          </p>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          onClick={() => {
            if (visibleTracks[0]) {
              playTrack(visibleTracks[0], visibleTracks, {
                type: route.view === 'playlist' ? 'playlist' : route.view === 'album' ? 'album' : route.view === 'artist' ? 'artist' : 'liked',
                label: resolved.title,
                id: pl?.id,
              });
            }
          }}
          disabled={visibleTracks.length === 0}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#1DB954] hover:bg-[#1ed760] disabled:opacity-40 text-black text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
        >
          <Play className="w-4 h-4 fill-black" />
          Play
        </button>

        {visibleTracks.length > 1 && (
          <button
            onClick={() => {
              const shuffled = [...visibleTracks].sort(() => Math.random() - 0.5);
              playTrack(shuffled[0], shuffled, { type: 'mix', label: `Shuffle · ${resolved.title}` });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Shuffle className="w-4 h-4 text-[#1DB954]" />
            Shuffle
          </button>
        )}

        {/* Heart+ Bulk-Like button */}
        {route.view === 'liked' ? (
          <button
            onClick={() => setShowHeartPlusModal((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <HeartHandshake className="w-4 h-4 text-[#1DB954]" />
            Heart+ Bulk-Like
          </button>
        ) : (
          visibleTracks.length > 0 && (
            <button
              onClick={() => bulkLikeTracks(visibleTracks)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              title="Add all visible tracks here to Liked Songs"
            >
              <HeartHandshake className="w-4 h-4 text-[#1DB954]" />
              Heart+ All ({visibleTracks.length})
            </button>
          )
        )}

        {route.view === 'artist' && (
          <>
            <button
              onClick={() => toggleFollowArtist(resolved.title)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isFollowingArtist
                  ? 'bg-[#1DB954]/20 text-[#1DB954] border border-[#1DB954]'
                  : 'bg-[#282828] text-white hover:bg-[#343434]'
              }`}
            >
              {isFollowingArtist ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              {isFollowingArtist ? 'Following' : 'Follow'}
            </button>
            {visibleTracks[0] && (
              <button
                onClick={() => startSongRadio(visibleTracks[0])}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Radio className="w-4 h-4 text-[#1DB954]" />
                Artist Radio
              </button>
            )}
          </>
        )}

        {route.view === 'recents' && history.length > 0 && (
          <button
            onClick={clearHistory}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-red-500/20 hover:text-red-300 text-[#B3B3B3] text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Clear Recents
          </button>
        )}

        {/* Playlist-specific controls */}
        {pl && (
          <>
            <button
              onClick={() => onEditPlaylist(pl)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Details
            </button>
            <button
              onClick={() => setShowAddTracksDrawer((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#1DB954]" />
              Add Songs
            </button>
            <button
              onClick={() => toggleExcludePlaylistFromTaste(pl.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                pl.excludeFromTaste
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-[#282828] hover:bg-[#343434] text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {pl.excludeFromTaste ? 'Excluded from Taste' : 'Exclude from Taste'}
            </button>
            {pl.hiddenTrackIds.length > 0 && (
              <button
                onClick={() => setShowHidden((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-[#B3B3B3] hover:text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {showHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showHidden ? 'Hide Hidden Tracks' : `Show Hidden (${pl.hiddenTrackIds.length})`}
              </button>
            )}
            <div className="inline-flex items-center gap-1 ml-auto">
              <button
                onClick={() => exportPlaylist(pl, 'm3u')}
                className="px-3 py-2 rounded-lg bg-[#181818] hover:bg-[#282828] text-xs text-[#B3B3B3] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                M3U
              </button>
              <button
                onClick={() => exportPlaylist(pl, 'json')}
                className="px-3 py-2 rounded-lg bg-[#181818] hover:bg-[#282828] text-xs text-[#B3B3B3] hover:text-white cursor-pointer"
              >
                JSON
              </button>
              <button
                onClick={() => exportPlaylist(pl, 'csv')}
                className="px-3 py-2 rounded-lg bg-[#181818] hover:bg-[#282828] text-xs text-[#B3B3B3] hover:text-white cursor-pointer"
              >
                CSV
              </button>
            </div>
          </>
        )}
      </div>

      {/* Heart+ Bulk-Like Picker */}
      {showHeartPlusModal && (
        <div className="bg-[#181818] border border-white/10 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">Heart+ Bulk-Like Selector</h3>
              <p className="text-xs text-[#B3B3B3]">Select multiple songs to save to your Liked Songs in one batch.</p>
            </div>
            <button
              onClick={handleBulkSubmit}
              disabled={selectedBulkIds.length === 0}
              className="px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] disabled:opacity-40 text-black text-xs font-bold cursor-pointer"
            >
              Like Selected ({selectedBulkIds.length})
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
            {allCatalog
              .filter((t) => !likedTrackIds.has(t.id))
              .slice(0, 16)
              .map((t) => {
                const checked = selectedBulkIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    onClick={() =>
                      setSelectedBulkIds((prev) =>
                        prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                      )
                    }
                    className={`flex items-center gap-3 p-2 rounded-lg text-left border transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#1DB954]/15 border-[#1DB954]'
                        : 'bg-[#121212] border-white/5 hover:bg-[#242424]'
                    }`}
                  >
                    <ArtworkImage src={t.artworkUrl} alt={t.title} className="w-10 h-10" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                      <p className="text-[11px] text-[#B3B3B3] truncate">{t.artist}</p>
                    </div>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Quick Add Tracks to Playlist Drawer */}
      {pl && showAddTracksDrawer && (
        <div className="bg-[#181818] border border-white/10 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Recommended songs to add</h3>
            <button
              onClick={() => setShowAddTracksDrawer(false)}
              className="text-xs text-[#B3B3B3] hover:text-white cursor-pointer"
            >
              Done
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto">
            {allCatalog.slice(0, 12).map((t) => (
              <div key={t.id} className="flex items-center gap-3 p-2 rounded-lg bg-[#121212] border border-white/5">
                <ArtworkImage src={t.artworkUrl} alt={t.title} className="w-10 h-10" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                  <p className="text-[11px] text-[#B3B3B3] truncate">{t.artist}</p>
                </div>
                <button
                  onClick={() => addTrackToPlaylist(pl.id, t)}
                  className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-[#1DB954] hover:text-black text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Track List Table */}
      {loadingCollection && visibleTracks.length === 0 ? (
        <div className="bg-[#181818] rounded-xl p-10 text-center flex items-center justify-center gap-2 text-sm text-[#B3B3B3] border border-white/5">
          <Loader2 className="w-5 h-5 animate-spin text-[#1DB954]" />
          Loading tracks...
        </div>
      ) : visibleTracks.length === 0 ? (
        <div className="bg-[#181818] rounded-xl p-10 text-center space-y-2 border border-white/5">
          <p className="text-sm font-semibold text-white">No tracks in this view yet</p>
          <p className="text-xs text-[#B3B3B3]">
            {pl ? 'Click "Add Songs" above or add any track from Search.' : 'Start listening or liking tracks to build your collection.'}
          </p>
        </div>
      ) : (
        <div className="bg-[#181818] rounded-xl overflow-hidden border border-white/5">
          <div className="hidden md:grid grid-cols-[40px_1fr_1fr_90px_84px] gap-4 px-4 py-2.5 border-b border-white/5 text-xs text-[#727272] font-medium">
            <span className="text-center">#</span>
            <span>Title</span>
            <span>Album</span>
            <span className="text-right">
              <Clock className="w-3.5 h-3.5 inline" />
            </span>
            <span />
          </div>

          <div className="divide-y divide-white/5">
            {visibleTracks.map((track, idx) => {
              const isCurrent = currentTrack?.id === track.id;
              const isLiked = likedTrackIds.has(track.id);
              const isHidden = hiddenSet.has(track.id);

              return (
                <div
                  key={`${track.id}-${idx}`}
                  onClick={() =>
                    playTrack(track, visibleTracks, {
                      type: pl ? 'playlist' : route.view === 'album' ? 'album' : 'library',
                      label: resolved.title,
                      id: pl?.id,
                    })
                  }
                  className={`group grid grid-cols-[1fr_auto] md:grid-cols-[40px_1fr_1fr_90px_84px] items-center gap-3 md:gap-4 px-4 py-2.5 hover:bg-[#242424] transition-colors cursor-pointer ${
                    isHidden ? 'opacity-45' : ''
                  }`}
                >
                  <span className={`hidden md:block text-center text-xs font-mono tabular-nums ${isCurrent ? 'text-[#1DB954] font-bold' : 'text-[#727272]'}`}>
                    {idx + 1}
                  </span>

                  <div className="flex items-center gap-3 min-w-0">
                    <ArtworkImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="w-10 h-10" />
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold truncate ${isCurrent ? 'text-[#1DB954]' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate({ view: 'artist', artistName: track.artist });
                        }}
                        className="text-xs text-[#B3B3B3] hover:text-white hover:underline truncate block max-w-full cursor-pointer"
                      >
                        {track.artist}
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate({ view: 'album', albumName: track.album, artistName: track.artist });
                    }}
                    className="hidden md:block text-xs text-[#B3B3B3] hover:text-white hover:underline truncate text-left cursor-pointer"
                  >
                    {track.album}
                  </button>

                  <span className="hidden md:block text-xs font-mono tabular-nums text-[#B3B3B3] text-right">
                    {formatDuration(track.durationSec)}
                  </span>

                  <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => toggleLikeTrack(track)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
                      aria-label={isLiked ? 'Unlike' : 'Like'}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'fill-[#1DB954] text-[#1DB954]' : ''}`} />
                    </button>
                    {pl && (
                      <button
                        onClick={() => toggleHideTrackInPlaylist(pl.id, track.id)}
                        className="w-8 h-8 rounded-full hidden sm:flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
                        title={isHidden ? 'Unhide in playlist' : 'Hide in playlist'}
                        aria-label="Hide in playlist"
                      >
                        {isHidden ? <Eye className="w-3.5 h-3.5 text-amber-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    {pl && (
                      <button
                        onClick={() => removeTrackFromPlaylist(pl.id, track.id)}
                        className="w-8 h-8 rounded-full hidden sm:flex items-center justify-center text-[#B3B3B3] hover:text-red-400 cursor-pointer"
                        title="Remove from playlist"
                        aria-label="Remove from playlist"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => onOpenTrackMenu(track, pl?.id)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
                      aria-label="More options"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
