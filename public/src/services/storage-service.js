// Shared data store client. State lives in Cloudflare D1 behind /api; this module keeps an
// in-memory cache so the rest of the app can stay synchronous, and writes through to the API.
// Concurrent edits use optimistic revisions: a stale write is rejected and the cache is
// replaced with the server copy (a 'storage-conflict' event is dispatched).

const SESSION_KEY = 'bankOfDad_session';

let accounts = {};
let revision = 0;
let username = '';
let saveChain = Promise.resolve();
const events = new EventTarget();

export const storageEvents = events;

function authHeader() {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (!session?.token) return null;
    return `Basic ${session.token}`;
  } catch {
    return null;
  }
}

export function encodeToken(user, password) {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  return btoa(String.fromCharCode(...bytes));
}

async function api(path, {method = 'GET', body, token} = {}) {
  const auth = token ? `Basic ${token}` : authHeader();
  const response = await fetch(path, {
    method,
    headers: {
      ...(auth ? {authorization: auth} : {}),
      ...(body ? {'content-type': 'application/json'} : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    // ignore empty bodies
  }
  return {status: response.status, ok: response.ok, data};
}

/** Verify credentials against the server and load shared state. Returns false on bad login. */
export async function connect(token) {
  const result = await api('/api/state', {token});
  if (result.status === 401) return false;
  if (!result.ok) throw new Error('Unable to reach the server.');
  applyServerState(result.data);
  return true;
}

function applyServerState(data) {
  username = data.username || username;
  accounts = data.accounts || {};
  revision = data.revision || 0;
}

/** Pull the latest shared state unless a local save is in flight. Returns true if changed. */
export async function refresh() {
  await saveChain;
  const result = await api('/api/state');
  if (!result.ok) return false;
  const changed = result.data.revision !== revision;
  applyServerState(result.data);
  return changed;
}

export function isSeeded() {
  return revision > 0;
}

export function getUsername() {
  return username;
}

export function getAccountState() {
  return accounts;
}

export function setAccountState(state) {
  accounts = state;
  const snapshot = JSON.stringify(state);
  saveChain = saveChain.then(async () => {
    try {
      const result = await api('/api/state', {
        method: 'PUT',
        body: {accounts: JSON.parse(snapshot), baseRevision: revision}
      });
      if (result.ok) {
        revision = result.data.revision;
      } else if (result.status === 409) {
        accounts = result.data.accounts || {};
        revision = result.data.revision;
        events.dispatchEvent(new Event('storage-conflict'));
      } else {
        throw new Error(`save failed (${result.status})`);
      }
    } catch (error) {
      console.error('Failed to save shared state', error);
      events.dispatchEvent(new Event('storage-error'));
    }
  });
}

export function ensureAccountsSeed(seed) {
  if (!isSeeded() && !Object.keys(accounts).length) {
    setAccountState(JSON.parse(JSON.stringify(seed)));
  }
  return accounts;
}

export async function saveCredentials(nextUsername, password) {
  const result = await api('/api/auth', {method: 'PUT', body: {username: nextUsername, password}});
  if (!result.ok) throw new Error(result.data?.error || 'Unable to update credentials.');
  username = result.data.username;
  return {username, token: encodeToken(nextUsername, password)};
}
