import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { prisma } from './lib/prisma.js';
import { loadUser } from './lib/auth.js';
import { createProductsRouter } from './routes/products.js';
import { createOrdersRouter } from './routes/orders.js';
import { createAssistantRouter } from './routes/assistant.js';
import { createAuthRouter } from './routes/auth.js';

// Health must reflect the database too, otherwise a deployment can look "ok" while every page fails.
const checkPrismaDatabase = () => prisma.$queryRaw`SELECT 1`;

// Only errors we raised on purpose (4xx with a status) expose their code and message.
// Library/database errors (for example Prisma's P1001) are logged but reported generically.
export function errorHandler(error, request, response, _next) {
  if (error?.type === 'entity.parse.failed') {
    return response.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.', traceId: request.id } });
  }
  if (error?.type === 'entity.too.large') {
    return response.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.', traceId: request.id } });
  }
  console.error(`[${request.id}]`, error);
  const expected = Number.isInteger(error?.status) && error.status >= 400 && error.status < 500;
  response.status(expected ? error.status : 500).json({
    error: {
      code: expected ? (error.code || 'REQUEST_ERROR') : 'INTERNAL_ERROR',
      message: expected ? error.message : 'The server could not complete the request.',
      traceId: request.id
    }
  });
}

// Browsers can only send application/json cross-site after a CORS preflight, which our CORS rule refuses.
// Requiring it on every state-changing request therefore blocks form-based cross-site request forgery.
export function requireJsonForWrites(request, response, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method) || request.is('application/json')) return next();
  response.status(415).json({ error: { code: 'JSON_REQUIRED', message: 'Send the request body as application/json.', traceId: request.id } });
}

// db is injectable so the tests can run the real routes against an in-memory stand-in.
export function createApp({ checkDatabase = checkPrismaDatabase, db = prisma } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // In production the API sits behind Caddy on the same machine; trust only that local proxy's
  // X-Forwarded-* headers so rate limits see real client IPs and secure cookies work.
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  // credentials: true lets the local dev frontend (another port) send the session cookie.
  app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true }));
  app.use((request, response, next) => { request.id = crypto.randomUUID(); response.setHeader('X-Request-ID', request.id); next(); });
  app.use(morgan(':method :url :status :response-time ms'));
  app.use(requireJsonForWrites);
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (_request, response) => {
    try {
      await checkDatabase();
      response.json({ status: 'ok', database: 'ok' });
    } catch {
      response.status(503).json({ status: 'degraded', database: 'unavailable' });
    }
  });
  app.use('/api', loadUser(db));
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/products', createProductsRouter(db));
  app.use('/api/orders', createOrdersRouter(db));
  app.use('/api/assistant', createAssistantRouter(db));
  app.use((_request, response) => response.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'API route could not be found.' } }));
  app.use(errorHandler);
  return app;
}
