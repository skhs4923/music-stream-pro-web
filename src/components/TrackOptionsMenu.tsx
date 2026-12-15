import React, { useState } from 'react';
import {
  Clock,
  Disc,
  EyeOff,
  Heart,
  ListMusic,
  ListPlus,
  Mic2,
  Plus,
  Radio,
  Share2,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { AppRoute, Track } from '../types/music';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkImage } from './ArtworkImage';

interface TrackOptionsMenuProps {
  track: Track | null;
  playlistContextId?: string;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenSleepTimer: () => void;
}

export const TrackOptionsMenu: React.FC<TrackOptionsMenuProps> = ({
  track,
  playlistContextId,
  onClose,
  onNavigate,
  onOpenSleepTimer,
}) => {
  const {
    playlists,
    likedTrackIds,
    hiddenTrackIds,
    tasteExcludedTrackIds,
    toggleLikeTrack,
    addTrackToPlaylist,
    createPlaylist,
    toggleHideTrackInPlaylist,
    toggleHideTrackGlobal,
    toggleExcludeTrackFromTaste,
    showToast,
  } = useCloudLibrary();

  const { addToQueue, playNextInQueue, startSongRadio, playTrack, setFullScreenOpen, setFullScreenTab } = usePlayer();

  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [newPlName, setNewPlName] = useState('');

  if (!track) return null;

  const isLiked = likedTrackIds.has(track.id);
  const currentPlaylist = playlistContextId ? playlists.find((p) => p.id === playlistContextId) : null;
  const isHiddenInPlaylist = currentPlaylist ? currentPlaylist.hiddenTrackIds.includes(track.id) : false;
  const isHiddenGlobally = hiddenTrackIds.includes(track.id);
  const isTasteExcluded = tasteExcludedTrackIds.includes(track.id);

  const handleShare = async () => {
    const shareText = `Listening to "${track.title}" by ${track.artist} on Music Stream Pro`;
    try {
      await navigator.clipboard.writeText(shareText);
      showToast('Track link & details copied to clipboard');
    } catch {
      showToast(shareText);
    }
    onClose();
  };

  const handleOpenLyrics = () => {
    playTrack(track);
    setFullScreenTab('lyrics');
    setFullScreenOpen(true);
    onClose();
  };

  const handleQuickCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlName.trim()) return;
    await createPlaylist(newPlName.trim(), '', [track]);
    setNewPlName('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-md bg-[#282828] border border-white/10 rounded-t-2xl md:rounded-xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with track artwork */}
        <div className="flex items-center gap-3 p-4 border-b border-white/10 bg-[#1f1f1f]">
          <ArtworkImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="w-12 h-12" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{track.title}</p>
            <p className="text-xs text-[#B3B3B3] truncate">
              {track.artist} · {track.album}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close options"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto py-2">
          {showPlaylistPicker ? (
            <div className="px-4 py-2 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#B3B3B3]">Add to playlist</span>
                <button
                  onClick={() => setShowPlaylistPicker(false)}
                  className="text-xs text-[#1DB954] hover:underline cursor-pointer"
                >
                  Back
                </button>
              </div>
              <form onSubmit={handleQuickCreateAndAdd} className="flex gap-2">
                <input
                  type="text"
                  value={newPlName}
                  onChange={(e) => setNewPlName(e.target.value)}
                  placeholder="New playlist name..."
                  maxLength={120}
                  className="flex-1 bg-[#181818] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-[#727272] focus:outline-none focus:border-[#1DB954]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Create
                </button>
              </form>
              <div className="space-y-1 max-h-60 overflow-y-auto">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={async () => {
                      await addTrackToPlaylist(pl.id, track);
                      onClose();
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-white/10 text-left transition-colors cursor-pointer"
                  >
                    <ArtworkImage src={pl.coverUrl} alt={pl.name} className="w-9 h-9" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{pl.name}</p>
                      <p className="text-xs text-[#B3B3B3] tabular-nums">{pl.tracks.length} songs</p>
                    </div>
                    <Plus className="w-4 h-4 text-[#B3B3B3]" />
                  </button>
                ))}
                {playlists.length === 0 && (
                  <p className="text-xs text-[#727272] py-4 text-center">No playlists yet. Create one above.</p>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              <div className="py-1">
                <MenuRow
                  icon={<Heart className={`w-4 h-4 ${isLiked ? 'fill-[#1DB954] text-[#1DB954]' : ''}`} />}
                  label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                  onClick={() => {
                    toggleLikeTrack(track);
                    onClose();
                  }}
                />
                <MenuRow
                  icon={<ListPlus className="w-4 h-4" />}
                  label="Add to playlist"
                  onClick={() => setShowPlaylistPicker(true)}
                />
                <MenuRow
                  icon={<ListMusic className="w-4 h-4" />}
                  label="Add to queue"
                  onClick={() => {
                    addToQueue(track);
                    onClose();
                  }}
                />
                <MenuRow
                  icon={<Plus className="w-4 h-4" />}
                  label="Play next"
                  onClick={() => {
                    playNextInQueue(track);
                    onClose();
                  }}
                />
              </div>

              <div className="py-1">
                <MenuRow icon={<Mic2 className="w-4 h-4" />} label="View synced lyrics" onClick={handleOpenLyrics} />
                <MenuRow
                  icon={<Radio className="w-4 h-4" />}
                  label="Go to song radio"
                  onClick={() => {
                    startSongRadio(track);
                    onNavigate({ view: 'radio', seedTrack: track });
                    onClose();
                  }}
                />
                <MenuRow
                  icon={<Disc className="w-4 h-4" />}
                  label={`Go to album · ${track.album}`}
                  onClick={() => {
                    onNavigate({ view: 'album', albumName: track.album, artistName: track.artist });
                    onClose();
                  }}
                />
                <MenuRow
                  icon={<User className="w-4 h-4" />}
                  label={`Go to artist · ${track.artist}`}
                  onClick={() => {
                    onNavigate({ view: 'artist', artistName: track.artist });
                    onClose();
                  }}
                />
              </div>

              <div className="py-1">
                {playlistContextId ? (
                  <MenuRow
                    icon={<EyeOff className="w-4 h-4" />}
                    label={isHiddenInPlaylist ? 'Unhide in this playlist' : 'Hide in this playlist'}
                    onClick={() => {
                      toggleHideTrackInPlaylist(playlistContextId, track.id);
                      onClose();
                    }}
                  />
                ) : (
                  <MenuRow
                    icon={<EyeOff className="w-4 h-4" />}
                    label={isHiddenGlobally ? 'Unhide track' : 'Hide track'}
                    onClick={() => {
                      toggleHideTrackGlobal(track.id);
                      onClose();
                    }}
                  />
                )}
                <MenuRow
                  icon={<Sparkles className={`w-4 h-4 ${isTasteExcluded ? 'text-amber-400' : ''}`} />}
                  label={isTasteExcluded ? 'Include in taste profile' : 'Exclude from taste profile'}
                  onClick={() => {
                    toggleExcludeTrackFromTaste(track.id);
                    onClose();
                  }}
                />
                <MenuRow
                  icon={<Clock className="w-4 h-4" />}
                  label="Sleep timer"
                  onClick={() => {
                    onClose();
                    onOpenSleepTimer();
                  }}
                />
                <MenuRow icon={<Share2 className="w-4 h-4" />} label="Share track" onClick={handleShare} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const MenuRow: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void }> = ({
  icon,
  label,
  onClick,
}) => (
  <button
    onClick={onClick}
    className="w-full flex items-center gap-3.5 px-4 py-3 text-sm text-white/90 hover:bg-white/10 hover:text-white transition-colors text-left cursor-pointer"
  >
    <span className="text-[#B3B3B3] shrink-0">{icon}</span>
    <span className="truncate">{label}</span>
  </button>
);
