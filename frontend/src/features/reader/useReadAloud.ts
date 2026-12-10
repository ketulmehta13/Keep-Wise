import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nextRate, pickVoice, splitForSpeech, type SpeechRate } from '@/lib/speech';

const useSpeechPrefs = create<{ rate: SpeechRate; setRate: (r: SpeechRate) => void }>()(
  persist((set) => ({ rate: 1, setRate: (rate) => set({ rate }) }), { name: 'kw-read-aloud' }),
);

const supported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

/** Leaf text blocks of the article, in reading order. */
const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,figcaption,dt,dd,td,th';

interface Piece {
  el: HTMLElement | null;
  text: string;
}

function collectPieces(root: HTMLElement, title: string): Piece[] {
  const all = [...root.querySelectorAll<HTMLElement>(BLOCKS)];
  const leaves = all.filter((el) => !all.some((other) => other !== el && el.contains(other)));
  const blocks = leaves.length ? leaves : [root];
  const pieces: Piece[] = splitForSpeech(title).map((text) => ({ el: null, text }));
  for (const el of blocks) for (const text of splitForSpeech(el.innerText || el.textContent || '')) pieces.push({ el, text });
  return pieces;
}

/** Where to start: the first block on screen if the reader has scrolled into the article, else the title. */
function startIndex(pieces: Piece[]): number {
  if (window.scrollY < 200) return 0;
  const i = pieces.findIndex((p) => p.el && p.el.getBoundingClientRect().bottom > 80);
  return i < 0 ? 0 : i;
}

type Status = 'idle' | 'playing' | 'paused';

/**
 * "Listen": reads the article aloud with the browser's own voices (free, works offline on
 * most devices). Pausing cancels and resumes from the current sentence, which works on
 * every browser (speechSynthesis.pause is unreliable on Android).
 */
export function useReadAloud(articleRef: RefObject<HTMLElement | null>, title: string) {
  const { rate, setRate } = useSpeechPrefs();
  const [status, setStatus] = useState<Status>('idle');
  const pieces = useRef<Piece[]>([]);
  const index = useRef(0);
  const generation = useRef(0);
  const current = useRef<HTMLElement | null>(null);
  const rateRef = useRef(rate);
  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  const mark = (el: HTMLElement | null) => {
    if (current.current === el) return;
    current.current?.classList.remove('kw-speaking');
    current.current = el;
    if (!el) return;
    el.classList.add('kw-speaking');
    const r = el.getBoundingClientRect();
    if (r.top < 72 || r.bottom > window.innerHeight - 96) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const stop = useCallback(() => {
    generation.current += 1;
    if (supported()) window.speechSynthesis.cancel();
    mark(null);
    setStatus('idle');
  }, []);

  const speakFrom = useCallback((i: number) => {
    const gen = ++generation.current;
    const synth = window.speechSynthesis;
    synth.cancel();
    const voice = pickVoice(synth.getVoices(), navigator.language || 'en');
    const say = (n: number) => {
      if (gen !== generation.current) return;
      const piece = pieces.current[n];
      if (!piece) {
        mark(null);
        setStatus('idle');
        return;
      }
      index.current = n;
      mark(piece.el);
      const u = new SpeechSynthesisUtterance(piece.text);
      u.rate = rateRef.current;
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.onend = () => say(n + 1);
      u.onerror = (e) => {
        // "interrupted"/"canceled" come from our own cancel(); anything else skips ahead.
        if (e.error !== 'interrupted' && e.error !== 'canceled') say(n + 1);
      };
      synth.speak(u);
    };
    setStatus('playing');
    say(i);
  }, []);

  const play = useCallback(() => {
    if (!supported() || !articleRef.current) return;
    if (status === 'paused') return speakFrom(index.current);
    pieces.current = collectPieces(articleRef.current, title);
    speakFrom(startIndex(pieces.current));
  }, [articleRef, title, status, speakFrom]);

  const pause = useCallback(() => {
    generation.current += 1;
    window.speechSynthesis.cancel();
    setStatus('paused');
  }, []);

  const cycleRate = useCallback(() => {
    const next = nextRate(rateRef.current);
    setRate(next);
    rateRef.current = next;
    // Apply at once: restart the current sentence at the new speed.
    if (status === 'playing') speakFrom(index.current);
  }, [setRate, status, speakFrom]);

  // Leaving the page stops the voice.
  useEffect(() => stop, [stop]);

  return { supported: supported(), status, rate, play, pause, stop, cycleRate };
}

export type ReadAloudControl = ReturnType<typeof useReadAloud>;
