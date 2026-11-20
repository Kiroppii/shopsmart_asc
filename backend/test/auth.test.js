// Sign-in and order-ownership tests. They run the real Express routes against a small in-memory
// stand-in for Prisma, so no database is needed. The same checks are repeated on the hosted site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { hashPassword, verifyPassword, readCookie } from '../src/lib/auth.js';

function createFakeDb() {
  const data = {
    users: [], sessions: [], orders: [],
    products: [
      { id: 1, name: 'Wireless Mouse', price: 650, stock: 12, active: true, emoji: '🖱️' },
      { id: 2, name: 'Laptop Stand', price: 1200, stock: 2, active: true, emoji: '💻' }
    ]
  };
  const ids = { user: 0, order: 0, item: 0 };
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('in' in value) return value.in.includes(row[key]);
      if ('lt' in value) return row[key] < value.lt;
      if ('gte' in value) return row[key] >= value.gte;
    }
    return row[key] === value;
  });
  const withItems = (order, include) => {
    if (!include?.items) return { ...order };
    const items = order.items.map((item) => (include.items.include?.product
      ? { ...item, product: data.products.find((product) => product.id === item.productId) }
      : { ...item }));
    return { ...order, items };
  };
  const db = {
    data,
    user: {
      findUnique: async ({ where }) => data.users.find((user) => matches(user, where)) ?? null,
      create: async ({ data: row }) => { const user = { id: ++ids.user, createdAt: new Date(), ...row }; data.users.push(user); return user; }
    },
    session: {
      create: async ({ data: row }) => { data.sessions.push({ ...row }); return row; },
      findUnique: async ({ where, include }) => {
        const session = data.sessions.find((row) => row.id === where.id);
        if (!session) return null;
        return include?.user ? { ...session, user: data.users.find((user) => user.id === session.userId) } : session;
      },
      deleteMany: async ({ where }) => { const before = data.sessions.length; data.sessions = data.sessions.filter((row) => !matches(row, where)); return { count: before - data.sessions.length }; }
    },
    product: {
      findMany: async ({ where }) => data.products.filter((product) => matches(product, where)),
      updateMany: async ({ where, data: change }) => {
        const product = data.products.find((row) => matches(row, where));
        if (!product) return { count: 0 };
        product.stock -= change.stock.decrement;
        return { count: 1 };
      }
    },
    order: {
      create: async ({ data: row, include }) => {
        const { items, ...fields } = row;
        const order = { id: ++ids.order, status: 'PENDING', createdAt: new Date(), ...fields, items: items.create.map((item) => ({ id: ++ids.item, ...item })) };
        data.orders.push(order);
        return withItems(order, include);
      },
      findMany: async ({ where, include }) => data.orders.filter((order) => matches(order, where)).map((order) => withItems(order, include)),
      findFirst: async ({ where, include }) => { const order = data.orders.find((row) => matches(row, where)); return order ? withItems(order, include) : null; }
    },
    $transaction: async (run) => run(db)
  };
  return db;
}

async function withServer(run) {
  const db = createFakeDb();
  const server = createApp({ checkDatabase: async () => 1, db }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try { return await run(`http://127.0.0.1:${server.address().port}`, db); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

// A tiny client that keeps one cookie, like one browser.
function client(base) {
  let cookie = '';
  return async (path, { method = 'GET', body, json = true } = {}) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : (json ? JSON.stringify(body) : body)
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0].endsWith('=') ? '' : setCookie.split(';')[0];
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, setCookie };
  };
}

const order = { customerName: 'Test Customer', email: 'ana@example.com', address: '123 Fictional Street, Angeles', items: [{ productId: 1, quantity: 1 }] };

test('passwords are hashed with a salt and verified', async () => {
  const first = await hashPassword('correct horse');
  const second = await hashPassword('correct horse');
  assert.notEqual(first, second);
  assert.ok(!first.includes('correct horse'));
  assert.equal(await verifyPassword('correct horse', first), true);
  assert.equal(await verifyPassword('wrong password', first), false);
  assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
});

test('readCookie finds one cookie among several', () => {
  assert.equal(readCookie({ headers: { cookie: 'a=1; shopsmart_session=abc%2B; b=2' } }, 'shopsmart_session'), 'abc+');
  assert.equal(readCookie({ headers: {} }, 'shopsmart_session'), undefined);
});

test('register signs the customer in with an httpOnly cookie and stores no plain password', async () => {
  await withServer(async (base, db) => {
    const ana = client(base);
    const registered = await ana('/api/auth/register', { method: 'POST', body: { name: 'Ana Test', email: 'ANA@example.com', password: 'password123' } });
    assert.equal(registered.status, 201);
    assert.deepEqual(registered.body.user, { id: 1, name: 'Ana Test', email: 'ana@example.com' });
    assert.match(registered.setCookie, /HttpOnly/i);
    assert.match(registered.setCookie, /SameSite=Lax/i);
    assert.ok(!JSON.stringify(db.data.users).includes('password123'));
    // The cookie holds the raw token; the database holds only its hash.
    const token = decodeURIComponent(registered.setCookie.split(';')[0].split('=')[1]);
    assert.ok(!db.data.sessions.some((session) => session.id === token));
    assert.equal((await ana('/api/auth/me')).body.user.email, 'ana@example.com');
  });
});

test('duplicate email and weak registration are refused', async () => {
  await withServer(async (base) => {
    const browser = client(base);
    await browser('/api/auth/register', { method: 'POST', body: { name: 'Ana Test', email: 'ana@example.com', password: 'password123' } });
    assert.equal((await client(base)('/api/auth/register', { method: 'POST', body: { name: 'Ana Two', email: 'ana@example.com', password: 'password456' } })).status, 409);
    assert.equal((await client(base)('/api/auth/register', { method: 'POST', body: { name: 'Bo', email: 'bo@example.com', password: 'short' } })).status, 422);
  });
});

test('login gives the same answer for an unknown email and a wrong password', async () => {
  await withServer(async (base) => {
    await client(base)('/api/auth/register', { method: 'POST', body: { name: 'Ana Test', email: 'ana@example.com', password: 'password123' } });
    const wrongPassword = await client(base)('/api/auth/login', { method: 'POST', body: { email: 'ana@example.com', password: 'nope-nope' } });
    const unknownEmail = await client(base)('/api/auth/login', { method: 'POST', body: { email: 'nobody@example.com', password: 'nope-nope' } });
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(wrongPassword.body, unknownEmail.body);
    const ok = await client(base)('/api/auth/login', { method: 'POST', body: { email: 'ana@example.com', password: 'password123' } });
    assert.equal(ok.status, 200);
  });
});

test('a guest cannot place, list or read orders', async () => {
  await withServer(async (base) => {
    const guest = client(base);
    assert.equal((await guest('/api/auth/me')).body.user, null);
    assert.equal((await guest('/api/orders', { method: 'POST', body: order })).status, 401);
    assert.equal((await guest('/api/orders')).status, 401);
    assert.equal((await guest('/api/orders/1')).status, 401);
  });
});

test('the owner reads their order; another customer is denied by a direct API request', async () => {
  await withServer(async (base, db) => {
    const ana = client(base);
    const bo = client(base);
    await ana('/api/auth/register', { method: 'POST', body: { name: 'Ana Test', email: 'ana@example.com', password: 'password123' } });
    await bo('/api/auth/register', { method: 'POST', body: { name: 'Bo Test', email: 'bo@example.com', password: 'password123' } });

    // A userId in the body is ignored: the owner always comes from the session.
    const created = await ana('/api/orders', { method: 'POST', body: { ...order, userId: 2 } });
    assert.equal(created.status, 201);
    assert.equal(db.data.orders[0].userId, 1);

    const own = await ana(`/api/orders/${created.body.id}`);
    assert.equal(own.status, 200);
    assert.equal(own.body.items[0].product.name, 'Wireless Mouse');
    assert.equal((await ana('/api/orders')).body.orders.length, 1);

    const other = await bo(`/api/orders/${created.body.id}`);
    assert.equal(other.status, 404);
    assert.equal(other.body.error.code, 'ORDER_NOT_FOUND');
    assert.equal((await bo('/api/orders')).body.orders.length, 0);
  });
});

test('excess quantity is refused and stock is not changed', async () => {
  await withServer(async (base, db) => {
    const ana = client(base);
    await ana('/api/auth/register', { method: 'POST', body: { name: 'Ana Test', email: 'ana@example.com', password: 'password123' } });
    const response = await ana('/api/orders', { method: 'POST', body: { ...order, items: [{ productId: 2, quantity: 3 }] } });
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'INSUFFICIENT_STOCK');
    assert.equal(db.data.products[1].stock, 2);
    assert.equal(db.data.orders.length, 0);
  });
});

test('logout ends the session on the server', async () => {
  await withServer(async (base, db) => {
    const ana = client(base);
    await ana('/api/auth/register', { method: 'POST', body: { name: 'Ana Test', email: 'ana@example.com', password: 'password123' } });
    assert.equal(db.data.sessions.length, 1);
    assert.equal((await ana('/api/auth/logout', { method: 'POST', body: {} })).status, 204);
    assert.equal(db.data.sessions.length, 0);
    assert.equal((await ana('/api/orders')).status, 401);
  });
});

test('a form-encoded cross-site style POST is refused before it reaches a route', async () => {
  await withServer(async (base) => {
    const response = await client(base)('/api/auth/logout', { method: 'POST', body: 'a=1', json: false });
    assert.equal(response.status, 415);
    assert.equal(response.body.error.code, 'JSON_REQUIRED');
  });
});
