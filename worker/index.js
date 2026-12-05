// Bank of Benwald API: a tiny shared data store backed by Cloudflare D1.
// Static assets are served by the Workers assets binding; only /api/* reaches this code.

const DEFAULT_USERNAME = 'dad';
const DEFAULT_PASSWORD = 'bank-of-dad';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json', 'cache-control': 'no-store'}
  });

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.exec(
    'CREATE TABLE IF NOT EXISTS store (key TEXT PRIMARY KEY, value TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0)'
  );
  schemaReady = true;
}

async function getRow(db, key) {
  return db.prepare('SELECT value, revision FROM store WHERE key = ?').bind(key).first();
}

async function getAuth(db) {
  const row = await getRow(db, 'auth');
  if (row) return JSON.parse(row.value);
  return {username: DEFAULT_USERNAME, passwordHash: await sha256(DEFAULT_PASSWORD)};
}

async function authenticate(request, db) {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Basic ')) return null;
  let decoded;
  try {
    decoded = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
  const idx = decoded.indexOf(':');
  if (idx < 0) return null;
  const username = decoded.slice(0, idx);
  const password = decoded.slice(idx + 1);
  const auth = await getAuth(db);
  if (auth.username === username && auth.passwordHash === (await sha256(password))) {
    return auth;
  }
  return null;
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function handleApi(request, env, url) {
  const db = env.DB;
  await ensureSchema(db);

  const auth = await authenticate(request, db);
  if (!auth) return json({error: 'Unauthorized'}, 401);

  if (url.pathname === '/api/state' && request.method === 'GET') {
    const row = await getRow(db, 'accounts');
    return json({
      username: auth.username,
      accounts: row ? JSON.parse(row.value) : null,
      revision: row ? row.revision : 0
    });
  }

  if (url.pathname === '/api/state' && request.method === 'PUT') {
    const body = await readBody(request);
    if (!body || typeof body.accounts !== 'object' || body.accounts === null) {
      return json({error: 'Invalid payload'}, 400);
    }
    const base = Number(body.baseRevision) || 0;
    const value = JSON.stringify(body.accounts);
    let result;
    if (base === 0) {
      // First write: only succeeds if nothing exists yet.
      result = await db
        .prepare('INSERT INTO store (key, value, revision) VALUES (?, ?, 1) ON CONFLICT(key) DO NOTHING')
        .bind('accounts', value)
        .run();
    } else {
      result = await db
        .prepare('UPDATE store SET value = ?, revision = revision + 1 WHERE key = ? AND revision = ?')
        .bind(value, 'accounts', base)
        .run();
    }
    if (!result.meta.changes) {
      const row = await getRow(db, 'accounts');
      return json({error: 'Conflict', accounts: row ? JSON.parse(row.value) : null, revision: row?.revision ?? 0}, 409);
    }
    return json({revision: base + 1});
  }

  if (url.pathname === '/api/auth' && request.method === 'PUT') {
    const body = await readBody(request);
    const username = String(body?.username || '').trim();
    const password = String(body?.password || '');
    if (!username || !password) return json({error: 'Username and password are required.'}, 400);
    const value = JSON.stringify({username, passwordHash: await sha256(password)});
    await db
      .prepare(
        'INSERT INTO store (key, value, revision) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET value = excluded.value, revision = revision + 1'
      )
      .bind('auth', value)
      .run();
    return json({username});
  }

  return json({error: 'Not found'}, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }
    try {
      return await handleApi(request, env, url);
    } catch (error) {
      console.error(error);
      return json({error: 'Server error'}, 500);
    }
  }
};
