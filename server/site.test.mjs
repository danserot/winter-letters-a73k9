import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createSiteServer } from './index.mjs';
import story from './chapters.json' with { type: 'json' };

const passcode = 'sample-family-passcode';
const listenOptions = { port: 0, host: '127.0.0.1' };

async function setup(t, env = {}, time = '2026-12-28T05:59:00+05:00', rehearsal = false) {
  let currentTime = Date.parse(time);
  const root = await mkdtemp(join(tmpdir(), 'north-pole-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const staticDirectory = join(root, 'dist');
  const privateDirectory = join(root, 'private');
  const illustrationDirectory = join(root, 'illustrations');
  const media = join(privateDirectory, 'media');
  await mkdir(staticDirectory);
  await mkdir(illustrationDirectory);
  await mkdir(media, { recursive: true });
  await writeFile(join(staticDirectory, 'index.html'), '<!doctype html><div id="root"></div>');
  await writeFile(join(privateDirectory, 'chapters.json'), JSON.stringify({
    1: { letter: { paragraphs: ['Старый текст'] }, riddle: 'Старая подсказка', photos: [{ file: 'family.jpg' }] },
    2: { album: { title: 'Второй альбом', prompt: 'Какой кадр запомнился?' }, photos: [
      { file: 'family.jpg', caption: 'Первый кадр', alt: 'Описание первого кадра' },
      { file: 'missing.jpg' },
      { file: 'family.jpg', caption: 'Третий кадр', alt: 'Описание третьего кадра' },
    ] },
    4: { photos: [{ file: 'family.jpg', caption: 'Описание фотографии', alt: 'Фотография' }] },
    5: {
      photos: [{ file: 'family.jpg' }], video: { file: 'family.mp4' },
      puzzle: {
        file: 'yard.png', alt: 'Карта', reveal: { x: 8, y: 68, hint: 'Финальная подсказка', route: [[14, 60, 11, 65]] },
      },
    },
  }));
  await writeFile(join(media, 'family.jpg'), 'FAKE TEST JPG');
  await writeFile(join(media, 'family.mp4'), 'FAKE TEST MP4');
  await writeFile(join(media, 'yard.png'), 'FAKE TEST PNG');
  await writeFile(join(illustrationDirectory, 'bathhouse.webp'), 'TEST BATHHOUSE');
  await writeFile(join(illustrationDirectory, 'table-gnome.webp'), 'TEST GNOME');

  const server = await createSiteServer({ now: () => currentTime, env, rehearsal, staticDirectory, privateDirectory, illustrationDirectory });
  server.listen(listenOptions);
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  return { request, setTime: (next) => { currentTime = Date.parse(next); } };
}

test('chapter deep links and API unlock gates use server time', async (t) => {
  const { request, setTime } = await setup(t);
  const schedule = await (await request('/api/schedule')).json();
  assert.equal(schedule.now, '2026-12-28T00:59:00.000Z');
  assert.ok(schedule.chapters.every((chapter) => !chapter.available));
  assert.deepEqual(schedule.chapters.map((chapter) => chapter.opensAt), [
    '2026-12-28T06:00:00+05:00', '2026-12-29T06:00:00+05:00', '2026-12-30T06:00:00+05:00',
    '2026-12-31T06:00:00+05:00', '2026-12-31T23:00:00+05:00',
  ]);
  for (const chapter of schedule.chapters) {
    const { id, opensAt } = chapter;
    const page = await request(`/chapter/${id}`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /id="root"/);
    const path = `/api/chapters/${id}`;
    setTime(new Date(Date.parse(opensAt) - 60_000).toISOString());
    const early = await request(path);
    assert.equal(early.status, 423);
    assert.deepEqual(await early.json(), { error: 'CHAPTER_LOCKED' });
    setTime(opensAt);
    const open = await request(path);
    assert.equal(open.status, 200);
    const { letter, riddle, fragment } = await open.json();
    const expected = story[id - 1];
    assert.deepEqual(letter.paragraphs, expected.letter.paragraphs);
    assert.equal(riddle, expected.riddle);
    assert.equal(fragment, expected.fragment);
  }

  for (const id of [1, 2, 3, 4, 5]) {
    const response = await request(`/api/chapters/${id}`);
    assert.equal(response.status, 200);
    const { completePhrase, fragments } = await response.json();
    assert.equal(Boolean(completePhrase), id === 5);
    assert.deepEqual(fragments, id === 5 ? story.map((chapter) => chapter.fragment) : undefined);
  }
});

test('chapter illustrations are unavailable before release and are never served from public assets', async (t) => {
  const { request, setTime } = await setup(t);
  assert.equal((await request('/api/illustrations/2')).status, 404);
  assert.equal((await request('/api/illustrations/3')).status, 404);
  assert.equal((await request('/server/illustrations/bathhouse.webp')).status, 404);
  setTime('2026-12-29T06:00:00+05:00');
  const chapter = await (await request('/api/chapters/2')).json();
  const bathhouse = await request(chapter.illustration.url);
  assert.equal(bathhouse.headers.get('Content-Type'), 'image/webp');
  assert.equal(await bathhouse.text(), 'TEST BATHHOUSE');
  assert.equal((await request('/api/illustrations/3')).status, 404);
  setTime('2026-12-30T06:00:00+05:00');
  const gnome = await request('/api/illustrations/3');
  assert.equal(gnome.headers.get('Content-Type'), 'image/webp');
  assert.equal(await gnome.text(), 'TEST GNOME');
});

test('family media requires session and open chapter and supports video range requests', async (t) => {
  const { request, setTime } = await setup(t, { FAMILY_PASSCODE: passcode, SESSION_SECRET: 'test-secret-at-least-thirty-two-characters' });
  const login = await request('/api/family/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }),
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly; SameSite=Strict/);
  const cookie = setCookie.split(';')[0];
  const family = { headers: { cookie } };

  for (const id of ['childhood-photo', 'photo-1', 'final-photo', 'final-video']) {
    assert.equal((await request(`/api/media/${id}`, family)).status, 404);
  }
  assert.equal((await request('/private/media/family.mp4')).status, 404);

  setTime('2026-12-28T06:00:00+05:00');
  assert.equal((await request('/api/media/childhood-photo')).status, 404);
  const first = await (await request('/api/chapters/1', family)).json();
  assert.equal(first.photos[0].caption, '');
  assert.equal((await request(first.photos[0].url, family)).status, 200);

  setTime('2026-12-31T06:00:00+05:00');
  assert.equal((await request('/api/media/photo-1')).status, 404);
  const picture = await request('/api/media/photo-1', family);
  assert.equal(picture.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(await picture.text(), 'FAKE TEST JPG');
  assert.equal((await request('/api/media/final-video', family)).status, 404);
  assert.equal((await request('/api/media/final-photo', family)).status, 404);

  setTime('2026-12-31T23:00:00+05:00');
  const anonymous = await (await request('/api/chapters/5')).json();
  assert.equal(anonymous.video, undefined);
  assert.equal(anonymous.photos, undefined);
  assert.equal(anonymous.mediaRequiresAccess, true);
  assert.deepEqual(anonymous.letter.paragraphs, story[4].letter.paragraphs);

  const chapter = await (await request('/api/chapters/5', family)).json();
  assert.equal((await request(chapter.photos[0].url, family)).status, 200);
  const clip = await request(chapter.video.url, { headers: { cookie, range: 'bytes=5-8' } });
  assert.equal(clip.status, 206);
  assert.equal(clip.headers.get('Content-Range'), 'bytes 5-8/13');
  assert.equal(clip.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(await clip.text(), 'TEST');
});

test('preview uses the approved letters and isolated demonstration media', async (t) => {
  const live = await setup(t);
  const ignored = await live.request('/api/chapters/1?preview=5');
  assert.equal(ignored.status, 423);

  const { request } = await setup(t, { SITE_PREVIEW: '1' });
  const chapter = await (await request('/api/chapters/1?preview=1')).json();
  assert.equal(chapter.demo, true);
  assert.deepEqual(chapter.letter.paragraphs, story[0].letter.paragraphs);
  const firstPhoto = await request(chapter.photos[0].url);
  assert.equal(firstPhoto.headers.get('Content-Type'), 'image/svg+xml; charset=utf-8');
  const gallery = await (await request('/api/chapters/4?preview=4')).json();
  assert.equal(gallery.photos.length, 3);
  const photo = await request(gallery.photos[0].url);
  assert.equal(photo.headers.get('Content-Type'), 'image/svg+xml; charset=utf-8');
  assert.equal((await request('/api/media/photo-1?preview=3')).status, 404);
  assert.equal((await request('/api/media/final-photo?preview=4')).status, 404);
  assert.equal((await request('/api/illustrations/2?preview=1')).status, 404);
  assert.equal((await request('/api/illustrations/2?preview=2')).status, 200);
  assert.equal((await request('/api/chapters/5?preview=4')).status, 423);
  const finale = await (await request('/api/chapters/5?preview=5')).json();
  const lastPhoto = await request(finale.photos[0].url);
  assert.equal(lastPhoto.headers.get('Content-Type'), 'image/svg+xml; charset=utf-8');
  const video = await request(finale.video.url, { headers: { range: 'bytes=0-3' } });
  assert.equal(video.status, 206);
  assert.equal(video.headers.get('Content-Type'), 'video/webm');
  assert.equal(Buffer.from(await video.arrayBuffer()).toString('hex'), '1a45dfa3');
});

test('chapter albums preserve photo order and follow release and family access', async (t) => {
  const settings = {
    SITE_PREVIEW: '1', SITE_PREVIEW_FAMILY: '1',
    FAMILY_PASSCODE: passcode, SESSION_SECRET: 'test-secret-at-least-thirty-two-characters',
  };
  const { request, setTime } = await setup(t, settings);
  const photoPath = '/api/media/chapter-2-photo-3';
  assert.equal((await request(`${photoPath}?preview=1`)).status, 404);
  assert.equal((await request(photoPath)).status, 404);
  const preview = await (await request('/api/chapters/2?preview=2')).json();
  assert.equal(preview.demo, false);
  assert.equal(preview.album.title, 'Второй альбом');
  assert.deepEqual(preview.photos.map((photo) => photo.caption), ['Первый кадр', 'Третий кадр']);
  assert.equal(preview.photos[1].url, `${photoPath}?preview=2`);
  assert.equal((await request(preview.photos[1].url)).headers.get('Content-Type'), 'image/jpeg');

  const login = await request('/api/family/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }),
  });
  const family = { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } };
  assert.equal((await request(photoPath, family)).status, 404);
  setTime('2026-12-29T06:00:00+05:00');
  const anonymous = await (await request('/api/chapters/2')).json();
  assert.equal(anonymous.album, undefined);
  assert.equal(anonymous.photos, undefined);
  assert.equal(anonymous.mediaRequiresAccess, true);
  const chapter = await (await request('/api/chapters/2', family)).json();
  assert.equal(chapter.photos[1].url, photoPath);
  assert.equal((await request(photoPath, family)).status, 200);
  assert.equal((await request(photoPath)).status, 404);

  const production = await setup(t, { ...settings, NODE_ENV: 'production' }, '2026-12-29T06:00:00+05:00');
  assert.equal((await production.request(`${photoPath}?preview=2`)).status, 404);
});

test('the final map has no destination until a completed puzzle is submitted', async (t) => {
  const { request } = await setup(t, { SITE_PREVIEW: '1', SITE_PREVIEW_FAMILY: '1' });
  const sendTiles = (query, tiles) => request(`/api/chapters/5/puzzle/reveal${query}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tiles }),
  });
  const correct = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  assert.equal((await sendTiles('', correct)).status, 404);
  assert.equal((await sendTiles('?preview=4', correct)).status, 404);
  assert.equal((await request('/api/media/final-puzzle?preview=4')).status, 404);

  const finale = await (await request('/api/chapters/5?preview=5')).json();
  assert.deepEqual(finale.puzzle, {
    url: '/api/media/final-puzzle?preview=5', alt: 'Карта', revealUrl: '/api/chapters/5/puzzle/reveal?preview=5',
  });
  const picture = await request(finale.puzzle.url);
  assert.equal(picture.headers.get('Content-Type'), 'image/png');
  assert.equal(await picture.text(), 'FAKE TEST PNG');
  assert.equal((await sendTiles('?preview=5', [1, 0, ...correct.slice(2)])).status, 422);
  const solved = await sendTiles('?preview=5', correct);
  assert.deepEqual(await solved.json(), { x: 8, y: 68, hint: 'Финальная подсказка', route: [[14, 60, 11, 65]] });
});

test('the hosted rehearsal opens all chapters while keeping family media behind sign-in', async (t) => {
  const { request } = await setup(t, {
    NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://family.example',
    FAMILY_PASSCODE: passcode, SESSION_SECRET: 'test-secret-at-least-thirty-two-characters',
  }, '2026-12-23T00:00:00Z', true);

  const schedule = await (await request('/api/schedule')).json();
  assert.equal(schedule.isRehearsal, true);
  assert.ok(schedule.chapters.every((chapter) => chapter.available));
  const photoPath = '/api/media/chapter-1-photo-1';
  assert.equal((await request(`${photoPath}?preview=5`)).status, 404);
  assert.equal((await request('/api/chapters/1').then((response) => response.json())).photos, undefined);
  const login = await request('/api/family/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://family.example' },
    body: JSON.stringify({ passcode }),
  });
  assert.equal(login.status, 200);
  const session = login.headers.get('set-cookie');
  assert.match(session, /; HttpOnly; SameSite=Strict; Secure$/);
  const photo = await request(photoPath, { headers: { cookie: session.split(';')[0] } });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('cache-control'), 'private, no-store');
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
});
