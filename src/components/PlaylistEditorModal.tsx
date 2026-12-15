import React, { useEffect, useState } from 'react';
import { Folder, X } from 'lucide-react';
import { Playlist } from '../types/music';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { COVER_ART } from '../data/catalog';
import { ArtworkImage } from './ArtworkImage';

interface PlaylistEditorModalProps {
  playlist: Playlist | null;
  onClose: () => void;
}

const COVER_CHOICES = Object.entries(COVER_ART).map(([key, url]) => ({ key, url }));

export const PlaylistEditorModal: React.FC<PlaylistEditorModalProps> = ({ playlist, onClose }) => {
  const { folders, updatePlaylistMeta } = useCloudLibrary();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [folderId, setFolderId] = useState('');

  useEffect(() => {
    if (playlist) {
      setName(playlist.name);
      setDescription(playlist.description);
      setCoverUrl(playlist.coverUrl);
      setFolderId(playlist.folderId || '');
    }
  }, [playlist]);

  if (!playlist) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await updatePlaylistMeta(playlist.id, {
      name: name.trim(),
      description: description.trim(),
      coverUrl: coverUrl.trim() || playlist.coverUrl,
      folderId,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#282828] border border-white/10 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h3 className="text-lg font-bold text-white">Edit playlist details</h3>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          <div className="flex flex-col sm:flex-row gap-4">
            <ArtworkImage src={coverUrl} alt={name} className="w-36 h-36 mx-auto sm:mx-0 shadow-xl" rounded="rounded-lg" />
            <div className="flex-1 space-y-3">
              <div>
                <label className="block text-xs text-[#B3B3B3] mb-1">Playlist name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={120}
                  required
                  className="w-full bg-[#181818] border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#1DB954]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#B3B3B3] mb-1">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Add an optional description..."
                  className="w-full bg-[#181818] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-[#727272] focus:outline-none focus:border-[#1DB954] resize-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-[#B3B3B3]">Choose studio cover or enter image URL</label>
            <div className="grid grid-cols-6 gap-2">
              {COVER_CHOICES.map((c) => (
                <button
                  type="button"
                  key={c.key}
                  onClick={() => setCoverUrl(c.url)}
                  className={`relative rounded-md overflow-hidden aspect-square border-2 transition-transform cursor-pointer ${
                    coverUrl === c.url ? 'border-[#1DB954] scale-[1.03]' : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <ArtworkImage src={c.url} alt={c.key} className="w-full h-full" rounded="rounded-none" />
                </button>
              ))}
            </div>
            <input
              type="url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              maxLength={600}
              placeholder="https://..."
              className="w-full bg-[#181818] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-[#727272] focus:outline-none focus:border-[#1DB954]"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs text-[#B3B3B3] mb-1">
              <Folder className="w-3.5 h-3.5" />
              Playlist folder
            </label>
            <select
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full bg-[#181818] border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#1DB954]"
            >
              <option value="">No folder (Root library)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm font-medium text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-sm font-bold cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
