import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chapterSchedule, demoPhotos, getChapterContent, illustrations, renderDemoPhoto } from './content.mjs';
import { isWithin, privateMedia, staticAsset, streamAsset } from './media.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const demoDirectory = fileURLToPath(new URL('./demo/', import.meta.url));
const familyCookie = 'northPoleSession';
const sessionSeconds = 7 * 24 * 60 * 60;
const loginWindow = 15 * 60 * 1000;

async function readContent(directory) {
  try {
    const source = await readFile(resolve(directory, 'chapters.json'), 'utf8');
    const json = JSON.parse(source.replace(/^\uFEFF/, ''));
    if (!json || Array.isArray(json) || typeof json !== 'object') throw new Error('chapters.json must contain an object');
    return json;
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

async function verifyStorage(staticDirectory, privatePaths) {
  const canonicalPath = (path) => realpath(path).catch((error) => {
    if (error.code === 'ENOENT') return resolve(path);
    throw error;
  });
  const publicPath = await canonicalPath(staticDirectory);
  for (const path of privatePaths) {
    if (isWithin(staticDirectory, path) || isWithin(publicPath, await canonicalPath(path))) {
      throw new Error('Private content must be stored outside the public build directory.');
    }
  }
}

function json(res, code, payload) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sameValue(first, second) {
  return timingSafeEqual(createHash('sha256').update(first).digest(), createHash('sha256').update(second).digest());
}

function sessionSignature(expires, secret) {
  return createHmac('sha256', secret).update(expires).digest('base64url');
}

function hasSession(req, now, secret) {
  const item = req.headers.cookie?.split(';').map((value) => value.trim())
    .find((value) => value.startsWith(`${familyCookie}=`));
  const session = item?.slice(familyCookie.length + 1);
  const parts = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(session ?? '');
  return Boolean(parts && Number(parts[1]) * 1000 > now && sameValue(parts[2], sessionSignature(parts[1], secret)));
}

function isLocal(req) {
  return /^(?:127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? '')
    && /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? '');
}

function previewState(req, url, enabled, chapters) {
  if (!enabled || !isLocal(req)) return;
  const query = url.searchParams.get('preview');
  if (query === null) return;
  const chapter = chapters.find((item) => String(item.id) === query);
  if (chapter) return { query, timestamp: Date.parse(chapter.opensAt) };
}

function loginAttempts() {
  let failures = new Map();
  let clearedAt = 0;
  return {
    limited(address, now) {
      if (now - clearedAt >= loginWindow) {
        failures = new Map();
        clearedAt = now;
      }
      return (failures.get(address) ?? 0) >= 10 || (!failures.has(address) && failures.size >= 2000);
    },
    fail(address) { failures.set(address, (failures.get(address) ?? 0) + 1); },
    clear(address) { failures.delete(address); },
  };
}

async function readRequestJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return;
  const body = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 1024) return;
    body.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(body, bytes).toString('utf8'));
  } catch {
    return;
  }
}

function mediaUrl(id, preview) {
  return `/api/media/${id}${preview ? `?preview=${preview.query}` : ''}`;
}

async function selectedMedia(mediaDirectory, chapter, record, preview, demoPreview) {
  const { id } = chapter;
  let photos;
  let video;
  if (demoPreview) {
    photos = demoPhotos.filter((item) => item.chapter === id).map(({ id, alt }) => ({
      url: mediaUrl(id, preview), caption: '', alt,
    }));
    if (id === 5) {
      const asset = await privateMedia(demoDirectory, 'demo.webm', 'video');
      if (asset) video = { url: mediaUrl('final-video', preview), type: asset.type };
    }
  } else {
    const records = Array.isArray(record?.photos) ? record.photos : [];
    photos = await Promise.all(records.map(async (photo, index) => {
      const asset = await privateMedia(mediaDirectory, photo?.file, 'photo');
      if (!asset) return;
      const mediaId = `chapter-${id}-photo-${index + 1}`;
      return { url: mediaUrl(mediaId, preview), caption: String(photo.caption ?? ''), alt: String(photo.alt ?? '') };
    }));
    photos = photos.filter(Boolean);
    if (id === 5) {
      const asset = await privateMedia(mediaDirectory, record?.video?.file, 'video');
      if (asset) video = { url: mediaUrl('final-video', preview), type: asset.type };
    }
  }
  const map = id === 5 && !demoPreview && await privateMedia(mediaDirectory, record?.puzzle?.file, 'photo');
  const revealQuery = preview ? `?preview=${preview.query}` : '';
  const album = !demoPreview && photos.length && record?.album;
  return {
    ...(photos.length && { photos }),
    ...(typeof album?.title === 'string' && {
      album: { title: album.title, prompt: typeof album.prompt === 'string' ? album.prompt : '' },
    }),
    ...(video && { video }),
    ...(map && {
      puzzle: {
        url: mediaUrl('final-puzzle', preview), alt: String(record.puzzle.alt ?? ''),
        revealUrl: `/api/chapters/5/puzzle/reveal${revealQuery}`,
      },
    }),
  };
}

export async function createSiteServer({ env = process.env, now = Date.now, rehearsal = false,
  staticDirectory = resolve(projectRoot, 'dist'), privateDirectory = resolve(projectRoot, env.PRIVATE_CONTENT_DIR || 'private'),
  illustrationDirectory = fileURLToPath(new URL('./illustrations/', import.meta.url)),
} = {}) {
  const mediaDirectory = resolve(privateDirectory, 'media');
  await verifyStorage(staticDirectory, [privateDirectory, mediaDirectory, illustrationDirectory]);
  const content = await readContent(privateDirectory);
  const chapters = chapterSchedule;
  const publicUrl = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN) : undefined;
  const previewEnabled = env.SITE_PREVIEW === '1' && env.NODE_ENV !== 'production' && !publicUrl;
  const configured = Boolean(env.FAMILY_PASSCODE?.length >= 8 && env.SESSION_SECRET?.length >= 32);
  const attempts = loginAttempts();

  return createServer({ requestTimeout: 15_000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");

    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) {
        json(res, 400, { error: 'BAD_REQUEST' });
        return;
      }
      const url = new URL(req.url, 'http://localhost');
      const currentTime = now();
      const preview = previewState(req, url, previewEnabled, chapters);
      const demoPreview = env.SITE_PREVIEW_FAMILY === '1' ? undefined : preview;
      const timestamp = preview?.timestamp ?? currentTime;
      const available = (chapter) => rehearsal || timestamp >= Date.parse(chapter.opensAt);
      const session = configured && hasSession(req, currentTime, env.SESSION_SECRET);
      const readRequest = req.method === 'GET' || req.method === 'HEAD';

      if (url.pathname === '/api/schedule' && req.method === 'GET') {
        json(res, 200, {
          now: new Date(timestamp).toISOString(), isPreview: Boolean(preview),
          ...(rehearsal && { isRehearsal: true }),
          chapters: chapters.map((chapter) => ({ ...chapter, available: available(chapter) })),
          familyAccess: Boolean(preview || session), familyAccessConfigured: !preview && configured,
        });
        return;
      }

      if (url.pathname === '/api/family/session' && req.method === 'POST') {
        if (!configured) return json(res, 503, { error: 'FAMILY_ACCESS_UNAVAILABLE' });
        const origin = publicUrl?.origin ?? (req.headers.host ? `http://${req.headers.host}` : '');
        if (req.headers.origin && req.headers.origin !== origin) return json(res, 403, { error: 'ORIGIN_REJECTED' });
        const address = req.socket.remoteAddress ?? '';
        if (attempts.limited(address, currentTime)) return json(res, 429, { error: 'TOO_MANY_ATTEMPTS' });
        const login = await readRequestJson(req);
        if (typeof login?.passcode !== 'string' || !login.passcode || !sameValue(login.passcode, env.FAMILY_PASSCODE)) {
          attempts.fail(address);
          return json(res, 401, { error: 'INVALID_PASSCODE' });
        }

        attempts.clear(address);
        const expires = String(Math.floor(currentTime / 1000) + sessionSeconds);
        const token = `${expires}.${sessionSignature(expires, env.SESSION_SECRET)}`;
        const secure = publicUrl?.protocol === 'https:' ? '; Secure' : '';
        res.setHeader('Set-Cookie', `${familyCookie}=${token}; Max-Age=${sessionSeconds}; Path=/api; HttpOnly; SameSite=Strict${secure}`);
        return json(res, 200, { authenticated: true });
      }

      if (url.pathname === '/api/chapters/5/puzzle/reveal' && req.method === 'POST') {
        const puzzle = content[5]?.puzzle;
        if (!available(chapters[4]) || demoPreview || (!session && !preview) || !puzzle?.reveal) {
          return json(res, 404, { error: 'NOT_FOUND' });
        }
        const attempt = await readRequestJson(req);
        if (!Array.isArray(attempt?.tiles) || attempt.tiles.length !== 9 ||
            !attempt.tiles.every((tile, index) => tile === index)) {
          return json(res, 422, { error: 'PUZZLE_INCOMPLETE' });
        }
        const { x, y, hint, route = [] } = puzzle.reveal;
        const onMap = (coordinate) => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 100;
        if (![x, y].every(onMap) || typeof hint !== 'string' || !Array.isArray(route) || route.length > 12 ||
            !route.every((dash) => Array.isArray(dash) && dash.length === 4 && dash.every(onMap))) {
          return json(res, 404, { error: 'NOT_FOUND' });
        }
        return json(res, 200, { x, y, hint, route });
      }

      const chapterMatch = /^\/api\/chapters\/([1-5])$/.exec(url.pathname);
      if (chapterMatch && req.method === 'GET') {
        const chapter = chapters[Number(chapterMatch[1]) - 1];
        if (!available(chapter)) return json(res, 423, { error: 'CHAPTER_LOCKED' });
        const record = content[chapter.id];
        const media = preview || configured ? await selectedMedia(mediaDirectory, chapter, record, preview, demoPreview) : {};
        const mediaRequiresAccess = !preview && !session && Boolean(media.photos || media.video || media.puzzle);
        const illustration = illustrations.get(chapter.id);
        const artwork = await privateMedia(illustrationDirectory, illustration?.file, 'photo');
        const previewSuffix = preview ? `?preview=${preview.query}` : '';
        return json(res, 200, {
          ...getChapterContent(chapter, demoPreview),
          ...(preview || session ? media : {}),
          ...(artwork && { illustration: { url: `/api/illustrations/${chapter.id}${previewSuffix}`, alt: illustration.alt } }),
          mediaRequiresAccess,
        });
      }

      const illustrationMatch = /^\/api\/illustrations\/([23])$/.exec(url.pathname);
      if (illustrationMatch && readRequest) {
        const chapterId = Number(illustrationMatch[1]);
        const chapter = chapters[chapterId - 1];
        if (!available(chapter)) return json(res, 404, { error: 'NOT_FOUND' });
        const asset = await privateMedia(illustrationDirectory, illustrations.get(chapterId)?.file, 'photo');
        if (!asset) return json(res, 404, { error: 'NOT_FOUND' });
        return await streamAsset(req, res, asset);
      }

      const mediaMatch = /^\/api\/media\/(photo-([1-9]\d{0,5})|childhood-photo|final-photo|final-video|final-puzzle|chapter-([1-5])-photo-([1-9]\d{0,5}))$/.exec(url.pathname);
      if (mediaMatch && readRequest) {
        const [, id, legacyPhotoNumber, chapterNumber, photoNumber] = mediaMatch;
        const chapter = chapters[chapterNumber ? Number(chapterNumber) - 1 : id === 'childhood-photo' ? 0 : legacyPhotoNumber ? 3 : 4];
        const isVideo = id === 'final-video';
        if (!available(chapter) || (!session && !preview)) return json(res, 404, { error: 'NOT_FOUND' });
        if (demoPreview && !isVideo) {
          const photo = demoPhotos.find((item) => item.id === id);
          if (!photo) return json(res, 404, { error: 'NOT_FOUND' });
          res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
          return res.end(req.method === 'HEAD' ? undefined : renderDemoPhoto(photo));
        }

        const record = content[chapter.id];
        const name = isVideo ? record?.video?.file : id === 'final-puzzle' ? record?.puzzle?.file
          : record?.photos?.[Number(photoNumber ?? legacyPhotoNumber ?? 1) - 1]?.file;
        const asset = demoPreview ? await privateMedia(demoDirectory, 'demo.webm', 'video')
          : await privateMedia(mediaDirectory, name, isVideo ? 'video' : 'photo');
        if (!asset) return json(res, 404, { error: 'NOT_FOUND' });
        return await streamAsset(req, res, asset, isVideo);
      }

      if (url.pathname.startsWith('/api/') || !readRequest) return json(res, 404, { error: 'NOT_FOUND' });
      const document = /^\/(?:chapter\/[1-5]\/?|letters\/?)?$/.test(url.pathname);
      const asset = await staticAsset(staticDirectory, document ? 'index.html' : decodeURIComponent(url.pathname.slice(1)));
      if (!asset) return json(res, document ? 503 : 404, { error: document ? 'BUILD_NOT_FOUND' : 'NOT_FOUND' });
      if (!document) res.setHeader('Cache-Control', 'public, max-age=3600');
      await streamAsset(req, res, asset);
    } catch (error) {
      if (error.code === 'ERR_STREAM_PREMATURE_CLOSE' || res.destroyed) return;
      if (error instanceof URIError) return json(res, 400, { error: 'BAD_REQUEST' });
      console.error(error);
      if (res.headersSent) res.destroy();
      else json(res, 500, { error: 'SERVER_ERROR' });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || '4173');
  if (process.env.SITE_PREVIEW === '1' && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error('SITE_PREVIEW=1 requires a loopback host.');
  }
  const server = await createSiteServer();
  server.listen(port, host, () => {
    const address = host.includes(':') ? `[${host}]` : host;
    console.log(`Почта Деда Мороза: http://${address}:${server.address().port}`);
  });
}
