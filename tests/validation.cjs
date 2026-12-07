const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const api = (process.env.DEMO_URL || 'http://localhost') + (process.env.API_PREFIX ?? '/api');

async function send(path, status, { method = 'GET', body, token, raw } = {}) {
  const response = await fetch(api + path, { method, headers: {
    'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }),
  }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const result = await response.text();
  assert.equal(response.status, status, method + ' ' + path + ' ' + result);
  if (status >= 400) assert.equal(typeof JSON.parse(result).error, 'string');
  return result ? JSON.parse(result) : null;
}

async function main() {
  const post = (body, extra) => ({ method: 'POST', body, ...extra });
  await send('/auth/login', 400, post({ email: 'user@@parking.local', password: 'User123!' }));
  await send('/auth/login', 400, post({ email: 'user@parking.local', password: 'я'.repeat(37) }));
  await send('/auth/login', 413, post({ email: 'a', password: 'a'.repeat(17000) }));
  await send('/auth/register', 400, post({ email: 'test@parking.local', password: 'Password123', name: [] }));
  const password = 'Password123';
  const email = randomUUID() + '@parking.test';
  await send('/auth/register', 400, post({ email, password }));
  await send('/auth/register', 400, post({ email, password, name: 'Иван3' }));
  await send('/auth/register', 400, post({ email, password, name: 'Иван', surname: '<html>' }));
  const registration = await send('/auth/register', 201, post({ email, password, name: ' Анна-Мария ' }));
  assert.equal(registration.data.profile.name, 'Анна-Мария');
  const driver = await send('/auth/login', 200, post({ email, password }));
  const profile = { method: 'PATCH', token: driver.token };
  await send('/profile', 401, { ...profile, token: null, body: { name: 'Иван' } });
  await send('/profile', 400, { ...profile, body: { name: '   ' } });
  await send('/profile', 400, { ...profile, body: { id: registration.data.id, role: 'admin' } });
  await send('/profile', 409, { ...profile, body: { email: 'admin@parking.local' } });
  const newEmail = randomUUID() + '@parking.test';
  const changedProfile = await send('/profile', 200, { ...profile, body: {
    email: newEmail.toUpperCase(), surname: "О’Нил", phone: '+375 (29) 111-22-33',
  } });
  assert.equal(changedProfile.data.email, newEmail);
  assert.equal(changedProfile.data.profile.surname, "О’Нил");
  assert.equal(changedProfile.data.role, 'user');
  assert.equal(changedProfile.data.passwordHash, undefined);
  await send('/auth/login', 401, post({ email, password }));
  await send('/auth/login', 200, post({ email: newEmail, password }));
  const cleared = await send('/profile', 200, { ...profile, body: { surname: '', phone: '' } });
  assert.equal(cleared.data.profile.surname, '');
  assert.equal(cleared.data.profile.phone, '');
  const { token } = await send('/auth/login', 200, post({ email: ' ADMIN@PARKING.LOCAL ', password: 'Admin123!' }));
  await send('/users/not-an-id/max-spaces', 400, { method: 'PATCH', token, body: { maxSpaces: 2 } });
  for (const query of ['limit=2&limit=1', 'limit=1e2', 'offset=1.5', 'available=yes', 'search=' + 'a'.repeat(81)]) {
    await send('/spaces?' + query, 400, { token });
  }
  const input = { number: 'V' + (parseInt(randomUUID().slice(0, 8), 16) + 1), floor: 1, pricePerHour: 5 };
  for (const fields of [{ floor: '1' }, { floor: 11 }, { pricePerHour: null }, { isAvailable: 'false' },
    { number: 'x'.repeat(21) }, { number: 'A-7' }, { number: 'A0' }, { tags: [' '] }, { unknown: true }]) {
    await send('/spaces', 400, post({ ...input, ...fields }, { token }));
  }
  const tags = Array.from({ length: 12 }, (_, i) => 't-' + i);
  const space = await send('/spaces', 201, post({ ...input, number: input.number.toLowerCase(), tags }, { token }));
  assert.equal(space.number, input.number);
  const sameNumber = await send('/spaces', 201, post({ ...input, floor: 10 }, { token }));
  const path = '/spaces/' + space.id;
  try {
    await send('/spaces', 409, post(input, { token }));
    await send(path, 400, { method: 'PUT', body: { floor: 11 }, token });
    await send(path, 409, { method: 'PUT', body: { floor: 10 }, token });
    await send(path, 400, { method: 'PUT', body: [], token });
    await send(path + '/tags', 400, post({ tag: ' ' }, { token }));
    await send(path + '/tags', 409, post({ tag: 'overflow' }, { token }));
    const result = await send(path + '/tags', 200, post({ tag: ' T-0 ' }, { token }));
    assert.deepEqual(result.tags, tags);
    const changed = await send(path, 200, { method: 'PUT', body: { floor: 2 }, token });
    assert.equal(changed.floor, 2);
  } finally {
    await send(path, 204, { method: 'DELETE', token });
    await send('/spaces/' + sameNumber.id, 204, { method: 'DELETE', token });
  }
  console.log('OK: validation of JSON, credentials, filters, parking fields and tag limits');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
