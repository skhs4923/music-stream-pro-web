import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, signInWithGoogle, signOutUser } from '../lib/firebase';
import {
  clampString,
  DEFAULT_USER_SETTINGS,
  getCurrentMonthKey,
  LikedSongRecord,
  ListeningHistoryEntry,
  Playlist,
  PlaylistFolder,
  PlaylistTrackCompact,
  sanitizeId,
  SearchCategory,
  SearchHistoryEntry,
  toCompactTrack,
  Track,
  UserSettings,
} from '../types/music';
import { COVER_ART, CURATED_TRACKS } from '../data/catalog';
import { downloadPlaylistFile, parseImportedPlaylist, PlaylistExportFormat } from '../services/playlistIO';

const LOCAL_STORAGE_KEY = 'msp_guest_library_v1';

interface GuestSnapshot {
  playlists: Playlist[];
  folders: PlaylistFolder[];
  likedSongs: LikedSongRecord[];
  history: ListeningHistoryEntry[];
  searchHistory: SearchHistoryEntry[];
  followedArtists: string[];
  hiddenTrackIds: string[];
  tasteExcludedTrackIds: string[];
  tasteExcludedPlaylistIds: string[];
  settings: UserSettings;
}

function buildInitialGuestData(): GuestSnapshot {
  const month = getCurrentMonthKey();
  const samplePlaylist: Playlist = {
    id: 'pl_late_night_drive',
    ownerId: 'guest',
    name: 'Late Night Drive',
    description: 'Warm analog synthwave, Tokyo rain lo-fi, and velvet brass after hours.',
    coverUrl: COVER_ART.midnightSynth,
    coverGradient: 'from-amber-700/80 to-[#121212]',
    folderId: '',
    excludeFromTaste: false,
    tracks: CURATED_TRACKS.slice(0, 5).map(toCompactTrack),
    hiddenTrackIds: [],
  };

  const sampleHistory: ListeningHistoryEntry[] = CURATED_TRACKS.slice(0, 6).map((t, idx) => ({
    entryId: `hist_seed_${idx}`,
    ownerId: 'guest',
    trackId: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    genre: t.genre,
    durationSec: t.durationSec,
    listenedSec: Math.round(t.durationSec * 0.9),
    artworkUrl: t.artworkUrl,
    youtubeId: t.youtubeId,
    audiusId: t.audiusId,
    streamUrl: t.streamUrl,
    accentColor: t.accentColor,
    monthKey: month,
  }));

  const sampleLikes: LikedSongRecord[] = CURATED_TRACKS.slice(0, 3).map((t) => ({
    trackId: t.id,
    ownerId: 'guest',
    title: t.title,
    artist: t.artist,
    album: t.album,
    genre: t.genre,
    durationSec: t.durationSec,
    artworkUrl: t.artworkUrl,
    youtubeId: t.youtubeId,
    audiusId: t.audiusId,
    streamUrl: t.streamUrl,
    accentColor: t.accentColor,
  }));

  return {
    playlists: [samplePlaylist],
    folders: [{ id: 'fld_moods', ownerId: 'guest', name: 'Moods & Focus' }],
    likedSongs: sampleLikes,
    history: sampleHistory,
    searchHistory: [
      { searchId: 'sh_1', ownerId: 'guest', query: 'Synthwave', category: 'all' },
      { searchId: 'sh_2', ownerId: 'guest', query: 'Haruka Minami', category: 'artists' },
    ],
    followedArtists: ['Kaito & The Analogues', 'Haruka Minami'],
    hiddenTrackIds: [],
    tasteExcludedTrackIds: [],
    tasteExcludedPlaylistIds: [],
    settings: { ...DEFAULT_USER_SETTINGS },
  };
}

function loadGuestData(): GuestSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return buildInitialGuestData();
    const parsed = JSON.parse(raw);
    return {
      ...buildInitialGuestData(),
      ...parsed,
      settings: { ...DEFAULT_USER_SETTINGS, ...(parsed.settings || {}) },
    };
  } catch {
    return buildInitialGuestData();
  }
}

interface CloudLibraryContextValue {
  user: User | null;
  authReady: boolean;
  profileReady: boolean;
  syncing: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  playlists: Playlist[];
  folders: PlaylistFolder[];
  likedSongs: LikedSongRecord[];
  likedTrackIds: Set<string>;
  history: ListeningHistoryEntry[];
  searchHistory: SearchHistoryEntry[];
  followedArtists: string[];
  hiddenTrackIds: string[];
  tasteExcludedTrackIds: string[];
  tasteExcludedPlaylistIds: string[];
  settings: UserSettings;

  createPlaylist: (name: string, description?: string, initialTracks?: Track[], folderId?: string) => Promise<Playlist>;
  updatePlaylistMeta: (
    playlistId: string,
    updates: { name?: string; description?: string; coverUrl?: string; coverGradient?: string; folderId?: string }
  ) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  toggleHideTrackInPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  toggleExcludePlaylistFromTaste: (playlistId: string) => Promise<void>;

  createFolder: (name: string) => Promise<void>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;

  toggleLikeTrack: (track: Track) => Promise<void>;
  bulkLikeTracks: (tracks: Track[]) => Promise<number>;

  recordPlayHistory: (track: Track, listenedSec?: number) => Promise<void>;
  clearHistory: () => Promise<void>;

  addSearchHistory: (queryStr: string, category: SearchCategory) => Promise<void>;
  deleteSearchHistoryItem: (searchId: string) => Promise<void>;
  clearAllSearchHistory: () => Promise<void>;

  toggleFollowArtist: (artistName: string) => Promise<void>;
  toggleHideTrackGlobal: (trackId: string) => Promise<void>;
  toggleExcludeTrackFromTaste: (trackId: string) => Promise<void>;
  updateSettings: (partial: Partial<UserSettings>) => void;

  importPlaylistFile: (file: File) => Promise<Playlist>;
  exportPlaylist: (playlist: Playlist, format: PlaylistExportFormat) => void;
}

const CloudLibraryContext = createContext<CloudLibraryContextValue | null>(null);

export const CloudLibraryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const initialGuest = useMemo(() => loadGuestData(), []);
  const [playlists, setPlaylists] = useState<Playlist[]>(initialGuest.playlists);
  const [folders, setFolders] = useState<PlaylistFolder[]>(initialGuest.folders);
  const [likedSongs, setLikedSongs] = useState<LikedSongRecord[]>(initialGuest.likedSongs);
  const [history, setHistory] = useState<ListeningHistoryEntry[]>(initialGuest.history);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>(initialGuest.searchHistory);
  const [followedArtists, setFollowedArtists] = useState<string[]>(initialGuest.followedArtists);
  const [hiddenTrackIds, setHiddenTrackIds] = useState<string[]>(initialGuest.hiddenTrackIds);
  const [tasteExcludedTrackIds, setTasteExcludedTrackIds] = useState<string[]>(initialGuest.tasteExcludedTrackIds);
  const [tasteExcludedPlaylistIds, setTasteExcludedPlaylistIds] = useState<string[]>(
    initialGuest.tasteExcludedPlaylistIds
  );
  const [settings, setSettings] = useState<UserSettings>(initialGuest.settings);

  const toastTimerRef = useRef<number | null>(null);
  const shardIdsByPrimaryRef = useRef<Map<string, string[]>>(new Map());

  const mergePlaylistShards = useCallback((rawList: Playlist[]): Playlist[] => {
    const SHARD_PREFIX = '__shard_of:';
    const primaries: Playlist[] = [];
    const shardsByParent = new Map<string, Array<{ part: number; pl: Playlist }>>();

    for (const pl of rawList) {
      const desc = typeof pl.description === 'string' ? pl.description : '';
      if (desc.startsWith(SHARD_PREFIX)) {
        const rest = desc.slice(SHARD_PREFIX.length);
        const [parentId, partStr] = rest.split(':');
        const part = Number.parseInt(partStr || '2', 10) || 2;
        if (parentId) {
          const arr = shardsByParent.get(parentId) || [];
          arr.push({ part, pl });
          shardsByParent.set(parentId, arr);
          continue;
        }
      }
      primaries.push(pl);
    }

    const nextShardMap = new Map<string, string[]>();
    const merged = primaries.map((primary) => {
      const shards = shardsByParent.get(primary.id);
      if (!shards || shards.length === 0) return primary;
      shards.sort((a, b) => a.part - b.part);
      nextShardMap.set(
        primary.id,
        shards.map((s) => s.pl.id)
      );
      const mergedTracks = [...primary.tracks, ...shards.flatMap((s) => s.pl.tracks)];
      return { ...primary, tracks: mergedTracks };
    });

    shardIdsByPrimaryRef.current = nextShardMap;
    return merged;
  }, []);
  const settingsDebounceRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  // Persist guest state locally when not logged in
  useEffect(() => {
    if (!authReady || user) return;
    try {
      const snapshot: GuestSnapshot = {
        playlists,
        folders,
        likedSongs,
        history,
        searchHistory,
        followedArtists,
        hiddenTrackIds,
        tasteExcludedTrackIds,
        tasteExcludedPlaylistIds,
        settings,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors in guest mode
    }
  }, [
    authReady,
    user,
    playlists,
    folders,
    likedSongs,
    history,
    searchHistory,
    followedArtists,
    hiddenTrackIds,
    tasteExcludedTrackIds,
    tasteExcludedPlaylistIds,
    settings,
  ]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfileReady(false);
        const guest = loadGuestData();
        setPlaylists(guest.playlists);
        setFolders(guest.folders);
        setLikedSongs(guest.likedSongs);
        setHistory(guest.history);
        setSearchHistory(guest.searchHistory);
        setFollowedArtists(guest.followedArtists);
        setHiddenTrackIds(guest.hiddenTrackIds);
        setTasteExcludedTrackIds(guest.tasteExcludedTrackIds);
        setTasteExcludedPlaylistIds(guest.tasteExcludedPlaylistIds);
        setSettings(guest.settings);
      }
    });
    return unsubscribe;
  }, []);

  // Ensure /users/{uid} exists on sign-in, then attach live Firestore listeners
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || !user) return;
    let cancelled = false;
    const unsubs: (() => void)[] = [];

    const bootstrapAndSubscribe = async () => {
      setSyncing(true);
      const userDocPath = `users/${uid}`;
      const userRef = doc(db, 'users', uid);

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid,
            displayName: clampString(user.displayName || 'Listener', 120),
            email: clampString(user.email || '', 200),
            photoURL: clampString(user.photoURL || '', 600),
            followedArtists: ['Kaito & The Analogues', 'Haruka Minami'],
            hiddenTrackIds: [],
            tasteExcludedTrackIds: [],
            tasteExcludedPlaylistIds: [],
            settings: { ...DEFAULT_USER_SETTINGS },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        if (!cancelled) handleFirestoreError(error, OperationType.WRITE, userDocPath);
        return;
      }

      if (cancelled) return;
      setProfileReady(true);

      // 1. User Profile live listener
      unsubs.push(
        onSnapshot(
          userRef,
          (docSnap) => {
            if (!docSnap.exists()) return;
            const d = docSnap.data();
            setFollowedArtists(Array.isArray(d.followedArtists) ? d.followedArtists : []);
            setHiddenTrackIds(Array.isArray(d.hiddenTrackIds) ? d.hiddenTrackIds : []);
            setTasteExcludedTrackIds(Array.isArray(d.tasteExcludedTrackIds) ? d.tasteExcludedTrackIds : []);
            setTasteExcludedPlaylistIds(Array.isArray(d.tasteExcludedPlaylistIds) ? d.tasteExcludedPlaylistIds : []);
            if (d.settings) {
              setSettings({ ...DEFAULT_USER_SETTINGS, ...d.settings });
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, userDocPath)
        )
      );

      // 2. Playlists live listener
      const plPath = `users/${uid}/playlists`;
      unsubs.push(
        onSnapshot(
          query(collection(db, plPath), where('ownerId', '==', uid), limit(100)),
          (snap) => {
            const list: Playlist[] = snap.docs.map((d) => d.data() as Playlist);
            setPlaylists(mergePlaylistShards(list));
            setSyncing(false);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, plPath)
        )
      );

      // 3. Folders live listener
      const fldPath = `users/${uid}/folders`;
      unsubs.push(
        onSnapshot(
          query(collection(db, fldPath), where('ownerId', '==', uid), limit(50)),
          (snap) => {
            setFolders(snap.docs.map((d) => d.data() as PlaylistFolder));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, fldPath)
        )
      );

      // 4. Liked Songs live listener
      const likesPath = `users/${uid}/likedSongs`;
      unsubs.push(
        onSnapshot(
          query(collection(db, likesPath), where('ownerId', '==', uid), limit(200)),
          (snap) => {
            const items = snap.docs.map((d) => d.data() as LikedSongRecord);
            items.sort((a, b) => {
              const ta = (a.likedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
              const tb = (b.likedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
              return tb - ta;
            });
            setLikedSongs(items);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, likesPath)
        )
      );

      // 5. Listening History live listener
      const histPath = `users/${uid}/history`;
      unsubs.push(
        onSnapshot(
          query(collection(db, histPath), where('ownerId', '==', uid), limit(200)),
          (snap) => {
            const items = snap.docs.map((d) => d.data() as ListeningHistoryEntry);
            items.sort((a, b) => {
              const ta = (a.playedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
              const tb = (b.playedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
              return tb - ta;
            });
            setHistory(items);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, histPath)
        )
      );

      // 6. Search History live listener
      const searchPath = `users/${uid}/searchHistory`;
      unsubs.push(
        onSnapshot(
          query(collection(db, searchPath), where('ownerId', '==', uid), limit(50)),
          (snap) => {
            const items = snap.docs.map((d) => d.data() as SearchHistoryEntry);
            items.sort((a, b) => {
              const ta = (a.searchedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
              const tb = (b.searchedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
              return tb - ta;
            });
            setSearchHistory(items);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, searchPath)
        )
      );
    };

    bootstrapAndSubscribe();

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, user]);

  const loginWithGoogle = useCallback(async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google — Cloud sync active');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled';
      showToast(msg.includes('popup-closed') ? 'Sign-in cancelled' : 'Could not complete Google Sign-In');
    }
  }, [showToast]);

  const logout = useCallback(async () => {
    await signOutUser();
    showToast('Signed out — switched to local mode');
  }, [showToast]);

  const likedTrackIds = useMemo(() => new Set(likedSongs.map((s) => s.trackId)), [likedSongs]);

  // =========================================================================
  // Playlists CRUD
  // =========================================================================
  const syncShardedTracksToFirestore = useCallback(
    async (activeUid: string, primary: Playlist, allTracks: PlaylistTrackCompact[]) => {
      const chunks: PlaylistTrackCompact[][] = [];
      for (let i = 0; i < allTracks.length; i += 200) {
        chunks.push(allTracks.slice(i, i + 200));
      }
      if (chunks.length === 0) chunks.push([]);

      const primaryPath = `users/${activeUid}/playlists/${primary.id}`;
      try {
        await updateDoc(doc(db, 'users', activeUid, 'playlists', primary.id), {
          tracks: chunks[0],
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, primaryPath);
      }

      const existingShards = new Set(shardIdsByPrimaryRef.current.get(primary.id) || []);
      const desiredShards = new Set<string>();

      for (let k = 1; k < chunks.length; k++) {
        const partNum = k + 1;
        const shardId = sanitizeId(`${primary.id.slice(0, 115)}__part${partNum}`, 'pl');
        desiredShards.add(shardId);
        const shardPath = `users/${activeUid}/playlists/${shardId}`;
        try {
          if (existingShards.has(shardId)) {
            await updateDoc(doc(db, 'users', activeUid, 'playlists', shardId), {
              tracks: chunks[k],
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'users', activeUid, 'playlists', shardId), {
              id: shardId,
              ownerId: activeUid,
              name: clampString(`${primary.name} (Part ${partNum})`, 120),
              description: `__shard_of:${primary.id}:${partNum}`,
              coverUrl: clampString(primary.coverUrl || '', 600),
              coverGradient: clampString(primary.coverGradient || '', 120),
              folderId: '',
              excludeFromTaste: false,
              tracks: chunks[k],
              hiddenTrackIds: [],
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, shardPath);
        }
      }

      for (const oldShardId of existingShards) {
        if (!desiredShards.has(oldShardId)) {
          try {
            await deleteDoc(doc(db, 'users', activeUid, 'playlists', oldShardId));
          } catch {
            // Ignore cleanup failure on removed shard
          }
        }
      }
    },
    []
  );

  const createPlaylist = useCallback(
    async (name: string, description = '', initialTracks: Track[] = [], folderId = ''): Promise<Playlist> => {
      const id = sanitizeId(`pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'pl');
      const allCompactTracks = initialTracks.map(toCompactTrack);
      const firstChunk = allCompactTracks.slice(0, 200);
      const coverUrl = allCompactTracks[0]?.artworkUrl || COVER_ART.solarPulse;
      const playlistObj: Playlist = {
        id,
        ownerId: uid || 'guest',
        name: clampString(name, 120) || 'My Playlist',
        description: clampString(description, 500),
        coverUrl: clampString(coverUrl, 600),
        coverGradient: 'from-emerald-700/70 to-[#121212]',
        folderId: clampString(folderId, 128),
        excludeFromTaste: false,
        tracks: firstChunk,
        hiddenTrackIds: [],
      };

      if (uid && profileReady) {
        const path = `users/${uid}/playlists/${id}`;
        try {
          await setDoc(doc(db, 'users', uid, 'playlists', id), {
            ...playlistObj,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          for (let i = 200, partNum = 2; i < allCompactTracks.length; i += 200, partNum++) {
            const shardId = sanitizeId(`${id.slice(0, 115)}__part${partNum}`, 'pl');
            const shardChunk = allCompactTracks.slice(i, i + 200);
            await setDoc(doc(db, 'users', uid, 'playlists', shardId), {
              id: shardId,
              ownerId: uid,
              name: clampString(`${playlistObj.name} (Part ${partNum})`, 120),
              description: `__shard_of:${id}:${partNum}`,
              coverUrl: playlistObj.coverUrl,
              coverGradient: playlistObj.coverGradient,
              folderId: '',
              excludeFromTaste: false,
              tracks: shardChunk,
              hiddenTrackIds: [],
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        setPlaylists((prev) => [{ ...playlistObj, tracks: allCompactTracks }, ...prev]);
      }
      showToast(`Created playlist "${playlistObj.name}" (${allCompactTracks.length} tracks)`);
      return { ...playlistObj, tracks: allCompactTracks };
    },
    [uid, profileReady, showToast]
  );

  const updatePlaylistMeta = useCallback(
    async (
      playlistId: string,
      updates: { name?: string; description?: string; coverUrl?: string; coverGradient?: string; folderId?: string }
    ) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const nextName = updates.name !== undefined ? clampString(updates.name, 120) || target.name : target.name;
      const nextDesc = updates.description !== undefined ? clampString(updates.description, 500) : target.description;
      const nextCover = updates.coverUrl !== undefined ? clampString(updates.coverUrl, 600) : target.coverUrl;
      const nextGrad =
        updates.coverGradient !== undefined ? clampString(updates.coverGradient, 120) : target.coverGradient;
      const nextFolder = updates.folderId !== undefined ? clampString(updates.folderId, 128) : target.folderId;

      if (uid && profileReady) {
        const path = `users/${uid}/playlists/${playlistId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'playlists', playlistId), {
            name: nextName,
            description: nextDesc,
            coverUrl: nextCover,
            coverGradient: nextGrad,
            folderId: nextFolder,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId
              ? { ...p, name: nextName, description: nextDesc, coverUrl: nextCover, coverGradient: nextGrad, folderId: nextFolder }
              : p
          )
        );
      }
      showToast('Playlist details saved');
    },
    [playlists, uid, profileReady, showToast]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      if (uid && profileReady) {
        const path = `users/${uid}/playlists/${playlistId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'playlists', playlistId));
          const shardIds = shardIdsByPrimaryRef.current.get(playlistId) || [];
          for (const shardId of shardIds) {
            await deleteDoc(doc(db, 'users', uid, 'playlists', shardId)).catch(() => {});
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      }
      showToast('Playlist deleted');
    },
    [uid, profileReady, showToast]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, track: Track) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const compact = toCompactTrack(track);
      if (target.tracks.some((t) => t.id === compact.id)) {
        showToast(`Already in "${target.name}"`);
        return;
      }
      const nextTracks: PlaylistTrackCompact[] = [...target.tracks, compact];
      if (uid && profileReady) {
        await syncShardedTracksToFirestore(uid, target, nextTracks);
      } else {
        setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? { ...p, tracks: nextTracks } : p)));
      }
      showToast(`Added "${track.title}" to ${target.name}`);
    },
    [playlists, uid, profileReady, showToast, syncShardedTracksToFirestore]
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const nextTracks = target.tracks.filter((t) => t.id !== trackId);
      if (uid && profileReady) {
        await syncShardedTracksToFirestore(uid, target, nextTracks);
      } else {
        setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? { ...p, tracks: nextTracks } : p)));
      }
      showToast('Removed from playlist');
    },
    [playlists, uid, profileReady, showToast, syncShardedTracksToFirestore]
  );

  const toggleHideTrackInPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const exists = target.hiddenTrackIds.includes(trackId);
      const nextHidden = exists
        ? target.hiddenTrackIds.filter((id) => id !== trackId)
        : [...target.hiddenTrackIds, trackId].slice(0, 200);

      if (uid && profileReady) {
        const path = `users/${uid}/playlists/${playlistId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'playlists', playlistId), {
            hiddenTrackIds: nextHidden,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setPlaylists((prev) =>
          prev.map((p) => (p.id === playlistId ? { ...p, hiddenTrackIds: nextHidden } : p))
        );
      }
      showToast(exists ? 'Track unhidden in playlist' : 'Track hidden in playlist');
    },
    [playlists, uid, profileReady, showToast]
  );

  const toggleExcludePlaylistFromTaste = useCallback(
    async (playlistId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const nextVal = !target.excludeFromTaste;

      if (uid && profileReady) {
        const path = `users/${uid}/playlists/${playlistId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'playlists', playlistId), {
            excludeFromTaste: nextVal,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setPlaylists((prev) =>
          prev.map((p) => (p.id === playlistId ? { ...p, excludeFromTaste: nextVal } : p))
        );
      }
      showToast(nextVal ? 'Excluded playlist from your taste profile' : 'Included playlist in your taste profile');
    },
    [playlists, uid, profileReady, showToast]
  );

  // =========================================================================
  // Folders CRUD
  // =========================================================================
  const createFolder = useCallback(
    async (name: string) => {
      const id = sanitizeId(`fld_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, 'fld');
      const cleanName = clampString(name, 80) || 'New Folder';
      const folder: PlaylistFolder = { id, ownerId: uid || 'guest', name: cleanName };
      if (uid && profileReady) {
        const path = `users/${uid}/folders/${id}`;
        try {
          await setDoc(doc(db, 'users', uid, 'folders', id), {
            ...folder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        setFolders((prev) => [...prev, folder]);
      }
      showToast(`Created folder "${cleanName}"`);
    },
    [uid, profileReady, showToast]
  );

  const renameFolder = useCallback(
    async (folderId: string, name: string) => {
      const cleanName = clampString(name, 80);
      if (!cleanName) return;
      if (uid && profileReady) {
        const path = `users/${uid}/folders/${folderId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'folders', folderId), {
            name: cleanName,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, name: cleanName } : f)));
      }
      showToast('Folder renamed');
    },
    [uid, profileReady, showToast]
  );

  const deleteFolder = useCallback(
    async (folderId: string) => {
      if (uid && profileReady) {
        const path = `users/${uid}/folders/${folderId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'folders', folderId));
          const inFolder = playlists.filter((p) => p.folderId === folderId);
          for (const pl of inFolder) {
            await updateDoc(doc(db, 'users', uid, 'playlists', pl.id), {
              folderId: '',
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        setFolders((prev) => prev.filter((f) => f.id !== folderId));
        setPlaylists((prev) => prev.map((p) => (p.folderId === folderId ? { ...p, folderId: '' } : p)));
      }
      showToast('Folder removed');
    },
    [uid, profileReady, playlists, showToast]
  );

  // =========================================================================
  // Liked Songs & Heart+ Bulk Like
  // =========================================================================
  const toggleLikeTrack = useCallback(
    async (track: Track) => {
      const cleanId = sanitizeId(track.id, 'trk');
      const isLiked = likedTrackIds.has(cleanId);

      if (uid && profileReady) {
        const path = `users/${uid}/likedSongs/${cleanId}`;
        try {
          if (isLiked) {
            await deleteDoc(doc(db, 'users', uid, 'likedSongs', cleanId));
          } else {
            const c = toCompactTrack(track);
            await setDoc(doc(db, 'users', uid, 'likedSongs', cleanId), {
              trackId: cleanId,
              ownerId: uid,
              title: c.title,
              artist: c.artist,
              album: c.album,
              genre: c.genre,
              durationSec: c.durationSec,
              artworkUrl: c.artworkUrl,
              youtubeId: c.youtubeId,
              audiusId: c.audiusId,
              streamUrl: c.streamUrl,
              accentColor: c.accentColor,
              likedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, isLiked ? OperationType.DELETE : OperationType.CREATE, path);
        }
      } else {
        if (isLiked) {
          setLikedSongs((prev) => prev.filter((s) => s.trackId !== cleanId));
        } else {
          const c = toCompactTrack(track);
          setLikedSongs((prev) => [{ ...c, trackId: cleanId, ownerId: 'guest' }, ...prev]);
        }
      }
      showToast(isLiked ? 'Removed from Liked Songs' : 'Added to Liked Songs');
    },
    [likedTrackIds, uid, profileReady, showToast]
  );

  const bulkLikeTracks = useCallback(
    async (tracks: Track[]): Promise<number> => {
      const toAdd = tracks.filter((t) => !likedTrackIds.has(sanitizeId(t.id, 'trk'))).slice(0, 50);
      if (toAdd.length === 0) {
        showToast('All tracks are already in Liked Songs');
        return 0;
      }

      if (uid && profileReady) {
        const path = `users/${uid}/likedSongs`;
        try {
          const batch = writeBatch(db);
          for (const track of toAdd) {
            const c = toCompactTrack(track);
            const ref = doc(db, 'users', uid, 'likedSongs', c.id);
            batch.set(ref, {
              trackId: c.id,
              ownerId: uid,
              title: c.title,
              artist: c.artist,
              album: c.album,
              genre: c.genre,
              durationSec: c.durationSec,
              artworkUrl: c.artworkUrl,
              youtubeId: c.youtubeId,
              audiusId: c.audiusId,
              streamUrl: c.streamUrl,
              accentColor: c.accentColor,
              likedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      } else {
        const newItems: LikedSongRecord[] = toAdd.map((t) => {
          const c = toCompactTrack(t);
          return { ...c, trackId: c.id, ownerId: 'guest' };
        });
        setLikedSongs((prev) => [...newItems, ...prev]);
      }

      showToast(`Heart+ added ${toAdd.length} songs to Liked Songs`);
      return toAdd.length;
    },
    [likedTrackIds, uid, profileReady, showToast]
  );

  // =========================================================================
  // Listening History (Recents + Sound Capsule)
  // =========================================================================
  const recordPlayHistory = useCallback(
    async (track: Track, listenedSec?: number) => {
      const entryId = sanitizeId(`hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'hist');
      const c = toCompactTrack(track);
      const entry: ListeningHistoryEntry = {
        entryId,
        ownerId: uid || 'guest',
        trackId: c.id,
        title: c.title,
        artist: c.artist,
        album: c.album,
        genre: c.genre,
        durationSec: c.durationSec,
        listenedSec: Math.max(10, Math.min(86400, Math.round(listenedSec ?? c.durationSec * 0.75))),
        artworkUrl: c.artworkUrl,
        youtubeId: c.youtubeId,
        audiusId: c.audiusId,
        streamUrl: c.streamUrl,
        accentColor: c.accentColor,
        monthKey: getCurrentMonthKey(),
      };

      if (uid && profileReady) {
        const path = `users/${uid}/history/${entryId}`;
        try {
          await setDoc(doc(db, 'users', uid, 'history', entryId), {
            ...entry,
            playedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        setHistory((prev) => [entry, ...prev].slice(0, 200));
      }
    },
    [uid, profileReady]
  );

  const clearHistory = useCallback(async () => {
    if (uid && profileReady) {
      const path = `users/${uid}/history`;
      try {
        const batch = writeBatch(db);
        history.slice(0, 100).forEach((h) => {
          batch.delete(doc(db, 'users', uid, 'history', h.entryId));
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    } else {
      setHistory([]);
    }
    showToast('Listening history cleared');
  }, [uid, profileReady, history, showToast]);

  // =========================================================================
  // Search History
  // =========================================================================
  const addSearchHistory = useCallback(
    async (queryStr: string, category: SearchCategory) => {
      const clean = clampString(queryStr, 160);
      if (!clean) return;
      const searchId = sanitizeId(`sh_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, 'sh');
      const entry: SearchHistoryEntry = {
        searchId,
        ownerId: uid || 'guest',
        query: clean,
        category,
      };
      if (uid && profileReady) {
        const path = `users/${uid}/searchHistory/${searchId}`;
        try {
          await setDoc(doc(db, 'users', uid, 'searchHistory', searchId), {
            ...entry,
            searchedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        setSearchHistory((prev) => [entry, ...prev.filter((i) => i.query.toLowerCase() !== clean.toLowerCase())].slice(0, 40));
      }
    },
    [uid, profileReady]
  );

  const deleteSearchHistoryItem = useCallback(
    async (searchId: string) => {
      if (uid && profileReady) {
        const path = `users/${uid}/searchHistory/${searchId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'searchHistory', searchId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        setSearchHistory((prev) => prev.filter((s) => s.searchId !== searchId));
      }
    },
    [uid, profileReady]
  );

  const clearAllSearchHistory = useCallback(async () => {
    if (uid && profileReady) {
      const path = `users/${uid}/searchHistory`;
      try {
        const batch = writeBatch(db);
        searchHistory.slice(0, 50).forEach((s) => {
          batch.delete(doc(db, 'users', uid, 'searchHistory', s.searchId));
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    } else {
      setSearchHistory([]);
    }
    showToast('Search history cleared');
  }, [uid, profileReady, searchHistory, showToast]);

  // =========================================================================
  // Profile Preferences (Follow Artist, Hide Track, Taste Exclusions, Settings)
  // =========================================================================
  const toggleFollowArtist = useCallback(
    async (artistName: string) => {
      const clean = clampString(artistName, 160);
      if (!clean) return;
      const isFollowing = followedArtists.includes(clean);
      const next = isFollowing
        ? followedArtists.filter((a) => a !== clean)
        : [...followedArtists, clean].slice(0, 100);

      if (uid && profileReady) {
        const path = `users/${uid}`;
        try {
          await updateDoc(doc(db, 'users', uid), {
            followedArtists: next,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setFollowedArtists(next);
      }
      showToast(isFollowing ? `Unfollowed ${clean}` : `Following ${clean}`);
    },
    [followedArtists, uid, profileReady, showToast]
  );

  const toggleHideTrackGlobal = useCallback(
    async (trackId: string) => {
      const clean = sanitizeId(trackId, 'trk');
      const isHidden = hiddenTrackIds.includes(clean);
      const next = isHidden ? hiddenTrackIds.filter((id) => id !== clean) : [...hiddenTrackIds, clean].slice(0, 200);
      if (uid && profileReady) {
        const path = `users/${uid}`;
        try {
          await updateDoc(doc(db, 'users', uid), {
            hiddenTrackIds: next,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setHiddenTrackIds(next);
      }
      showToast(isHidden ? 'Track unhidden' : 'Track hidden from recommendations');
    },
    [hiddenTrackIds, uid, profileReady, showToast]
  );

  const toggleExcludeTrackFromTaste = useCallback(
    async (trackId: string) => {
      const clean = sanitizeId(trackId, 'trk');
      const isEx = tasteExcludedTrackIds.includes(clean);
      const next = isEx
        ? tasteExcludedTrackIds.filter((id) => id !== clean)
        : [...tasteExcludedTrackIds, clean].slice(0, 200);
      if (uid && profileReady) {
        const path = `users/${uid}`;
        try {
          await updateDoc(doc(db, 'users', uid), {
            tasteExcludedTrackIds: next,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setTasteExcludedTrackIds(next);
      }
      showToast(isEx ? 'Included track in taste profile' : 'Excluded track from taste profile');
    },
    [tasteExcludedTrackIds, uid, profileReady, showToast]
  );

  const updateSettings = useCallback(
    (partial: Partial<UserSettings>) => {
      setSettings((prev) => {
        const merged: UserSettings = {
          ...prev,
          ...partial,
          playbackSpeed: Math.max(0.5, Math.min(3, partial.playbackSpeed ?? prev.playbackSpeed)),
          volume: Math.max(0, Math.min(1, partial.volume ?? prev.volume)),
          crossfadeSec: Math.max(0, Math.min(12, partial.crossfadeSec ?? prev.crossfadeSec)),
          equalizerGains:
            partial.equalizerGains && partial.equalizerGains.length === 5
              ? partial.equalizerGains
              : prev.equalizerGains,
        };

        if (uid && profileReady) {
          if (settingsDebounceRef.current) window.clearTimeout(settingsDebounceRef.current);
          settingsDebounceRef.current = window.setTimeout(async () => {
            const path = `users/${uid}`;
            try {
              await updateDoc(doc(db, 'users', uid), {
                settings: merged,
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, path);
            }
          }, 1200);
        }
        return merged;
      });
    },
    [uid, profileReady]
  );

  // =========================================================================
  // M3U / JSON / CSV Import & Export
  // =========================================================================
  const importPlaylistFile = useCallback(
    async (file: File): Promise<Playlist> => {
      const text = await file.text();
      const parsed = parseImportedPlaylist(text, file.name);
      const tracksAsFull: Track[] = parsed.tracks.map((t) => ({ ...t }));
      const created = await createPlaylist(parsed.name, parsed.description, tracksAsFull);
      showToast(`Imported "${created.name}" (${created.tracks.length} tracks)`);
      return created;
    },
    [createPlaylist, showToast]
  );

  const exportPlaylist = useCallback(
    (playlist: Playlist, format: PlaylistExportFormat) => {
      downloadPlaylistFile(playlist, format);
      showToast(`Exported "${playlist.name}" as ${format.toUpperCase()}`);
    },
    [showToast]
  );

  const value: CloudLibraryContextValue = {
    user,
    authReady,
    profileReady,
    syncing,
    toastMessage,
    showToast,
    loginWithGoogle,
    logout,
    playlists,
    folders,
    likedSongs,
    likedTrackIds,
    history,
    searchHistory,
    followedArtists,
    hiddenTrackIds,
    tasteExcludedTrackIds,
    tasteExcludedPlaylistIds,
    settings,
    createPlaylist,
    updatePlaylistMeta,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    toggleHideTrackInPlaylist,
    toggleExcludePlaylistFromTaste,
    createFolder,
    renameFolder,
    deleteFolder,
    toggleLikeTrack,
    bulkLikeTracks,
    recordPlayHistory,
    clearHistory,
    addSearchHistory,
    deleteSearchHistoryItem,
    clearAllSearchHistory,
    toggleFollowArtist,
    toggleHideTrackGlobal,
    toggleExcludeTrackFromTaste,
    updateSettings,
    importPlaylistFile,
    exportPlaylist,
  };

  return <CloudLibraryContext.Provider value={value}>{children}</CloudLibraryContext.Provider>;
};

export function useCloudLibrary() {
  const ctx = useContext(CloudLibraryContext);
  if (!ctx) throw new Error('useCloudLibrary must be used within CloudLibraryProvider');
  return ctx;
}
