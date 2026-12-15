import React, { useRef, useState } from 'react';
import {
  BarChart3,
  Clock,
  Disc3,
  Download,
  Folder,
  FolderPlus,
  Heart,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppRoute, compactToTrack, Playlist } from '../types/music';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkImage } from './ArtworkImage';

interface LibraryViewProps {
  onNavigate: (route: AppRoute) => void;
  onEditPlaylist: (playlist: Playlist) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({ onNavigate, onEditPlaylist }) => {
  const {
    playlists,
    folders,
    likedSongs,
    history,
    createPlaylist,
    deletePlaylist,
    createFolder,
    deleteFolder,
    importPlaylistFile,
    exportPlaylist,
    showToast,
  } = useCloudLibrary();
  const { playTrack } = usePlayer();

  const [tab, setTab] = useState<'all' | 'playlists' | 'folders'>('all');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewPlaylistInput, setShowNewPlaylistInput] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [showSpotifyInput, setShowSpotifyInput] = useState(false);
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [importingSpotify, setImportingSpotify] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const created = await importPlaylistFile(file);
      onNavigate({ view: 'playlist', playlistId: created.id });
    } catch {
      showToast('Could not parse playlist file. Use M3U, M3U8, JSON, or CSV.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const pl = await createPlaylist(newPlaylistName.trim());
    setNewPlaylistName('');
    setShowNewPlaylistInput(false);
    onNavigate({ view: 'playlist', playlistId: pl.id });
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await createFolder(newFolderName.trim());
    setNewFolderName('');
    setShowNewFolderInput(false);
  };

  const handleImportSpotify = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = spotifyUrl.trim();
    if (!url || importingSpotify) return;
    setImportingSpotify(true);
    try {
      const resp = await fetch(`/api/import-spotify?url=${encodeURIComponent(url)}`);
      const data = await resp.json();
      if (!resp.ok || !Array.isArray(data.tracks) || data.tracks.length === 0) {
        throw new Error(data.error || 'No tracks found in Spotify playlist');
      }
      const created = await createPlaylist(data.name || 'Spotify Playlist', 'Imported from Spotify', data.tracks);
      setSpotifyUrl('');
      setShowSpotifyInput(false);
      showToast(`Imported "${created.name}" (${data.tracks.length} tracks)`);
      onNavigate({ view: 'playlist', playlistId: created.id });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not import Spotify playlist (make sure it is public).');
    } finally {
      setImportingSpotify(false);
    }
  };

  const rootPlaylists = playlists.filter((p) => !p.folderId);

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Your Library</h1>
          <p className="text-xs text-[#B3B3B3] mt-0.5 tabular-nums">
            {playlists.length} playlists · {folders.length} folders · {likedSongs.length} liked songs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowNewPlaylistInput((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Playlist
          </button>
          <button
            onClick={() => setShowNewFolderInput((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            New Folder
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#1DB954]" />
            Import M3U / JSON / CSV
          </button>
          <button
            onClick={() => setShowSpotifyInput((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#282828] hover:bg-[#343434] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Disc3 className="w-4 h-4 text-[#1DB954]" />
            Import from Spotify
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".m3u,.m3u8,.json,.csv"
            onChange={handleImportChange}
            className="hidden"
          />
        </div>
      </div>

      {/* Inline create forms */}
      {showNewPlaylistInput && (
        <form onSubmit={handleCreatePlaylist} className="flex gap-2 max-w-md bg-[#181818] p-3 rounded-xl border border-white/10">
          <input
            type="text"
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            placeholder="Playlist name..."
            maxLength={120}
            autoFocus
            className="flex-1 bg-[#121212] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-[#727272] focus:outline-none focus:border-[#1DB954]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold cursor-pointer"
          >
            Create
          </button>
        </form>
      )}

      {showNewFolderInput && (
        <form onSubmit={handleCreateFolder} className="flex gap-2 max-w-md bg-[#181818] p-3 rounded-xl border border-white/10">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name (e.g. Road Trips, Chill)..."
            maxLength={80}
            autoFocus
            className="flex-1 bg-[#121212] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-[#727272] focus:outline-none focus:border-[#1DB954]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-white text-black text-xs font-bold cursor-pointer"
          >
            Add Folder
          </button>
        </form>
      )}

      {showSpotifyInput && (
        <form onSubmit={handleImportSpotify} className="flex flex-wrap gap-2 max-w-xl bg-[#181818] p-3 rounded-xl border border-white/10">
          <input
            type="url"
            value={spotifyUrl}
            onChange={(e) => setSpotifyUrl(e.target.value)}
            placeholder="Paste public Spotify playlist URL (https://open.spotify.com/playlist/...)..."
            autoFocus
            className="flex-1 min-w-[220px] bg-[#121212] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-[#727272] focus:outline-none focus:border-[#1DB954]"
          />
          <button
            type="submit"
            disabled={importingSpotify || !spotifyUrl.trim()}
            className="px-4 py-2 rounded-lg bg-[#1DB954] hover:bg-[#1ed760] disabled:opacity-50 text-black text-xs font-bold cursor-pointer"
          >
            {importingSpotify ? 'Importing...' : 'Import Spotify'}
          </button>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2">
        {(['all', 'playlists', 'folders'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${
              tab === t ? 'bg-white text-black' : 'bg-[#282828] text-white hover:bg-[#343434]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Pinned Library Collections: Liked Songs, Recents, Sound Capsule */}
      {tab === 'all' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            onClick={() => onNavigate({ view: 'liked' })}
            className="group relative flex items-center gap-4 p-4 rounded-xl bg-gradient-to-br from-indigo-700/80 via-indigo-900/50 to-[#181818] hover:brightness-110 transition-all text-left cursor-pointer"
          >
            <div className="w-14 h-14 rounded-lg bg-gradient-to-br from-indigo-400 to-emerald-300 flex items-center justify-center shrink-0 shadow-lg">
              <Heart className="w-7 h-7 fill-white text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold text-white">Liked Songs</p>
              <p className="text-xs text-white/75 tabular-nums mt-0.5">{likedSongs.length} saved tracks · Heart+ bulk-like</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate({ view: 'recents' })}
            className="group flex items-center gap-4 p-4 rounded-xl bg-[#181818] hover:bg-[#282828] transition-colors text-left cursor-pointer"
          >
            <div className="w-14 h-14 rounded-lg bg-[#282828] flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6 text-[#1DB954]" />
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold text-white">Recents</p>
              <p className="text-xs text-[#B3B3B3] tabular-nums mt-0.5">{history.length} played tracks</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate({ view: 'capsule' })}
            className="group flex items-center gap-4 p-4 rounded-xl bg-[#181818] hover:bg-[#282828] transition-colors text-left cursor-pointer"
          >
            <div className="w-14 h-14 rounded-lg bg-[#282828] flex items-center justify-center shrink-0">
              <BarChart3 className="w-6 h-6 text-[#1DB954]" />
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold text-white">Sound Capsule</p>
              <p className="text-xs text-[#B3B3B3] mt-0.5">Monthly Rewind & listening stats</p>
            </div>
          </button>
        </div>
      )}

      {/* Playlist Folders */}
      {(tab === 'all' || tab === 'folders') && folders.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-white">Playlist Folders</h2>
          <div className="space-y-4">
            {folders.map((folder) => {
              const folderPlaylists = playlists.filter((p) => p.folderId === folder.id);
              return (
                <div key={folder.id} className="bg-[#181818] rounded-xl p-4 space-y-3 border border-white/5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Folder className="w-5 h-5 text-[#1DB954]" />
                      <h3 className="text-base font-bold text-white">{folder.name}</h3>
                      <span className="text-xs text-[#727272] tabular-nums">· {folderPlaylists.length} playlists</span>
                    </div>
                    <button
                      onClick={() => deleteFolder(folder.id)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#727272] hover:text-red-400 hover:bg-white/10 cursor-pointer"
                      aria-label={`Delete folder ${folder.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {folderPlaylists.length === 0 ? (
                    <p className="text-xs text-[#727272]">
                      Empty folder — open any playlist&apos;s Edit modal to move it into &ldquo;{folder.name}&rdquo;.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {folderPlaylists.map((pl) => (
                        <PlaylistCard
                          key={pl.id}
                          playlist={pl}
                          onOpen={() => onNavigate({ view: 'playlist', playlistId: pl.id })}
                          onPlay={() => {
                            if (pl.tracks.length > 0) {
                              const list = pl.tracks.map(compactToTrack);
                              playTrack(list[0], list, { type: 'playlist', label: pl.name, id: pl.id });
                            }
                          }}
                          onEdit={() => onEditPlaylist(pl)}
                          onDelete={() => deletePlaylist(pl.id)}
                          onExport={(fmt) => exportPlaylist(pl, fmt)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Root Playlists */}
      {(tab === 'all' || tab === 'playlists') && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-white">Playlists</h2>
          {rootPlaylists.length === 0 ? (
            <div className="bg-[#181818] rounded-xl p-8 text-center space-y-2 border border-white/5">
              <p className="text-sm font-semibold text-white">No playlists here yet</p>
              <p className="text-xs text-[#B3B3B3]">Create a new playlist or import an M3U, JSON, or CSV file from Android.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {rootPlaylists.map((pl) => (
                <PlaylistCard
                  key={pl.id}
                  playlist={pl}
                  onOpen={() => onNavigate({ view: 'playlist', playlistId: pl.id })}
                  onPlay={() => {
                    if (pl.tracks.length > 0) {
                      const list = pl.tracks.map(compactToTrack);
                      playTrack(list[0], list, { type: 'playlist', label: pl.name, id: pl.id });
                    }
                  }}
                  onEdit={() => onEditPlaylist(pl)}
                  onDelete={() => deletePlaylist(pl.id)}
                  onExport={(fmt) => exportPlaylist(pl, fmt)}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

const PlaylistCard: React.FC<{
  playlist: Playlist;
  onOpen: () => void;
  onPlay: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onExport: (format: 'm3u' | 'json' | 'csv') => void;
}> = ({ playlist, onOpen, onPlay, onEdit, onDelete, onExport }) => (
  <div
    onClick={onOpen}
    className="group bg-[#181818] hover:bg-[#242424] rounded-xl p-3.5 transition-colors cursor-pointer flex flex-col gap-3 border border-white/5"
  >
    <div className="flex items-center gap-3.5">
      <div className="relative w-16 h-16 shrink-0">
        <ArtworkImage src={playlist.coverUrl} alt={playlist.name} className="w-16 h-16" />
        <button
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          aria-label={`Play ${playlist.name}`}
          className="absolute inset-0 m-auto w-9 h-9 rounded-full bg-[#1DB954] text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg cursor-pointer"
        >
          <Play className="w-4 h-4 fill-black ml-0.5" />
        </button>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-white truncate">{playlist.name}</p>
        <p className="text-xs text-[#B3B3B3] line-clamp-1 mt-0.5">{playlist.description || 'Personal playlist'}</p>
        <p className="text-[11px] text-[#727272] tabular-nums mt-1">
          {playlist.tracks.length} songs
          {playlist.excludeFromTaste ? ' · Excluded from taste' : ''}
        </p>
      </div>
    </div>

    <div
      className="flex items-center justify-between pt-2 border-t border-white/5 text-xs"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1">
        <button
          onClick={() => onExport('m3u')}
          className="px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-[#B3B3B3] hover:text-white inline-flex items-center gap-1 cursor-pointer"
          title="Export M3U8"
        >
          <Download className="w-3 h-3" />
          M3U
        </button>
        <button
          onClick={() => onExport('json')}
          className="px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-[#B3B3B3] hover:text-white cursor-pointer"
          title="Export Android-compatible JSON"
        >
          JSON
        </button>
        <button
          onClick={() => onExport('csv')}
          className="px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-[#B3B3B3] hover:text-white cursor-pointer"
          title="Export CSV"
        >
          CSV
        </button>
      </div>
      <div className="flex items-center gap-1">
        <button
          onClick={onEdit}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 cursor-pointer"
          aria-label={`Edit ${playlist.name}`}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onDelete}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-red-400 hover:bg-white/10 cursor-pointer"
          aria-label={`Delete ${playlist.name}`}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </div>
);
