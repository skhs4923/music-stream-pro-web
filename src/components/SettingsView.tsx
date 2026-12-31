import React from 'react';
import { Cloud, Eye, Keyboard, LogIn, LogOut, Sliders, Sparkles } from 'lucide-react';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import {
  getActiveSeasonalEvent,
  getMsUntilNextSeasonalBoundary,
  getSeasonalLogoPath,
  SeasonalEvent,
} from './WinterYetiOverlay';
import { CURATED_TRACKS } from '../data/catalog';
import { EqualizerPanel } from './AudioVisualizer';

interface SettingsViewProps {
  onOpenShortcuts?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onOpenShortcuts }) => {
  const [season, setSeason] = React.useState<SeasonalEvent>(() => getActiveSeasonalEvent());

  React.useEffect(() => {
    let timeoutId: number | null = null;
    const sync = () => {
      setSeason(getActiveSeasonalEvent());
      const ms = getMsUntilNextSeasonalBoundary();
      if (ms !== null) {
        timeoutId = window.setTimeout(sync, Math.min(ms + 50, 3_600_000));
      }
    };
    sync();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, []);

  const {
    user,
    loginWithGoogle,
    logout,
    settings,
    updateSettings,
    hiddenTrackIds,
    tasteExcludedTrackIds,
    toggleHideTrackGlobal,
    toggleExcludeTrackFromTaste,
    playlists,
    toggleExcludePlaylistFromTaste,
  } = useCloudLibrary();

  const excludedPlaylists = playlists.filter((p) => p.excludeFromTaste);

  const resolveTrackLabel = (id: string) => {
    const found = CURATED_TRACKS.find((t) => t.id === id);
    return found ? `${found.title} — ${found.artist}` : id;
  };

  return (
    <div className="space-y-8 pb-8 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Settings & Cloud Sync</h1>
        <p className="text-xs text-[#B3B3B3] mt-1">
          Manage your Firebase cloud linkage, audio playback preferences, equalizer, and taste profile exclusions
        </p>
      </div>

      {/* Cloud Account Linkage */}
      <section className="bg-[#181818] border border-white/5 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[#1DB954]/15 flex items-center justify-center shrink-0 overflow-hidden">
            {user?.photoURL ? (
              <img src={user.photoURL} alt={user.displayName || 'User'} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <Cloud className="w-6 h-6 text-[#1DB954]" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate">
              {user ? user.displayName || 'Signed in with Google' : 'Local Guest Mode'}
            </p>
            <p className="text-xs text-[#B3B3B3] truncate">
              {user
                ? `${user.email} · Synced via Firebase Firestore across devices`
                : 'Sign in with Google to sync playlists, liked songs, history, hidden tracks, and settings across devices'}
            </p>
          </div>
        </div>

        {user ? (
          <button
            onClick={logout}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#282828] hover:bg-[#343434] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        ) : (
          <button
            onClick={loginWithGoogle}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Sign in with Google
          </button>
        )}
      </section>

      {/* Playback & Lyrics Preferences */}
      <section className="bg-[#181818] border border-white/5 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#1DB954]" />
          <h2 className="text-base font-bold text-white">Playback & Lyrics</h2>
        </div>

        <div className="divide-y divide-white/5">
          <ToggleRow
            title="Endless Autoplay"
            description="Automatically queue similar tracks when your album or playlist finishes."
            checked={settings.autoplay}
            onChange={(v) => updateSettings({ autoplay: v })}
          />
          <ToggleRow
            title="Smart Shuffle"
            description="Weave fresh recommendations into your queue while respecting taste exclusions."
            checked={settings.smartShuffle}
            onChange={(v) => updateSettings({ smartShuffle: v })}
          />
          <ToggleRow
            title="Romanize Lyrics (EN) by Default"
            description="Show phonetic English spelling automatically for Japanese, Korean, Cyrillic, and Greek lyrics."
            checked={settings.romanizeLyrics}
            onChange={(v) => updateSettings({ romanizeLyrics: v })}
          />
          <ToggleRow
            title="Prefer Audius Direct Web Audio Engine"
            description="Route playback through Web Audio API for 5-band Equalizer and live FFT visualizer whenever available."
            checked={settings.preferAudiusEngine}
            onChange={(v) => updateSettings({ preferAudiusEngine: v })}
          />
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-white">Crossfade duration</p>
              <p className="text-xs text-[#B3B3B3]">Smoothly blend between consecutive tracks</p>
            </div>
            <div className="flex items-center gap-3 w-44">
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={settings.crossfadeSec}
                onChange={(e) => updateSettings({ crossfadeSec: Number(e.target.value) })}
                className="flex-1 accent-[#1DB954] cursor-pointer"
              />
              <span className="text-xs font-mono tabular-nums text-white w-8 text-right">
                {settings.crossfadeSec}s
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Equalizer & Engine */}
      <section className="bg-[#181818] border border-white/5 rounded-xl p-5">
        <EqualizerPanel />
      </section>

      {/* Hidden Tracks & Taste Profile Exclusions */}
      <section className="bg-[#181818] border border-white/5 rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#1DB954]" />
          <h2 className="text-base font-bold text-white">Taste Profile Exclusions & Hidden Tracks</h2>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-[#B3B3B3]">
            Excluded from Taste Profile ({tasteExcludedTrackIds.length} tracks · {excludedPlaylists.length} playlists)
          </h3>
          {tasteExcludedTrackIds.length === 0 && excludedPlaylists.length === 0 ? (
            <p className="text-xs text-[#727272]">
              No tracks or playlists excluded yet. Use any track&apos;s options menu or playlist toolbar to exclude items from recommendations and Sound Capsule stats.
            </p>
          ) : (
            <div className="space-y-1.5">
              {excludedPlaylists.map((pl) => (
                <div key={pl.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#121212] text-xs">
                  <span className="text-white truncate">Playlist: {pl.name}</span>
                  <button
                    onClick={() => toggleExcludePlaylistFromTaste(pl.id)}
                    className="text-[#1DB954] hover:underline font-semibold ml-3 shrink-0 cursor-pointer"
                  >
                    Re-include
                  </button>
                </div>
              ))}
              {tasteExcludedTrackIds.map((id) => (
                <div key={id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#121212] text-xs">
                  <span className="text-white truncate">{resolveTrackLabel(id)}</span>
                  <button
                    onClick={() => toggleExcludeTrackFromTaste(id)}
                    className="text-[#1DB954] hover:underline font-semibold ml-3 shrink-0 cursor-pointer"
                  >
                    Re-include
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 pt-3 border-t border-white/5">
          <h3 className="text-xs font-semibold text-[#B3B3B3]">Globally Hidden Tracks ({hiddenTrackIds.length})</h3>
          {hiddenTrackIds.length === 0 ? (
            <p className="text-xs text-[#727272]">No hidden tracks.</p>
          ) : (
            <div className="space-y-1.5">
              {hiddenTrackIds.map((id) => (
                <div key={id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#121212] text-xs">
                  <span className="text-white truncate">{resolveTrackLabel(id)}</span>
                  <button
                    onClick={() => toggleHideTrackGlobal(id)}
                    className="inline-flex items-center gap-1 text-[#1DB954] hover:underline font-semibold ml-3 shrink-0 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Unhide
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Keyboard Shortcuts */}
      {onOpenShortcuts && (
        <section className="bg-[#181818] border border-white/5 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1DB954]/15 flex items-center justify-center shrink-0">
              <Keyboard className="w-5 h-5 text-[#1DB954]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Keyboard Shortcuts</h2>
              <p className="text-xs text-[#B3B3B3]">
                Play/pause (<kbd className="font-mono text-white">Space</kbd>), seek (<kbd className="font-mono text-white">←/→</kbd>), search (<kbd className="font-mono text-white">/</kbd>), and more
              </p>
            </div>
          </div>
          <button
            onClick={onOpenShortcuts}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[#282828] hover:bg-[#343434] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            View Shortcuts
            <kbd className="px-1.5 py-0.5 rounded bg-[#181818] border border-white/15 font-mono text-[10px] text-[#B3B3B3]">?</kbd>
          </button>
        </section>
      )}

      {/* About */}
      <section className="bg-[#181818] border border-white/5 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <img
            src={getSeasonalLogoPath(season)}
            alt="Music Stream Pro"
            className="w-8 h-8 rounded-lg shrink-0"
          />
          <div>
            <p className="text-sm font-bold text-white">
              Music Stream Pro{' '}
              <span
                className={`text-xs font-medium ${
                  season === 'new-year'
                    ? 'text-[#FDE68A]'
                    : season === 'winter'
                    ? 'text-[#7DD3FC]'
                    : 'text-[#1DB954]'
                }`}
              >
                v2.1.0
              </span>
            </p>
            <p className="text-xs text-[#B3B3B3]">Created by <span className="text-white font-semibold">skhs4923s</span></p>
          </div>
        </div>
      </section>
    </div>
  );
};

const ToggleRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ title, description, checked, onChange }) => (
  <div className="py-3.5 flex items-center justify-between gap-4">
    <div className="min-w-0">
      <p className="text-sm font-medium text-white">{title}</p>
      <p className="text-xs text-[#B3B3B3] mt-0.5">{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
        checked ? 'bg-[#1DB954]' : 'bg-[#3e3e3e]'
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);
