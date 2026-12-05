import {connect, encodeToken, getUsername, saveCredentials} from './storage-service.js';

const SESSION_KEY = 'bankOfDad_session';

function writeSession(username, token, startedAt = new Date().toISOString()) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({username, token, startedAt}));
}

/** Check credentials with the server (also loads shared state). */
export async function login(username, password) {
  const token = encodeToken(username, password);
  const ok = await connect(token);
  if (ok) writeSession(username, token);
  return ok;
}

/** Resume a saved session; returns false if there is none or it is no longer valid. */
export async function resumeSession() {
  const session = getSessionDetails();
  if (!session?.token) return false;
  const ok = await connect(session.token);
  if (!ok) closeSession();
  return ok;
}

export function getCredentials() {
  return {username: getUsername()};
}

export async function updateCredentials({username, password}) {
  const result = await saveCredentials(username.trim(), password);
  const session = getSessionDetails();
  writeSession(result.username, result.token, session?.startedAt);
  return result;
}

export function isSessionActive() {
  return Boolean(sessionStorage.getItem(SESSION_KEY));
}

export function getSessionDetails() {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.warn('Failed to parse session data', error);
    return null;
  }
}

export function closeSession() {
  sessionStorage.removeItem(SESSION_KEY);
}
