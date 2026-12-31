import React, { useCallback, useState } from 'react';
import {
  BarChart3,
  Clock,
  Heart,
  Home,
  Library,
  LogIn,
  PlusSquare,
  Search,
  Settings,
} from 'lucide-react';
import { AppRoute, Playlist, Track } from './types/music';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CloudLibraryProvider, useCloudLibrary } from './context/CloudLibraryContext';
import { PlayerProvider } from './context/PlayerContext';
import { HomeView } from './components/HomeView';
import { SearchView } from './components/SearchView';
import { LibraryView } from './components/LibraryView';
import { CollectionDetailView } from './components/CollectionDetailView';
import { SoundCapsuleView } from './components/SoundCapsuleView';
import { SettingsView } from './components/SettingsView';
import { NowPlayingBar } from './components/NowPlayingBar';
import { FullScreenPlayer } from './components/FullScreenPlayer';
import { TrackOptionsMenu } from './components/TrackOptionsMenu';
import { SleepTimerModal } from './components/SleepTimerModal';
import { PlaylistEditorModal } from './components/PlaylistEditorModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import {
  getPreferredLanguages,
  hasCompletedLanguageOnboarding,
  LanguageOnboardingModal,
} from './components/LanguageOnboardingModal';
import { ArtworkImage } from './components/ArtworkImage';
import {
  getActiveSeasonalEvent,
  getMsUntilNextSeasonalBoundary,
  getSeasonalLogoPath,
  SeasonalEvent,
  WinterYetiOverlay,
} from './components/WinterYetiOverlay';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';

function MusicStreamAppShell() {
  const { user, loginWithGoogle, playlists, likedSongs, createPlaylist, toastMessage } = useCloudLibrary();

  const [route, setRoute] = useState<AppRoute>({ view: 'home' });
  const [menuTrack, setMenuTrack] = useState<{ track: Track; playlistContextId?: string } | null>(null);
  const [season, setSeason] = useState<SeasonalEvent>(() => getActiveSeasonalEvent());

  // Automatically flip Winter -> New Year 2027 at exact midnight (00:00:00.000 Jan 1, 2027 local time)
  React.useEffect(() => {
    let timeoutId: number | null = null;
    const syncSeasonAttr = () => {
      const next = getActiveSeasonalEvent();
      setSeason(next);
      if (next === 'winter') {
        document.documentElement.setAttribute('data-winter', 'true');
        document.documentElement.setAttribute('data-season', 'winter');
      } else if (next === 'new-year') {
        document.documentElement.removeAttribute('data-winter');
        document.documentElement.setAttribute('data-season', 'new-year');
      } else {
        document.documentElement.removeAttribute('data-winter');
        document.documentElement.removeAttribute('data-season');
      }
      const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
      if (favicon) {
        favicon.href = next === 'none' ? '/favicon.svg' : getSeasonalLogoPath(next);
      }
      const msUntilNext = getMsUntilNextSeasonalBoundary();
      if (msUntilNext !== null) {
        timeoutId = window.setTimeout(syncSeasonAttr, Math.min(msUntilNext + 50, 3_600_000));
      }
    };
    syncSeasonAttr();
    const backupId = window.setInterval(syncSeasonAttr, 30_000);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.clearInterval(backupId);
    };
  }, []);
  const [sleepModalOpen, setSleepModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [showLanguageOnboarding, setShowLanguageOnboarding] = useState<boolean>(
    () => !hasCompletedLanguageOnboarding()
  );

  const handleCloseAllModals = useCallback(() => {
    if (shortcutsOpen) {
      setShortcutsOpen(false);
      return true;
    }
    if (sleepModalOpen) {
      setSleepModalOpen(false);
      return true;
    }
    if (editingPlaylist) {
      setEditingPlaylist(null);
      return true;
    }
    if (menuTrack) {
      setMenuTrack(null);
      return true;
    }
    return false;
  }, [shortcutsOpen, sleepModalOpen, editingPlaylist, menuTrack]);

  useKeyboardShortcuts({
    onNavigate: setRoute,
    onToggleShortcutsModal: useCallback(() => setShortcutsOpen((v) => !v), []),
    onCloseAllModals: handleCloseAllModals,
  });

  const handleQuickCreatePlaylist = async () => {
    const num = playlists.length + 1;
    const created = await createPlaylist(`My Playlist #${num}`);
    setRoute({ view: 'playlist', playlistId: created.id });
  };

  const isNavActive = (view: AppRoute['view']) => route.view === view;

  return (
    <div className="h-screen w-full flex flex-col bg-[#121212] text-white overflow-hidden">
      {/* Main Workspace: Desktop Left Sidebar + Content Viewport */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Left Sidebar */}
        <aside className="hidden md:flex flex-col w-64 bg-[#000000] border-r border-white/5 shrink-0 select-none">
          <div className="px-5 pt-5 pb-4">
            <button
              onClick={() => setRoute({ view: 'home' })}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <img
                src={getSeasonalLogoPath(season)}
                alt="Music Stream Pro"
                className={`w-9 h-9 rounded-lg shadow-lg shrink-0 ${
                  season === 'new-year'
                    ? 'shadow-[#F5C451]/35'
                    : season === 'winter'
                    ? 'shadow-[#38BDF8]/30'
                    : 'shadow-[#1DB954]/20'
                }`}
              />
              <span className="font-display text-base font-extrabold tracking-tight text-white whitespace-nowrap">
                Music Stream Pro
              </span>
            </button>
          </div>

          <nav className="px-3 space-y-1" aria-label="Primary navigation">
            <SidebarItem
              icon={<Home className="w-5 h-5" />}
              label="Home"
              active={isNavActive('home')}
              onClick={() => setRoute({ view: 'home' })}
            />
            <SidebarItem
              icon={<Search className="w-5 h-5" />}
              label="Search"
              active={isNavActive('search')}
              onClick={() => setRoute({ view: 'search' })}
            />
            <SidebarItem
              icon={<Library className="w-5 h-5" />}
              label="Your Library"
              active={isNavActive('library')}
              onClick={() => setRoute({ view: 'library' })}
            />
          </nav>

          <div className="px-3 mt-5 pt-4 border-t border-white/10 space-y-1">
            <SidebarItem
              icon={<PlusSquare className="w-5 h-5 text-[#1DB954]" />}
              label="Create Playlist"
              active={false}
              onClick={handleQuickCreatePlaylist}
            />
            <SidebarItem
              icon={<Heart className="w-5 h-5 text-indigo-400" />}
              label={`Liked Songs`}
              meta={`${likedSongs.length}`}
              active={isNavActive('liked')}
              onClick={() => setRoute({ view: 'liked' })}
            />
            <SidebarItem
              icon={<BarChart3 className="w-5 h-5 text-[#1DB954]" />}
              label="Sound Capsule"
              active={isNavActive('capsule')}
              onClick={() => setRoute({ view: 'capsule' })}
            />
            <SidebarItem
              icon={<Clock className="w-5 h-5" />}
              label="Recents"
              active={isNavActive('recents')}
              onClick={() => setRoute({ view: 'recents' })}
            />
          </div>

          {/* Scrollable User Playlists in Sidebar */}
          <div className="flex-1 overflow-y-auto px-3 mt-4 pt-3 border-t border-white/10 space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold text-[#727272]">Playlists</p>
            {playlists.map((pl) => {
              const active = route.view === 'playlist' && route.playlistId === pl.id;
              return (
                <button
                  key={pl.id}
                  onClick={() => setRoute({ view: 'playlist', playlistId: pl.id })}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-left transition-colors cursor-pointer ${
                    active ? 'bg-[#282828] text-white' : 'text-[#B3B3B3] hover:text-white hover:bg-[#181818]'
                  }`}
                >
                  <ArtworkImage src={pl.coverUrl} alt={pl.name} className="w-7 h-7" rounded="rounded-xs" />
                  <span className="text-xs font-medium truncate flex-1">{pl.name}</span>
                </button>
              );
            })}
          </div>

          {/* Sidebar Footer: Settings */}
          <div className="p-3 border-t border-white/10 space-y-2">
            <SidebarItem
              icon={<Settings className="w-5 h-5" />}
              label="Settings & Sync"
              active={isNavActive('settings')}
              onClick={() => setRoute({ view: 'settings' })}
            />
            <p className="px-3 text-[11px] text-[#727272]">
              Created by <span className="text-[#B3B3B3] font-medium">skhs4923s</span>
            </p>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0 bg-gradient-to-b from-[#1e1e1e] via-[#121212] to-[#121212]">
          {/* Clean Top Bar (3-zone contract: Context title / Quick Nav / Primary Account Action) */}
          <header className="h-14 md:h-16 px-4 sm:px-6 flex items-center justify-between gap-6 border-b border-white/5 bg-[#121212]/80 backdrop-blur-md shrink-0 z-20">
            {/* Brand on mobile / Section title on desktop */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={() => setRoute({ view: 'home' })}
                className="md:hidden flex items-center gap-2 text-white font-display font-extrabold text-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                <img
                  src={getSeasonalLogoPath(season)}
                  alt="Music Stream Pro"
                  className={`w-7 h-7 rounded-md shadow-md shrink-0 ${
                    season === 'new-year'
                      ? 'shadow-[#F5C451]/35'
                      : season === 'winter'
                      ? 'shadow-[#38BDF8]/30'
                      : 'shadow-[#1DB954]/20'
                  }`}
                />
                Music Stream Pro
              </button>
              <span className="hidden md:inline text-sm font-semibold text-[#B3B3B3] capitalize whitespace-nowrap">
                {route.view === 'capsule'
                  ? 'Sound Capsule'
                  : route.view === 'liked'
                  ? 'Liked Songs'
                  : route.view === 'playlist'
                  ? playlists.find((p) => p.id === route.playlistId)?.name || 'Playlist'
                  : route.view}
              </span>
            </div>

            {/* Right Primary Account / Cloud Sync Action */}
            <div className="flex items-center gap-3 shrink-0">
              {user ? (
                <button
                  onClick={() => setRoute({ view: 'settings' })}
                  className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1 rounded-full bg-[#282828] hover:bg-[#333333] transition-colors cursor-pointer"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account'}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-[#1DB954] text-black font-bold text-xs flex items-center justify-center">
                      {(user.displayName || user.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="text-xs font-semibold text-white max-w-[120px] truncate whitespace-nowrap">
                    {user.displayName?.split(' ')[0] || 'Account'}
                  </span>
                </button>
              ) : (
                <button
                  onClick={loginWithGoogle}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-white/90 text-black text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign in with Google
                </button>
              )}
            </div>
          </header>

          {/* Scrollable Route Content */}
          <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 pt-6 pb-36 md:pb-10">
            <div className="max-w-6xl mx-auto">
              {route.view === 'home' && (
                <HomeView
                  onNavigate={setRoute}
                  onOpenTrackMenu={(track) => setMenuTrack({ track })}
                />
              )}
              {route.view === 'search' && (
                <SearchView
                  initialQuery={route.initialQuery}
                  onNavigate={setRoute}
                  onOpenTrackMenu={(track) => setMenuTrack({ track })}
                />
              )}
              {route.view === 'library' && (
                <LibraryView
                  onNavigate={setRoute}
                  onEditPlaylist={(pl) => setEditingPlaylist(pl)}
                />
              )}
              {route.view === 'capsule' && <SoundCapsuleView onNavigate={setRoute} />}
              {route.view === 'settings' && <SettingsView onOpenShortcuts={() => setShortcutsOpen(true)} />}
              {(route.view === 'playlist' ||
                route.view === 'liked' ||
                route.view === 'recents' ||
                route.view === 'album' ||
                route.view === 'artist' ||
                route.view === 'radio') && (
                <CollectionDetailView
                  route={route}
                  onNavigate={setRoute}
                  onOpenTrackMenu={(track, playlistContextId) => setMenuTrack({ track, playlistContextId })}
                  onEditPlaylist={(pl) => setEditingPlaylist(pl)}
                />
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Persistent Desktop Now Playing Bar + Mobile Mini-Player */}
      <NowPlayingBar
        onOpenSleepTimer={() => setSleepModalOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-[#121212]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center z-40"
        aria-label="Mobile navigation"
      >
        <MobileNavBtn icon={<Home className="w-5 h-5" />} label="Home" active={isNavActive('home')} onClick={() => setRoute({ view: 'home' })} />
        <MobileNavBtn icon={<Search className="w-5 h-5" />} label="Search" active={isNavActive('search')} onClick={() => setRoute({ view: 'search' })} />
        <MobileNavBtn icon={<Library className="w-5 h-5" />} label="Library" active={isNavActive('library') || isNavActive('playlist') || isNavActive('liked')} onClick={() => setRoute({ view: 'library' })} />
        <MobileNavBtn icon={<BarChart3 className="w-5 h-5" />} label="Capsule" active={isNavActive('capsule')} onClick={() => setRoute({ view: 'capsule' })} />
        <MobileNavBtn icon={<Settings className="w-5 h-5" />} label="Settings" active={isNavActive('settings')} onClick={() => setRoute({ view: 'settings' })} />
      </nav>

      {/* Expandable Full-Screen Now Playing View */}
      <FullScreenPlayer
        onNavigate={setRoute}
        onOpenTrackMenu={(track) => setMenuTrack({ track })}
        onOpenSleepTimer={() => setSleepModalOpen(true)}
      />

      {/* Unified Track Options Menu */}
      <TrackOptionsMenu
        track={menuTrack?.track ?? null}
        playlistContextId={menuTrack?.playlistContextId}
        onClose={() => setMenuTrack(null)}
        onNavigate={setRoute}
        onOpenSleepTimer={() => setSleepModalOpen(true)}
      />

      {/* Sleep Timer Modal */}
      <SleepTimerModal open={sleepModalOpen} onClose={() => setSleepModalOpen(false)} />

      {/* Keyboard Shortcuts Cheat Sheet Modal */}
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* Custom Playlist Cover & Description Editor Modal */}
      <PlaylistEditorModal playlist={editingPlaylist} onClose={() => setEditingPlaylist(null)} />

      {/* First-Launch Preferred Music Language Picker (shown once) */}
      <LanguageOnboardingModal
        open={showLanguageOnboarding}
        initialLanguages={getPreferredLanguages()}
        onComplete={() => setShowLanguageOnboarding(false)}
      />

      {/* Interactive Winter Yeti Pet & Snowfall (auto-expires after Dec 31, 2026) */}
      <WinterYetiOverlay />

      {/* Clean Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 md:bottom-24 md:top-auto left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-full bg-[#1DB954] text-black text-xs font-bold shadow-2xl whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

const SidebarItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  meta?: string;
  active: boolean;
  onClick: () => void;
}> = ({ icon, label, meta, active, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-semibold transition-colors cursor-pointer ${
      active ? 'bg-[#282828] text-white' : 'text-[#B3B3B3] hover:text-white hover:bg-[#181818]'
    }`}
  >
    <span className="shrink-0">{icon}</span>
    <span className="truncate flex-1 text-left">{label}</span>
    {meta && <span className="text-xs font-mono tabular-nums text-[#727272]">{meta}</span>}
  </button>
);

const MobileNavBtn: React.FC<{
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}> = ({ icon, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
      active ? 'text-[#1DB954]' : 'text-[#B3B3B3]'
    }`}
  >
    {icon}
    <span className="text-[10px] font-medium tracking-tight">{label}</span>
  </button>
);

export default function App() {
  return (
    <ErrorBoundary>
      <CloudLibraryProvider>
        <PlayerProvider>
          <MusicStreamAppShell />
        </PlayerProvider>
      </CloudLibraryProvider>
    </ErrorBoundary>
  );
}
