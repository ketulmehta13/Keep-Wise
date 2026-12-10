// Read aloud: text splitting, voice choice and speed cycling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextRate, pickVoice, splitForSpeech } from '../src/lib/speech.ts';

test('short sentences merge; every piece stays short; no text is lost', () => {
  const text = 'One. Two! Three? ' + 'A long sentence, with commas, that goes on and on '.repeat(12) + 'end.';
  const parts = splitForSpeech(text);
  assert.equal(parts[0], 'One. Two! Three?' + parts[0]!.slice('One. Two! Three?'.length));
  for (const p of parts) assert.ok(p.length <= 220, `too long: ${p.length}`);
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' ').trim());
});

test('empty and whitespace give nothing; text without punctuation still splits', () => {
  assert.deepEqual(splitForSpeech('   \n '), []);
  assert.deepEqual(splitForSpeech('Hello world'), ['Hello world']);
  const words = 'word '.repeat(200);
  const parts = splitForSpeech(words);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(p.length <= 220);
});

test('voice: exact language, then same base language, then default', () => {
  const voices = [
    { name: 'US', lang: 'en-US', default: true },
    { name: 'GB', lang: 'en-GB' },
    { name: 'Hindi', lang: 'hi-IN' },
  ];
  assert.equal(pickVoice(voices, 'en-GB')!.name, 'GB');
  assert.equal(pickVoice(voices, 'hi')!.name, 'Hindi');
  assert.equal(pickVoice(voices, 'en-AU')!.name, 'US');
  assert.equal(pickVoice(voices, 'fr-FR')!.name, 'US');
  assert.equal(pickVoice([], 'en'), null);
});

test('speeds cycle', () => {
  assert.equal(nextRate(1), 1.25);
  assert.equal(nextRate(2), 0.8);
  assert.equal(nextRate(7), 0.8);
});
