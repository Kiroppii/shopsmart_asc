import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

export const SESSION_COOKIE = 'shopsmart_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Passwords are stored as "scrypt$<salt>$<hash>" (base64). Node's built-in scrypt means no extra dependency.
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, saltText, hashText] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !saltText || !hashText) return false;
  const expected = Buffer.from(hashText, 'base64');
  const actual = await scrypt(password, Buffer.from(saltText, 'base64'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// A dummy hash so login takes about the same time whether or not the email exists.
let dummyHash;
export async function burnPasswordCheck(password) {
  dummyHash ??= await hashPassword('not-a-real-password');
  await verifyPassword(password, dummyHash);
}

export const newSessionToken = () => crypto.randomBytes(32).toString('base64url');
// Only the hash is stored, so a leaked database copy cannot be replayed as a cookie.
export const hashSessionToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export function readCookie(request, name) {
  const header = request.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try { return decodeURIComponent(part.slice(index + 1).trim()); } catch { return undefined; }
    }
  }
  return undefined;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,                                   // not readable by page JavaScript
    sameSite: 'lax',                                  // not sent on cross-site POSTs
    secure: process.env.NODE_ENV === 'production',    // HTTPS only once deployed
    path: '/',
    maxAge: SESSION_TTL_MS
  };
}

export const publicUser = (user) => ({ id: user.id, name: user.name, email: user.email });

// Attaches request.user when the session cookie matches an unexpired session.
export function loadUser(db) {
  return async (request, _response, next) => {
    request.user = null;
    const token = readCookie(request, SESSION_COOKIE);
    if (!token) return next();
    try {
      const session = await db.session.findUnique({ where: { id: hashSessionToken(token) }, include: { user: true } });
      if (session && session.expiresAt > new Date()) {
        request.user = session.user;
        request.sessionId = session.id;
      }
      next();
    } catch (error) { next(error); }
  };
}

export function requireUser(request, response, next) {
  if (!request.user) return response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Please sign in first.' } });
  next();
}
