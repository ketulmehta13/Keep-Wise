import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudinaryFetch, cloudinaryUpload, responsiveImage } from '../src/lib/images.ts';

const UP = 'https://res.cloudinary.com/demo/image/upload/v17/keepwise/abc.png';

test('Cloudinary uploads get f_auto, q_auto and a width', () => {
  assert.equal(cloudinaryUpload(UP, 480), 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_480/v17/keepwise/abc.png');
  assert.equal(cloudinaryUpload('https://res.cloudinary.com/demo/image/upload/w_100/v1/x.png', 480), 'https://res.cloudinary.com/demo/image/upload/w_100/v1/x.png');
  assert.equal(cloudinaryUpload('https://example.com/a.png', 480), null);
});

test('external images use fetch delivery only when a cloud is given', () => {
  assert.equal(
    cloudinaryFetch('https://example.com/a b.png?x=1', 320, 'demo'),
    'https://res.cloudinary.com/demo/image/fetch/f_auto,q_auto,c_limit,w_320/https%3A%2F%2Fexample.com%2Fa%20b.png%3Fx%3D1',
  );
  assert.equal(cloudinaryFetch('/api/uploads/x.png', 320, 'demo'), null);
  assert.equal(cloudinaryFetch(UP, 320, 'demo'), null);
});

test('responsiveImage gives 1x/2x sources and keeps the original as a fallback', () => {
  const up = responsiveImage(UP, 480);
  assert.match(up.src, /w_480\//);
  assert.match(up.srcSet!, /w_480\/.* 1x, .*w_960\/.* 2x$/);
  assert.equal(up.original, UP);

  const ext = 'https://example.com/cover.jpg';
  assert.deepEqual(responsiveImage(ext, 480), { src: ext, original: ext });
  assert.match(responsiveImage(ext, 480, { fetchCloud: 'demo' }).srcSet!, /image\/fetch\/.*w_960\/.* 2x$/);
});
