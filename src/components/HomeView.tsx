import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, MoreHorizontal, Play, Radio } from 'lucide-react';
import { AppRoute, compactToTrack, Track } from '../types/music';
import { CURATED_TRACKS, DAILY_MIXES } from '../data/catalog';
import { prefetchTracks, searchMusicBackend } from '../services/musicApiService';
import { getPreferredLanguages } from './LanguageOnboardingModal';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkImage } from './ArtworkImage';

interface HomeViewProps {
  onNavigate: (route: AppRoute) => void;
  onOpenTrackMenu: (track: Track) => void;
}

type HomeFilter = 'All' | 'Music' | 'Focus' | 'Chill' | 'Workout';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate, onOpenTrackMenu }) => {
  const { history, playlists, hiddenTrackIds, tasteExcludedTrackIds } = useCloudLibrary();
  const { playTrack, currentTrack, isPlaying, audiusCatalog, startSongRadio } = usePlayer();
  const [filter, setFilter] = useState<HomeFilter>('All');
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>(() => getPreferredLanguages());
  const [languageTracks, setLanguageTracks] = useState<Track[]>([]);
  const [loadingLanguageTracks, setLoadingLanguageTracks] = useState(false);

  useEffect(() => {
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<string[]>).detail;
      setPreferredLanguages(Array.isArray(detail) ? detail : getPreferredLanguages());
    };
    window.addEventListener('msp:languages-updated', onUpdated);
    return () => window.removeEventListener('msp:languages-updated', onUpdated);
  }, []);

  useEffect(() => {
    if (preferredLanguages.length === 0) {
      setLanguageTracks([]);
      setLoadingLanguageTracks(false);
      return;
    }
    let cancelled = false;
    setLoadingLanguageTracks(true);
    Promise.all(
      preferredLanguages.slice(0, 3).map((lang) =>
        searchMusicBackend(`Top ${lang} Hits`, 'songs')
          .then((res) => res.tracks.slice(0, 8))
          .catch(() => [] as Track[])
      )
    )
      .then((lists) => {
        if (cancelled) return;
        const merged: Track[] = [];
        const seen = new Set<string>();
        const maxLen = Math.max(0, ...lists.map((l) => l.length));
        for (let i = 0; i < maxLen; i += 1) {
          for (const list of lists) {
            const t = list[i];
            if (!t) continue;
            const key = t.youtubeId || t.id;
            if (seen.has(key)) continue;
            seen.add(key);
            merged.push(t);
          }
        }
        const top = merged.slice(0, 12);
        setLanguageTracks(top);
        setLoadingLanguageTracks(false);
        prefetchTracks(top, 5);
      })
      .catch(() => {
        if (!cancelled) setLoadingLanguageTracks(false);
      });
    return () => {
      cancelled = true;
    };
  }, [preferredLanguages]);

  // Build 2-column Recently Played grid (6 items max)
  const recentlyPlayedItems = useMemo(() => {
    const seen = new Set<string>();
    const items: { id: string; title: string; subtitle: string; artworkUrl: string; accentColor: string; track?: Track; playlistId?: string }[] = [];

    // Include user's top playlists first if available
    playlists.slice(0, 2).forEach((pl) => {
      items.push({
        id: `pl_${pl.id}`,
        title: pl.name,
        subtitle: `Playlist · ${pl.tracks.length} songs`,
        artworkUrl: pl.coverUrl,
        accentColor: '#1DB954',
        playlistId: pl.id,
      });
    });

    for (const h of history) {
      if (items.length >= 6) break;
      if (seen.has(h.trackId) || hiddenTrackIds.includes(h.trackId)) continue;
      seen.add(h.trackId);
      const track = CURATED_TRACKS.find((t) => t.id === h.trackId) || compactToTrack({ ...h, id: h.trackId });
      items.push({
        id: h.entryId,
        title: track.title,
        subtitle: track.artist,
        artworkUrl: track.artworkUrl,
        accentColor: track.accentColor,
        track,
      });
    }

    // Fill remaining up to 6 with curated catalog tracks
    for (const t of CURATED_TRACKS) {
      if (items.length >= 6) break;
      if (seen.has(t.id) || hiddenTrackIds.includes(t.id)) continue;
      seen.add(t.id);
      items.push({
        id: t.id,
        title: t.title,
        subtitle: t.artist,
        artworkUrl: t.artworkUrl,
        accentColor: t.accentColor,
        track: t,
      });
    }
    return items;
  }, [history, playlists, hiddenTrackIds]);

  // Preload top visible tracks on Home (including first tracks of top playlists)
  useEffect(() => {
    const toPrefetch: Track[] = [];
    for (const item of recentlyPlayedItems) {
      if (item.track) toPrefetch.push(item.track);
    }
    for (const pl of playlists.slice(0, 2)) {
      for (const ct of pl.tracks.slice(0, 2)) {
        toPrefetch.push(compactToTrack(ct));
      }
    }
    if (toPrefetch.length > 0) {
      prefetchTracks(toPrefetch, 5);
    }
  }, [recentlyPlayedItems, playlists]);

  const filteredMixes = useMemo(() => {
    if (filter === 'All') return DAILY_MIXES;
    return DAILY_MIXES.filter((m) => m.category === filter);
  }, [filter]);

  // Jump Back In albums derived from catalog
  const jumpBackAlbums = useMemo(() => {
    const map = new Map<string, { album: string; artist: string; artworkUrl: string; accentColor: string; tracks: Track[] }>();
    for (const t of CURATED_TRACKS) {
      if (hiddenTrackIds.includes(t.id)) continue;
      if (!map.has(t.album)) {
        map.set(t.album, { album: t.album, artist: t.artist, artworkUrl: t.artworkUrl, accentColor: t.accentColor, tracks: [] });
      }
      map.get(t.album)!.tracks.push(t);
    }
    return Array.from(map.values());
  }, [hiddenTrackIds]);

  const visibleTracks = useMemo(
    () => CURATED_TRACKS.filter((t) => !hiddenTrackIds.includes(t.id)),
    [hiddenTrackIds]
  );

  return (
    <div className="space-y-8 pb-8">
      {/* Greeting + Interactive Quick-Filter Bar */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">{getGreeting()}</h1>
          <button
            onClick={() => onNavigate({ view: 'capsule' })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#282828] hover:bg-[#333333] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BarChart3 className="w-4 h-4 text-[#1DB954]" />
            Sound Capsule
          </button>
        </div>

        {/* Interactive quick-filter segmented buttons */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(['All', 'Music', 'Focus', 'Chill', 'Workout'] as HomeFilter[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab
                  ? 'bg-[#1DB954] text-black'
                  : 'bg-[#282828] text-white/90 hover:bg-[#343434]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Recently Played Grid */}
      <section aria-label="Recently played">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {recentlyPlayedItems.map((item) => {
            const isCurrent = item.track && currentTrack?.id === item.track.id;
            return (
              <div
                key={item.id}
                onClick={() => {
                  if (item.playlistId) {
                    onNavigate({ view: 'playlist', playlistId: item.playlistId });
                  } else if (item.track) {
                    playTrack(item.track, visibleTracks, { type: 'mix', label: 'Recently Played' });
                  }
                }}
                className="group relative flex items-center gap-3.5 bg-[#181818] hover:bg-[#282828] rounded-md overflow-hidden pr-3 transition-colors cursor-pointer"
              >
                <ArtworkImage
                  src={item.artworkUrl}
                  alt={item.title}
                  accentColor={item.accentColor}
                  className="w-14 h-14 sm:w-16 sm:h-16"
                  rounded="rounded-none"
                />
                <div className="min-w-0 flex-1 py-2">
                  <p className={`text-sm font-bold truncate ${isCurrent ? 'text-[#1DB954]' : 'text-white'}`}>
                    {item.title}
                  </p>
                  <p className="text-xs text-[#B3B3B3] truncate mt-0.5">{item.subtitle}</p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (item.playlistId) {
                      const pl = playlists.find((p) => p.id === item.playlistId);
                      if (pl && pl.tracks.length > 0) {
                        const list = pl.tracks.map(compactToTrack);
                        playTrack(list[0], list, { type: 'playlist', label: pl.name, id: pl.id });
                      } else {
                        onNavigate({ view: 'playlist', playlistId: item.playlistId });
                      }
                    } else if (item.track) {
                      playTrack(item.track, visibleTracks, { type: 'mix', label: 'Recently Played' });
                    }
                  }}
                  aria-label={`Play ${item.title}`}
                  className={`w-10 h-10 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow-lg transition-all shrink-0 cursor-pointer ${
                    isCurrent && isPlaying ? 'opacity-100 translate-y-0' : 'opacity-0 group-hover:opacity-100 translate-y-1 group-hover:translate-y-0'
                  }`}
                >
                  <Play className="w-4 h-4 fill-black ml-0.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Daily Mixes Carousel */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">Made For You</h2>
            <p className="text-xs text-[#B3B3B3] mt-0.5">
              Daily mixes tuned to your listening profile
              {tasteExcludedTrackIds.length > 0 ? ` · ${tasteExcludedTrackIds.length} excluded from taste` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredMixes.map((mix) => {
            const mixTracks = mix.trackIds
              .map((id) => CURATED_TRACKS.find((t) => t.id === id))
              .filter((t): t is Track => Boolean(t));
            return (
              <div
                key={mix.id}
                onClick={() => {
                  if (mixTracks[0]) {
                    playTrack(mixTracks[0], mixTracks, { type: 'mix', label: mix.title });
                  }
                }}
                className="group bg-[#181818] hover:bg-[#282828] rounded-lg p-3.5 transition-colors cursor-pointer flex flex-col"
              >
                <div className="relative aspect-square w-full mb-3.5 rounded-md overflow-hidden shadow-lg">
                  <ArtworkImage src={mix.artworkUrl} alt={mix.title} accentColor={mix.accentColor} className="w-full h-full" />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (mixTracks[0]) {
                        playTrack(mixTracks[0], mixTracks, { type: 'mix', label: mix.title });
                      }
                    }}
                    aria-label={`Play ${mix.title}`}
                    className="absolute bottom-2 right-2 w-11 h-11 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-black ml-0.5" />
                  </button>
                </div>
                <p className="text-sm font-bold text-white truncate">{mix.title}</p>
                <p className="text-xs text-[#B3B3B3] line-clamp-2 mt-1 leading-relaxed">{mix.subtitle}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Jump Back In Carousel (Albums) */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">Jump Back In</h2>
            <p className="text-xs text-[#B3B3B3] mt-0.5">Featured studio albums and multilingual karaoke sessions</p>
          </div>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-2 snap-x">
          {jumpBackAlbums.map((alb) => (
            <div
              key={alb.album}
              onClick={() => onNavigate({ view: 'album', albumName: alb.album, artistName: alb.artist })}
              className="group snap-start w-44 sm:w-48 shrink-0 bg-[#181818] hover:bg-[#282828] rounded-lg p-3.5 transition-colors cursor-pointer"
            >
              <div className="relative aspect-square w-full mb-3 rounded-md overflow-hidden shadow-md">
                <ArtworkImage src={alb.artworkUrl} alt={alb.album} accentColor={alb.accentColor} className="w-full h-full" />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (alb.tracks[0]) {
                      playTrack(alb.tracks[0], alb.tracks, { type: 'album', label: alb.album });
                    }
                  }}
                  aria-label={`Play album ${alb.album}`}
                  className="absolute bottom-2 right-2 w-11 h-11 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-black ml-0.5" />
                </button>
              </div>
              <p className="text-sm font-bold text-white truncate">{alb.album}</p>
              <p className="text-xs text-[#B3B3B3] truncate mt-1">
                {alb.artist} · {alb.tracks.length} tracks
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Language-Personalized Songs (from first-launch language picker) */}
      {preferredLanguages.length > 0 && (loadingLanguageTracks || languageTracks.length > 0) && (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-white">
              Picked for you · {preferredLanguages.join(', ')}
            </h2>
            <p className="text-xs text-[#B3B3B3] mt-0.5">
              Based on your preferred music languages
            </p>
          </div>
          {loadingLanguageTracks && languageTracks.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-16 rounded-lg bg-[#181818] animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {languageTracks.slice(0, 8).map((track) => {
                const isCurrent = currentTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    onClick={() =>
                      playTrack(track, languageTracks, {
                        type: 'mix',
                        label: `Picked for ${preferredLanguages.join(', ')}`,
                      })
                    }
                    className="group flex items-center gap-3 p-2.5 rounded-lg bg-[#181818] hover:bg-[#282828] transition-colors cursor-pointer"
                  >
                    <ArtworkImage
                      src={track.artworkUrl}
                      alt={track.title}
                      accentColor={track.accentColor}
                      className="w-12 h-12"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold truncate ${isCurrent ? 'text-[#1DB954]' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-xs text-[#B3B3B3] truncate">{track.artist}</p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        startSongRadio(track);
                      }}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-[#1DB954] hover:bg-white/10 transition-colors cursor-pointer"
                      title="Start Song Radio"
                      aria-label={`Start radio for ${track.title}`}
                    >
                      <Radio className="w-4 h-4" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTrackMenu(track);
                      }}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      aria-label={`Track options for ${track.title}`}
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

      {/* Direct Web Audio Streams via Audius Open Catalog */}
      {audiusCatalog.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-white">Trending Direct Web Audio (Audius)</h2>
              <p className="text-xs text-[#B3B3B3] mt-0.5">
                Full-length streams with live 5-band Equalizer and real-time FFT visualizer
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {audiusCatalog.slice(0, 6).map((track) => {
              const isCurrent = currentTrack?.id === track.id;
              return (
                <div
                  key={track.id}
                  onClick={() => playTrack(track, audiusCatalog, { type: 'mix', label: 'Audius Trending' })}
                  className="group flex items-center gap-3 p-2.5 rounded-lg bg-[#181818] hover:bg-[#282828] transition-colors cursor-pointer"
                >
                  <ArtworkImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="w-12 h-12" />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-semibold truncate ${isCurrent ? 'text-[#1DB954]' : 'text-white'}`}>
                      {track.title}
                    </p>
                    <p className="text-xs text-[#B3B3B3] truncate">
                      {track.artist} · {track.genre}
                    </p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      startSongRadio(track);
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-[#1DB954] hover:bg-white/10 transition-colors cursor-pointer"
                    title="Start Song Radio"
                    aria-label={`Start radio for ${track.title}`}
                  >
                    <Radio className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTrackMenu(track);
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label={`Track options for ${track.title}`}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
