import { Track } from '../types/music';

export const COVER_ART = {
  midnightSynth: '/src/assets/images/cover_midnight_synth_1797334396415.jpg',
  tokyoRain: '/src/assets/images/cover_tokyo_rain_1797334396543.jpg',
  velvetSoul: '/src/assets/images/cover_velvet_soul_1797334397763.jpg',
  nordicEchoes: '/src/assets/images/cover_nordic_echoes_1797334398486.jpg',
  solarPulse: '/src/assets/images/cover_solar_pulse_1797334397787.jpg',
  acousticDusk: '/src/assets/images/cover_acoustic_dusk_1797334400776.jpg',
};

export const CURATED_TRACKS: Track[] = [
  {
    id: 'trk_midnight_overdrive',
    title: 'Midnight Overdrive',
    artist: 'Kaito & The Analogues',
    album: 'Neon Tape Sessions',
    genre: 'Synthwave',
    durationSec: 214,
    artworkUrl: COVER_ART.midnightSynth,
    youtubeId: '4xDzrJKXOOY',
    audiusId: '',
    streamUrl: '',
    accentColor: '#d97706',
    credits: {
      performedBy: ['Kaito & The Analogues', 'Sora Vance'],
      writtenBy: ['Kaito Mori', 'Sora Vance'],
      producedBy: ['Analog Tape Lab'],
      label: 'Midnight Frequency',
      year: 2025,
    },
    sampleLyrics: `[00:08.00]City lights blur through the windshield rain
[00:14.50]Analog needles climbing up again
[00:21.00]Midnight overdrive down an empty lane
[00:28.00]Chasing the echo of a silver refrain
[00:36.00]Turn the dial slow, let the warm static breathe
[00:43.00]Every lost frequency pulls underneath
[00:50.50]Hold onto the rhythm till the horizon breaks
[00:58.00]Running on voltage and the sound it makes
[01:08.00]Keep the tape spinning through the quiet hour
[01:16.00]Emerald glow rising from the broadcast tower
[01:24.00]Midnight overdrive, we never slow down
[01:32.00]Outpacing the shadows of the sleeping town`,
  },
  {
    id: 'trk_shibuya_ame',
    title: '夜の雨 (Midnight Rain in Shibuya)',
    artist: 'Haruka Minami',
    album: 'Tokyo Raindrops',
    genre: 'J-Pop / Lo-Fi',
    durationSec: 198,
    artworkUrl: COVER_ART.tokyoRain,
    youtubeId: 'jfKfPfyJRdk',
    audiusId: '',
    streamUrl: '',
    accentColor: '#0d9488',
    isNonLatin: true,
    credits: {
      performedBy: ['Haruka Minami'],
      writtenBy: ['Haruka Minami', 'Kenji Takahashi'],
      producedBy: ['Shibuya Soundworks'],
      label: 'Kurogane Records',
      year: 2025,
    },
    sampleLyrics: `[00:06.00]しぶやのよるに あめがふる
[00:13.00]ネオンのひかりが みちにゆれる
[00:20.00]かさのおとだけ ひびくまちで
[00:27.50]きみのこえを おもいだしてる
[00:35.00]しずかなリズムに みをまかせて
[00:42.50]とけいのはりが ゆっくりすすむ
[00:50.00]あしたのそらへ とどくように
[00:58.00]このメロディを うたいつづける
[01:07.00]よるのあめが やさしくつつむ
[01:15.00]こころのおくの ちいさなひかり`,
  },
  {
    id: 'trk_seoul_starlight',
    title: '별빛 아래서 (Under Starlight)',
    artist: 'Minji & Noon',
    album: 'Seoul Nocturne',
    genre: 'K-Indie',
    durationSec: 206,
    artworkUrl: COVER_ART.tokyoRain,
    youtubeId: '5qap5aO4i9A',
    audiusId: '',
    streamUrl: '',
    accentColor: '#0284c7',
    isNonLatin: true,
    credits: {
      performedBy: ['Minji & Noon'],
      writtenBy: ['Park Minji', 'Lee Jinho'],
      producedBy: ['Han River Studio'],
      label: 'Noonlight Music',
      year: 2026,
    },
    sampleLyrics: `[00:07.00]차가운 밤바람이 창문을 스쳐가
[00:14.00]별빛 아래서 너의 이름을 불러봐
[00:21.50]조용한 거리 위 흐르는 음악처럼
[00:29.00]우리의 시간이 천천히 머물러
[00:37.00]어둠을 지나 새벽이 올 때까지
[00:44.50]이 노래가 너에게 닿기를 바래
[00:52.00]별빛 아래서 함께 걷던 그 밤
[01:00.00]잊지 않을게 따뜻한 이 순간`,
  },
  {
    id: 'trk_velvet_brass',
    title: 'Velvet Brass at 2AM',
    artist: 'Marcus Thorne Quartet',
    album: 'Blue Note After Hours',
    genre: 'Neo-Soul / Jazz',
    durationSec: 245,
    artworkUrl: COVER_ART.velvetSoul,
    youtubeId: 'Dx5qFachd3A',
    audiusId: '',
    streamUrl: '',
    accentColor: '#b45309',
    credits: {
      performedBy: ['Marcus Thorne', 'Elena Cruz', 'Devon Bell'],
      writtenBy: ['Marcus Thorne'],
      producedBy: ['Thorne Room Productions'],
      label: 'Velvet Tone',
      year: 2024,
    },
    sampleLyrics: `[00:10.00]Warm brass floating through the dim lit room
[00:18.00]Slow bass walking past the midnight gloom
[00:26.00]Velvet notes lingering in amber smoke
[00:34.00]Every soft chord is a promise we spoke
[00:43.00]Let the ride cymbal shimmer in the quiet air
[00:51.00]No rush tonight, we got time to spare
[01:00.00]Two AM soul where the melody stays
[01:09.00]Golden and steady through the evening haze`,
  },
  {
    id: 'trk_obsidian_tide',
    title: 'Obsidian Tide',
    artist: 'Freyja Lind',
    album: 'Nordic Echoes',
    genre: 'Ambient / Chill',
    durationSec: 262,
    artworkUrl: COVER_ART.nordicEchoes,
    youtubeId: 'lTRiuFIWV54',
    audiusId: '',
    streamUrl: '',
    accentColor: '#475569',
    credits: {
      performedBy: ['Freyja Lind'],
      writtenBy: ['Freyja Lind'],
      producedBy: ['Reykjavik Tape House'],
      label: 'Northlight Audio',
      year: 2025,
    },
    sampleLyrics: `[00:12.00]Mist rolling over black volcanic stone
[00:22.00]Silver horizons where the cold winds blow
[00:32.00]Listen to the quiet as the ocean breathes
[00:42.00]Drifting like snow across the northern seas
[00:54.00]Obsidian tide pulls the weight away
[01:05.00]Stillness remains at the edge of the day`,
  },
  {
    id: 'trk_emerald_groove',
    title: 'Emerald Microgroove',
    artist: 'Vektor Pulse',
    album: 'Monolith Vinyl',
    genre: 'Electronic',
    durationSec: 189,
    artworkUrl: COVER_ART.solarPulse,
    youtubeId: 'K4DyBUG242c',
    audiusId: '',
    streamUrl: '',
    accentColor: '#1DB954',
    credits: {
      performedBy: ['Vektor Pulse'],
      writtenBy: ['Liam Mercer', 'Nadia Okafor'],
      producedBy: ['Vektor Pulse'],
      label: 'Basalt Electronic',
      year: 2026,
    },
    sampleLyrics: `[00:08.00]Drop the needle on the midnight slate
[00:15.00]Sub-bass trembling at a steady rate
[00:22.00]Emerald prism cutting through the floor
[00:29.50]Every heartbeat asking for a little more
[00:37.00]Spinning in circles at a hundred twenty-eight
[00:44.50]Chasing the pulse till it is way too late
[00:52.00]Feel the frequency locking into place
[01:00.00]Lost inside the rhythm of the open space`,
  },
  {
    id: 'trk_golden_blinds',
    title: 'Golden Window Blinds',
    artist: 'Clara Rowan',
    album: 'Acoustic Dusk',
    genre: 'Indie Folk',
    durationSec: 221,
    artworkUrl: COVER_ART.acousticDusk,
    youtubeId: 'n61ULEU7CO0',
    audiusId: '',
    streamUrl: '',
    accentColor: '#c2410c',
    credits: {
      performedBy: ['Clara Rowan', 'Samir Patel'],
      writtenBy: ['Clara Rowan'],
      producedBy: ['Cedar Room Studio'],
      label: 'Autumn Hollow',
      year: 2025,
    },
    sampleLyrics: `[00:09.00]Late afternoon stripes across the cedar floor
[00:16.50]Dust motes dancing by the studio door
[00:24.00]Six warm strings humming out an honest tune
[00:31.50]Nothing to hurry under an amber moon
[00:40.00]Coffee gone cold beside a worn notebook
[00:48.00]Every small memory is worth a second look
[00:56.00]Through golden window blinds the shadows grow long
[01:04.50]Home is wherever you can finish the song`,
  },
  {
    id: 'trk_cyber_drift',
    title: 'Voltage Horizon',
    artist: 'Kaito & The Analogues',
    album: 'Neon Tape Sessions',
    genre: 'Synthwave',
    durationSec: 204,
    artworkUrl: COVER_ART.midnightSynth,
    youtubeId: 'MV_3Dpw-BRY',
    audiusId: '',
    streamUrl: '',
    accentColor: '#ea580c',
    credits: {
      performedBy: ['Kaito & The Analogues'],
      writtenBy: ['Kaito Mori'],
      producedBy: ['Analog Tape Lab'],
      label: 'Midnight Frequency',
      year: 2025,
    },
    sampleLyrics: `[00:07.00]Static sparks before the chorus hits
[00:14.00]Headlights cutting through the evening mist
[00:21.00]Voltage horizon glowing straight ahead
[00:28.50]Words left ringing that we never said
[00:36.00]Arpeggios climbing in the dark night sky
[00:44.00]Watching every mile marker flicker by`,
  },
  {
    id: 'trk_brass_echo',
    title: 'Smoke & Copper',
    artist: 'Marcus Thorne Quartet',
    album: 'Blue Note After Hours',
    genre: 'Neo-Soul / Jazz',
    durationSec: 238,
    artworkUrl: COVER_ART.velvetSoul,
    youtubeId: 'fEvM-OUbaKs',
    audiusId: '',
    streamUrl: '',
    accentColor: '#92400e',
    credits: {
      performedBy: ['Marcus Thorne Quartet'],
      writtenBy: ['Marcus Thorne', 'Elena Cruz'],
      producedBy: ['Thorne Room Productions'],
      label: 'Velvet Tone',
      year: 2024,
    },
    sampleLyrics: `[00:11.00]Copper bell ringing in a minor key
[00:19.00]Soft upright bass moving effortlessly
[00:27.00]Late night crowd leaning closer to the stage
[00:35.00]Turning the evening like a velvet page`,
  },
  {
    id: 'trk_basalt_waves',
    title: 'Basalt Resonance',
    artist: 'Vektor Pulse',
    album: 'Monolith Vinyl',
    genre: 'Electronic',
    durationSec: 195,
    artworkUrl: COVER_ART.solarPulse,
    youtubeId: '3nQNiWdeH2Q',
    audiusId: '',
    streamUrl: '',
    accentColor: '#15803d',
    credits: {
      performedBy: ['Vektor Pulse'],
      writtenBy: ['Liam Mercer'],
      producedBy: ['Vektor Pulse'],
      label: 'Basalt Electronic',
      year: 2026,
    },
    sampleLyrics: `[00:08.00]Deep low resonance vibrating in stone
[00:16.00]Clean sharp rhythm when you dance alone
[00:24.00]Filter opens up like morning light
[00:32.00]Basalt waves carrying us through the night`,
  },
  {
    id: 'trk_fjord_mist',
    title: 'Silver Fjord',
    artist: 'Freyja Lind',
    album: 'Nordic Echoes',
    genre: 'Ambient / Chill',
    durationSec: 251,
    artworkUrl: COVER_ART.nordicEchoes,
    youtubeId: 'DWcJFNfaw9c',
    audiusId: '',
    streamUrl: '',
    accentColor: '#334155',
    credits: {
      performedBy: ['Freyja Lind'],
      writtenBy: ['Freyja Lind'],
      producedBy: ['Reykjavik Tape House'],
      label: 'Northlight Audio',
      year: 2025,
    },
    sampleLyrics: `[00:10.00]Quiet water mirrors every passing cloud
[00:20.00]Distant glaciers standing still and proud
[00:30.00]Soft piano echoes across the silver fjord
[00:40.00]Every gentle breath is its own reward`,
  },
  {
    id: 'trk_cedar_letters',
    title: 'Letters in Cedar',
    artist: 'Clara Rowan',
    album: 'Acoustic Dusk',
    genre: 'Indie Folk',
    durationSec: 210,
    artworkUrl: COVER_ART.acousticDusk,
    youtubeId: '1fueZCTYkpA',
    audiusId: '',
    streamUrl: '',
    accentColor: '#9a3412',
    credits: {
      performedBy: ['Clara Rowan'],
      writtenBy: ['Clara Rowan'],
      producedBy: ['Cedar Room Studio'],
      label: 'Autumn Hollow',
      year: 2025,
    },
    sampleLyrics: `[00:08.00]Folded paper tucked inside the guitar case
[00:16.00]Postmarks fading from another place
[00:24.00]Strumming softly while the evening cools
[00:32.00]Writing out our stories without any rules`,
  },
];

export interface CuratedMix {
  id: string;
  title: string;
  subtitle: string;
  category: 'Music' | 'Focus' | 'Chill' | 'Workout';
  artworkUrl: string;
  accentColor: string;
  trackIds: string[];
}

export const DAILY_MIXES: CuratedMix[] = [
  {
    id: 'mix_daily_1',
    title: 'Daily Mix 1',
    subtitle: 'Kaito & The Analogues, Vektor Pulse, Haruka Minami and more',
    category: 'Music',
    artworkUrl: COVER_ART.midnightSynth,
    accentColor: '#d97706',
    trackIds: ['trk_midnight_overdrive', 'trk_emerald_groove', 'trk_cyber_drift', 'trk_basalt_waves'],
  },
  {
    id: 'mix_daily_2',
    title: 'Daily Mix 2',
    subtitle: 'Haruka Minami, Minji & Noon, Clara Rowan and late-night beats',
    category: 'Chill',
    artworkUrl: COVER_ART.tokyoRain,
    accentColor: '#0d9488',
    trackIds: ['trk_shibuya_ame', 'trk_seoul_starlight', 'trk_golden_blinds', 'trk_cedar_letters'],
  },
  {
    id: 'mix_daily_3',
    title: 'Daily Mix 3',
    subtitle: 'Marcus Thorne Quartet, Freyja Lind and warm studio jazz',
    category: 'Focus',
    artworkUrl: COVER_ART.velvetSoul,
    accentColor: '#b45309',
    trackIds: ['trk_velvet_brass', 'trk_brass_echo', 'trk_obsidian_tide', 'trk_fjord_mist'],
  },
  {
    id: 'mix_daily_4',
    title: 'Daily Mix 4',
    subtitle: 'Vektor Pulse, Kaito & The Analogues high-tempo electronic picks',
    category: 'Workout',
    artworkUrl: COVER_ART.solarPulse,
    accentColor: '#1DB954',
    trackIds: ['trk_emerald_groove', 'trk_basalt_waves', 'trk_midnight_overdrive', 'trk_cyber_drift'],
  },
];

export interface MoodGenreTile {
  id: string;
  name: string;
  query: string;
  color: string;
  artworkUrl: string;
}

export const MOOD_GENRES: MoodGenreTile[] = [
  { id: 'mg_synth', name: 'Synthwave', query: 'Synthwave', color: '#9a3412', artworkUrl: COVER_ART.midnightSynth },
  { id: 'mg_lofi', name: 'Lo-Fi & J-Pop', query: 'Lo-Fi', color: '#0f766e', artworkUrl: COVER_ART.tokyoRain },
  { id: 'mg_jazz', name: 'Jazz & Soul', query: 'Jazz', color: '#854d0e', artworkUrl: COVER_ART.velvetSoul },
  { id: 'mg_ambient', name: 'Ambient Chill', query: 'Ambient', color: '#334155', artworkUrl: COVER_ART.nordicEchoes },
  { id: 'mg_electronic', name: 'Electronic', query: 'Electronic', color: '#15803d', artworkUrl: COVER_ART.solarPulse },
  { id: 'mg_folk', name: 'Indie Folk', query: 'Indie', color: '#7c2d12', artworkUrl: COVER_ART.acousticDusk },
  { id: 'mg_kindie', name: 'K-Indie', query: 'K-Indie', color: '#0369a1', artworkUrl: COVER_ART.tokyoRain },
  { id: 'mg_focus', name: 'Deep Focus', query: 'Chill', color: '#4338ca', artworkUrl: COVER_ART.nordicEchoes },
];

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0],
  'Bass Boost': [6, 4, 0, -1, 1],
  'Vocal Clarity': [-2, 1, 4, 3, 1],
  Electronic: [4, 2, -1, 3, 4],
  Acoustic: [2, 1, 2, 2, 1],
  'Late Night': [3, 2, 0, -2, -3],
};

export const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
