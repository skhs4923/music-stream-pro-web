import { useEffect } from 'react';
import { AppRoute } from '../types/music';
import { usePlayer } from '../context/PlayerContext';
import { useCloudLibrary } from '../context/CloudLibraryContext';

interface UseKeyboardShortcutsOptions {
  onNavigate: (route: AppRoute) => void;
  onToggleShortcutsModal: () => void;
  onCloseAllModals: () => boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return type !== 'button' && type !== 'submit' && type !== 'checkbox' && type !== 'radio' && type !== 'range';
  }
  return false;
}

function isRangeInput(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type === 'range';
}

function focusSearchInput() {
  window.setTimeout(() => {
    const el = document.getElementById('msp-search-input');
    if (el instanceof HTMLInputElement) {
      el.focus();
      el.select();
    }
  }, 40);
}

export function useKeyboardShortcuts({
  onNavigate,
  onToggleShortcutsModal,
  onCloseAllModals,
}: UseKeyboardShortcutsOptions): void {
  const {
    currentTrack,
    volume,
    isMuted,
    isFullScreenOpen,
    fullScreenTab,
    togglePlayPause,
    skipBy,
    nextTrack,
    prevTrack,
    setVolume,
    toggleMute,
    toggleShuffle,
    toggleSmartShuffle,
    cycleRepeat,
    setFullScreenOpen,
    setFullScreenTab,
  } = usePlayer();
  const { toggleLikeTrack, showToast } = useCloudLibrary();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const hasMod = e.metaKey || e.ctrlKey;
      const key = e.key;
      const lower = key.toLowerCase();
      const target = e.target;

      // Global Escape: close active modals/menus, blur inputs, or exit full-screen player
      if (key === 'Escape') {
        if (onCloseAllModals()) {
          e.preventDefault();
          return;
        }
        if (target instanceof HTMLElement && isEditableTarget(target)) {
          target.blur();
          return;
        }
        if (isFullScreenOpen) {
          e.preventDefault();
          setFullScreenOpen(false);
        }
        return;
      }

      // Ctrl/Cmd + K -> Focus Search from anywhere
      if (hasMod && !e.shiftKey && !e.altKey && lower === 'k') {
        e.preventDefault();
        setFullScreenOpen(false);
        onNavigate({ view: 'search' });
        focusSearchInput();
        return;
      }

      // Ctrl/Cmd + / -> Toggle Keyboard Shortcuts guide from anywhere
      if (hasMod && key === '/') {
        e.preventDefault();
        onToggleShortcutsModal();
        return;
      }

      // Allow Ctrl/Cmd + Arrow keys (Spotify desktop style) outside text inputs
      const editing = isEditableTarget(target);
      if (editing) return;

      if (hasMod && !e.altKey) {
        if (key === 'ArrowRight') {
          e.preventDefault();
          nextTrack();
          return;
        }
        if (key === 'ArrowLeft') {
          e.preventDefault();
          prevTrack();
          return;
        }
        if (key === 'ArrowUp') {
          e.preventDefault();
          const nextVol = Math.min(1, Math.round((volume + 0.1) * 100) / 100);
          setVolume(nextVol);
          showToast(`Volume ${Math.round(nextVol * 100)}%`);
          return;
        }
        if (key === 'ArrowDown') {
          e.preventDefault();
          const nextVol = Math.max(0, Math.round((volume - 0.1) * 100) / 100);
          setVolume(nextVol);
          showToast(`Volume ${Math.round(nextVol * 100)}%`);
          return;
        }
        return;
      }

      if (e.altKey) return;

      // Space: Play / Pause (let buttons/links keep native Space activation)
      if (e.code === 'Space' || key === ' ') {
        if (target instanceof HTMLElement && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
          return;
        }
        e.preventDefault();
        togglePlayPause();
        return;
      }

      // Arrow Left / Right: Seek 5s (or 15s with Shift), unless adjusting a slider
      if (key === 'ArrowRight' && !isRangeInput(target)) {
        e.preventDefault();
        skipBy(e.shiftKey ? 15 : 5);
        return;
      }
      if (key === 'ArrowLeft' && !isRangeInput(target)) {
        e.preventDefault();
        skipBy(e.shiftKey ? -15 : -5);
        return;
      }

      // Shortcuts modal: ?
      if (key === '?') {
        e.preventDefault();
        onToggleShortcutsModal();
        return;
      }

      // Search: /
      if (key === '/') {
        e.preventDefault();
        setFullScreenOpen(false);
        onNavigate({ view: 'search' });
        focusSearchInput();
        return;
      }

      // Volume up/down with + / = and -
      if (key === '+' || key === '=') {
        e.preventDefault();
        const nextVol = Math.min(1, Math.round((volume + 0.1) * 100) / 100);
        setVolume(nextVol);
        showToast(`Volume ${Math.round(nextVol * 100)}%`);
        return;
      }
      if (key === '-' || key === '_') {
        e.preventDefault();
        const nextVol = Math.max(0, Math.round((volume - 0.1) * 100) / 100);
        setVolume(nextVol);
        showToast(`Volume ${Math.round(nextVol * 100)}%`);
        return;
      }

      // Single-letter player & view controls
      switch (lower) {
        case 'm': {
          e.preventDefault();
          const willMute = !isMuted;
          toggleMute();
          showToast(willMute ? 'Muted' : `Unmuted (${Math.round(volume * 100)}%)`);
          break;
        }
        case 's': {
          e.preventDefault();
          if (e.shiftKey) {
            toggleSmartShuffle();
          } else {
            toggleShuffle();
          }
          break;
        }
        case 'r': {
          e.preventDefault();
          cycleRepeat();
          break;
        }
        case 'n': {
          e.preventDefault();
          nextTrack();
          break;
        }
        case 'p': {
          e.preventDefault();
          prevTrack();
          break;
        }
        case 'l': {
          if (currentTrack) {
            e.preventDefault();
            toggleLikeTrack(currentTrack);
          }
          break;
        }
        case 'f': {
          if (currentTrack) {
            e.preventDefault();
            setFullScreenOpen(!isFullScreenOpen);
          }
          break;
        }
        case 'q': {
          if (currentTrack) {
            e.preventDefault();
            if (isFullScreenOpen && fullScreenTab === 'queue') {
              setFullScreenOpen(false);
            } else {
              setFullScreenTab('queue');
              setFullScreenOpen(true);
            }
          }
          break;
        }
        case 'y': {
          if (currentTrack) {
            e.preventDefault();
            if (isFullScreenOpen && fullScreenTab === 'lyrics') {
              setFullScreenOpen(false);
            } else {
              setFullScreenTab('lyrics');
              setFullScreenOpen(true);
            }
          }
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentTrack,
    volume,
    isMuted,
    isFullScreenOpen,
    fullScreenTab,
    togglePlayPause,
    skipBy,
    nextTrack,
    prevTrack,
    setVolume,
    toggleMute,
    toggleShuffle,
    toggleSmartShuffle,
    cycleRepeat,
    toggleLikeTrack,
    setFullScreenOpen,
    setFullScreenTab,
    onNavigate,
    onToggleShortcutsModal,
    onCloseAllModals,
    showToast,
  ]);
}
