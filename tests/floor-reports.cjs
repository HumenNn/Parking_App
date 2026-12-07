const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { io } = require('../client/node_modules/socket.io-client');
const url = process.env.DEMO_URL || 'http://localhost';
const api = url + (process.env.API_PREFIX ?? '/api');
const sockets = [];

async function post(path, body) {
  const response = await fetch(api + path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body) });
  assert.ok(response.ok, path + ': ' + response.status);
  return response.json();
}

async function connect(token, floor) {
  const socket = io(url, { transports: ['websocket'], auth: { token }, reconnection: false });
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  assert.equal((await socket.timeout(5000).emitWithAck('floor:subscribe', floor)).ok, true);
  return socket;
}

function request(socket, command, floor, data = {}) {
  return socket.timeout(6000).emitWithAck('report:' + command, { ...data, floor });
}

async function main() {
  const login = (email, password) => post('/auth/login', { email, password });
  const { token } = await login('user@parking.local', 'User123!');
  const admin = (await login('admin@parking.local', 'Admin123!')).token;
  const credentials = { email: randomUUID() + '@parking.test', password: randomUUID(), name: 'Иван' };
  await post('/auth/register', credentials);
  const other = (await post('/auth/login', credentials)).token;
  const driver = await connect(token, 1);
  const dispatcher = await connect(admin, 1);
  const wrongFloor = await connect(admin, 2);
  const otherDriver = await connect(other, 1);
  const notices = [];
  wrongFloor.on('report:changed', () => notices.push('wrong floor'));
  otherDriver.on('report:changed', () => notices.push('other driver'));
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Диспетчер не получил обращение')), 6000);
    dispatcher.once('report:changed', event => { clearTimeout(timer); resolve(event); });
  });
  const draft = { key: randomUUID(), category: 'blocked', location: 'Тестовый выезд', text: 'Проезд перекрыт' };
  const created = await request(driver, 'create', 1, draft);
  assert.ok(created.ok);
  assert.equal((await ready).floor, 1);
  const { id } = created;
  assert.equal((await request(driver, 'create', 1, draft)).id, id);
  assert.equal((await request(otherDriver, 'list', 1)).reports.length, 0);
  assert.equal((await request(wrongFloor, 'resolve', 2, { id })).ok, false);
  assert.equal((await request(otherDriver, 'reply', 1, { id, key: randomUUID(), text: 'Тест' })).ok, false);
  assert.equal((await request(driver, 'resolve', 1, { id })).ok, false);
  const answer = { id, key: randomUUID(), text: 'Направили сотрудника' };
  assert.equal((await request(dispatcher, 'reply', 1, answer)).ok, true);
  assert.equal((await request(dispatcher, 'reply', 1, answer)).ok, true);
  assert.equal((await request(dispatcher, 'resolve', 1, { id })).ok, true);
  driver.disconnect();
  const after = await connect(token, 1);
  const reports = (await request(after, 'list', 1)).reports.filter(report => report.id === id);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].messages.length, 2);
  assert.ok(reports[0].resolvedAt);
  assert.equal((await request(after, 'reply', 1, { id, key: randomUUID(), text: 'Тест' })).ok, false);
  assert.deepEqual(notices, []);
  console.log('OK: уведомление диспетчера, изоляция, права, повторы, закрытие и история после переподключения');
}
main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => sockets.forEach(socket => socket.disconnect()));
