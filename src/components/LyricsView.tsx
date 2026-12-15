import React, { useEffect, useRef, useState } from 'react';
import { Check, Languages, Loader2, Mic2, Share2 } from 'lucide-react';
import { fetchTrackLyrics, LyricsResult } from '../services/lyricsService';
import { usePlayer } from '../context/PlayerContext';
import { useCloudLibrary } from '../context/CloudLibraryContext';

export const LyricsView: React.FC = () => {
  const { currentTrack, currentTime, seekTo } = usePlayer();
  const { settings, updateSettings, showToast } = useCloudLibrary();

  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedLines, setSelectedLines] = useState<number[]>([]);
  const [shareMode, setShareMode] = useState(false);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const romanize = settings.romanizeLyrics;

  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setSelectedLines([]);
    setShareMode(false);

    fetchTrackLyrics(currentTrack).then((res) => {
      if (!cancelled) {
        setLyrics(res);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  // Determine currently active lyric line
  const activeIdx = lyrics?.lines.reduce((acc, line, idx) => {
    if (currentTime >= line.timeSec - 0.15) return idx;
    return acc;
  }, -1) ?? -1;

  // Smooth auto-scroll active line into view
  useEffect(() => {
    if (!shareMode && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIdx, shareMode]);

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
          <span>Synced Karaoke Lyrics</span>
          {lyrics && lyrics.provider !== 'None' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-white/60">Source: {lyrics.provider}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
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
            <span>Searching LRCLIB & Lyrics.ovh...</span>
          </div>
        ) : !lyrics || lyrics.lines.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <p className="text-base font-semibold text-white">No lyrics available for this track</p>
            <p className="text-sm text-white/60">
              Try another track or listen to our multilingual catalog tracks to test synced karaoke & Romanize (EN).
            </p>
          </div>
        ) : (
          lyrics.lines.map((line, idx) => {
            const isActive = idx === activeIdx;
            const isPast = idx < activeIdx;
            const isSelected = selectedLines.includes(idx);

            return (
              <button
                key={`${line.timeSec}-${idx}`}
                ref={isActive ? activeLineRef : null}
                onClick={() => {
                  if (shareMode) {
                    handleToggleSelectLine(idx);
                  } else {
                    seekTo(line.timeSec);
                  }
                }}
                className={`w-full text-left block rounded-xl px-3 py-2 transition-all cursor-pointer ${
                  shareMode && isSelected
                    ? 'bg-[#1DB954]/25 ring-1 ring-[#1DB954]'
                    : 'hover:bg-white/10'
                }`}
              >
                <div
                  className={`text-xl sm:text-2xl md:text-3xl font-bold leading-snug tracking-tight transition-opacity ${
                    isActive ? 'text-white opacity-100' : isPast ? 'text-white/55' : 'text-white/40'
                  }`}
                >
                  {line.words.map((word, wIdx) => {
                    const displayWord = romanize ? word.romanized || word.text : word.text;
                    const isWordSung = isActive && currentTime >= word.startSec;
                    const isCurrentWord = isActive && currentTime >= word.startSec && currentTime <= word.endSec + 0.15;

                    return (
                      <span
                        key={wIdx}
                        className={`inline-block mr-[0.3em] transition-colors duration-150 ${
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
            );
          })
        )}
      </div>
    </div>
  );
};
