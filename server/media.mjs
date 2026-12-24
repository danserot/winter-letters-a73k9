import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const imageTypes = {
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
const videoTypes = { '.mp4': 'video/mp4', '.webm': 'video/webm' };
const staticTypes = {
  ...imageTypes,
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export function isWithin(directory, file) {
  const pathFromRoot = relative(directory, file);
  return !isAbsolute(pathFromRoot) && pathFromRoot !== '..' && !pathFromRoot.startsWith(`..${sep}`);
}

export async function fileWithin(directory, name) {
  try {
    const root = await realpath(directory);
    const file = await realpath(resolve(root, name));
    if (!isWithin(root, file)) return;

    const info = await stat(file);
    if (info.isFile()) return { file, size: info.size };
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
  }
}

export async function privateMedia(directory, name, kind) {
  if (typeof name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,159}$/u.test(name)) return;

  const type = (kind === 'photo' ? imageTypes : videoTypes)[extname(name).toLowerCase()];
  if (!type) return;
  const asset = await fileWithin(directory, name);
  if (asset && asset.size) return { ...asset, type };
}

export async function staticAsset(directory, name) {
  const type = staticTypes[extname(name).toLowerCase()];
  if (!type || name.split('/').some((part) => part.startsWith('.'))) return;

  const asset = await fileWithin(directory, name);
  if (asset) return { ...asset, type };
}

function readRange(value, size) {
  const parts = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!parts || size === 0) return;

  const [, first, last] = parts;
  if (!first && !last) return;
  const from = first ? Number(first) : Math.max(0, size - Number(last));
  const to = first && last ? Math.min(size - 1, Number(last)) : size - 1;
  if (Number.isSafeInteger(from) && Number.isSafeInteger(to) && from <= to) return { start: from, end: to };
}

export async function streamAsset(req, res, asset, supportsRange = false) {
  const { file, type, size } = asset;
  res.setHeader('Content-Type', type);
  if (supportsRange) res.setHeader('Accept-Ranges', 'bytes');
  const wantsRange = supportsRange && Boolean(req.headers.range);
  const range = wantsRange ? readRange(req.headers.range, size) : undefined;

  if (wantsRange && !range) {
    res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Content-Length': 0 }).end();
    return;
  }

  if (range) res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  res.writeHead(range ? 206 : 200, { 'Content-Length': range ? range.end - range.start + 1 : size });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  await pipeline(createReadStream(file, range), res);
}
