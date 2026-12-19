import React, { useState } from 'react';
import {
  Clock,
  Heart,
  Keyboard,
  ListMusic,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { SPEED_PRESETS } from '../data/catalog';
import { ArtworkImage } from './ArtworkImage';

interface NowPlayingBarProps {
  onOpenSleepTimer: () => void;
  onOpenShortcuts: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const NowPlayingBar: React.FC<NowPlayingBarProps> = ({ onOpenSleepTimer, onOpenShortcuts }) => {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    playbackSpeed,
    shuffle,
    smartShuffle,
    repeat,
    sleepTimer,
    sleepRemainingSec,
    togglePlayPause,
    seekTo,
    skipBy,
    nextTrack,
    prevTrack,
    setVolume,
    toggleMute,
    setPlaybackSpeed,
    toggleShuffle,
    toggleSmartShuffle,
    cycleRepeat,
    setFullScreenOpen,
    setFullScreenTab,
  } = usePlayer();
  const { likedTrackIds, toggleLikeTrack } = useCloudLibrary();
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);

  if (!currentTrack) return null;

  const isLiked = likedTrackIds.has(currentTrack.id);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <>
      {/* Mobile Compact Mini-Player (sits directly above mobile bottom nav) */}
      <div
        onClick={() => {
          setFullScreenTab('artwork');
          setFullScreenOpen(true);
        }}
        className="md:hidden fixed bottom-16 left-2 right-2 z-30 rounded-lg bg-[#242424] border border-white/10 shadow-2xl overflow-hidden cursor-pointer"
      >
        <div className="flex items-center gap-3 px-2.5 py-2">
          <ArtworkImage
            src={currentTrack.artworkUrl}
            alt={currentTrack.title}
            accentColor={currentTrack.accentColor}
            className="w-10 h-10"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">{currentTrack.title}</p>
            <p className="text-[11px] text-[#B3B3B3] truncate">{currentTrack.artist}</p>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleLikeTrack(currentTrack);
            }}
            className="w-10 h-10 flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
            aria-label={isLiked ? 'Unlike track' : 'Like track'}
          >
            <Heart className={`w-4 h-4 ${isLiked ? 'fill-[#1DB954] text-[#1DB954]' : ''}`} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              togglePlayPause();
            }}
            className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shrink-0 cursor-pointer"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-black" /> : <Play className="w-4 h-4 fill-black ml-0.5" />}
          </button>
        </div>
        {/* Thin bottom progress indicator */}
        <div className="h-0.5 bg-white/10 w-full">
          <div className="h-full bg-[#1DB954]" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {/* Desktop Persistent Spotify Now Playing Bar */}
      <footer className="hidden md:grid grid-cols-[minmax(220px,30%)_1fr_minmax(240px,30%)] items-center gap-4 h-[88px] px-4 bg-[#181818] border-t border-white/10 shrink-0 z-30">
        {/* Left: Track Info + Like */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => {
              setFullScreenTab('artwork');
              setFullScreenOpen(true);
            }}
            className="group relative w-14 h-14 rounded-md overflow-hidden shrink-0 cursor-pointer"
            aria-label="Expand Now Playing"
          >
            <ArtworkImage
              src={currentTrack.artworkUrl}
              alt={currentTrack.title}
              accentColor={currentTrack.accentColor}
              className="w-14 h-14"
            />
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
              <Maximize2 className="w-4 h-4 text-white" />
            </div>
          </button>
          <div className="min-w-0 flex-1">
            <button
              onClick={() => {
                setFullScreenTab('artwork');
                setFullScreenOpen(true);
              }}
              className="text-sm font-semibold text-white hover:underline truncate block max-w-full text-left cursor-pointer"
            >
              {currentTrack.title}
            </button>
            <p className="text-xs text-[#B3B3B3] truncate mt-0.5">{currentTrack.artist}</p>
          </div>
          <button
            onClick={() => toggleLikeTrack(currentTrack)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white transition-colors shrink-0 cursor-pointer"
            aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          >
            <Heart className={`w-4 h-4 ${isLiked ? 'fill-[#1DB954] text-[#1DB954]' : ''}`} />
          </button>
        </div>

        {/* Center: Transport Controls + 15s Skips + Seek Bar */}
        <div className="flex flex-col items-center gap-1.5 max-w-xl w-full mx-auto">
          <div className="flex items-center gap-2 lg:gap-3">
            <button
              onClick={toggleShuffle}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                shuffle && !smartShuffle ? 'text-[#1DB954]' : 'text-[#B3B3B3] hover:text-white'
              }`}
              title="Shuffle (S)"
              aria-label="Toggle shuffle"
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              onClick={toggleSmartShuffle}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                smartShuffle ? 'text-[#1DB954] bg-[#1DB954]/15' : 'text-[#B3B3B3] hover:text-white'
              }`}
              title="Smart Shuffle (Shift+S)"
              aria-label="Toggle Smart Shuffle"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => skipBy(-15)}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white transition-colors cursor-pointer"
              title="Rewind 15s (Shift+←)"
              aria-label="Rewind 15 seconds"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={prevTrack}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white transition-colors cursor-pointer"
              title="Previous track (P or Ctrl+←)"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>
            <button
              onClick={togglePlayPause}
              className="w-9 h-9 rounded-full bg-white hover:scale-105 text-black flex items-center justify-center transition-transform cursor-pointer"
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-black" /> : <Play className="w-4 h-4 fill-black ml-0.5" />}
            </button>
            <button
              onClick={nextTrack}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white transition-colors cursor-pointer"
              title="Next track (N or Ctrl+→)"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
            <button
              onClick={() => skipBy(15)}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white transition-colors cursor-pointer"
              title="Forward 15s (Shift+→)"
              aria-label="Forward 15 seconds"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              onClick={cycleRepeat}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                repeat !== 'off' ? 'text-[#1DB954]' : 'text-[#B3B3B3] hover:text-white'
              }`}
              title={`Repeat: ${repeat} (R)`}
              aria-label="Cycle repeat mode"
            >
              {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          <div className="w-full flex items-center gap-2.5">
            <span className="text-[11px] font-mono tabular-nums text-[#B3B3B3] w-9 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.5}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => seekTo(Number(e.target.value))}
              className="msp-slider flex-1 h-3"
              style={{
                background: `linear-gradient(to right, #1DB954 ${progressPct}%, #4d4d4d ${progressPct}%)`,
                height: '4px',
                borderRadius: '9999px',
              }}
              aria-label="Seek track position"
            />
            <span className="text-[11px] font-mono tabular-nums text-[#B3B3B3] w-9">
              {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* Right: Lyrics, Queue, Speed, Sleep Timer, EQ, Volume, Expand */}
        <div className="flex items-center justify-end gap-1.5 relative">
          <button
            onClick={() => {
              setFullScreenTab('lyrics');
              setFullScreenOpen(true);
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
            title="Synced Karaoke Lyrics (Y)"
            aria-label="Open Lyrics"
          >
            <Mic2 className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setFullScreenTab('queue');
              setFullScreenOpen(true);
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
            title="Queue (Q)"
            aria-label="Open Queue"
          >
            <ListMusic className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setFullScreenTab('eq');
              setFullScreenOpen(true);
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
            title="Equalizer & Audio Engine"
            aria-label="Open Equalizer"
          >
            <Sliders className="w-4 h-4" />
          </button>

          {/* Playback Speed selector */}
          <div className="relative">
            <button
              onClick={() => setSpeedMenuOpen((v) => !v)}
              className={`px-2 h-7 rounded text-[11px] font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                playbackSpeed !== 1 ? 'bg-[#1DB954]/20 text-[#1DB954]' : 'text-[#B3B3B3] hover:text-white hover:bg-white/10'
              }`}
              title="Playback speed (0.5x–3.0x)"
            >
              {playbackSpeed}x
            </button>
            {speedMenuOpen && (
              <div className="absolute bottom-10 right-0 bg-[#282828] border border-white/10 rounded-lg shadow-2xl p-1.5 grid grid-cols-2 gap-1 w-32 z-50">
                {SPEED_PRESETS.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setPlaybackSpeed(s);
                      setSpeedMenuOpen(false);
                    }}
                    className={`px-2 py-1.5 rounded text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                      playbackSpeed === s ? 'bg-[#1DB954] text-black font-bold' : 'text-white hover:bg-white/10'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={onOpenSleepTimer}
            className={`h-8 px-1.5 rounded-full flex items-center gap-1 transition-colors cursor-pointer ${
              sleepTimer.type !== 'off' ? 'text-[#1DB954]' : 'text-[#B3B3B3] hover:text-white'
            }`}
            title="Sleep Timer"
            aria-label="Sleep Timer"
          >
            <Clock className="w-4 h-4" />
            {sleepTimer.type === 'countdown' && sleepRemainingSec !== null && (
              <span className="text-[10px] font-mono tabular-nums">
                {Math.ceil(sleepRemainingSec / 60)}m
              </span>
            )}
          </button>

          <div className="hidden xl:flex items-center gap-1.5 w-28 ml-1">
            <button
              onClick={toggleMute}
              className="text-[#B3B3B3] hover:text-white cursor-pointer"
              title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="msp-slider w-full"
              style={{
                background: `linear-gradient(to right, #1DB954 ${(isMuted ? 0 : volume) * 100}%, #4d4d4d ${(isMuted ? 0 : volume) * 100}%)`,
                height: '4px',
                borderRadius: '9999px',
              }}
              aria-label="Volume"
            />
          </div>

          <button
            onClick={onOpenShortcuts}
            className="hidden lg:flex w-8 h-8 rounded-full items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
          >
            <Keyboard className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setFullScreenTab('artwork');
              setFullScreenOpen(true);
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white cursor-pointer"
            title="Full-Screen Now Playing (F)"
            aria-label="Expand full screen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </>
  );
};
