import React, { useState } from 'react';
import { Clock, Moon, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

interface SleepTimerModalProps {
  open: boolean;
  onClose: () => void;
}

const PRESETS = [5, 10, 15, 30, 45, 60];

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({ open, onClose }) => {
  const { sleepTimer, sleepRemainingSec, setSleepTimerMinutes } = usePlayer();
  const [customMin, setCustomMin] = useState('20');

  if (!open) return null;

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(customMin, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      setSleepTimerMinutes(parsed);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-sm bg-[#282828] border border-white/10 rounded-t-2xl md:rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Moon className="w-5 h-5 text-[#1DB954]" />
            <h3 className="text-base font-semibold text-white">Sleep Timer</h3>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close sleep timer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {sleepTimer.type !== 'off' && (
            <div className="flex items-center justify-between bg-[#1DB954]/15 border border-[#1DB954]/30 rounded-lg px-4 py-3">
              <div>
                <p className="text-xs text-[#1DB954] font-medium">Timer active</p>
                <p className="text-sm font-semibold text-white tabular-nums">
                  {sleepTimer.type === 'end_of_track'
                    ? 'Stop at end of current track'
                    : `Pausing in ${formatCountdown(sleepRemainingSec ?? 0)}`}
                </p>
              </div>
              <button
                onClick={() => {
                  setSleepTimerMinutes('off');
                  onClose();
                }}
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white cursor-pointer"
              >
                Turn off
              </button>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {PRESETS.map((min) => (
              <button
                key={min}
                onClick={() => {
                  setSleepTimerMinutes(min);
                  onClose();
                }}
                className="py-2.5 px-3 rounded-lg bg-[#181818] hover:bg-white/10 border border-white/5 text-sm font-medium text-white tabular-nums transition-colors cursor-pointer"
              >
                {min} min
              </button>
            ))}
          </div>

          <button
            onClick={() => {
              setSleepTimerMinutes('end_of_track');
              onClose();
            }}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
              sleepTimer.type === 'end_of_track'
                ? 'bg-[#1DB954]/20 border-[#1DB954] text-[#1DB954]'
                : 'bg-[#181818] border-white/5 text-white hover:bg-white/10'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Clock className="w-4 h-4" />
              End of track
            </span>
            <span className="text-xs text-[#B3B3B3]">Auto-pause</span>
          </button>

          <form onSubmit={handleCustomSubmit} className="pt-2 border-t border-white/10 space-y-2">
            <label className="block text-xs text-[#B3B3B3]">Custom duration (minutes)</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={240}
                value={customMin}
                onChange={(e) => setCustomMin(e.target.value)}
                className="flex-1 bg-[#181818] border border-white/10 rounded-lg px-3 py-2 text-sm text-white tabular-nums focus:outline-none focus:border-[#1DB954]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#1DB954] hover:bg-[#1ed760] text-black text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                Set Timer
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
