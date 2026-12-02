import { logger } from '../../config/logger';
import { ScrapeError } from '../scraper/errors';
import { normalizeText } from '../scraper/extract';
import { safeFetch } from '../scraper/safeFetch';

export interface YouTubeInfo {
  title?: string;
  channel?: string;
  description?: string;
  durationSec?: number;
  thumbnail?: string;
  transcript?: string;
  transcriptLang?: string;
}

interface CaptionTrack {
  baseUrl: string;
  languageCode?: string;
  kind?: string; // 'asr' = auto-generated
}

/**
 * Pulls the first balanced JSON object that follows `marker` out of a page's inline
 * scripts (YouTube embeds `ytInitialPlayerResponse = {...};`).
 */
export function extractJsonAfter(source: string, marker: string): unknown {
  const at = source.indexOf(marker);
  if (at < 0) return undefined;
  const start = source.indexOf('{', at + marker.length);
  if (start < 0) return undefined;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        return JSON.parse(source.slice(start, i + 1));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Prefers human captions in English, then auto-generated English, then anything. */
export function pickCaptionTrack(tracks: CaptionTrack[]): CaptionTrack | undefined {
  const english = (t: CaptionTrack) => t.languageCode?.toLowerCase().startsWith('en');
  return (
    tracks.find((t) => english(t) && t.kind !== 'asr') ??
    tracks.find((t) => english(t)) ??
    tracks.find((t) => t.kind !== 'asr') ??
    tracks[0]
  );
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** Converts YouTube timedtext XML (srv1 `<text>` or srv3 `<p>`) into readable paragraphs. */
export function parseTimedText(xml: string): string {
  const cues = [...xml.matchAll(/<(text|p)\b[^>]*>([\s\S]*?)<\/\1>/g)]
    .map((m) => decodeEntities(decodeEntities((m[2] ?? '').replace(/<[^>]+>/g, ''))).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  // Group cues into ~paragraph-sized chunks so the transcript reads naturally.
  const paragraphs: string[] = [];
  for (let i = 0; i < cues.length; i += 12) paragraphs.push(cues.slice(i, i + 12).join(' '));
  return normalizeText(paragraphs.join('\n\n'));
}

async function fetchTranscript(track: CaptionTrack): Promise<string | undefined> {
  const url = new URL(track.baseUrl);
  url.searchParams.delete('fmt'); // default XML format
  const res = await safeFetch(url.toString(), { maxBytes: 3 * 1024 * 1024, accept: 'text/xml,*/*' });
  if (res.status !== 200 || !res.body.length) return undefined;
  const text = parseTimedText(res.body.toString('utf8'));
  return text || undefined;
}

async function fetchOEmbed(videoId: string): Promise<Pick<YouTubeInfo, 'title' | 'channel' | 'thumbnail'>> {
  const watch = `https://www.youtube.com/watch?v=${videoId}`;
  const res = await safeFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, {
    maxBytes: 64 * 1024,
    accept: 'application/json',
  });
  if (res.status === 404 || res.status === 400) throw new ScrapeError('This video is unavailable or private', true);
  if (res.status !== 200) return {};
  const json = JSON.parse(res.body.toString('utf8')) as { title?: string; author_name?: string; thumbnail_url?: string };
  return { title: json.title, channel: json.author_name, thumbnail: json.thumbnail_url };
}

type PlayerResponse = {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { title?: string; author?: string; lengthSeconds?: string; shortDescription?: string };
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
};

/**
 * Video details from the public watch page (title, channel, duration, description,
 * captions), falling back to oEmbed. Transcripts are best effort: many videos have
 * none, and their absence never fails the item.
 */
export async function fetchYouTube(videoId: string): Promise<YouTubeInfo> {
  if (!/^[\w-]{11}$/.test(videoId)) throw new ScrapeError('Invalid YouTube video id', true);
  const info: YouTubeInfo = {};

  let player: PlayerResponse | undefined;
  try {
    const page = await safeFetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      maxBytes: 4 * 1024 * 1024,
      truncate: true,
      headers: { cookie: 'CONSENT=YES+1' },
    });
    player = extractJsonAfter(page.body.toString('utf8'), 'ytInitialPlayerResponse') as PlayerResponse | undefined;
  } catch (err) {
    logger.debug({ err, videoId }, 'YouTube watch page fetch failed');
  }

  const playability = player?.playabilityStatus?.status;
  if (playability === 'ERROR') {
    throw new ScrapeError(player?.playabilityStatus?.reason ?? 'This video is unavailable', true);
  }

  const details = player?.videoDetails;
  if (details) {
    info.title = details.title;
    info.channel = details.author;
    info.description = details.shortDescription ? normalizeText(details.shortDescription, 5000) : undefined;
    const seconds = Number(details.lengthSeconds);
    info.durationSec = Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
  }

  if (!info.title) Object.assign(info, await fetchOEmbed(videoId));

  const track = pickCaptionTrack(player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []);
  if (track?.baseUrl) {
    try {
      info.transcript = await fetchTranscript(track);
      info.transcriptLang = track.languageCode;
    } catch (err) {
      logger.debug({ err, videoId }, 'Transcript fetch failed');
    }
  }
  return info;
}
