import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { RepeatMode, SleepTimerMode, Track } from '../types/music';
import { CURATED_TRACKS, EQ_PRESETS } from '../data/catalog';
import { fetchAudiusTrending, searchAudiusTracks } from '../services/audiusService';
import {
  fetchRelatedTracksBackend,
  getCachedResolvedTrack,
  prefetchTracks,
  resolveTrackPlayable,
} from '../services/musicApiService';
import { useCloudLibrary } from './CloudLibraryContext';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, unknown>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById: (id: string | { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (vol: number) => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

export interface PlayingFromContext {
  type: 'playlist' | 'album' | 'artist' | 'mix' | 'search' | 'liked' | 'radio' | 'library';
  label: string;
  id?: string;
}

export type ActiveEngine = 'youtube' | 'audius';

interface PlayerContextValue {
  currentTrack: Track | null;
  playingFrom: PlayingFromContext;
  activeEngine: ActiveEngine;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  playbackSpeed: number;
  shuffle: boolean;
  smartShuffle: boolean;
  repeat: RepeatMode;
  sleepTimer: SleepTimerMode;
  sleepRemainingSec: number | null;
  queue: Track[];
  queueIndex: number;
  isFullScreenOpen: boolean;
  fullScreenTab: 'artwork' | 'lyrics' | 'queue' | 'eq';
  analyserNode: AnalyserNode | null;
  audiusCatalog: Track[];

  setFullScreenOpen: (open: boolean) => void;
  setFullScreenTab: (tab: 'artwork' | 'lyrics' | 'queue' | 'eq') => void;

  playTrack: (track: Track, list?: Track[], from?: PlayingFromContext) => void;
  togglePlayPause: () => void;
  seekTo: (sec: number) => void;
  skipBy: (deltaSec: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  setPlaybackSpeed: (speed: number) => void;
  toggleShuffle: () => void;
  toggleSmartShuffle: () => void;
  cycleRepeat: () => void;
  setSleepTimerMinutes: (minutes: number | 'off' | 'end_of_track') => void;
  addToQueue: (track: Track) => void;
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIdx: number, toIdx: number) => void;
  clearUpcomingQueue: () => void;
  startSongRadio: (seedTrack: Track) => Promise<void>;
  applyEqGains: (gains: number[], presetName?: string) => void;
  switchPlaybackEngine: (engine: ActiveEngine) => Promise<void>;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];
const LAST_PLAYBACK_STORAGE_KEY = 'music_stream_pro_last_playback_v1';
const MAX_PERSISTED_QUEUE = 80;

interface PersistedPlaybackState {
  currentTrack: Track;
  queue: Track[];
  queueIndex: number;
  playingFrom: PlayingFromContext;
  activeEngine: ActiveEngine;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  savedAt: number;
}

function loadPersistedPlayback(): PersistedPlaybackState | null {
  try {
    const raw = window.localStorage.getItem(LAST_PLAYBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPlaybackState>;
    if (!parsed.currentTrack || !parsed.currentTrack.id || !parsed.currentTrack.title) return null;
    const queue = Array.isArray(parsed.queue) && parsed.queue.length > 0
      ? parsed.queue.filter((t): t is Track => Boolean(t && t.id && t.title))
      : [parsed.currentTrack];
    const safeIdx = Math.max(
      0,
      Math.min(
        queue.length - 1,
        typeof parsed.queueIndex === 'number' ? Math.floor(parsed.queueIndex) : 0
      )
    );
    return {
      currentTrack: parsed.currentTrack,
      queue,
      queueIndex: safeIdx,
      playingFrom: parsed.playingFrom?.label
        ? parsed.playingFrom
        : { type: 'mix', label: 'Daily Mix 1' },
      activeEngine: parsed.activeEngine === 'audius' ? 'audius' : 'youtube',
      currentTime:
        typeof parsed.currentTime === 'number' && Number.isFinite(parsed.currentTime) && parsed.currentTime > 0
          ? parsed.currentTime
          : 0,
      duration:
        typeof parsed.duration === 'number' && Number.isFinite(parsed.duration) && parsed.duration > 0
          ? parsed.duration
          : parsed.currentTrack.durationSec || 180,
      shuffle: Boolean(parsed.shuffle),
      repeat: parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function savePersistedPlayback(state: PersistedPlaybackState) {
  try {
    // Window queue around queueIndex so very large playlists stay well under localStorage limits
    const fullQueue = state.queue.length > 0 ? state.queue : [state.currentTrack];
    let windowQueue = fullQueue;
    let windowIndex = Math.max(0, Math.min(fullQueue.length - 1, state.queueIndex));
    if (fullQueue.length > MAX_PERSISTED_QUEUE) {
      const start = Math.max(0, Math.min(fullQueue.length - MAX_PERSISTED_QUEUE, windowIndex - 20));
      windowQueue = fullQueue.slice(start, start + MAX_PERSISTED_QUEUE);
      windowIndex = windowIndex - start;
    }
    const payload: PersistedPlaybackState = {
      ...state,
      queue: windowQueue,
      queueIndex: windowIndex,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(LAST_PLAYBACK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings, updateSettings, recordPlayHistory, hiddenTrackIds, tasteExcludedTrackIds, showToast } =
    useCloudLibrary();

  const initialSavedRef = useRef<PersistedPlaybackState | null | undefined>(undefined);
  if (initialSavedRef.current === undefined) {
    initialSavedRef.current = typeof window !== 'undefined' ? loadPersistedPlayback() : null;
  }
  const initialSaved = initialSavedRef.current;

  const [currentTrack, setCurrentTrack] = useState<Track | null>(initialSaved?.currentTrack ?? CURATED_TRACKS[0]);
  const [playingFrom, setPlayingFrom] = useState<PlayingFromContext>(
    initialSaved?.playingFrom ?? {
      type: 'mix',
      label: 'Daily Mix 1',
    }
  );
  const [activeEngine, setActiveEngine] = useState<ActiveEngine>(initialSaved?.activeEngine ?? 'youtube');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialSaved?.currentTime ?? 0);
  const [duration, setDuration] = useState(initialSaved?.duration ?? CURATED_TRACKS[0].durationSec);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(initialSaved?.shuffle ?? false);
  const [repeat, setRepeat] = useState<RepeatMode>(initialSaved?.repeat ?? 'off');
  const [sleepTimer, setSleepTimer] = useState<SleepTimerMode>({ type: 'off' });
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const [queue, setQueue] = useState<Track[]>(initialSaved?.queue ?? CURATED_TRACKS.slice(0, 6));
  const [queueIndex, setQueueIndex] = useState(initialSaved?.queueIndex ?? 0);
  const [isFullScreenOpen, setFullScreenOpen] = useState(false);
  const [fullScreenTab, setFullScreenTab] = useState<'artwork' | 'lyrics' | 'queue' | 'eq'>('artwork');
  const [audiusCatalog, setAudiusCatalog] = useState<Track[]>([]);

  // Audio / YouTube engine refs
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const activeEngineRef = useRef<ActiveEngine>(activeEngine);
  const currentTrackRef = useRef<Track | null>(currentTrack);
  const queueRef = useRef<Track[]>(queue);
  const queueIndexRef = useRef<number>(queueIndex);
  const repeatRef = useRef<RepeatMode>(repeat);
  const shuffleRef = useRef<boolean>(shuffle);
  const sleepTimerRef = useRef<SleepTimerMode>(sleepTimer);
  const settingsRef = useRef(settings);
  const playingFromRef = useRef<PlayingFromContext>(playingFrom);
  const currentTimeRef = useRef<number>(currentTime);
  const durationRef = useRef<number>(duration);
  const pendingResumeSeekRef = useRef<number | null>(
    initialSaved && initialSaved.currentTime > 1 ? initialSaved.currentTime : null
  );
  const lastPersistMsRef = useRef<number>(0);

  activeEngineRef.current = activeEngine;
  currentTrackRef.current = currentTrack;
  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  repeatRef.current = repeat;
  shuffleRef.current = shuffle;
  sleepTimerRef.current = sleepTimer;
  settingsRef.current = settings;
  playingFromRef.current = playingFrom;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;

  const persistCurrentPlaybackNow = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    let latestTime = currentTimeRef.current;
    try {
      if (activeEngineRef.current === 'youtube' && ytReadyRef.current && ytPlayerRef.current) {
        const ytTime = ytPlayerRef.current.getCurrentTime();
        if (Number.isFinite(ytTime) && ytTime > 0 && pendingResumeSeekRef.current === null) {
          latestTime = ytTime;
        }
      } else if (activeEngineRef.current === 'audius' && audioElRef.current?.src) {
        if (Number.isFinite(audioElRef.current.currentTime) && audioElRef.current.currentTime > 0) {
          latestTime = audioElRef.current.currentTime;
        }
      }
    } catch {
      // keep cached currentTimeRef
    }
    savePersistedPlayback({
      currentTrack: track,
      queue: queueRef.current,
      queueIndex: queueIndexRef.current,
      playingFrom: playingFromRef.current,
      activeEngine: activeEngineRef.current,
      currentTime: Math.max(0, latestTime),
      duration: Math.max(1, durationRef.current || track.durationSec || 180),
      shuffle: shuffleRef.current,
      repeat: repeatRef.current,
      savedAt: Date.now(),
    });
    lastPersistMsRef.current = Date.now();
  }, []);

  // Persist immediately whenever track, queue, context, engine, or playback modes change
  useEffect(() => {
    persistCurrentPlaybackNow();
  }, [currentTrack, queue, queueIndex, playingFrom, activeEngine, shuffle, repeat, isPlaying, persistCurrentPlaybackNow]);

  // Throttled position persistence while playing (every 5s to keep playback smooth; flushed instantly on pause/seek/hide)
  useEffect(() => {
    if (!isPlaying) return;
    if (Date.now() - lastPersistMsRef.current >= 5000) {
      persistCurrentPlaybackNow();
    }
  }, [isPlaying, currentTime, persistCurrentPlaybackNow]);

  // Flush final paused/background position when tab hides, closes, or reloads
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        persistCurrentPlaybackNow();
      }
    };
    const handleUnload = () => persistCurrentPlaybackNow();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [persistCurrentPlaybackNow]);

  // Fetch Audius trending tracks in background for real direct-stream catalog & fallback
  useEffect(() => {
    let mounted = true;
    fetchAudiusTrending(12).then((tracks) => {
      if (mounted && tracks.length > 0) {
        setAudiusCatalog(tracks);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Initialize HTML5 Audio + Web Audio API 5-band EQ + AnalyserNode
  const ensureWebAudioGraph = useCallback(() => {
    if (!audioElRef.current) {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      audioElRef.current = audio;
    }

    if (!audioCtxRef.current) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(audioElRef.current);
        const filters = EQ_FREQUENCIES.map((freq, idx) => {
          const f = ctx.createBiquadFilter();
          f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
          f.frequency.value = freq;
          f.Q.value = 1.1;
          f.gain.value = settingsRef.current.equalizerGains[idx] ?? 0;
          return f;
        });

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.8;

        let node: AudioNode = source;
        for (const f of filters) {
          node.connect(f);
          node = f;
        }
        node.connect(analyser);
        analyser.connect(ctx.destination);

        audioCtxRef.current = ctx;
        eqFiltersRef.current = filters;
        setAnalyserNode(analyser);
      } catch {
        // Fallback to plain HTML5 Audio if AudioContext blocked
      }
    }

    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioElRef.current;
  }, []);

  // Helper to resolve Audius stream fallback if YouTube errors or Audius preferred
  const fallbackToAudiusStream = useCallback(
    async (track: Track) => {
      setIsBuffering(true);
      let streamUrl = track.streamUrl;

      if (!streamUrl) {
        const found = await searchAudiusTracks(`${track.title} ${track.artist}`, 3);
        if (found[0]?.streamUrl) {
          streamUrl = found[0].streamUrl;
        } else if (audiusCatalog[0]?.streamUrl) {
          streamUrl = audiusCatalog[Math.floor(Math.random() * audiusCatalog.length)].streamUrl;
        }
      }

      if (!streamUrl) {
        setIsBuffering(false);
        setIsPlaying(false);
        showToast('Audio stream unavailable for this track');
        return;
      }

      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // ignore
      }

      const audio = ensureWebAudioGraph();
      setActiveEngine('audius');
      activeEngineRef.current = 'audius';
      audio.src = streamUrl;
      audio.volume = isMuted ? 0 : settingsRef.current.volume;
      audio.playbackRate = settingsRef.current.playbackSpeed;
      try {
        await audio.play();
        setIsPlaying(true);
        setIsBuffering(false);
      } catch {
        setIsBuffering(false);
        setIsPlaying(false);
      }
    },
    [audiusCatalog, ensureWebAudioGraph, isMuted, showToast]
  );

  // Forward declaration ref for track ended handler
  const handleTrackEndedRef = useRef<() => void>(() => {});

  // Load YouTube IFrame Player API
  useEffect(() => {
    const createYTPlayer = () => {
      if (!window.YT?.Player || !ytContainerRef.current || ytPlayerRef.current) return;
      const initialVideoId = currentTrackRef.current?.youtubeId || CURATED_TRACKS[0].youtubeId;
      const initialStartSec = Math.floor(pendingResumeSeekRef.current ?? 0);
      ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
        height: '1',
        width: '1',
        videoId: initialVideoId,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          ...(initialStartSec > 0 ? { start: initialStartSec } : {}),
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            ytReadyRef.current = true;
            e.target.setVolume(Math.round(settingsRef.current.volume * 100));
          },
          onStateChange: (e) => {
            if (activeEngineRef.current !== 'youtube') return;
            const PS = window.YT?.PlayerState;
            if (!PS) return;
            if (e.data === PS.PLAYING) {
              setIsPlaying(true);
              setIsBuffering(false);
              const d = e.target.getDuration();
              if (d > 0) setDuration(d);
            } else if (e.data === PS.PAUSED) {
              setIsPlaying(false);
              setIsBuffering(false);
            } else if (e.data === PS.BUFFERING) {
              setIsBuffering(true);
            } else if (e.data === PS.ENDED) {
              handleTrackEndedRef.current();
            }
          },
          onError: () => {
            if (activeEngineRef.current === 'youtube' && currentTrackRef.current) {
              fallbackToAudiusStream(currentTrackRef.current);
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      createYTPlayer();
    } else {
      window.onYouTubeIframeAPIReady = createYTPlayer;
      if (!document.getElementById('yt-iframe-api')) {
        const tag = document.createElement('script');
        tag.id = 'yt-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(tag);
      }
    }
  }, [fallbackToAudiusStream]);

  // Attach HTML5 Audio listeners
  useEffect(() => {
    const audio = audioElRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      if (activeEngineRef.current !== 'audius') return;
      setCurrentTime(audio.currentTime || 0);
      if (audio.duration && Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      if (activeEngineRef.current === 'audius') {
        handleTrackEndedRef.current();
      }
    };
    const onWaiting = () => {
      if (activeEngineRef.current === 'audius') setIsBuffering(true);
    };
    const onPlaying = () => {
      if (activeEngineRef.current === 'audius') {
        setIsBuffering(false);
        setIsPlaying(true);
      }
    };
    const onPause = () => {
      if (activeEngineRef.current === 'audius') setIsPlaying(false);
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
    };
  }, [analyserNode]);

  // Poll YouTube current time smoothly (250ms for crisp karaoke lyrics sync)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (activeEngineRef.current === 'youtube' && ytReadyRef.current && ytPlayerRef.current && isPlaying) {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          const d = ytPlayerRef.current.getDuration();
          if (Number.isFinite(t)) setCurrentTime(t);
          if (Number.isFinite(d) && d > 0) setDuration(d);
        } catch {
          // ignore
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  // Sleep Timer Countdown watcher
  useEffect(() => {
    if (sleepTimer.type !== 'countdown') {
      setSleepRemainingSec(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endsAtMs - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      if (rem <= 0) {
        // Pause playback when sleep timer completes
        if (activeEngineRef.current === 'youtube') {
          ytPlayerRef.current?.pauseVideo();
        } else {
          audioElRef.current?.pause();
        }
        setIsPlaying(false);
        setSleepTimer({ type: 'off' });
        showToast('Sleep timer ended — playback paused');
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer, showToast]);

  // Load & start playback for a specific track (optionally resuming at startAtSec)
  const startEnginePlayback = useCallback(
    async (track: Track, startAtSec = 0) => {
      const safeStart = Math.max(0, startAtSec);
      pendingResumeSeekRef.current = null;
      setCurrentTrack(track);
      setCurrentTime(safeStart);
      setDuration(track.durationSec || 180);
      setIsBuffering(true);
      recordPlayHistory(track);

      // Resolve metadata-only tracks (e.g. Spotify-imported tracks > index 36) using cache first
      let effectiveTrack = track;
      if (!effectiveTrack.youtubeId && !effectiveTrack.streamUrl) {
        const cached = getCachedResolvedTrack(effectiveTrack);
        if (cached) {
          effectiveTrack = cached;
          setCurrentTrack(cached);
        } else {
          const resolved = await resolveTrackPlayable(effectiveTrack);
          if (resolved) {
            effectiveTrack = resolved;
            setCurrentTrack(resolved);
          }
        }
      }

      const preferAudius = settingsRef.current.preferAudiusEngine;
      const shouldUseAudius = (preferAudius && Boolean(effectiveTrack.streamUrl)) || (!effectiveTrack.youtubeId && Boolean(effectiveTrack.streamUrl));

      if (shouldUseAudius) {
        try {
          ytPlayerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
        const audio = ensureWebAudioGraph();
        setActiveEngine('audius');
        activeEngineRef.current = 'audius';
        audio.src = effectiveTrack.streamUrl;
        audio.volume = isMuted ? 0 : settingsRef.current.volume;
        audio.playbackRate = settingsRef.current.playbackSpeed;
        if (safeStart > 0.5) {
          const applySeek = () => {
            try {
              audio.currentTime = safeStart;
            } catch {
              // ignore
            }
          };
          if (audio.readyState >= 1) {
            applySeek();
          } else {
            audio.addEventListener('loadedmetadata', applySeek, { once: true });
          }
        }
        try {
          await audio.play();
          setIsPlaying(true);
          setIsBuffering(false);
        } catch {
          setIsBuffering(false);
          setIsPlaying(false);
        }
      } else if (effectiveTrack.youtubeId && ytReadyRef.current && ytPlayerRef.current) {
        if (audioElRef.current) {
          audioElRef.current.pause();
        }
        setActiveEngine('youtube');
        activeEngineRef.current = 'youtube';
        try {
          if (safeStart > 0.5) {
            ytPlayerRef.current.loadVideoById({
              videoId: effectiveTrack.youtubeId,
              startSeconds: safeStart,
            });
          } else {
            ytPlayerRef.current.loadVideoById(effectiveTrack.youtubeId);
          }
          ytPlayerRef.current.setVolume(isMuted ? 0 : Math.round(settingsRef.current.volume * 100));
          ytPlayerRef.current.setPlaybackRate(Math.min(2, Math.max(0.5, settingsRef.current.playbackSpeed)));
          ytPlayerRef.current.playVideo();
        } catch {
          fallbackToAudiusStream(effectiveTrack);
        }
      } else {
        await fallbackToAudiusStream(effectiveTrack);
      }
    },
    [ensureWebAudioGraph, fallbackToAudiusStream, isMuted, recordPlayHistory]
  );

  // Build Smart Shuffle interleaved list respecting taste exclusions & hidden tracks
  const applySmartShuffleWeave = useCallback(
    (baseList: Track[]): Track[] => {
      const pool = [...CURATED_TRACKS, ...audiusCatalog].filter(
        (t) =>
          !hiddenTrackIds.includes(t.id) &&
          !tasteExcludedTrackIds.includes(t.id) &&
          !baseList.some((b) => b.id === t.id)
      );
      if (pool.length === 0) return baseList;
      const result: Track[] = [];
      let pIdx = 0;
      baseList.forEach((item, i) => {
        result.push(item);
        if ((i + 1) % 2 === 0 && pIdx < pool.length) {
          result.push(pool[pIdx++]);
        }
      });
      return result;
    },
    [audiusCatalog, hiddenTrackIds, tasteExcludedTrackIds]
  );

  const playTrack = useCallback(
    (track: Track, list?: Track[], from?: PlayingFromContext) => {
      if (from) setPlayingFrom(from);
      let nextQueue = list && list.length > 0 ? [...list] : [track];
      if (settingsRef.current.smartShuffle) {
        nextQueue = applySmartShuffleWeave(nextQueue);
      }
      const idx = Math.max(0, nextQueue.findIndex((t) => t.id === track.id));
      if (idx === -1) {
        nextQueue = [track, ...nextQueue];
      }
      setQueue(nextQueue);
      setQueueIndex(idx);
      startEnginePlayback(track);
      const upcoming = nextQueue.slice(idx + 1, idx + 3);
      if (upcoming.length > 0) {
        prefetchTracks(upcoming, 2);
      }
    },
    [applySmartShuffleWeave, startEnginePlayback]
  );

  const togglePlayPause = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    if (isPlaying) {
      if (activeEngineRef.current === 'youtube') {
        ytPlayerRef.current?.pauseVideo();
      } else {
        audioElRef.current?.pause();
      }
      setIsPlaying(false);
      persistCurrentPlaybackNow();
    } else {
      const resumeAt = pendingResumeSeekRef.current;
      if (activeEngineRef.current === 'youtube') {
        if (ytReadyRef.current && ytPlayerRef.current && track.youtubeId) {
          if (resumeAt !== null) {
            pendingResumeSeekRef.current = null;
            ytPlayerRef.current.seekTo(resumeAt, true);
          }
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);
        } else {
          startEnginePlayback(track, resumeAt ?? currentTimeRef.current);
        }
      } else if (audioElRef.current?.src) {
        if (audioCtxRef.current?.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
        if (resumeAt !== null) {
          pendingResumeSeekRef.current = null;
          try {
            audioElRef.current.currentTime = resumeAt;
          } catch {
            // ignore
          }
        }
        audioElRef.current.play().catch(() => {});
        setIsPlaying(true);
      } else {
        startEnginePlayback(track, resumeAt ?? currentTimeRef.current);
      }
    }
  }, [isPlaying, persistCurrentPlaybackNow, startEnginePlayback]);

  const seekTo = useCallback((sec: number) => {
    const clamped = Math.max(0, sec);
    setCurrentTime(clamped);
    currentTimeRef.current = clamped;
    if (pendingResumeSeekRef.current !== null) {
      pendingResumeSeekRef.current = clamped;
    }
    if (activeEngineRef.current === 'youtube' && ytReadyRef.current && ytPlayerRef.current) {
      ytPlayerRef.current.seekTo(clamped, true);
    } else if (audioElRef.current?.src) {
      audioElRef.current.currentTime = clamped;
    }
    persistCurrentPlaybackNow();
  }, [persistCurrentPlaybackNow]);

  const skipBy = useCallback(
    (deltaSec: number) => {
      const nextTime = Math.max(0, Math.min(duration || 300, currentTime + deltaSec));
      seekTo(nextTime);
    },
    [currentTime, duration, seekTo]
  );

  const nextTrack = useCallback(() => {
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;

    if (repeatRef.current === 'one' && currentTrackRef.current) {
      seekTo(0);
      if (activeEngineRef.current === 'youtube') ytPlayerRef.current?.playVideo();
      else audioElRef.current?.play().catch(() => {});
      return;
    }

    if (shuffleRef.current && q.length > 1) {
      let randIdx = Math.floor(Math.random() * q.length);
      if (randIdx === idx) randIdx = (idx + 1) % q.length;
      setQueueIndex(randIdx);
      startEnginePlayback(q[randIdx]);
      return;
    }

    if (idx + 1 < q.length) {
      const nextIdx = idx + 1;
      setQueueIndex(nextIdx);
      startEnginePlayback(q[nextIdx]);
    } else if (repeatRef.current === 'all') {
      setQueueIndex(0);
      startEnginePlayback(q[0]);
    } else if (settingsRef.current.autoplay) {
      // Endless Autoplay: fetch real YouTube Music related tracks first, fallback to Audius/catalog
      const active = currentTrackRef.current;
      const playFallbackAutoplay = () => {
        const pool = [...CURATED_TRACKS, ...audiusCatalog].filter(
          (t) =>
            !hiddenTrackIds.includes(t.id) &&
            !tasteExcludedTrackIds.includes(t.id) &&
            t.id !== active?.id
        );
        if (pool.length > 0) {
          const nextPick = pool[Math.floor(Math.random() * pool.length)];
          const updated = [...q, nextPick];
          setQueue(updated);
          setQueueIndex(updated.length - 1);
          setPlayingFrom({ type: 'radio', label: `Autoplay · ${nextPick.genre}` });
          startEnginePlayback(nextPick);
        } else {
          setIsPlaying(false);
        }
      };

      if (active?.youtubeId) {
        fetchRelatedTracksBackend(active.youtubeId).then((related) => {
          const filtered = related.filter(
            (t) =>
              !hiddenTrackIds.includes(t.id) &&
              !tasteExcludedTrackIds.includes(t.id) &&
              !q.some((existing) => existing.youtubeId === t.youtubeId)
          );
          if (filtered.length > 0) {
            const updated = [...q, ...filtered.slice(0, 8)];
            setQueue(updated);
            setQueueIndex(q.length);
            setPlayingFrom({ type: 'radio', label: `Autoplay · ${active.title}` });
            startEnginePlayback(filtered[0]);
          } else {
            playFallbackAutoplay();
          }
        });
      } else {
        playFallbackAutoplay();
      }
    } else {
      setIsPlaying(false);
    }
  }, [audiusCatalog, hiddenTrackIds, seekTo, startEnginePlayback, tasteExcludedTrackIds]);

  // Wire ended handler for Sleep Timer ("End of track") + Auto-next
  useEffect(() => {
    handleTrackEndedRef.current = () => {
      if (sleepTimerRef.current.type === 'end_of_track') {
        setIsPlaying(false);
        setSleepTimer({ type: 'off' });
        showToast('Sleep timer paused playback at end of track');
        return;
      }
      nextTrack();
    };
  }, [nextTrack, showToast]);

  const prevTrack = useCallback(() => {
    if (currentTime > 3) {
      seekTo(0);
      return;
    }
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;
    const prevIdx = idx > 0 ? idx - 1 : q.length - 1;
    setQueueIndex(prevIdx);
    startEnginePlayback(q[prevIdx]);
  }, [currentTime, seekTo, startEnginePlayback]);

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setIsMuted(clamped === 0);
      updateSettings({ volume: clamped });
      if (ytReadyRef.current && ytPlayerRef.current) {
        ytPlayerRef.current.setVolume(Math.round(clamped * 100));
      }
      if (audioElRef.current) {
        audioElRef.current.volume = clamped;
      }
    },
    [updateSettings]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      const effVol = next ? 0 : settingsRef.current.volume || 0.8;
      if (ytReadyRef.current && ytPlayerRef.current) {
        ytPlayerRef.current.setVolume(Math.round(effVol * 100));
      }
      if (audioElRef.current) {
        audioElRef.current.volume = effVol;
      }
      return next;
    });
  }, []);

  const setPlaybackSpeed = useCallback(
    (speed: number) => {
      const clamped = Math.max(0.5, Math.min(3, speed));
      updateSettings({ playbackSpeed: clamped });
      if (audioElRef.current) {
        audioElRef.current.playbackRate = clamped;
      }
      if (ytReadyRef.current && ytPlayerRef.current) {
        // YouTube IFrame supports up to 2.0x natively
        ytPlayerRef.current.setPlaybackRate(Math.min(2, clamped));
      }
      showToast(`Playback speed set to ${clamped}x`);
    },
    [updateSettings, showToast]
  );

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      if (!next && settingsRef.current.smartShuffle) {
        updateSettings({ smartShuffle: false });
      }
      showToast(next ? 'Shuffle enabled' : 'Shuffle off');
      return next;
    });
  }, [updateSettings, showToast]);

  const toggleSmartShuffle = useCallback(() => {
    const next = !settingsRef.current.smartShuffle;
    updateSettings({ smartShuffle: next });
    if (next) {
      setShuffle(true);
      const seed = currentTrackRef.current;
      if (seed?.youtubeId) {
        fetchRelatedTracksBackend(seed.youtubeId).then((related) => {
          const fresh = related.filter(
            (t) => !hiddenTrackIds.includes(t.id) && !tasteExcludedTrackIds.includes(t.id)
          );
          if (fresh.length > 0) {
            setQueue((prev) => {
              const out: Track[] = [];
              let fIdx = 0;
              prev.forEach((item, i) => {
                out.push(item);
                if (i >= queueIndexRef.current && (i - queueIndexRef.current) % 2 === 0 && fIdx < fresh.length) {
                  if (!prev.some((p) => p.youtubeId === fresh[fIdx].youtubeId)) {
                    out.push(fresh[fIdx]);
                  }
                  fIdx++;
                }
              });
              return out;
            });
          } else {
            setQueue((prev) => applySmartShuffleWeave(prev));
          }
        });
      } else {
        setQueue((prev) => applySmartShuffleWeave(prev));
      }
      showToast('Smart Shuffle active — weaving related picks into your queue');
    } else {
      showToast('Smart Shuffle off');
    }
  }, [applySmartShuffleWeave, hiddenTrackIds, tasteExcludedTrackIds, updateSettings, showToast]);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => {
      const next: RepeatMode = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      showToast(next === 'off' ? 'Repeat off' : next === 'all' ? 'Repeat all' : 'Repeat one track');
      return next;
    });
  }, [showToast]);

  const setSleepTimerMinutes = useCallback(
    (minutes: number | 'off' | 'end_of_track') => {
      if (minutes === 'off') {
        setSleepTimer({ type: 'off' });
        showToast('Sleep timer cancelled');
      } else if (minutes === 'end_of_track') {
        setSleepTimer({ type: 'end_of_track' });
        showToast('Sleep timer set for end of current track');
      } else {
        const mins = Math.max(1, Math.min(240, minutes));
        setSleepTimer({
          type: 'countdown',
          endsAtMs: Date.now() + mins * 60 * 1000,
          label: `${mins} min`,
        });
        showToast(`Sleep timer set for ${mins} minutes`);
      }
    },
    [showToast]
  );

  const addToQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => [...prev, track]);
      showToast(`Added "${track.title}" to queue`);
    },
    [showToast]
  );

  const playNextInQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => {
        const copy = [...prev];
        copy.splice(queueIndexRef.current + 1, 0, track);
        return copy;
      });
      showToast(`"${track.title}" will play next`);
    },
    [showToast]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index === queueIndexRef.current || index < 0 || index >= prev.length) return prev;
      const copy = [...prev];
      copy.splice(index, 1);
      if (index < queueIndexRef.current) {
        setQueueIndex((i) => Math.max(0, i - 1));
      }
      return copy;
    });
  }, []);

  const moveQueueItem = useCallback((fromIdx: number, toIdx: number) => {
    setQueue((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      if (fromIdx === queueIndexRef.current) {
        setQueueIndex(toIdx);
      } else if (fromIdx < queueIndexRef.current && toIdx >= queueIndexRef.current) {
        setQueueIndex((i) => i - 1);
      } else if (fromIdx > queueIndexRef.current && toIdx <= queueIndexRef.current) {
        setQueueIndex((i) => i + 1);
      }
      return copy;
    });
  }, []);

  const clearUpcomingQueue = useCallback(() => {
    setQueue((prev) => prev.slice(0, queueIndexRef.current + 1));
    showToast('Cleared upcoming queue');
  }, [showToast]);

  const startSongRadio = useCallback(
    async (seedTrack: Track) => {
      showToast(`Building ${seedTrack.title} Radio...`);
      let relatedTracks: Track[] = [];

      if (seedTrack.youtubeId) {
        relatedTracks = await fetchRelatedTracksBackend(seedTrack.youtubeId);
      }

      const filteredRelated = relatedTracks.filter(
        (t) =>
          t.id !== seedTrack.id &&
          !hiddenTrackIds.includes(t.id) &&
          !tasteExcludedTrackIds.includes(t.id)
      );

      let radioQueue: Track[] = [];
      if (filteredRelated.length > 0) {
        radioQueue = [seedTrack, ...filteredRelated].slice(0, 20);
      } else {
        const localMatches = CURATED_TRACKS.filter(
          (t) =>
            t.id !== seedTrack.id &&
            !hiddenTrackIds.includes(t.id) &&
            !tasteExcludedTrackIds.includes(t.id) &&
            (t.genre === seedTrack.genre || t.artist === seedTrack.artist)
        );
        const audiusMatches = await searchAudiusTracks(seedTrack.genre || seedTrack.artist, 6);
        const others = CURATED_TRACKS.filter(
          (t) => t.id !== seedTrack.id && !localMatches.some((m) => m.id === t.id)
        );
        radioQueue = [seedTrack, ...localMatches, ...audiusMatches, ...others].slice(0, 18);
      }

      playTrack(seedTrack, radioQueue, {
        type: 'radio',
        label: `${seedTrack.title} Radio`,
      });
      showToast(`Playing ${seedTrack.title} Radio (${radioQueue.length} tracks)`);
    },
    [hiddenTrackIds, tasteExcludedTrackIds, playTrack, showToast]
  );

  const applyEqGains = useCallback(
    (gains: number[], presetName = 'Custom') => {
      const safeGains = gains.length === 5 ? gains : EQ_PRESETS.Flat;
      eqFiltersRef.current.forEach((filter, idx) => {
        filter.gain.value = safeGains[idx] ?? 0;
      });
      updateSettings({ equalizerGains: safeGains, eqPreset: presetName });
    },
    [updateSettings]
  );

  const switchPlaybackEngine = useCallback(
    async (engine: ActiveEngine) => {
      updateSettings({ preferAudiusEngine: engine === 'audius' });
      const track = currentTrackRef.current;
      if (!track) return;
      if (engine === 'audius') {
        await fallbackToAudiusStream(track);
        showToast('Switched to Audius Web Audio Engine (EQ & Live FFT active)');
      } else if (track.youtubeId && ytReadyRef.current && ytPlayerRef.current) {
        audioElRef.current?.pause();
        setActiveEngine('youtube');
        activeEngineRef.current = 'youtube';
        ytPlayerRef.current.loadVideoById(track.youtubeId);
        ytPlayerRef.current.playVideo();
        showToast('Switched to YouTube IFrame Player');
      } else {
        showToast('This track streams directly via Audius Web Audio');
      }
    },
    [fallbackToAudiusStream, showToast, updateSettings]
  );

  // Sync Media Session metadata and controls so background/Windows media overlay keeps the paused track
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!currentTrack) return;
    try {
      const artwork = currentTrack.coverUrl
        ? [{ src: currentTrack.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
        : [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }];
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'Music Stream Pro',
        artwork,
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      // Ignore unsupported MediaMetadata environments
    }
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // ignore unsupported action
      }
    };
    safeSet('play', () => {
      if (!isPlaying) togglePlayPause();
    });
    safeSet('pause', () => {
      if (isPlaying) togglePlayPause();
    });
    safeSet('nexttrack', () => nextTrack());
    safeSet('previoustrack', () => prevTrack());
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seekTo(details.seekTime);
      }
    });
  }, [isPlaying, nextTrack, prevTrack, seekTo, togglePlayPause]);

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        playingFrom,
        activeEngine,
        isPlaying,
        isBuffering,
        currentTime,
        duration,
        volume: settings.volume,
        isMuted,
        playbackSpeed: settings.playbackSpeed,
        shuffle,
        smartShuffle: settings.smartShuffle,
        repeat,
        sleepTimer,
        sleepRemainingSec,
        queue,
        queueIndex,
        isFullScreenOpen,
        fullScreenTab,
        analyserNode,
        audiusCatalog,
        setFullScreenOpen,
        setFullScreenTab,
        playTrack,
        togglePlayPause,
        seekTo,
        skipBy,
        nextTrack,
        prevTrack,
        setVolume,
        toggleMute,
        setPlaybackSpeed,
        toggleShuffle,
        toggleSmartShuffle,
        cycleRepeat,
        setSleepTimerMinutes,
        addToQueue,
        playNextInQueue,
        removeFromQueue,
        moveQueueItem,
        clearUpcomingQueue,
        startSongRadio,
        applyEqGains,
        switchPlaybackEngine,
      }}
    >
      {/* Hidden YouTube IFrame Player mount */}
      <div className="fixed -left-[9999px] -top-[9999px] w-1 h-1 opacity-0 pointer-events-none" aria-hidden="true">
        <div ref={ytContainerRef} />
      </div>
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
}
