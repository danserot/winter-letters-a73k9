import { once } from 'node:events';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSiteServer } from '../server/index.mjs';

export const config = { path: '/api/*' };

const internalOrigin = 'https://localhost';
let serverAddress;

async function start() {
  const directory = fileURLToPath(new URL('../family-data/', import.meta.url));
  await access(resolve(directory, 'private/chapters.json'));
  const server = await createSiteServer({
    rehearsal: true,
    env: {
      PUBLIC_ORIGIN: internalOrigin,
      FAMILY_PASSCODE: process.env.FAMILY_PASSCODE,
      SESSION_SECRET: process.env.SESSION_SECRET,
    },
    privateDirectory: resolve(directory, 'private'),
    illustrationDirectory: resolve(directory, 'illustrations'),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  server.unref();
  return `http://127.0.0.1:${server.address().port}`;
}

export default async function handler(request) {
  const { pathname, search, origin } = new URL(request.url);
  if (!pathname.startsWith('/api/')) return new Response(null, { status: 404 });
  if (request.headers.has('origin') && request.headers.get('origin') !== origin) {
    return new Response(null, { status: 403 });
  }
  const headers = new Headers();
  for (const name of ['cookie', 'content-type', 'range']) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  if (request.headers.has('origin')) headers.set('origin', internalOrigin);
  try {
    serverAddress ??= start().catch((error) => {
      serverAddress = undefined;
      throw error;
    });
    const body = request.body ? await request.arrayBuffer() : undefined;
    const result = await fetch(`${await serverAddress}${pathname}${search}`, { method: request.method, headers, body });
    return new Response(result.body, { status: result.status, headers: result.headers });
  } catch (error) {
    console.error(error);
    return new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
