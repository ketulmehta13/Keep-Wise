import { extractJsonAfter, parseTimedText, pickCaptionTrack } from '../src/services/youtube';

describe('extractJsonAfter', () => {
  it('pulls a balanced object out of inline script, ignoring braces inside strings', () => {
    const html = `<script>var x = 1; var ytInitialPlayerResponse = {"videoDetails":{"title":"Curly { braces } and \\"quotes\\"","lengthSeconds":"125"},"captions":{}};var other = {"a":1};</script>`;
    const parsed = extractJsonAfter(html, 'ytInitialPlayerResponse') as { videoDetails: { title: string; lengthSeconds: string } };
    expect(parsed.videoDetails.title).toBe('Curly { braces } and "quotes"');
    expect(parsed.videoDetails.lengthSeconds).toBe('125');
  });

  it('returns undefined when the marker is missing or JSON is broken', () => {
    expect(extractJsonAfter('<html></html>', 'ytInitialPlayerResponse')).toBeUndefined();
    expect(extractJsonAfter('ytInitialPlayerResponse = {"a": ', 'ytInitialPlayerResponse')).toBeUndefined();
  });
});

describe('pickCaptionTrack', () => {
  const human = { baseUrl: 'h', languageCode: 'en' };
  const auto = { baseUrl: 'a', languageCode: 'en', kind: 'asr' };
  const hindi = { baseUrl: 'hi', languageCode: 'hi' };

  it('prefers human English, then auto English, then other human tracks', () => {
    expect(pickCaptionTrack([auto, hindi, human])).toBe(human);
    expect(pickCaptionTrack([hindi, auto])).toBe(auto);
    expect(pickCaptionTrack([hindi])).toBe(hindi);
    expect(pickCaptionTrack([])).toBeUndefined();
  });
});

describe('parseTimedText', () => {
  it('reads srv1 <text> cues and decodes entities', () => {
    const xml = `<?xml version="1.0"?><transcript><text start="0" dur="2">Hello &amp;amp; welcome</text><text start="2" dur="2">it&amp;#39;s &lt;great&gt;</text></transcript>`;
    expect(parseTimedText(xml)).toBe(`Hello & welcome it's <great>`);
  });

  it('reads srv3 <p><s> cues', () => {
    const xml = `<timedtext><body><p t="0" d="900"><s>Neural</s><s> networks</s></p><p t="900" d="800">explained</p></body></timedtext>`;
    expect(parseTimedText(xml)).toBe('Neural networks explained');
  });

  it('groups long transcripts into paragraphs', () => {
    const cues = Array.from({ length: 30 }, (_, i) => `<text start="${i}" dur="1">line ${i}</text>`).join('');
    expect(parseTimedText(`<transcript>${cues}</transcript>`).split('\n\n')).toHaveLength(3);
  });
});
