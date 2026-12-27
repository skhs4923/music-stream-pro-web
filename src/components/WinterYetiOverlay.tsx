import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '../context/PlayerContext';

// Active automatically through December 31, 2026 (23:59:59 local time)
const WINTER_END_MS = new Date(2026, 11, 31, 23, 59, 59, 999).getTime();
const YETI_POS_KEY = 'music_stream_pro_yeti_pos_v1';
const YETI_HIDDEN_KEY = 'music_stream_pro_yeti_hidden_v1';

export function isWinterThemeActive(nowMs = Date.now()): boolean {
  return nowMs <= WINTER_END_MS;
}

type YetiMood = 'idle' | 'happy' | 'dance' | 'treat' | 'sleepy' | 'love';

const TAP_QUOTES = [
  'Vibing! 🎵',
  'Chilly beats! ❄️',
  'Banger alert!',
  '*happy yeti wiggle*',
  'Stay cozy! ☕',
  'Snow dance!',
  'More bass! 🔊',
];

interface SnowflakeSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
  driftPx: number;
}

function buildSnowflakes(count: number): SnowflakeSpec[] {
  const list: SnowflakeSpec[] = [];
  for (let i = 0; i < count; i++) {
    // Deterministic pseudo-random distribution so snowflakes don't jump across re-renders
    const seed = (i + 1) * 9301 + 49297;
    const r1 = (seed % 233280) / 233280;
    const r2 = ((seed * 7) % 233280) / 233280;
    const r3 = ((seed * 13) % 233280) / 233280;
    list.push({
      id: i,
      leftPct: Math.round(r1 * 1000) / 10,
      sizePx: 3 + Math.round(r2 * 4),
      durationSec: 8 + Math.round(r3 * 10),
      delaySec: -Math.round(r2 * 14),
      opacity: 0.25 + r3 * 0.45,
      driftPx: Math.round((r1 - 0.5) * 44),
    });
  }
  return list;
}

export const WinterYetiOverlay: React.FC = () => {
  const { isPlaying, currentTrack } = usePlayer();
  const [winterActive, setWinterActive] = useState<boolean>(() => isWinterThemeActive());
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [isHidden, setIsHidden] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(YETI_HIDDEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mood, setMood] = useState<YetiMood>('idle');
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [heartsBurst, setHeartsBurst] = useState<number>(0);

  // Position anchored from bottom-right as viewport offsets (right, bottom)
  const [pos, setPos] = useState<{ right: number; bottom: number }>(() => {
    try {
      const raw = window.localStorage.getItem(YETI_POS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { right?: number; bottom?: number };
        if (typeof parsed.right === 'number' && typeof parsed.bottom === 'number') {
          return {
            right: Math.max(12, Math.min(window.innerWidth - 96, parsed.right)),
            bottom: Math.max(84, Math.min(window.innerHeight - 120, parsed.bottom)),
          };
        }
      }
    } catch {
      // ignore
    }
    return { right: 20, bottom: 112 };
  });

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startRight: number;
    startBottom: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, startRight: 20, startBottom: 112 });
  const moodTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const quoteIdxRef = useRef(0);

  const snowflakes = useMemo(() => buildSnowflakes(24), []);

  // Recheck winter expiry periodically so it cleanly turns off after Dec 31, 2026
  useEffect(() => {
    const id = window.setInterval(() => {
      setWinterActive(isWinterThemeActive());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const flashMood = useCallback((nextMood: YetiMood, text?: string, durationMs = 2400) => {
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    setMood(nextMood);
    if (text) setBubbleText(text);
    moodTimerRef.current = window.setTimeout(() => {
      setMood('idle');
    }, durationMs);
    if (text) {
      bubbleTimerRef.current = window.setTimeout(() => {
        setBubbleText(null);
      }, durationMs);
    }
  }, []);

  // Gentle greeting when a new track starts while playing
  const prevTrackIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!currentTrack?.id || !isPlaying) return;
    if (prevTrackIdRef.current && prevTrackIdRef.current !== currentTrack.id) {
      flashMood('happy', 'Ooh, next jam! 🎧', 2200);
    }
    prevTrackIdRef.current = currentTrack.id;
  }, [currentTrack?.id, isPlaying, flashMood]);

  // Become sleepy if paused for 30s
  useEffect(() => {
    if (isPlaying) {
      if (mood === 'sleepy') setMood('idle');
      return;
    }
    const id = window.setTimeout(() => {
      setMood((m) => (m === 'idle' ? 'sleepy' : m));
    }, 30_000);
    return () => window.clearTimeout(id);
  }, [isPlaying, mood]);

  useEffect(() => {
    return () => {
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  const saveHidden = (hidden: boolean) => {
    setIsHidden(hidden);
    setMenuOpen(false);
    try {
      window.localStorage.setItem(YETI_HIDDEN_KEY, hidden ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleTapYeti = () => {
    const quote = TAP_QUOTES[quoteIdxRef.current % TAP_QUOTES.length];
    quoteIdxRef.current++;
    setHeartsBurst((c) => c + 1);
    flashMood('happy', quote, 2200);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-yeti-control]')) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startRight: pos.right,
      startBottom: pos.bottom,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    const nextRight = Math.max(10, Math.min(window.innerWidth - 94, dragRef.current.startRight - dx));
    const nextBottom = Math.max(78, Math.min(window.innerHeight - 110, dragRef.current.startBottom - dy));
    setPos({ right: nextRight, bottom: nextBottom });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (wasDrag) {
      try {
        window.localStorage.setItem(YETI_POS_KEY, JSON.stringify(pos));
      } catch {
        // ignore
      }
    } else {
      handleTapYeti();
    }
  };

  const effectiveMood: YetiMood = mood;
  const isDancing = effectiveMood === 'dance';
  const isHappy = effectiveMood === 'happy' || effectiveMood === 'love';
  const isTreat = effectiveMood === 'treat';
  const isSleepy = effectiveMood === 'sleepy' && !isPlaying;

  return (
    <>
      {/* Gentle Winter Snowfall (runs only through Dec 31, 2026) */}
      {winterActive && snowEnabled && (
        <div
          className="fixed inset-0 pointer-events-none z-[55] overflow-hidden"
          aria-hidden="true"
        >
          {snowflakes.map((flake) => (
            <span
              key={flake.id}
              className="msp-snowflake"
              style={{
                left: `${flake.leftPct}%`,
                width: `${flake.sizePx}px`,
                height: `${flake.sizePx}px`,
                opacity: flake.opacity,
                animationDuration: `${flake.durationSec}s`,
                animationDelay: `${flake.delaySec}s`,
                ['--msp-drift' as string]: `${flake.driftPx}px`,
              }}
            />
          ))}
        </div>
      )}

      {/* Tucked Yeti Restore Button */}
      {isHidden ? (
        <button
          onClick={() => saveHidden(false)}
          title="Wake up Yeti pet"
          aria-label="Show Yeti pet"
          style={{ right: 16, bottom: 108 }}
          className="fixed z-[60] w-11 h-11 rounded-full bg-[#132638]/95 border border-[#7DD3FC]/40 shadow-lg flex items-center justify-center text-lg hover:scale-105 transition-transform cursor-pointer"
        >
          ❄️
        </button>
      ) : (
        <div
          style={{ right: `${pos.right}px`, bottom: `${pos.bottom}px` }}
          className="fixed z-[60] select-none touch-none flex flex-col items-center"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenuOpen((o) => !o);
          }}
        >
          {/* Tiny reaction speech bubble */}
          {bubbleText && (
            <div className="mb-1.5 px-2.5 py-1 rounded-full bg-[#0F2233]/95 border border-[#7DD3FC]/45 text-[11px] font-semibold text-[#E8F7FF] shadow-md whitespace-nowrap msp-yeti-pop pointer-events-none">
              {bubbleText}
            </div>
          )}

          {/* Mini interaction menu */}
          {menuOpen && (
            <div className="mb-2 p-2 rounded-2xl bg-[#0F2233]/95 border border-[#7DD3FC]/35 shadow-2xl flex flex-col gap-1 min-w-[144px]">
              <button
                data-yeti-control
                onClick={() => {
                  setMenuOpen(false);
                  setHeartsBurst((c) => c + 1);
                  flashMood('love', 'Yay, pets! 💙', 2400);
                }}
                className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                👋 Pet Yeti
              </button>
              <button
                data-yeti-control
                onClick={() => {
                  setMenuOpen(false);
                  flashMood('treat', 'Warm cocoa! ☕', 2800);
                }}
                className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                ☕ Give Cocoa
              </button>
              <button
                data-yeti-control
                onClick={() => {
                  setMenuOpen(false);
                  flashMood('dance', 'Woohoo! 🕺❄️', 2800);
                }}
                className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                🕺 Snow Dance
              </button>
              {winterActive && (
                <button
                  data-yeti-control
                  onClick={() => {
                    setSnowEnabled((s) => !s);
                    setMenuOpen(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-[#BAE6FD] hover:bg-white/10 cursor-pointer"
                >
                  ❄️ Snow: {snowEnabled ? 'On' : 'Off'}
                </button>
              )}
              <button
                data-yeti-control
                onClick={() => saveHidden(true)}
                className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-white/70 hover:bg-white/10 cursor-pointer"
              >
                😴 Hide Pet
              </button>
            </div>
          )}

          {/* Animated Yeti Sprite + Mini Menu Trigger */}
          <div className="relative group cursor-grab active:cursor-grabbing">
            {/* Floating music notes while playing */}
            {isPlaying && (
              <div className="absolute -top-4 left-1/2 -translate-x-1/2 pointer-events-none flex gap-2">
                <span className="msp-note text-[#7DD3FC] text-xs font-bold">♪</span>
                <span className="msp-note msp-note-delay text-[#1DB954] text-xs font-bold">♫</span>
              </div>
            )}

            {/* Sleepy zZz */}
            {isSleepy && (
              <span className="absolute -top-3 right-0 pointer-events-none text-[11px] font-bold text-[#BAE6FD] msp-zzz">
                zZ
              </span>
            )}

            {/* Sparkle/heart burst on tap */}
            {heartsBurst > 0 && (
              <span
                key={heartsBurst}
                className="absolute -top-5 left-1/2 -translate-x-1/2 pointer-events-none text-sm msp-burst"
              >
                {effectiveMood === 'love' ? '💙' : '✨'}
              </span>
            )}

            {/* Small menu toggle dot */}
            <button
              data-yeti-control
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((o) => !o);
              }}
              title="Yeti options"
              aria-label="Yeti pet options"
              className="absolute -top-1 -right-1 z-10 w-5 h-5 rounded-full bg-[#0F2233]/95 border border-[#7DD3FC]/45 text-[#E8F7FF] text-[10px] leading-none flex items-center justify-center opacity-80 group-hover:opacity-100 hover:bg-[#1A3A55] cursor-pointer"
            >
              ⋯
            </button>

            <div
              className={`w-[74px] h-[74px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)] ${
                isDancing
                  ? 'msp-yeti-dance'
                  : isHappy || isTreat
                  ? 'msp-yeti-jump'
                  : isPlaying
                  ? 'msp-yeti-bop'
                  : 'msp-yeti-breathe'
              }`}
              title="Tap to pet · Drag to move · ⋯ for actions"
            >
              <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible">
                {/* Tiny shadow */}
                <ellipse cx="50" cy="91" rx="26" ry="5" fill="rgba(0,0,0,0.32)" />

                {/* Horns */}
                <path d="M29 29 Q22 14 33 17 Q35 23 36 28 Z" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.5" />
                <path d="M71 29 Q78 14 67 17 Q65 23 64 28 Z" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.5" />

                {/* Left & Right fluffy arms */}
                <g className={isHappy || isDancing ? 'msp-arm-wave-left' : ''}>
                  <ellipse cx="22" cy="60" rx="10" ry="15" transform="rotate(24 22 60)" fill="#E0F2FE" stroke="#93C5FD" strokeWidth="1.8" />
                </g>
                <g className={isHappy || isDancing ? 'msp-arm-wave-right' : ''}>
                  <ellipse cx="78" cy="60" rx="10" ry="15" transform="rotate(-24 78 60)" fill="#E0F2FE" stroke="#93C5FD" strokeWidth="1.8" />
                </g>

                {/* Cute feet */}
                <ellipse cx="38" cy="85" rx="9" ry="5.5" fill="#93C5FD" />
                <ellipse cx="62" cy="85" rx="9" ry="5.5" fill="#93C5FD" />

                {/* Fluffy Yeti Body */}
                <path
                  d="M25 56 C22 34 32 19 50 19 C68 19 78 34 75 56 C78 66 76 80 65 84 C58 87 42 87 35 84 C24 80 22 66 25 56 Z"
                  fill="#F0F9FF"
                  stroke="#93C5FD"
                  strokeWidth="2"
                />
                {/* Soft hair tuft on top */}
                <path d="M44 19 Q50 11 54 19 Q58 14 59 20" fill="#F0F9FF" stroke="#93C5FD" strokeWidth="1.8" strokeLinecap="round" />

                {/* Face oval */}
                <ellipse cx="50" cy="46" rx="19" ry="15" fill="#BFDDF5" />

                {/* Headphone band */}
                <path d="M25 46 C25 22 75 22 75 46" fill="none" stroke="#1E293B" strokeWidth="5" strokeLinecap="round" />
                {/* Headphone ear cups (glow when playing!) */}
                <rect x="19" y="39" width="9" height="16" rx="4.5" fill="#0F172A" stroke={isPlaying ? '#1DB954' : '#38BDF8'} strokeWidth="2.2" />
                <rect x="72" y="39" width="9" height="16" rx="4.5" fill="#0F172A" stroke={isPlaying ? '#1DB954' : '#38BDF8'} strokeWidth="2.2" />

                {/* Eyes */}
                {isHappy || isTreat ? (
                  <>
                    <path d="M39 45 Q43 40 47 45" fill="none" stroke="#0F172A" strokeWidth="2.6" strokeLinecap="round" />
                    <path d="M53 45 Q57 40 61 45" fill="none" stroke="#0F172A" strokeWidth="2.6" strokeLinecap="round" />
                  </>
                ) : isSleepy ? (
                  <>
                    <path d="M39 45 L46 45" fill="none" stroke="#0F172A" strokeWidth="2.4" strokeLinecap="round" />
                    <path d="M54 45 L61 45" fill="none" stroke="#0F172A" strokeWidth="2.4" strokeLinecap="round" />
                  </>
                ) : (
                  <g className="msp-yeti-blink">
                    <circle cx="43" cy="44" r="3.4" fill="#0F172A" />
                    <circle cx="57" cy="44" r="3.4" fill="#0F172A" />
                    <circle cx="44" cy="42.8" r="1.1" fill="#FFFFFF" />
                    <circle cx="58" cy="42.8" r="1.1" fill="#FFFFFF" />
                  </g>
                )}

                {/* Rosy cheeks */}
                <ellipse cx="36" cy="49" rx="3.2" ry="2" fill="#FDA4AF" opacity={isHappy || isTreat ? 0.85 : 0.45} />
                <ellipse cx="64" cy="49" rx="3.2" ry="2" fill="#FDA4AF" opacity={isHappy || isTreat ? 0.85 : 0.45} />

                {/* Mouth */}
                {isHappy || isDancing ? (
                  <path d="M44 51 Q50 57 56 51" fill="none" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
                ) : (
                  <path d="M46 52 Q50 55 54 52" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
                )}

                {/* Cozy winter scarf (red & green holiday stripes) */}
                <path d="M31 61 Q50 69 69 61 L69 69 Q50 77 31 69 Z" fill="#E11D48" />
                <path d="M40 65 L40 72 M50 67 L50 74 M60 65 L60 72" stroke="#1DB954" strokeWidth="2.5" />
                <path d="M58 68 L64 81 L55 82 L52 69 Z" fill="#E11D48" />
                <path d="M54 78 L63 77" stroke="#F8FAFC" strokeWidth="2" />

                {/* Cocoa mug when fed treat */}
                {isTreat && (
                  <g transform="translate(68 58)">
                    <rect x="0" y="3" width="12" height="10" rx="2" fill="#92400E" stroke="#FDE68A" strokeWidth="1.2" />
                    <path d="M12 5 Q16 5 16 8 Q16 11 12 11" fill="none" stroke="#FDE68A" strokeWidth="1.3" />
                    <path d="M4 1 Q2 -2 4 -4 M8 1 Q6 -2 8 -4" fill="none" stroke="#E0F2FE" strokeWidth="1.2" strokeLinecap="round" />
                  </g>
                )}
              </svg>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
