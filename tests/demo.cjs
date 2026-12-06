// Run against an isolated, seeded demonstration stack. Creates one driver and three spaces.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { io } = require('../client/node_modules/socket.io-client');
const origin = process.env.DEMO_URL || 'http://localhost';
async function request(method, path, body, token, status = 200) {
  const response = await fetch(origin + (process.env.API_PREFIX ?? '/api') + path, { method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body) });
  const result = await response.text();
  assert.equal(response.status, status, path + ' ' + result);
  return result && JSON.parse(result);
}
async function tab(token, floor) {
  const socket = io(origin, { transports: ['websocket'], auth: { token }, reconnection: false });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve); socket.once('connect_error', reject);
  });
  assert.equal((await socket.timeout(3000).emitWithAck('floor:subscribe', floor)).ok, true);
  return socket;
}
async function main() {
  const suffix = randomUUID().slice(0, 8);
  const credentials = { email: suffix + '@parking.test', password: randomUUID() };
  const driver = await request('POST', '/auth/register', { ...credentials, role: 'admin' }, null, 201);
  assert.equal(driver.data.role, 'user');
  const { token } = await request('POST', '/auth/login', credentials);
  const admin = (await request('POST', '/auth/login', { email: 'admin@parking.local', password: 'Admin123!' })).token;
  const spaces = [];
  for (let i = 0; i < 3; i++) spaces.push(await request('POST', '/spaces', { floor: 42, number: suffix + i, pricePerHour: 4 }, admin, 201));
  await request('GET', '/spaces?search=%5B');
  const a = await tab(token, 42);
  const b = await tab(admin, 41);
  const activity = [];
  const otherFloor = [];
  a.on('floor:activity', event => activity.push(event));
  b.on('floor:activity', event => otherFloor.push(event));
  try {
    const attempts = await Promise.all(spaces.map(s => fetch(origin + (process.env.API_PREFIX ?? '/api') + '/spaces/' + s.id + '/occupy',
      { method: 'POST', headers: { Authorization: 'Bearer ' + token } })));
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 200, 409]);
    const id = spaces[attempts.findIndex(r => r.ok)].id;
    assert.equal((await request('GET', '/spaces/mine', undefined, token)).count, 2);
    await request('PUT', '/spaces/' + id, { pricePerHour: 9 }, admin, 409);
    await request('DELETE', '/spaces/' + id, undefined, admin, 409);
    const released = await request('POST', '/spaces/' + id + '/release', undefined, token);
    assert.equal(released.receipt.totalPrice, 4);
    await request('POST', '/spaces/' + id + '/release', undefined, token, 409);
    const [bill] = await request('GET', '/spaces/receipts', undefined, token);
    const pay = '/spaces/' + id + '/receipts/' + bill.id + '/pay';
    await request('POST', pay, undefined, admin, 404);
    await Promise.all([request('POST', pay, undefined, token, 204), request('POST', pay, undefined, token, 204)]);
    assert.ok((await request('GET', '/spaces/receipts', undefined, token))[0].paidAt);
    assert.deepEqual(activity.map(e => e.action).sort(), ['occupied', 'occupied', 'released']);
    assert.equal(otherFloor.length, 0);
    console.log('OK: room isolation, parallel bookings, tariff, receipts and repeat payment');
  } finally { a.disconnect(); b.disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
