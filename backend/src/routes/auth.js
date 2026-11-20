import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  SESSION_COOKIE, SESSION_TTL_MS, burnPasswordCheck, hashPassword, hashSessionToken,
  newSessionToken, publicUser, sessionCookieOptions, verifyPassword
} from '../lib/auth.js';
import { loginSchema, registerSchema } from '../validators/schemas.js';

export function createAuthRouter(db) {
  const router = Router();

  const authLimiter = rateLimit({
    windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_request, response) => response.status(429).json({ error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many sign-in attempts. Please wait a few minutes.' } })
  });

  async function startSession(response, userId) {
    const token = newSessionToken();
    await db.session.create({ data: { id: hashSessionToken(token), userId, expiresAt: new Date(Date.now() + SESSION_TTL_MS) } });
    response.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  }

  router.post('/register', authLimiter, async (request, response, next) => {
    try {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) return response.status(422).json({ error: { code: 'INVALID_REGISTRATION', message: 'Enter a name, a valid email and a password of 8 to 72 characters.', details: parsed.error.flatten() } });
      const { name, email, password } = parsed.data;
      if (await db.user.findUnique({ where: { email } })) {
        return response.status(409).json({ error: { code: 'EMAIL_TAKEN', message: 'An account with that email already exists. Sign in instead.' } });
      }
      const user = await db.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
      await startSession(response, user.id);
      response.status(201).json({ user: publicUser(user) });
    } catch (error) {
      if (error?.code === 'P2002') return response.status(409).json({ error: { code: 'EMAIL_TAKEN', message: 'An account with that email already exists. Sign in instead.' } });
      next(error);
    }
  });

  router.post('/login', authLimiter, async (request, response, next) => {
    try {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) return response.status(422).json({ error: { code: 'INVALID_LOGIN', message: 'Enter your email and password.' } });
      const user = await db.user.findUnique({ where: { email: parsed.data.email } });
      const valid = user ? await verifyPassword(parsed.data.password, user.passwordHash) : (await burnPasswordCheck(parsed.data.password), false);
      // Same message for unknown email and wrong password, so the form does not reveal which accounts exist.
      if (!valid) return response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
      await db.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
      await startSession(response, user.id);
      response.json({ user: publicUser(user) });
    } catch (error) { next(error); }
  });

  router.post('/logout', async (request, response, next) => {
    try {
      if (request.sessionId) await db.session.deleteMany({ where: { id: request.sessionId } });
      const options = sessionCookieOptions();
      delete options.maxAge; // clearCookie sets its own expiry
      response.clearCookie(SESSION_COOKIE, options);
      response.status(204).end();
    } catch (error) { next(error); }
  });

  // Guests get { user: null } with 200 so the page can check sign-in state without a console error.
  router.get('/me', (request, response) => {
    response.json({ user: request.user ? publicUser(request.user) : null });
  });

  return router;
}
