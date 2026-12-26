import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Languages, Loader2, Mic2, RefreshCw, Share2 } from 'lucide-react';
import {
  fetchTrackLyrics,
  getTrackLyricsOffsetSec,
  LyricLine,
  LyricsResult,
  setTrackLyricsOffsetSec,
} from '../services/lyricsService';
import { usePlayer } from '../context/PlayerContext';
import { useCloudLibrary } from '../context/CloudLibraryContext';

interface LyricLineRowProps {
  line: LyricLine;
  idx: number;
  isSynced: boolean;
  isActive: boolean;
  isPast: boolean;
  isSelected: boolean;
  shareMode: boolean;
  romanize: boolean;
  activeTimeSec: number;
  activeLineRef: React.RefObject<HTMLButtonElement | null>;
  onLineClick: (idx: number, timeSec: number) => void;
}

const LyricLineRow = React.memo<LyricLineRowProps>(
  ({
    line,
    idx,
    isSynced,
    isActive,
    isPast,
    isSelected,
    shareMode,
    romanize,
    activeTimeSec,
    activeLineRef,
    onLineClick,
  }) => (
    <button
      ref={isActive ? activeLineRef : null}
      onClick={() => onLineClick(idx, line.timeSec)}
      className={`w-full text-left block rounded-xl px-3 py-2 transition-colors cursor-pointer ${
        shareMode && isSelected ? 'bg-[#1DB954]/25 ring-1 ring-[#1DB954]' : 'hover:bg-white/10'
      }`}
    >
      <div
        className={`text-xl sm:text-2xl md:text-3xl font-bold leading-snug tracking-tight ${
          !isSynced
            ? 'text-white/90'
            : isActive
            ? 'text-white opacity-100'
            : isPast
            ? 'text-white/55'
            : 'text-white/40'
        }`}
      >
        {line.words.map((word, wIdx) => {
          const displayWord = romanize ? word.romanized || word.text : word.text;
          const isWordSung = isActive && activeTimeSec >= word.startSec;
          const isCurrentWord =
            isActive && activeTimeSec >= word.startSec && activeTimeSec <= word.endSec + 0.15;

          return (
            <span
              key={wIdx}
              className={`inline-block mr-[0.3em] ${
                isCurrentWord
                  ? 'text-[#1DB954]'
                  : isWordSung
                  ? 'text-white'
                  : isActive
                  ? 'text-white/50'
                  : ''
              }`}
            >
              {displayWord}
            </span>
          );
        })}
      </div>

      {romanize && line.romanized !== line.text && (
        <p className="mt-1 text-xs sm:text-sm text-white/55 font-normal">{line.text}</p>
      )}
    </button>
  )
);
LyricLineRow.displayName = 'LyricLineRow';

export const LyricsView: React.FC = () => {
  const { currentTrack, currentTime, duration, seekTo } = usePlayer();
  const { settings, updateSettings, showToast } = useCloudLibrary();

  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedLines, setSelectedLines] = useState<number[]>([]);
  const [shareMode, setShareMode] = useState(false);
  const [syncOffsetSec, setSyncOffsetSec] = useState(0);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lastFetchedDurRef = useRef<number>(0);
  const didDurationResyncRef = useRef<string | null>(null);
  const romanize = settings.romanizeLyrics;

  const loadLyrics = useCallback(
    async (force = false, durOverride?: number) => {
      if (!currentTrack) {
        setLyrics(null);
        return;
      }
      const effDur = durOverride && durOverride > 10 ? durOverride : duration > 10 ? duration : currentTrack.durationSec;
      lastFetchedDurRef.current = effDur || 0;
      setLoading(true);
      const res = await fetchTrackLyrics(currentTrack, {
        force,
        durationSec: effDur,
      });
      setLyrics(res);
      setLoading(false);
    },
    [currentTrack, duration]
  );

  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      setSyncOffsetSec(0);
      lastFetchedDurRef.current = 0;
      return;
    }
    let cancelled = false;
    setLoading(true);
    setSelectedLines([]);
    setShareMode(false);
    setSyncOffsetSec(getTrackLyricsOffsetSec(currentTrack.id));
    const initDur = duration > 10 ? duration : currentTrack.durationSec;
    lastFetchedDurRef.current = initDur || 0;

    fetchTrackLyrics(currentTrack, {
      durationSec: initDur,
    }).then((res) => {
      if (!cancelled) {
        setLyrics(res);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
    // Re-run only when switching tracks (not on every duration tick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id]);

  // If the player reports a real duration that differs noticeably from the one used during lookup,
  // re-fetch AT MOST ONCE per track so we match the exact track edit / music video length without loops.
  useEffect(() => {
    if (!currentTrack || loading || duration <= 15) return;
    if (didDurationResyncRef.current === currentTrack.id) return;
    if (lastFetchedDurRef.current <= 10 || Math.abs(duration - lastFetchedDurRef.current) > 12) {
      const matchedDur = lyrics?.matchedDurationSec;
      didDurationResyncRef.current = currentTrack.id;
      if (!matchedDur || Math.abs(duration - matchedDur) > 10) {
        void loadLyrics(true, duration);
      } else {
        lastFetchedDurRef.current = duration;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, Math.round(duration / 5)]);

  const adjustOffset = (deltaSec: number) => {
    if (!currentTrack) return;
    const next = Math.max(-30, Math.min(30, Math.round((syncOffsetSec + deltaSec) * 10) / 10));
    setSyncOffsetSec(next);
    setTrackLyricsOffsetSec(currentTrack.id, next);
  };

  const resetOffset = () => {
    if (!currentTrack) return;
    setSyncOffsetSec(0);
    setTrackLyricsOffsetSec(currentTrack.id, 0);
  };

  const effectiveTime = Math.max(0, currentTime + syncOffsetSec);

  // Only highlight/scroll timestamps when lyrics are genuinely time-synced
  const isSynced = Boolean(lyrics?.synced);
  const activeIdx = isSynced
    ? lyrics?.lines.reduce((acc, line, idx) => {
        if (effectiveTime >= line.timeSec - 0.15) return idx;
        return acc;
      }, -1) ?? -1
    : -1;

  const handleLineClick = useCallback(
    (idx: number, timeSec: number) => {
      if (shareMode) {
        handleToggleSelectLine(idx);
      } else if (isSynced) {
        seekTo(Math.max(0, timeSec - syncOffsetSec));
      }
    },
    [isSynced, seekTo, shareMode, syncOffsetSec]
  );

  // Smooth auto-scroll active line into view
  useEffect(() => {
    if (isSynced && activeIdx >= 0 && !shareMode && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIdx, isSynced, shareMode]);

  const handleToggleSelectLine = (idx: number) => {
    setSelectedLines((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b).slice(0, 6)
    );
  };

  const handleShareLyrics = async () => {
    if (!currentTrack || !lyrics) return;
    const indices =
      selectedLines.length > 0
        ? selectedLines
        : activeIdx >= 0
        ? [activeIdx, Math.min(lyrics.lines.length - 1, activeIdx + 1)].filter((v, i, a) => a.indexOf(v) === i)
        : [0, 1].filter((i) => i < lyrics.lines.length);

    const excerpt = indices
      .map((idx) => {
        const l = lyrics.lines[idx];
        return romanize && l.romanized ? `${l.romanized}\n(${l.text})` : l.text;
      })
      .join('\n');

    const payload = `"${excerpt}"\n— ${currentTrack.title} by ${currentTrack.artist} · Music Stream Pro`;
    try {
      await navigator.clipboard.writeText(payload);
      showToast('Lyrics quote copied to clipboard');
    } catch {
      showToast('Lyrics ready to share');
    }
    setShareMode(false);
    setSelectedLines([]);
  };

  if (!currentTrack) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center py-12 text-[#B3B3B3]">
        <Mic2 className="w-10 h-10 mb-3 opacity-50" />
        <p className="text-sm">Play a track to view synced karaoke lyrics.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Lyrics toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-2 text-xs text-white/75">
          <Mic2 className="w-4 h-4 text-[#1DB954]" />
          <span>{isSynced ? 'Synced Karaoke Lyrics' : 'Lyrics (Unsynced)'}</span>
          {lyrics && lyrics.provider !== 'None' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-white/60">Source: {lyrics.provider}</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSynced && (
            <div className="inline-flex items-center rounded-full bg-white/10 px-1 py-0.5 text-[11px] font-semibold text-white">
              <button
                onClick={() => adjustOffset(-0.5)}
                className="px-2 py-1 hover:text-[#1DB954] cursor-pointer"
                title="Delay lyrics by 0.5s"
              >
                -0.5s
              </button>
              <button
                onClick={resetOffset}
                className="px-1.5 py-1 text-white/80 hover:text-white cursor-pointer"
                title="Reset sync offset"
              >
                {syncOffsetSec === 0 ? '0.0s' : `${syncOffsetSec > 0 ? '+' : ''}${syncOffsetSec.toFixed(1)}s`}
              </button>
              <button
                onClick={() => adjustOffset(0.5)}
                className="px-2 py-1 hover:text-[#1DB954] cursor-pointer"
                title="Show lyrics 0.5s sooner"
              >
                +0.5s
              </button>
            </div>
          )}

          <button
            onClick={() => loadLyrics(true)}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            title="Retry searching lyrics providers"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => updateSettings({ romanizeLyrics: !romanize })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              romanize
                ? 'bg-[#1DB954] text-black'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title="Convert non-Latin lyrics (Hindi, Kannada, Tamil, Telugu, Japanese, Korean, Cyrillic, Greek) to phonetic English"
          >
            <Languages className="w-3.5 h-3.5" />
            Romanize (EN)
          </button>

          {shareMode ? (
            <button
              onClick={handleShareLyrics}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 whitespace-nowrap cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Copy {selectedLines.length > 0 ? `(${selectedLines.length})` : 'Quote'}
            </button>
          ) : (
            <button
              onClick={() => setShareMode(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Lyrics
            </button>
          )}
        </div>
      </div>

      {shareMode && (
        <div className="mt-3 px-3 py-2 rounded-lg bg-black/30 border border-white/10 flex items-center justify-between text-xs text-white/80">
          <span>Tap up to 6 lyric lines to include in your shared quote.</span>
          <button
            onClick={() => {
              setShareMode(false);
              setSelectedLines([]);
            }}
            className="text-white/60 hover:text-white underline cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Lyrics body */}
      <div className="flex-1 overflow-y-auto py-6 pr-2 space-y-5">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-white/70 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-[#1DB954]" />
            <span>Searching LRCLIB, YT Music & Lyrics.ovh...</span>
          </div>
        ) : !lyrics || lyrics.lines.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-base font-semibold text-white">No lyrics available for this track</p>
            <p className="text-sm text-white/60">
              Try retrying or check another version of the song.
            </p>
            <button
              onClick={() => loadLyrics(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Search
            </button>
          </div>
        ) : (
          lyrics.lines.map((line, idx) => {
            const isActive = isSynced && idx === activeIdx;
            const isPast = isSynced && idx < activeIdx;
            const isSelected = selectedLines.includes(idx);

            return (
              <LyricLineRow
                key={`${line.timeSec}-${idx}`}
                line={line}
                idx={idx}
                isSynced={isSynced}
                isActive={isActive}
                isPast={isPast}
                isSelected={isSelected}
                shareMode={shareMode}
                romanize={romanize}
                activeTimeSec={isActive ? effectiveTime : -1}
                activeLineRef={activeLineRef}
                onLineClick={handleLineClick}
              />
            );
          })
        )}
      </div>
    </div>
  );
};
