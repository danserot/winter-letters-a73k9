import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { chapterSchedule, demoPhotos, getChapterContent, illustrations, renderDemoPhoto } from '../server/content.mjs';

const output = new URL('../tmp/public-demo/', import.meta.url);
const demo = new URL('demo/', output);
const chapters = chapterSchedule.map((chapter) => ({ ...chapter, available: true }));
const writeJson = (name, value) => writeFile(new URL(name, demo), JSON.stringify(value), 'utf8');

await mkdir(demo, { recursive: true });
await writeJson('schedule.json', {
  now: chapters.at(-1).opensAt, isPreview: false, isRehearsal: true, chapters,
  familyAccess: false, familyAccessConfigured: false,
});

for (const photo of demoPhotos) {
  await writeFile(new URL(`${photo.id}.svg`, demo), renderDemoPhoto(photo), 'utf8');
}

for (const chapter of chapters) {
  const illustration = illustrations.get(chapter.id);
  if (illustration) {
    await copyFile(new URL(`../server/illustrations/${illustration.file}`, import.meta.url), new URL(illustration.file, demo));
  }
  const photos = demoPhotos.filter((photo) => photo.chapter === chapter.id)
    .map(({ id, alt }) => ({ url: `/demo/${id}.svg`, alt, caption: '' }));
  await writeJson(`chapter-${chapter.id}.json`, {
    ...getChapterContent(chapter, true),
    ...(photos.length && { photos }),
    ...(illustration && { illustration: { url: `/demo/${illustration.file}`, alt: illustration.alt } }),
    ...(chapter.id === 5 && {
      video: { url: '/demo/demo.webm', type: 'video/webm' },
      puzzle: {
        url: '/demo/winter-map.svg', alt: 'Демонстрационная карта зимнего двора',
        revealUrl: '/demo/destination.json',
      },
    }),
  });
}

await copyFile(new URL('../server/demo/demo.webm', import.meta.url), new URL('demo.webm', demo));
await copyFile(new URL('../server/demo/winter-map.svg', import.meta.url), new URL('winter-map.svg', demo));
await writeJson('destination.json', {
  x: 82, y: 69,
  hint: 'Хм… Кажется, я оставил подарок не под той ёлкой. Пройдите по моим следам!',
  route: [[45, 49, 46, 55], [49, 60, 53, 65], [57, 69, 62, 72], [67, 73, 72, 72], [76, 71, 78, 70]],
});

const rewrites = [
  '/api/schedule /demo/schedule.json 200',
  ...chapters.map(({ id }) => `/api/chapters/${id} /demo/chapter-${id}.json 200`),
  '/chapter/* /index.html 200',
  '/letters /index.html 200',
];
await writeFile(new URL('_redirects', output), `${rewrites.join('\n')}\n`, 'utf8');
await writeFile(new URL('_headers', output), [
  '/*',
  '  X-Robots-Tag: noindex, nofollow',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: no-referrer',
  '',
].join('\n'), 'utf8');
