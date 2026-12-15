import { Track } from '../types/music';

export interface LyricWord {
  text: string;
  romanized: string;
  startSec: number;
  endSec: number;
}

export interface LyricLine {
  timeSec: number;
  endSec: number;
  text: string;
  romanized: string;
  words: LyricWord[];
}

export interface LyricsResult {
  provider: 'LRCLIB' | 'Lyrics.ovh' | 'Catalog' | 'None';
  synced: boolean;
  lines: LyricLine[];
  hasNonLatin: boolean;
}

// =========================================================================
// Deterministic Phonetic Romanization Engine (Japanese, Korean, Cyrillic, Greek)
// =========================================================================
const HIRA_DIGRAPHS: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo', みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
};

const HIRA_MAP: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', ゐ: 'wi', ゑ: 'we', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゃ: 'ya', ゅ: 'yu', ょ: 'yo',
};

const COMMON_KANJI_PHONETIC: Record<string, string> = {
  夜: 'yoru', 雨: 'ame', 光: 'hikari', 愛: 'ai', 心: 'kokoro', 空: 'sora',
  星: 'hoshi', 月: 'tsuki', 風: 'kaze', 夢: 'yume', 君: 'kimi', 声: 'koe',
  街: 'machi', 涙: 'namida', 時: 'toki', 花: 'hana', 海: 'umi', 歌: 'uta',
  今: 'ima', 明日: 'ashita', 世界: 'sekai', 未来: 'mirai', 記憶: 'kioku',
};

const HANGUL_INITIAL = [
  'g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h',
];
const HANGUL_MEDIAL = [
  'a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i',
];
const HANGUL_FINAL = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't',
];

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

const GREEK_MAP: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i',
  κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's',
  ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
};

function katakanaToHiragana(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += str[i];
    }
  }
  return out;
}

export function containsNonLatin(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff\u0370-\u03ff\u0600-\u06ff\u0900-\u097f]/.test(
    text
  );
}

export function romanizeText(input: string): string {
  if (!input) return '';
  let text = katakanaToHiragana(input);

  // Replace known multi/single Kanji words first
  for (const [k, v] of Object.entries(COMMON_KANJI_PHONETIC)) {
    if (text.includes(k)) {
      text = text.split(k).join(`${v} `);
    }
  }

  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const code = text.charCodeAt(i);

    // Hangul syllable block (AC00–D7A3)
    if (code >= 0xac00 && code <= 0xd7a3) {
      const sIndex = code - 0xac00;
      const initial = Math.floor(sIndex / 588);
      const medial = Math.floor((sIndex % 588) / 28);
      const final = sIndex % 28;
      out += HANGUL_INITIAL[initial] + HANGUL_MEDIAL[medial] + HANGUL_FINAL[final];
      i++;
      continue;
    }

    // Japanese sokuon (small tsu)
    if (ch === 'っ' && i + 1 < text.length) {
      const nextRom = HIRA_DIGRAPHS[text.slice(i + 1, i + 3)] || HIRA_MAP[text[i + 1]];
      if (nextRom) {
        out += nextRom[0];
        i++;
        continue;
      }
    }

    // Japanese long vowel mark ー
    if (ch === 'ー') {
      const last = out[out.length - 1];
      if (last && 'aeiou'.includes(last)) {
        out += last;
      }
      i++;
      continue;
    }

    // Hiragana digraphs
    if (i + 1 < text.length) {
      const pair = text.slice(i, i + 2);
      if (HIRA_DIGRAPHS[pair]) {
        out += HIRA_DIGRAPHS[pair];
        i += 2;
        continue;
      }
    }

    // Single Hiragana
    if (HIRA_MAP[ch]) {
      out += HIRA_MAP[ch];
      i++;
      continue;
    }

    // Cyrillic
    const lower = ch.toLowerCase();
    if (CYRILLIC_MAP[lower] !== undefined) {
      const rom = CYRILLIC_MAP[lower];
      out += ch !== lower && rom ? rom[0].toUpperCase() + rom.slice(1) : rom;
      i++;
      continue;
    }

    // Greek
    if (GREEK_MAP[lower] !== undefined) {
      const rom = GREEK_MAP[lower];
      out += ch !== lower && rom ? rom[0].toUpperCase() + rom.slice(1) : rom;
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out.replace(/\s{2,}/g, ' ').trim();
}

// =========================================================================
// LRC Parser + Word-by-Word Karaoke Timing Synthesizer
// =========================================================================
function buildWordsForLine(text: string, startSec: number, endSec: number): LyricWord[] {
  const rawTokens = text.split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return [];
  const totalDur = Math.max(1.2, endSec - startSec);
  const totalChars = rawTokens.reduce((sum, w) => sum + Math.max(1, w.length), 0);

  let cursor = startSec;
  return rawTokens.map((tok, idx) => {
    const share = Math.max(1, tok.length) / totalChars;
    const dur = totalDur * share;
    const wStart = cursor;
    const wEnd = idx === rawTokens.length - 1 ? startSec + totalDur : cursor + dur;
    cursor = wEnd;
    return {
      text: tok,
      romanized: romanizeText(tok),
      startSec: wStart,
      endSec: wEnd,
    };
  });
}

export function parseLrc(lrcText: string, trackDurationSec = 200): LyricLine[] {
  const rawLines = lrcText.split(/\r?\n/);
  const entries: { timeSec: number; text: string }[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const line of rawLines) {
    const matches = [...line.matchAll(timeRegex)];
    if (matches.length === 0) continue;
    const lyricText = line.replace(timeRegex, '').trim();
    if (!lyricText) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const fracStr = m[3] || '0';
      const frac = parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10) / 1000;
      entries.push({ timeSec: mins * 60 + secs + frac, text: lyricText });
    }
  }

  entries.sort((a, b) => a.timeSec - b.timeSec);

  return entries.map((entry, idx) => {
    const nextTime = idx < entries.length - 1 ? entries[idx + 1].timeSec : Math.max(entry.timeSec + 6, trackDurationSec);
    const endSec = Math.max(entry.timeSec + 1.5, Math.min(nextTime, entry.timeSec + 12));
    return {
      timeSec: entry.timeSec,
      endSec,
      text: entry.text,
      romanized: romanizeText(entry.text),
      words: buildWordsForLine(entry.text, entry.timeSec, endSec),
    };
  });
}

function buildUnsyncedLines(plainText: string, durationSec: number): LyricLine[] {
  const rows = plainText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rows.length === 0) return [];
  const step = Math.max(3, (durationSec || 180) / Math.max(rows.length, 1));
  return rows.map((text, idx) => {
    const start = idx * step;
    const end = start + step;
    return {
      timeSec: start,
      endSec: end,
      text,
      romanized: romanizeText(text),
      words: buildWordsForLine(text, start, end),
    };
  });
}

// =========================================================================
// Multi-Provider Lyrics Fetcher (LRCLIB -> Lyrics.ovh -> Catalog Fallback)
// =========================================================================
const lyricsCache = new Map<string, LyricsResult>();

export async function fetchTrackLyrics(track: Track): Promise<LyricsResult> {
  const cacheKey = `${track.id}::${track.artist}::${track.title}`;
  if (lyricsCache.has(cacheKey)) {
    return lyricsCache.get(cacheKey)!;
  }

  const cleanTitle = track.title.replace(/\(.*?\)/g, '').trim();
  const cleanArtist = track.artist.split(',')[0].trim();

  // 1. Try LRCLIB synced lyrics API
  try {
    const url = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (res.ok) {
      const data = await res.json();
      if (data?.syncedLyrics) {
        const lines = parseLrc(data.syncedLyrics, track.durationSec);
        if (lines.length > 0) {
          const result: LyricsResult = {
            provider: 'LRCLIB',
            synced: true,
            lines,
            hasNonLatin: lines.some((l) => containsNonLatin(l.text)),
          };
          lyricsCache.set(cacheKey, result);
          return result;
        }
      }
      if (data?.plainLyrics) {
        const lines = buildUnsyncedLines(data.plainLyrics, track.durationSec);
        if (lines.length > 0) {
          const result: LyricsResult = {
            provider: 'LRCLIB',
            synced: false,
            lines,
            hasNonLatin: lines.some((l) => containsNonLatin(l.text)),
          };
          lyricsCache.set(cacheKey, result);
          return result;
        }
      }
    }
  } catch {
    // Continue to Lyrics.ovh
  }

  // 2. Try Lyrics.ovh fallback
  try {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const data = await res.json();
      if (data?.lyrics) {
        const lines = buildUnsyncedLines(data.lyrics, track.durationSec);
        if (lines.length > 0) {
          const result: LyricsResult = {
            provider: 'Lyrics.ovh',
            synced: false,
            lines,
            hasNonLatin: lines.some((l) => containsNonLatin(l.text)),
          };
          lyricsCache.set(cacheKey, result);
          return result;
        }
      }
    }
  } catch {
    // Continue to catalog fallback
  }

  // 3. Embedded catalog synced lyrics fallback
  if (track.sampleLyrics) {
    const lines = parseLrc(track.sampleLyrics, track.durationSec);
    const result: LyricsResult = {
      provider: 'Catalog',
      synced: true,
      lines,
      hasNonLatin: lines.some((l) => containsNonLatin(l.text)),
    };
    lyricsCache.set(cacheKey, result);
    return result;
  }

  const empty: LyricsResult = {
    provider: 'None',
    synced: false,
    lines: [],
    hasNonLatin: false,
  };
  lyricsCache.set(cacheKey, empty);
  return empty;
}
