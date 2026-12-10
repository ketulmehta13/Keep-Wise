// Read aloud: split text into pieces the browser's speech engine reads reliably.
// (Chrome stops long utterances after ~15 seconds, so each piece stays short.)

export const SPEECH_RATES = [0.8, 1, 1.25, 1.5, 2] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];

const MAX = 220;

/** Sentences, merged up to ~220 characters; over-long sentences break at commas, then spaces. */
export function splitForSpeech(text: string, max = MAX): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?。！？]+(?:[.!?。！？]+["'”’)\]]*|$)\s*/g) ?? [clean];
  const out: string[] = [];
  let current = '';
  const push = (s: string) => {
    const t = s.trim();
    if (t) out.push(t);
  };
  for (const sentence of sentences) {
    for (const part of breakLong(sentence.trim(), max)) {
      if (current && (current + ' ' + part).length > max) {
        push(current);
        current = part;
      } else current = current ? `${current} ${part}` : part;
    }
  }
  push(current);
  return out;
}

function breakLong(sentence: string, max: number): string[] {
  if (sentence.length <= max) return [sentence];
  const out: string[] = [];
  let rest = sentence;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
    const at = cut > max / 3 ? cut + 1 : window.lastIndexOf(' ') > max / 3 ? window.lastIndexOf(' ') : max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** The voice to use: one matching the page language (exact, then base language), else the default. */
export function pickVoice<V extends { lang: string; default?: boolean; localService?: boolean }>(voices: V[], lang: string): V | null {
  if (!voices.length) return null;
  const want = lang.toLowerCase();
  const base = want.split('-')[0];
  const byLang = (l: string) => voices.filter((v) => v.lang.toLowerCase().replace('_', '-') === l);
  const exact = byLang(want);
  const sameBase = voices.filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === base);
  const pool = exact.length ? exact : sameBase;
  return pool.find((v) => v.default) ?? pool.find((v) => v.localService) ?? pool[0] ?? voices.find((v) => v.default) ?? voices[0] ?? null;
}

/** Next speed in the cycle 0.8 → 1 → 1.25 → 1.5 → 2 → 0.8. */
export function nextRate(rate: number): SpeechRate {
  const i = SPEECH_RATES.findIndex((r) => r === rate);
  return SPEECH_RATES[(i + 1) % SPEECH_RATES.length]!;
}
