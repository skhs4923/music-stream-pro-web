import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutItem {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Playback',
    items: [
      { keys: ['Space'], label: 'Play / Pause' },
      { keys: ['←', '→'], label: 'Seek backward / forward 5s' },
      { keys: ['Shift', '← / →'], label: 'Skip backward / forward 15s' },
      { keys: ['Ctrl / ⌘', '→'], label: 'Next track (or N)' },
      { keys: ['Ctrl / ⌘', '←'], label: 'Previous track (or P)' },
      { keys: ['S'], label: 'Toggle Shuffle' },
      { keys: ['Shift', 'S'], label: 'Toggle Smart Shuffle' },
      { keys: ['R'], label: 'Cycle Repeat (Off / All / One)' },
    ],
  },
  {
    title: 'Volume & Track',
    items: [
      { keys: ['Ctrl / ⌘', '↑'], label: 'Volume up (or +)' },
      { keys: ['Ctrl / ⌘', '↓'], label: 'Volume down (or -)' },
      { keys: ['M'], label: 'Mute / Unmute' },
      { keys: ['L'], label: 'Like / Unlike current song' },
    ],
  },
  {
    title: 'Navigation & Views',
    items: [
      { keys: ['/'], label: 'Search (or Ctrl / ⌘ + K)' },
      { keys: ['F'], label: 'Toggle Full-Screen Player' },
      { keys: ['Y'], label: 'Toggle Synced Lyrics' },
      { keys: ['Q'], label: 'Toggle Queue' },
      { keys: ['?'], label: 'Show Keyboard Shortcuts' },
      { keys: ['Esc'], label: 'Close modal or exit Full-Screen' },
    ],
  },
];

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-[#181818] border border-white/10 shadow-2xl p-6 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1DB954]/15 flex items-center justify-center shrink-0">
              <Keyboard className="w-5 h-5 text-[#1DB954]" />
            </div>
            <div>
              <h2 id="keyboard-shortcuts-title" className="text-lg font-extrabold text-white tracking-tight">
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-[#B3B3B3]">
                Control playback, volume, and navigation without leaving your keyboard
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Close keyboard shortcuts"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {SHORTCUT_GROUPS.map((group) => (
            <div
              key={group.title}
              className={`space-y-3 ${group.title === 'Playback' ? 'md:col-span-2' : ''}`}
            >
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#1DB954]">
                {group.title}
              </h3>
              <div
                className={`divide-y divide-white/5 bg-[#121212] rounded-xl border border-white/5 px-3.5 ${
                  group.title === 'Playback' ? 'md:grid md:grid-cols-2 md:gap-x-6 md:divide-y-0' : ''
                }`}
              >
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className={`flex items-center justify-between gap-3 py-2.5 ${
                      group.title === 'Playback' ? 'border-b border-white/5 md:last:border-b-0 md:[&:nth-last-child(2)]:border-b-0' : ''
                    }`}
                  >
                    <span className="text-xs text-[#E5E5E5]">{item.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k}>
                          {idx > 0 && <span className="text-[10px] text-[#727272]">+</span>}
                          <kbd className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded bg-[#282828] border border-white/15 text-[11px] font-mono font-semibold text-white whitespace-nowrap shadow-xs">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-[#727272] text-center">
          Shortcuts are automatically paused while typing in search or text inputs. Press{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#282828] border border-white/15 font-mono text-[#B3B3B3]">Esc</kbd>{' '}
          to close.
        </p>
      </div>
    </div>
  );
};
