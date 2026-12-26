import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Clock,
  Heart,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AppRoute, Track } from '../types/music';
import { SPEED_PRESETS } from '../data/catalog';
import { usePlayer } from '../context/PlayerContext';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { ArtworkImage } from './ArtworkImage';
import { LyricsView } from './LyricsView';
import { AudioVisualizer, EqualizerPanel } from './AudioVisualizer';

interface FullScreenPlayerProps {
  onNavigate: (route: AppRoute) => void;
  onOpenTrackMenu: (track: Track) => void;
  onOpenSleepTimer: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const FullScreenPlayer: React.FC<FullScreenPlayerProps> = ({
  onNavigate,
  onOpenTrackMenu,
  onOpenSleepTimer,
}) => {
  const {
    currentTrack,
    playingFrom,
    activeEngine,
    isPlaying,
    currentTime,
    duration,
    playbackSpeed,
    shuffle,
    smartShuffle,
    repeat,
    sleepTimer,
    queue,
    queueIndex,
    isFullScreenOpen,
    fullScreenTab,
    setFullScreenOpen,
    setFullScreenTab,
    playTrack,
    togglePlayPause,
    seekTo,
    skipBy,
    nextTrack,
    prevTrack,
    setPlaybackSpeed,
    toggleShuffle,
    toggleSmartShuffle,
    cycleRepeat,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    startSongRadio,
  } = usePlayer();

  const { likedTrackIds, toggleLikeTrack, followedArtists, toggleFollowArtist, settings, updateSettings } =
    useCloudLibrary();

  if (!isFullScreenOpen || !currentTrack) return null;

  const isLiked = likedTrackIds.has(currentTrack.id);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const upcoming = queue.slice(queueIndex + 1);
  const credits = currentTrack.credits || {
    performedBy: [currentTrack.artist],
    writtenBy: [currentTrack.artist],
    producedBy: ['Studio Collective'],
    year: 2025,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col text-white overflow-hidden bg-[#121212]"
      style={{
        backgroundColor: '#121212',
        backgroundImage: `radial-gradient(circle at 25% 15%, ${currentTrack.accentColor}38 0%, #141414 52%, #121212 100%)`,
      }}
    >
      {/* Top Bar: Playing From + Current Track Header */}
      <header className="flex items-center justify-between gap-4 px-4 sm:px-8 py-4 border-b border-white/10 shrink-0">
        <button
          onClick={() => setFullScreenOpen(false)}
          className="w-10 h-10 rounded-full bg-black/35 hover:bg-black/55 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
          aria-label="Minimize Now Playing"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        <div className="flex items-center justify-center gap-3 sm:gap-4 min-w-0 flex-1">
          <div className="text-right min-w-0 hidden sm:block">
            <p className="text-[11px] font-semibold tracking-wider text-white/60">
              Playing from {playingFrom.type}
            </p>
            <p className="text-sm font-bold text-white truncate max-w-[200px]">{playingFrom.label}</p>
          </div>

          <span className="hidden sm:block h-7 w-px bg-white/20 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-2.5 min-w-0 text-left">
            <ArtworkImage
              src={currentTrack.artworkUrl}
              alt={currentTrack.title}
              className="w-9 h-9 shrink-0 ring-1 ring-white/15"
              rounded="rounded-md"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate max-w-[180px] sm:max-w-[260px]">
                {currentTrack.title}
              </p>
              <p className="text-[11px] font-medium text-white/65 truncate max-w-[180px] sm:max-w-[260px]">
                <span className="sm:hidden">{playingFrom.label} · </span>
                {currentTrack.artist}
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={() => onOpenTrackMenu(currentTrack)}
          className="w-10 h-10 rounded-full bg-black/35 hover:bg-black/55 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
          aria-label="Track options"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>
      </header>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center justify-center gap-1.5 px-4 pt-3 pb-2 shrink-0">
        {(
          [
            { id: 'artwork', label: 'Now Playing & Credits' },
            { id: 'lyrics', label: 'Lyrics' },
            { id: 'queue', label: `Queue (${upcoming.length})` },
            { id: 'eq', label: 'EQ & Audio' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFullScreenTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
              fullScreenTab === tab.id
                ? 'bg-white text-black border-white'
                : 'bg-[#1E1E1E]/95 text-white/90 border-white/15 hover:bg-[#2A2A2A] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Scrollable Stage */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-4">
        <div className="max-w-5xl mx-auto h-full">
          {fullScreenTab === 'artwork' && (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(280px,400px)_1fr] gap-8 items-start py-2">
              {/* Artwork & Visualizer */}
              <div className="space-y-4">
                <ArtworkImage
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  accentColor={currentTrack.accentColor}
                  className="w-full aspect-square shadow-2xl"
                  rounded="rounded-xl"
                />
                <AudioVisualizer accentColor={currentTrack.accentColor} height={58} />
                <div className="flex items-center justify-between text-xs text-white/65">
                  <span>Engine: {activeEngine === 'audius' ? 'Audius Web Audio' : 'YouTube IFrame'}</span>
                  <button
                    onClick={() => {
                      startSongRadio(currentTrack);
                      setFullScreenOpen(false);
                      onNavigate({ view: 'radio', seedTrack: currentTrack });
                    }}
                    className="inline-flex items-center gap-1 text-[#1DB954] hover:underline cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Go to Song Radio
                  </button>
                </div>
              </div>

              {/* Track Meta + Credits Card with Follow Buttons */}
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                      {currentTrack.title}
                    </h2>
                    <button
                      onClick={() => {
                        setFullScreenOpen(false);
                        onNavigate({ view: 'artist', artistName: currentTrack.artist });
                      }}
                      className="text-base text-white/75 hover:text-white hover:underline mt-1 block cursor-pointer"
                    >
                      {currentTrack.artist}
                    </button>
                    <button
                      onClick={() => {
                        setFullScreenOpen(false);
                        onNavigate({ view: 'album', albumName: currentTrack.album, artistName: currentTrack.artist });
                      }}
                      className="text-xs text-white/55 hover:text-white hover:underline mt-0.5 block cursor-pointer"
                    >
                      {currentTrack.album} · {currentTrack.genre}
                    </button>
                  </div>

                  <button
                    onClick={() => toggleLikeTrack(currentTrack)}
                    className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label={isLiked ? 'Remove from Liked Songs' : 'Like song'}
                  >
                    <Heart className={`w-5 h-5 ${isLiked ? 'fill-[#1DB954] text-[#1DB954]' : 'text-white'}`} />
                  </button>
                </div>

                {/* Credits Card */}
                <div className="bg-[#181818]/95 border border-white/12 rounded-xl p-5 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white">Credits</h3>
                    {credits.year && <span className="text-xs text-white/55 tabular-nums">{credits.year}</span>}
                  </div>

                  <div className="space-y-3">
                    {credits.performedBy.map((artistName) => {
                      const isFollowing = followedArtists.includes(artistName);
                      return (
                        <div key={artistName} className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <button
                              onClick={() => {
                                setFullScreenOpen(false);
                                onNavigate({ view: 'artist', artistName });
                              }}
                              className="text-sm font-semibold text-white hover:underline truncate block cursor-pointer"
                            >
                              {artistName}
                            </button>
                            <p className="text-xs text-white/60">Main Artist · Performer</p>
                          </div>
                          <button
                            onClick={() => toggleFollowArtist(artistName)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isFollowing
                                ? 'bg-[#1DB954]/20 text-[#1DB954] border border-[#1DB954]'
                                : 'bg-white/10 hover:bg-white/20 text-white'
                            }`}
                          >
                            {isFollowing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      );
                    })}

                    <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="text-white/55">Written by</p>
                        <p className="text-white font-medium mt-0.5">{credits.writtenBy.join(', ')}</p>
                      </div>
                      <div>
                        <p className="text-white/55">Produced by</p>
                        <p className="text-white font-medium mt-0.5">{credits.producedBy.join(', ')}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {fullScreenTab === 'lyrics' && (
            <div className="h-[calc(100vh-300px)] min-h-[360px] bg-[#181818]/95 border border-white/12 rounded-2xl p-4 sm:p-6 shadow-2xl">
              <LyricsView />
            </div>
          )}

          {fullScreenTab === 'queue' && (
            <div className="space-y-6 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">Now Playing & Queue</h3>
                  <p className="text-xs text-white/60">Reorder upcoming songs or toggle Endless Autoplay</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => updateSettings({ autoplay: !settings.autoplay })}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      settings.autoplay
                        ? 'bg-[#1DB954] text-black'
                        : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    Endless Autoplay: {settings.autoplay ? 'On' : 'Off'}
                  </button>
                  {upcoming.length > 0 && (
                    <button
                      onClick={clearUpcomingQueue}
                      className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                    >
                      Clear Queue
                    </button>
                  )}
                </div>
              </div>

              {/* Current Track */}
              <div className="bg-[#181818]/95 border border-[#1DB954]/35 rounded-xl p-3 flex items-center gap-3">
                <ArtworkImage src={currentTrack.artworkUrl} alt={currentTrack.title} className="w-12 h-12" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#1DB954]">Now Playing</p>
                  <p className="text-sm font-bold text-white truncate">{currentTrack.title}</p>
                  <p className="text-xs text-white/65 truncate">{currentTrack.artist}</p>
                </div>
              </div>

              {/* Up Next Reorderable List */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-white/65">Next in queue ({upcoming.length})</p>
                {upcoming.length === 0 ? (
                  <p className="text-sm text-white/60 py-6 text-center bg-black/25 rounded-xl">
                    Queue is empty. {settings.autoplay ? 'Endless Autoplay will queue similar tracks automatically.' : 'Add tracks from Search or Library.'}
                  </p>
                ) : (
                  <div className="divide-y divide-white/5 bg-black/30 rounded-xl overflow-hidden border border-white/5">
                    {upcoming.map((track, offset) => {
                      const actualIdx = queueIndex + 1 + offset;
                      return (
                        <div
                          key={`${track.id}-${actualIdx}`}
                          className="flex items-center gap-3 px-3 py-2.5 hover:bg-white/5 transition-colors"
                        >
                          <button
                            onClick={() => playTrack(track, queue, playingFrom)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <ArtworkImage src={track.artworkUrl} alt={track.title} className="w-10 h-10" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{track.title}</p>
                              <p className="text-xs text-white/60 truncate">{track.artist}</p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => moveQueueItem(actualIdx, Math.max(queueIndex + 1, actualIdx - 1))}
                              disabled={offset === 0}
                              className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                              aria-label="Move up in queue"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => moveQueueItem(actualIdx, Math.min(queue.length - 1, actualIdx + 1))}
                              disabled={actualIdx === queue.length - 1}
                              className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                              aria-label="Move down in queue"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => removeFromQueue(actualIdx)}
                              className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-red-400 hover:bg-white/10 cursor-pointer"
                              aria-label="Remove from queue"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {fullScreenTab === 'eq' && (
            <div className="max-w-xl mx-auto bg-[#181818]/95 border border-white/12 rounded-xl p-5 shadow-xl">
              <EqualizerPanel />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Full-Screen Transport Controls */}
      <div className="px-4 sm:px-8 py-4 bg-[#121212]/95 border-t border-white/12 shrink-0">
        <div className="max-w-3xl mx-auto space-y-3">
          {/* Seek Bar */}
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono tabular-nums text-white/70 w-10 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.5}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => seekTo(Number(e.target.value))}
              className="msp-slider flex-1"
              style={{
                background: `linear-gradient(to right, #1DB954 ${progressPct}%, rgba(255,255,255,0.22) ${progressPct}%)`,
                height: '5px',
                borderRadius: '9999px',
              }}
              aria-label="Seek track"
            />
            <span className="text-xs font-mono tabular-nums text-white/70 w-10">
              {formatTime(duration)}
            </span>
          </div>

          {/* Playback Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                onClick={toggleShuffle}
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                  shuffle && !smartShuffle ? 'text-[#1DB954]' : 'text-white/75 hover:text-white'
                }`}
                aria-label="Shuffle"
              >
                <Shuffle className="w-4 h-4" />
              </button>
              <button
                onClick={toggleSmartShuffle}
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                  smartShuffle ? 'text-[#1DB954] bg-[#1DB954]/15' : 'text-white/75 hover:text-white'
                }`}
                title="Smart Shuffle"
                aria-label="Smart Shuffle"
              >
                <Sparkles className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 sm:gap-4">
              <button
                onClick={() => skipBy(-15)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
                title="-15s"
                aria-label="Rewind 15 seconds"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                onClick={prevTrack}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:scale-105 transition-transform cursor-pointer"
                aria-label="Previous"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                onClick={togglePlayPause}
                className="w-13 h-13 rounded-full bg-white hover:scale-105 text-black flex items-center justify-center shadow-xl transition-transform cursor-pointer"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-6 h-6 fill-black" /> : <Play className="w-6 h-6 fill-black ml-0.5" />}
              </button>
              <button
                onClick={nextTrack}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:scale-105 transition-transform cursor-pointer"
                aria-label="Next"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
              <button
                onClick={() => skipBy(15)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
                title="+15s"
                aria-label="Forward 15 seconds"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={cycleRepeat}
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                  repeat !== 'off' ? 'text-[#1DB954]' : 'text-white/75 hover:text-white'
                }`}
                aria-label="Repeat"
              >
                {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
              </button>
              <button
                onClick={onOpenSleepTimer}
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                  sleepTimer.type !== 'off' ? 'text-[#1DB954]' : 'text-white/75 hover:text-white'
                }`}
                aria-label="Sleep Timer"
              >
                <Clock className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Speed Presets Bar */}
          <div className="flex items-center justify-center gap-1.5 overflow-x-auto pt-1">
            {SPEED_PRESETS.map((s) => (
              <button
                key={s}
                onClick={() => setPlaybackSpeed(s)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                  playbackSpeed === s
                    ? 'bg-[#1DB954] text-black font-bold'
                    : 'bg-white/10 text-white/75 hover:bg-white/20 hover:text-white'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
