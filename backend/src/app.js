import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { prisma } from './lib/prisma.js';
import productsRouter from './routes/products.js';
import ordersRouter from './routes/orders.js';
import assistantRouter from './routes/assistant.js';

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

export function createApp({ checkDatabase = checkPrismaDatabase } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
  app.use((request, response, next) => { request.id = crypto.randomUUID(); response.setHeader('X-Request-ID', request.id); next(); });
  app.use(express.json({ limit: '100kb' }));
  app.use(morgan(':method :url :status :response-time ms'));

  app.get('/api/health', async (_request, response) => {
    try {
      await checkDatabase();
      response.json({ status: 'ok', database: 'ok' });
    } catch {
      response.status(503).json({ status: 'degraded', database: 'unavailable' });
    }
  });
  app.use('/api/products', productsRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/assistant', assistantRouter);
  app.use((_request, response) => response.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'API route could not be found.' } }));
  app.use(errorHandler);
  return app;
}
