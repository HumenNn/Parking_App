// Run against an isolated, seeded demonstration stack. Creates two drivers and three spaces.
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
  const credentials = { email: suffix + '@parking.test', password: randomUUID(), name: 'Иван' };
  const driver = await request('POST', '/auth/register', { ...credentials, role: 'admin' }, null, 201);
  assert.equal(driver.data.role, 'user');
  const { token } = await request('POST', '/auth/login', credentials);
  const admin = (await request('POST', '/auth/login', { email: 'admin@parking.local', password: 'Admin123!' })).token;
  await request('GET', '/profile/stats', undefined, null, 401);
  await request('GET', '/users', undefined, token, 403);
  const self = async session => (await request('GET', '/profile/stats', undefined, session)).data;
  const expectStats = async (occupied, paid, due) => {
    const stats = await self(token);
    const users = (await request('GET', '/users', undefined, admin)).data;
    const row = users.find(user => user.id === driver.data.id);
    assert.equal(row.profile.name, credentials.name);
    assert.equal(row.passwordHash, undefined);
    assert.equal(row.createdAt, stats.createdAt);
    assert.equal(row.ageDays, stats.ageDays);
    assert.equal(stats.ageDays, 0);
    assert.deepEqual(row.stats, { occupied, paid, due });
    assert.deepEqual({ occupied: stats.occupied, paid: stats.paid, due: stats.due }, row.stats);
  };
  await expectStats(0, 0, 0);
  const spaces = [];
  const floor = 10;
  const prefix = 'T' + (parseInt(suffix, 16) + 1);
  for (let i = 0; i < 3; i++) {
    spaces.push(await request('POST', '/spaces', { floor, number: prefix + i, pricePerHour: 4 }, admin, 201));
  }
  await request('GET', '/spaces?search=%5B', undefined, token);
  const occupiedInDemo = async () => {
    const { data } = await request('GET', '/spaces/occupied?available=true');
    return data.filter(row => row.floor === floor && spaces.some(space => space.number === row.number));
  };
  assert.deepEqual(await occupiedInDemo(), []);
  for (const path of ['/spaces', '/spaces/stats', '/spaces/mine', '/spaces/receipts', '/spaces/' + spaces[0].id]) {
    await request('GET', path, undefined, null, 401);
  }
  await request('POST', '/spaces/' + spaces[0].id + '/occupy', undefined, null, 401);
  const a = await tab(token, floor);
  const b = await tab(admin, floor - 1);
  const activity = [];
  const otherFloor = [];
  a.on('floor:activity', event => activity.push(event));
  b.on('floor:activity', event => otherFloor.push(event));
  try {
    const attempts = await Promise.all(spaces.map(s => fetch(origin + (process.env.API_PREFIX ?? '/api') + '/spaces/' + s.id + '/occupy',
      { method: 'POST', headers: { Authorization: 'Bearer ' + token } })));
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 200, 409]);
    const booked = spaces.filter((_, index) => attempts[index].ok);
    assert.deepEqual(await occupiedInDemo(), booked.map(({ floor, number }) => ({ floor, number })));
    const id = spaces[attempts.findIndex(r => r.ok)].id;
    assert.equal((await request('GET', '/spaces/mine', undefined, token)).count, 2);
    await expectStats(2, 0, 0);
    await request('PUT', '/spaces/' + id, { pricePerHour: 9 }, admin, 409);
    await request('DELETE', '/spaces/' + id, undefined, admin, 409);
    const released = await request('POST', '/spaces/' + id + '/release', undefined, token);
    assert.equal(released.receipt.totalPrice, 4);
    await expectStats(1, 0, 4);
    const remaining = booked.find(space => space.id !== id);
    assert.deepEqual(await occupiedInDemo(), [{ floor: remaining.floor, number: remaining.number }]);
    await request('POST', '/spaces/' + id + '/release', undefined, token, 409);
    const [bill] = await request('GET', '/spaces/receipts', undefined, token);
    const pay = '/spaces/' + id + '/receipts/' + bill.id + '/pay';
    await request('POST', pay, undefined, admin, 404);
    await Promise.all([request('POST', pay, undefined, token, 204), request('POST', pay, undefined, token, 204)]);
    assert.ok((await request('GET', '/spaces/receipts', undefined, token))[0].paidAt);
    await expectStats(1, 4, 0);
    assert.deepEqual(activity.map(e => e.action).sort(), ['occupied', 'occupied', 'released']);
    assert.equal(otherFloor.length, 0);
    const second = { email: randomUUID() + '@parking.test', password: randomUUID(), name: 'Мария' };
    await request('POST', '/auth/register', second, null, 201);
    const secondToken = (await request('POST', '/auth/login', second)).token;
    await request('POST', '/spaces/' + id + '/occupy', undefined, secondToken);
    await request('POST', '/spaces/' + id + '/release', undefined, secondToken);
    const secondStats = await self(secondToken);
    assert.equal(secondStats.occupied, 0);
    assert.equal(secondStats.paid, 0);
    assert.equal(secondStats.due, 4);
    assert.deepEqual((await request('GET', '/profile/stats?userId=' + driver.data.id, undefined, secondToken)).data, secondStats);
    await expectStats(1, 4, 0);
    console.log('OK: account statistics, payment isolation, public occupied board, parallel bookings, tariff, receipts and repeat payment');
  } finally { a.disconnect(); b.disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
