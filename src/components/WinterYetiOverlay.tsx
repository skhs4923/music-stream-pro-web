import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '../context/PlayerContext';

// Exact local-time event boundaries:
// - Winter runs through Dec 31, 2026 23:59:59.999
// - New Year 2027 activates automatically at exactly 00:00:00.000 on Jan 1, 2027
// - Cleanly reverts to default theme after Jan 7, 2027 23:59:59.999
const WINTER_END_MS = new Date(2026, 11, 31, 23, 59, 59, 999).getTime();
const NEW_YEAR_START_MS = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();
// Countdown / midnight greeting pill stays visible for 4 hours after midnight, then disappears
const NEW_YEAR_PILL_END_MS = new Date(2027, 0, 1, 4, 0, 0, 0).getTime();
const NEW_YEAR_END_MS = new Date(2027, 0, 7, 23, 59, 59, 999).getTime();
const YETI_POS_KEY = 'music_stream_pro_yeti_pos_v1';
const YETI_HIDDEN_KEY = 'music_stream_pro_yeti_hidden_v1';
const NY_GREETED_KEY = 'music_stream_pro_ny_2027_greeted_v1';
const NY_PILL_DISMISSED_KEY = 'music_stream_pro_ny_pill_dismissed_v1';

export type SeasonalEvent = 'winter' | 'new-year' | 'none';

export function getActiveSeasonalEvent(nowMs = Date.now()): SeasonalEvent {
  if (nowMs <= WINTER_END_MS) return 'winter';
  if (nowMs >= NEW_YEAR_START_MS && nowMs <= NEW_YEAR_END_MS) return 'new-year';
  return 'none';
}

export function isWinterThemeActive(nowMs = Date.now()): boolean {
  return getActiveSeasonalEvent(nowMs) === 'winter';
}

export function isNewYearThemeActive(nowMs = Date.now()): boolean {
  return getActiveSeasonalEvent(nowMs) === 'new-year';
}

export function getSeasonalLogoPath(event: SeasonalEvent): string {
  if (event === 'new-year') return '/logo-new-year.svg';
  if (event === 'winter') return '/logo-winter.svg';
  return '/logo.svg';
}

export function getMsUntilNextSeasonalBoundary(nowMs = Date.now()): number | null {
  if (nowMs < NEW_YEAR_START_MS) return Math.max(0, NEW_YEAR_START_MS - nowMs);
  if (nowMs <= NEW_YEAR_END_MS) return Math.max(0, NEW_YEAR_END_MS + 1 - nowMs);
  return null;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

type YetiMood = 'idle' | 'happy' | 'dance' | 'treat' | 'sleepy' | 'love';

const WINTER_TAP_QUOTES = [
  'Vibing! 🎵',
  'Chilly beats! ❄️',
  'Banger alert!',
  '*happy yeti wiggle*',
  'Stay cozy! ☕',
  'Snow dance!',
  'More bass! 🔊',
];

const NEW_YEAR_TAP_QUOTES = [
  'Happy 2027! 🎆',
  'Midnight banger! 🥂',
  'New year, new vibes! 🎶',
  'Turn up 2027! ✨',
  'Confetti drop! 🎉',
  'Cheers to music! 🎧',
  'Best year ahead! 🌟',
];

interface ParticleSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  heightPx: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
  driftPx: number;
  color: string;
  rotateDeg: number;
}

const CONFETTI_COLORS = ['#F5C451', '#FDE68A', '#FB7185', '#A78BFA', '#34F596', '#FFFBEB'];

function buildParticles(count: number): ParticleSpec[] {
  const list: ParticleSpec[] = [];
  for (let i = 0; i < count; i++) {
    const seed = (i + 1) * 9301 + 49297;
    const r1 = (seed % 233280) / 233280;
    const r2 = ((seed * 7) % 233280) / 233280;
    const r3 = ((seed * 13) % 233280) / 233280;
    const sizePx = 3 + Math.round(r2 * 4);
    list.push({
      id: i,
      leftPct: Math.round(r1 * 1000) / 10,
      sizePx,
      heightPx: sizePx + (i % 3 === 0 ? 5 : 1),
      durationSec: 8 + Math.round(r3 * 10),
      delaySec: -Math.round(r2 * 14),
      opacity: 0.28 + r3 * 0.48,
      driftPx: Math.round((r1 - 0.5) * 52),
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      rotateDeg: Math.round(r2 * 360),
    });
  }
  return list;
}

const FIREWORK_BURSTS = [
  { left: '18%', top: '22%', color: '#F5C451', delay: '0s' },
  { left: '80%', top: '18%', color: '#FB7185', delay: '0.45s' },
  { left: '52%', top: '15%', color: '#A78BFA', delay: '0.9s' },
  { left: '32%', top: '34%', color: '#34F596', delay: '1.35s' },
  { left: '72%', top: '30%', color: '#FDE68A', delay: '1.8s' },
];

export const WinterYetiOverlay: React.FC = () => {
  const { isPlaying, currentTrack } = usePlayer();
  const [season, setSeason] = useState<SeasonalEvent>(() => getActiveSeasonalEvent());
  const [effectsEnabled, setEffectsEnabled] = useState(true);
  const [showMidnightBurst, setShowMidnightBurst] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [pillDismissed, setPillDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(NY_PILL_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [countdownText, setCountdownText] = useState<string>(() =>
    formatCountdown(Math.max(0, NEW_YEAR_START_MS - Date.now()))
  );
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
  const burstTimerRef = useRef<number | null>(null);
  const quoteIdxRef = useRef(0);
  const prevSeasonRef = useRef<SeasonalEvent>(season);

  const particles = useMemo(() => buildParticles(24), []);
  const winterActive = season === 'winter';
  const newYearActive = season === 'new-year';
  const pillVisible = !pillDismissed && nowMs < NEW_YEAR_PILL_END_MS && (winterActive || newYearActive);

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

  const triggerCelebration = useCallback(() => {
    if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
    setShowMidnightBurst(true);
    burstTimerRef.current = window.setTimeout(() => setShowMidnightBurst(false), 4500);
    flashMood('dance', 'Happy New Year 2027! 🎆', 4200);
    setHeartsBurst((c) => c + 1);
  }, [flashMood]);

  // Schedule exact boundary flip so Winter switches to New Year 2027 at 00:00:00.000
  useEffect(() => {
    let timeoutId: number | null = null;
    const syncSeason = () => {
      const current = Date.now();
      setNowMs(current);
      const next = getActiveSeasonalEvent(current);
      setSeason(next);
      const msUntilNext = getMsUntilNextSeasonalBoundary(current);
      if (msUntilNext !== null) {
        timeoutId = window.setTimeout(syncSeason, Math.min(msUntilNext + 50, 3_600_000));
      }
    };
    syncSeason();
    const backupId = window.setInterval(syncSeason, 30_000);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.clearInterval(backupId);
    };
  }, []);

  // Play fireworks + golden confetti only for ~5 seconds on app open during New Year 2027
  // (or right at the live midnight transition), then fade out cleanly.
  useEffect(() => {
    const prev = prevSeasonRef.current;
    prevSeasonRef.current = season;
    if (season === 'new-year') {
      if (prev === 'winter') {
        setPillDismissed(false);
        try {
          window.localStorage.removeItem(NY_PILL_DISMISSED_KEY);
          window.localStorage.setItem(NY_GREETED_KEY, '1');
        } catch {
          // ignore
        }
        triggerCelebration();
      } else {
        if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
        setShowMidnightBurst(true);
        burstTimerRef.current = window.setTimeout(() => setShowMidnightBurst(false), 5000);
        try {
          window.localStorage.setItem(NY_GREETED_KEY, '1');
        } catch {
          // ignore
        }
      }
    } else {
      setShowMidnightBurst(false);
    }
  }, [season, triggerCelebration]);

  // Live 1-second ticker for the visible countdown pill before midnight & exact 4:00 AM auto-hide
  useEffect(() => {
    if (pillDismissed || nowMs >= NEW_YEAR_PILL_END_MS) return;
    if (winterActive) {
      const id = window.setInterval(() => {
        const current = Date.now();
        setNowMs(current);
        setCountdownText(formatCountdown(Math.max(0, NEW_YEAR_START_MS - current)));
      }, 1000);
      return () => window.clearInterval(id);
    }
    const msLeft = Math.max(0, NEW_YEAR_PILL_END_MS - Date.now());
    const hideId = window.setTimeout(() => setNowMs(Date.now()), Math.min(msLeft + 50, 3_600_000));
    return () => window.clearTimeout(hideId);
  }, [pillDismissed, winterActive, nowMs]);

  // Gentle greeting when a new track starts while playing
  const prevTrackIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!currentTrack?.id || !isPlaying) return;
    if (prevTrackIdRef.current && prevTrackIdRef.current !== currentTrack.id) {
      flashMood('happy', newYearActive ? 'Next 2027 jam! 🎆' : 'Ooh, next jam! 🎧', 2200);
    }
    prevTrackIdRef.current = currentTrack.id;
  }, [currentTrack?.id, isPlaying, flashMood, newYearActive]);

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
      if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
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
    const quotes = newYearActive ? NEW_YEAR_TAP_QUOTES : WINTER_TAP_QUOTES;
    const quote = quotes[quoteIdxRef.current % quotes.length];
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

  const accentBorder = newYearActive ? 'border-[#F5C451]/45' : 'border-[#7DD3FC]/45';
  const panelBg = newYearActive ? 'bg-[#17122B]/95' : 'bg-[#0F2233]/95';

  return (
    <>
      {/* Seasonal Atmospheric Layer: Snowfall (Winter) or 5s Golden Confetti burst (New Year 2027) */}
      {((winterActive && effectsEnabled) || (newYearActive && showMidnightBurst)) && (
        <div
          className="fixed inset-0 pointer-events-none z-[55] overflow-hidden"
          aria-hidden="true"
        >
          {particles.map((p) =>
            newYearActive ? (
              <span
                key={p.id}
                className="msp-confetti"
                style={{
                  left: `${p.leftPct}%`,
                  width: `${p.sizePx}px`,
                  height: `${p.heightPx}px`,
                  backgroundColor: p.color,
                  opacity: p.opacity,
                  animationDuration: `${p.durationSec}s`,
                  animationDelay: `${p.delaySec}s`,
                  ['--msp-drift' as string]: `${p.driftPx}px`,
                  ['--msp-rot' as string]: `${p.rotateDeg}deg`,
                }}
              />
            ) : (
              <span
                key={p.id}
                className="msp-snowflake"
                style={{
                  left: `${p.leftPct}%`,
                  width: `${p.sizePx}px`,
                  height: `${p.sizePx}px`,
                  opacity: p.opacity,
                  animationDuration: `${p.durationSec}s`,
                  animationDelay: `${p.delaySec}s`,
                  ['--msp-drift' as string]: `${p.driftPx}px`,
                }}
              />
            )
          )}
        </div>
      )}

      {/* Brief Celebratory Firework Rings on Midnight Transition / Confetti Pop */}
      {showMidnightBurst && (
        <div
          className="fixed inset-0 pointer-events-none z-[58] overflow-hidden"
          aria-hidden="true"
        >
          {FIREWORK_BURSTS.map((b, idx) => (
            <span
              key={idx}
              className="msp-firework-ring"
              style={{
                left: b.left,
                top: b.top,
                borderColor: b.color,
                boxShadow: `0 0 22px ${b.color}`,
                animationDelay: b.delay,
              }}
            />
          ))}
        </div>
      )}

      {/* Visible Live Countdown Pill (Winter -> flips to Happy New Year 2027 at 12:00 AM, auto-hides at 4:00 AM) */}
      {pillVisible && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[62] msp-ny-banner-in">
          <div
            className={`flex items-center gap-2.5 px-4 py-1.5 rounded-full backdrop-blur-md shadow-2xl ${
              newYearActive
                ? 'bg-[#191330]/95 border border-[#F5C451]/65 shadow-[#F5C451]/25'
                : 'bg-[#0F2233]/92 border border-[#7DD3FC]/50 shadow-[#38BDF8]/20'
            }`}
          >
            <span className="text-sm" aria-hidden="true">
              {newYearActive ? '🎆' : '⏳'}
            </span>
            {newYearActive ? (
              <span className="text-xs sm:text-sm font-bold text-[#FDE68A] whitespace-nowrap">
                Happy New Year 2027!
              </span>
            ) : (
              <span className="text-xs font-semibold text-[#E8F7FF] whitespace-nowrap flex items-center gap-1.5">
                <span>New Year 2027 in</span>
                <span className="font-mono font-bold text-[#FDE68A] tabular-nums">{countdownText}</span>
              </span>
            )}
            <button
              onClick={() => {
                setPillDismissed(true);
                try {
                  window.localStorage.setItem(NY_PILL_DISMISSED_KEY, '1');
                } catch {
                  // ignore
                }
              }}
              aria-label="Dismiss New Year countdown"
              className="ml-0.5 text-white/55 hover:text-white text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Tucked Yeti Restore Button */}
      {isHidden ? (
        <button
          onClick={() => saveHidden(false)}
          title="Wake up Yeti pet"
          aria-label="Show Yeti pet"
          style={{ right: 16, bottom: 108 }}
          className={`fixed z-[60] w-11 h-11 rounded-full ${panelBg} border ${accentBorder} shadow-lg flex items-center justify-center text-lg hover:scale-105 transition-transform cursor-pointer`}
        >
          {newYearActive ? '🎆' : winterActive ? '❄️' : '🎧'}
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
            <div
              className={`mb-1.5 px-2.5 py-1 rounded-full ${panelBg} border ${accentBorder} text-[11px] font-semibold ${
                newYearActive ? 'text-[#FEF3C7]' : 'text-[#E8F7FF]'
              } shadow-md whitespace-nowrap msp-yeti-pop pointer-events-none`}
            >
              {bubbleText}
            </div>
          )}

          {/* Mini interaction menu */}
          {menuOpen && (
            <div className={`mb-2 p-2 rounded-2xl ${panelBg} border ${accentBorder} shadow-2xl flex flex-col gap-1 min-w-[160px]`}>
              {winterActive && (
                <div className="px-2.5 py-1 mb-0.5 rounded-lg bg-white/5 text-[10px] font-mono font-semibold text-[#FDE68A] text-center">
                  🎆 2027 in {countdownText}
                </div>
              )}
              <button
                data-yeti-control
                onClick={() => {
                  setMenuOpen(false);
                  setHeartsBurst((c) => c + 1);
                  flashMood('love', newYearActive ? 'Happy 2027! 💛' : 'Yay, pets! 💙', 2400);
                }}
                className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                👋 Pet Yeti
              </button>
              <button
                data-yeti-control
                onClick={() => {
                  setMenuOpen(false);
                  if (newYearActive) {
                    triggerCelebration();
                    flashMood('treat', 'Confetti time! 🎉', 2800);
                  } else {
                    flashMood('treat', 'Warm cocoa! ☕', 2800);
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                {newYearActive ? '🎉 Pop Confetti' : '☕ Give Cocoa'}
              </button>
              <button
                data-yeti-control
                onClick={() => {
                  setMenuOpen(false);
                  flashMood('dance', newYearActive ? 'Party mode! 🕺🎆' : 'Woohoo! 🕺❄️', 2800);
                }}
                className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                {newYearActive ? '🕺 Party Dance' : '🕺 Snow Dance'}
              </button>
              {newYearActive ? (
                <button
                  data-yeti-control
                  onClick={() => {
                    setMenuOpen(false);
                    triggerCelebration();
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-[#FDE68A] hover:bg-white/10 cursor-pointer"
                >
                  🎆 Replay Fireworks
                </button>
              ) : (
                winterActive && (
                  <button
                    data-yeti-control
                    onClick={() => {
                      setEffectsEnabled((s) => !s);
                      setMenuOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-[#BAE6FD] hover:bg-white/10 cursor-pointer"
                  >
                    ❄️ Snow: {effectsEnabled ? 'On' : 'Off'}
                  </button>
                )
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
                <span className={`msp-note text-xs font-bold ${newYearActive ? 'text-[#FDE68A]' : 'text-[#7DD3FC]'}`}>
                  ♪
                </span>
                <span className="msp-note msp-note-delay text-[#1DB954] text-xs font-bold">♫</span>
              </div>
            )}

            {/* Sleepy zZz */}
            {isSleepy && (
              <span
                className={`absolute -top-3 right-0 pointer-events-none text-[11px] font-bold msp-zzz ${
                  newYearActive ? 'text-[#FDE68A]' : 'text-[#BAE6FD]'
                }`}
              >
                zZ
              </span>
            )}

            {/* Sparkle/heart burst on tap */}
            {heartsBurst > 0 && (
              <span
                key={heartsBurst}
                className="absolute -top-5 left-1/2 -translate-x-1/2 pointer-events-none text-sm msp-burst"
              >
                {effectiveMood === 'love' ? (newYearActive ? '💛' : '💙') : newYearActive ? '🎉' : '✨'}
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
              className={`absolute -top-1 -right-1 z-10 w-5 h-5 rounded-full ${panelBg} border ${accentBorder} ${
                newYearActive ? 'text-[#FDE68A]' : 'text-[#E8F7FF]'
              } text-[10px] leading-none flex items-center justify-center opacity-80 group-hover:opacity-100 hover:bg-white/15 cursor-pointer`}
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
                  <ellipse cx="22" cy="60" rx="10" ry="15" transform="rotate(24 22 60)" fill="#E0F2FE" stroke={newYearActive ? '#FDE68A' : '#93C5FD'} strokeWidth="1.8" />
                </g>
                <g className={isHappy || isDancing ? 'msp-arm-wave-right' : ''}>
                  <ellipse cx="78" cy="60" rx="10" ry="15" transform="rotate(-24 78 60)" fill="#E0F2FE" stroke={newYearActive ? '#FDE68A' : '#93C5FD'} strokeWidth="1.8" />
                </g>

                {/* Cute feet */}
                <ellipse cx="38" cy="85" rx="9" ry="5.5" fill={newYearActive ? '#A78BFA' : '#93C5FD'} />
                <ellipse cx="62" cy="85" rx="9" ry="5.5" fill={newYearActive ? '#A78BFA' : '#93C5FD'} />

                {/* Fluffy Yeti Body */}
                <path
                  d="M25 56 C22 34 32 19 50 19 C68 19 78 34 75 56 C78 66 76 80 65 84 C58 87 42 87 35 84 C24 80 22 66 25 56 Z"
                  fill="#F0F9FF"
                  stroke={newYearActive ? '#FDE68A' : '#93C5FD'}
                  strokeWidth="2"
                />
                {/* Soft hair tuft on top */}
                <path d="M44 19 Q50 11 54 19 Q58 14 59 20" fill="#F0F9FF" stroke={newYearActive ? '#FDE68A' : '#93C5FD'} strokeWidth="1.8" strokeLinecap="round" />

                {/* New Year 2027 Party Hat */}
                {newYearActive && (
                  <g>
                    <path d="M38 22 L50 -2 L62 22 Z" fill="#F5C451" stroke="#B45309" strokeWidth="1.4" strokeLinejoin="round" />
                    <path d="M42 15 L58 15" stroke="#A78BFA" strokeWidth="3" strokeLinecap="round" />
                    <path d="M45 8 L55 8" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
                    <circle cx="50" cy="-3" r="4" fill="#FFFBEB" stroke="#F5C451" strokeWidth="1.2" />
                  </g>
                )}

                {/* Face oval */}
                <ellipse cx="50" cy="46" rx="19" ry="15" fill={newYearActive ? '#E2D9FA' : '#BFDDF5'} />

                {/* Headphone band */}
                <path d="M25 46 C25 22 75 22 75 46" fill="none" stroke="#1E293B" strokeWidth="5" strokeLinecap="round" />
                {/* Headphone ear cups */}
                <rect
                  x="19"
                  y="39"
                  width="9"
                  height="16"
                  rx="4.5"
                  fill="#0F172A"
                  stroke={isPlaying ? '#1DB954' : newYearActive ? '#F5C451' : '#38BDF8'}
                  strokeWidth="2.2"
                />
                <rect
                  x="72"
                  y="39"
                  width="9"
                  height="16"
                  rx="4.5"
                  fill="#0F172A"
                  stroke={isPlaying ? '#1DB954' : newYearActive ? '#F5C451' : '#38BDF8'}
                  strokeWidth="2.2"
                />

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

                {/* Scarf: Midnight Gold & Violet for New Year 2027, Red & Green for Winter */}
                {newYearActive ? (
                  <>
                    <path d="M31 61 Q50 69 69 61 L69 69 Q50 77 31 69 Z" fill="#6D28D9" />
                    <path d="M40 65 L40 72 M50 67 L50 74 M60 65 L60 72" stroke="#F5C451" strokeWidth="2.6" />
                    <path d="M58 68 L64 81 L55 82 L52 69 Z" fill="#6D28D9" />
                    <path d="M54 78 L63 77" stroke="#FDE68A" strokeWidth="2" />
                    {/* Tiny gold bowtie accent */}
                    <path d="M43 65 L50 68 L43 71 Z M57 65 L50 68 L57 71 Z" fill="#F5C451" />
                    <circle cx="50" cy="68" r="2.2" fill="#FFFBEB" />
                  </>
                ) : (
                  <>
                    <path d="M31 61 Q50 69 69 61 L69 69 Q50 77 31 69 Z" fill="#E11D48" />
                    <path d="M40 65 L40 72 M50 67 L50 74 M60 65 L60 72" stroke="#1DB954" strokeWidth="2.5" />
                    <path d="M58 68 L64 81 L55 82 L52 69 Z" fill="#E11D48" />
                    <path d="M54 78 L63 77" stroke="#F8FAFC" strokeWidth="2" />
                  </>
                )}

                {/* Treat prop: Confetti Popper (New Year) or Cocoa Mug (Winter) */}
                {isTreat &&
                  (newYearActive ? (
                    <g transform="translate(68 56)">
                      <path d="M2 15 L12 6 L16 12 Z" fill="#F5C451" stroke="#B45309" strokeWidth="1" />
                      <circle cx="14" cy="2" r="1.8" fill="#FB7185" />
                      <circle cx="19" cy="6" r="1.6" fill="#34F596" />
                      <circle cx="10" cy="0" r="1.5" fill="#A78BFA" />
                    </g>
                  ) : (
                    <g transform="translate(68 58)">
                      <rect x="0" y="3" width="12" height="10" rx="2" fill="#92400E" stroke="#FDE68A" strokeWidth="1.2" />
                      <path d="M12 5 Q16 5 16 8 Q16 11 12 11" fill="none" stroke="#FDE68A" strokeWidth="1.3" />
                      <path d="M4 1 Q2 -2 4 -4 M8 1 Q6 -2 8 -4" fill="none" stroke="#E0F2FE" strokeWidth="1.2" strokeLinecap="round" />
                    </g>
                  ))}
              </svg>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
