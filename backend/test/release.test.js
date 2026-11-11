// Regression tests for defects found during the PDC50 release check.
// None of these need a running database or AI provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, errorHandler } from '../src/app.js';
import { buildProductSearchWhere, escapeLikePattern } from '../src/lib/search.js';

async function withServer(app, run) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try { return await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

function fakeResponse() {
  return { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

// DEF-02: /api/health said "ok" while PostgreSQL was down.
test('health reports ok when the database answers', async () => {
  await withServer(createApp({ checkDatabase: async () => 1 }), async (base) => {
    const response = await fetch(`${base}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok', database: 'ok' });
  });
});

test('health returns 503 when the database is unreachable', async () => {
  await withServer(createApp({ checkDatabase: async () => { throw new Error('connection refused'); } }), async (base) => {
    const response = await fetch(`${base}/api/health`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: 'degraded', database: 'unavailable' });
  });
});

// DEF-03: malformed JSON returned 400 with code INTERNAL_ERROR.
test('malformed JSON is a 400 INVALID_JSON, not an internal error', async () => {
  await withServer(createApp({ checkDatabase: async () => 1 }), async (base) => {
    const response = await fetch(`${base}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.error.code, 'INVALID_JSON');
    assert.ok(body.error.traceId);
  });
});

// DEF-03: database errors leaked Prisma's internal code (e.g. P1001) to the browser.
test('unexpected database errors are reported generically without internal codes', () => {
  const original = console.error; console.error = () => {};
  try {
    const response = fakeResponse();
    errorHandler(Object.assign(new Error("Can't reach database server at localhost:5432"), { code: 'P1001' }), { id: 'trace-1' }, response, () => {});
    assert.equal(response.statusCode, 500);
    assert.deepEqual(response.body.error, { code: 'INTERNAL_ERROR', message: 'The server could not complete the request.', traceId: 'trace-1' });
  } finally { console.error = original; }
});

test('intentional 4xx errors keep their code and message', () => {
  const original = console.error; console.error = () => {};
  try {
    const response = fakeResponse();
    errorHandler(Object.assign(new Error('Stock changed while placing the order.'), { status: 409, code: 'STOCK_CHANGED' }), { id: 't' }, response, () => {});
    assert.equal(response.statusCode, 409);
    assert.equal(response.body.error.code, 'STOCK_CHANGED');
  } finally { console.error = original; }
});

// DEF-04: searching "%" or "_" returned every product because they are SQL wildcards.
test('search escapes SQL LIKE wildcards', () => {
  assert.equal(escapeLikePattern('%'), '\\%');
  assert.equal(escapeLikePattern('usb_c'), 'usb\\_c');
  assert.equal(escapeLikePattern('a\\b'), 'a\\\\b');
  assert.equal(escapeLikePattern('keyboard'), 'keyboard');
});

test('product search filter keeps active products only and trims blank searches', () => {
  assert.deepEqual(buildProductSearchWhere('   '), { active: true });
  assert.deepEqual(buildProductSearchWhere(undefined), { active: true });
  const where = buildProductSearchWhere(' 100% ');
  assert.equal(where.active, true);
  assert.equal(where.OR[0].name.contains, '100\\%');
});
