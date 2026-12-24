import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { illustrations } from '../server/content.mjs';
import { privateMedia } from '../server/media.mjs';

const output = new URL('../tmp/family-demo/', import.meta.url);
const privateSource = new URL('../private/', import.meta.url);
const chapterFile = new URL('chapters.json', privateSource);
const records = JSON.parse((await readFile(chapterFile, 'utf8')).replace(/^\uFEFF/, ''));
const mediaSource = fileURLToPath(new URL('media/', privateSource));
const mediaTarget = new URL('family-data/private/media/', output);

for (const directory of ['functions/', 'server/', 'family-data/illustrations/', 'family-data/private/media/']) {
  await mkdir(new URL(directory, output), { recursive: true });
}

await copyFile(new URL('../deploy/netlify/family.mjs', import.meta.url), new URL('functions/family.mjs', output));
await copyFile(new URL('../deploy/netlify/netlify.toml', import.meta.url), new URL('netlify.toml', output));
for (const name of ['index.mjs', 'content.mjs', 'media.mjs', 'chapters.json']) {
  await copyFile(new URL(`../server/${name}`, import.meta.url), new URL(`server/${name}`, output));
}
for (const { file } of illustrations.values()) {
  await copyFile(new URL(`../server/illustrations/${file}`, import.meta.url), new URL(`family-data/illustrations/${file}`, output));
}
await copyFile(chapterFile, new URL('family-data/private/chapters.json', output));

const files = new Map();
for (const chapter of Object.values(records)) {
  for (const photo of chapter.photos ?? []) files.set(photo.file, 'photo');
  if (chapter.puzzle) files.set(chapter.puzzle.file, 'photo');
  if (chapter.video) files.set(chapter.video.file, 'video');
}

for (const [name, kind] of files) {
  const asset = await privateMedia(mediaSource, name, kind);
  if (!asset) throw new Error(`Missing family ${kind} in the local album: ${name}`);
  await copyFile(asset.file, new URL(encodeURIComponent(name), mediaTarget));
}
console.log(`Prepared ${files.size} family media files for the server function.`);
