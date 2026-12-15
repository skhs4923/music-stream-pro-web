import React, { useMemo, useState } from 'react';
import { BarChart3, Clock, Disc3, Music2, Play, Share2, Users } from 'lucide-react';
import { AppRoute, compactToTrack, getCurrentMonthKey } from '../types/music';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkImage } from './ArtworkImage';

interface SoundCapsuleViewProps {
  onNavigate: (route: AppRoute) => void;
}

function formatMonthLabel(key: string): string {
  if (key === 'all') return 'All Time';
  const [y, m] = key.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export const SoundCapsuleView: React.FC<SoundCapsuleViewProps> = ({ onNavigate }) => {
  const { history, tasteExcludedTrackIds, followedArtists, toggleFollowArtist, showToast } = useCloudLibrary();
  const { playTrack } = usePlayer();

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getCurrentMonthKey()]);
    history.forEach((h) => {
      if (h.monthKey) set.add(h.monthKey);
    });
    return ['all', ...Array.from(set).sort().reverse()];
  }, [history]);

  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());

  const scopedHistory = useMemo(() => {
    return history.filter((h) => {
      if (tasteExcludedTrackIds.includes(h.trackId)) return false;
      if (selectedMonth === 'all') return true;
      return h.monthKey === selectedMonth;
    });
  }, [history, tasteExcludedTrackIds, selectedMonth]);

  const stats = useMemo(() => {
    const totalSec = scopedHistory.reduce((acc, h) => acc + (h.listenedSec || h.durationSec || 180), 0);
    const totalMinutes = Math.round(totalSec / 60);

    const artistMap = new Map<string, { name: string; plays: number; minutes: number; artworkUrl: string }>();
    const trackMap = new Map<string, { entry: (typeof scopedHistory)[0]; plays: number }>();
    const genreMap = new Map<string, number>();

    scopedHistory.forEach((h) => {
      const mins = (h.listenedSec || h.durationSec || 180) / 60;
      const a = artistMap.get(h.artist);
      if (a) {
        a.plays += 1;
        a.minutes += mins;
      } else {
        artistMap.set(h.artist, { name: h.artist, plays: 1, minutes: mins, artworkUrl: h.artworkUrl });
      }

      const t = trackMap.get(h.trackId);
      if (t) t.plays += 1;
      else trackMap.set(h.trackId, { entry: h, plays: 1 });

      const g = h.genre || 'Music';
      genreMap.set(g, (genreMap.get(g) || 0) + 1);
    });

    const topArtists = Array.from(artistMap.values()).sort((a, b) => b.plays - a.plays).slice(0, 5);
    const topTracks = Array.from(trackMap.values()).sort((a, b) => b.plays - a.plays).slice(0, 5);
    const topGenres = Array.from(genreMap.entries())
      .map(([genre, count]) => ({ genre, count, pct: Math.round((count / Math.max(1, scopedHistory.length)) * 100) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      totalMinutes,
      totalPlays: scopedHistory.length,
      uniqueTracks: trackMap.size,
      uniqueArtists: artistMap.size,
      topGenre: topGenres[0]?.genre || '—',
      topArtists,
      topTracks,
      topGenres,
    };
  }, [scopedHistory]);

  const handleShareCapsule = async () => {
    const summary = `My ${formatMonthLabel(selectedMonth)} Sound Capsule on Music Stream Pro: ${stats.totalMinutes} mins listened · Top Artist: ${stats.topArtists[0]?.name || 'None'} · Top Genre: ${stats.topGenre}`;
    try {
      await navigator.clipboard.writeText(summary);
      showToast('Sound Capsule summary copied to clipboard');
    } catch {
      showToast(summary);
    }
  };

  const genreBarColors = ['#1DB954', '#0d9488', '#d97706', '#2563eb', '#9333ea'];

  return (
    <div className="space-y-8 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#1DB954]">Monthly Rewind</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-0.5">Sound Capsule</h1>
          <p className="text-xs text-[#B3B3B3] mt-1">
            Listening insights powered by your synced history (excluding taste-excluded tracks)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-[#282828] border border-white/10 rounded-full px-4 py-2 text-xs font-semibold text-white focus:outline-none focus:border-[#1DB954] cursor-pointer"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
          <button
            onClick={handleShareCapsule}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share Capsule
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard icon={<Clock className="w-4 h-4 text-[#1DB954]" />} label="Minutes Listened" value={`${stats.totalMinutes}`} sub={`${stats.totalPlays} streams`} />
        <KpiCard icon={<Music2 className="w-4 h-4 text-[#1DB954]" />} label="Unique Tracks" value={`${stats.uniqueTracks}`} sub="Songs explored" />
        <KpiCard icon={<Users className="w-4 h-4 text-[#1DB954]" />} label="Unique Artists" value={`${stats.uniqueArtists}`} sub="Creators heard" />
        <KpiCard icon={<Disc3 className="w-4 h-4 text-[#1DB954]" />} label="Top Genre" value={stats.topGenre} sub={formatMonthLabel(selectedMonth)} />
      </div>

      {scopedHistory.length === 0 ? (
        <div className="bg-[#181818] border border-white/5 rounded-xl p-10 text-center space-y-2">
          <BarChart3 className="w-9 h-9 text-[#727272] mx-auto" />
          <p className="text-sm font-semibold text-white">No listening activity for {formatMonthLabel(selectedMonth)}</p>
          <p className="text-xs text-[#B3B3B3]">Stream tracks from Home or Search to populate your Sound Capsule.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Top Artists */}
          <section className="bg-[#181818] border border-white/5 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Top Artists</h2>
            <div className="space-y-3.5">
              {stats.topArtists.map((artist, idx) => {
                const maxPlays = stats.topArtists[0]?.plays || 1;
                const pct = Math.max(12, Math.round((artist.plays / maxPlays) * 100));
                const isFollowing = followedArtists.includes(artist.name);
                return (
                  <div key={artist.name} className="space-y-1.5">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono tabular-nums text-[#727272] w-4">{idx + 1}</span>
                      <ArtworkImage src={artist.artworkUrl} alt={artist.name} className="w-10 h-10" rounded="rounded-full" />
                      <div className="min-w-0 flex-1">
                        <button
                          onClick={() => onNavigate({ view: 'artist', artistName: artist.name })}
                          className="text-sm font-semibold text-white hover:underline truncate block cursor-pointer"
                        >
                          {artist.name}
                        </button>
                        <p className="text-xs text-[#B3B3B3] tabular-nums">
                          {artist.plays} plays · {Math.round(artist.minutes)} min
                        </p>
                      </div>
                      <button
                        onClick={() => toggleFollowArtist(artist.name)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                          isFollowing
                            ? 'bg-[#1DB954]/20 text-[#1DB954] border border-[#1DB954]/40'
                            : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                    <div className="h-1.5 bg-[#282828] rounded-full overflow-hidden ml-7">
                      <div className="h-full bg-[#1DB954] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Top Tracks */}
          <section className="bg-[#181818] border border-white/5 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Top Songs</h2>
            <div className="space-y-2">
              {stats.topTracks.map(({ entry, plays }, idx) => {
                const track = compactToTrack({ ...entry, id: entry.trackId });
                return (
                  <div
                    key={entry.trackId}
                    onClick={() => playTrack(track, [track], { type: 'mix', label: 'Sound Capsule Top Songs' })}
                    className="group flex items-center gap-3 p-2 rounded-lg hover:bg-[#242424] transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-mono tabular-nums text-[#727272] w-4 text-center">{idx + 1}</span>
                    <ArtworkImage src={entry.artworkUrl} alt={entry.title} accentColor={entry.accentColor} className="w-11 h-11" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{entry.title}</p>
                      <p className="text-xs text-[#B3B3B3] truncate">{entry.artist}</p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#1DB954]">{plays} plays</span>
                    <span className="w-8 h-8 rounded-full bg-[#1DB954] text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Genre Mix */}
          <section className="lg:col-span-2 bg-[#181818] border border-white/5 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Genre Palette</h2>
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#282828]">
              {stats.topGenres.map((g, idx) => (
                <div
                  key={g.genre}
                  style={{ width: `${g.pct}%`, backgroundColor: genreBarColors[idx % genreBarColors.length] }}
                  title={`${g.genre}: ${g.pct}%`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#B3B3B3]">
              {stats.topGenres.map((g, idx) => (
                <div key={g.genre} className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: genreBarColors[idx % genreBarColors.length] }}
                  />
                  <span className="text-white font-medium">{g.genre}</span>
                  <span className="font-mono tabular-nums text-[#727272]">{g.pct}%</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

const KpiCard: React.FC<{ icon: React.ReactNode; label: string; value: string; sub: string }> = ({
  icon,
  label,
  value,
  sub,
}) => (
  <div className="bg-[#181818] border border-white/5 rounded-xl p-4 space-y-2">
    <div className="flex items-center justify-between text-xs text-[#B3B3B3]">
      <span>{label}</span>
      {icon}
    </div>
    <p className="text-2xl font-extrabold text-white tabular-nums truncate">{value}</p>
    <p className="text-xs text-[#727272] truncate">{sub}</p>
  </div>
);
