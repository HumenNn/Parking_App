const mongoose = require('mongoose');
const Report = require('./models/FloorReport');
const ParkingSpace = require('./models/parkingspace');
const User = require('./models/user');

const categories = ['blocked', 'occupied', 'equipment', 'other'];
const dispatcherRoom = floor => `dispatch:${floor}`;
const ownerRoom = id => `user:${id}`;
const keyPattern = /^[a-f0-9-]{36}$/i;
const clean = value => typeof value === 'string' ? value.trim() : '';

function problem(message) {
  throw Object.assign(new Error(message), { publicMessage: message });
}

function attachFloorReports(io, socket) {
  const owner = socket.data.userId;
  let busy = false;

  function handle(event, operation) {
    socket.on(event, async (payload, acknowledge) => {
      if (typeof acknowledge !== 'function') return;
      const writing = event !== 'report:list';
      if (writing && busy) return acknowledge({ ok: false, error: 'Дождитесь ответа на предыдущий запрос' });
      if (writing) busy = true;
      try {
        const floor = socket.data.floor;
        if (!floor || payload?.floor !== floor) problem('Сначала выберите этаж');
        const user = await User.findById(owner).select('role').lean();
        if (!user) problem('Войдите снова');
        if (socket.data.floor !== floor || !socket.connected) problem('Выбран другой этаж');
        const admin = user.role === 'admin';
        const result = await operation(payload, { floor, admin });
        acknowledge({ ok: true, ...result });
      } catch (error) {
        if (!error.publicMessage) console.error('Ошибка обращений:', error.message);
        acknowledge({ ok: false, error: error.publicMessage || 'Обращения временно недоступны. Повторите запрос' });
      } finally {
        if (writing) busy = false;
      }
    });
  }

  function publish(report) {
    io.to(ownerRoom(report.owner)).to(dispatcherRoom(report.floor))
      .emit('report:changed', { floor: report.floor });
  }

  handle('report:list', async (_, { floor, admin }) => {
    const reports = await Report.find({ floor, ...(admin ? {} : { owner }) })
      .sort({ resolvedAt: 1, updatedAt: -1, _id: -1 }).limit(50).maxTimeMS(3000).lean();
    return { reports: reports.map(report => ({
      id: report._id, category: report.category, location: report.location,
      resolvedAt: report.resolvedAt, updatedAt: report.updatedAt,
      messages: report.messages.map(({ role, text, at }) => ({ role, text, at })),
    })) };
  });

  handle('report:create', async (payload, { floor, admin }) => {
    if (admin) problem('Обращения создаются из аккаунта водителя');
    const { category, key } = payload;
    const location = clean(payload.location);
    const text = clean(payload.text);
    if (typeof key !== 'string' || !keyPattern.test(key) || !categories.includes(category) ||
        !location || location.length > 60 || !text || text.length > 500) problem('Укажите категорию, место и описание до 500 символов');
    const existing = await Report.findOne({ owner, key });
    if (existing) {
      if (existing.floor !== floor) problem('Этот запрос относится к другому этажу');
      return { id: existing.id };
    }
    if (!await ParkingSpace.exists({ floor })) problem('Этаж больше не обслуживается');
    try {
      const report = await Report.create({ floor, owner, key, location, category,
        messages: [{ key, sender: owner, role: 'driver', text, at: new Date() }] });
      publish(report);
      return { id: report.id };
    } catch (error) {
      if (error.code !== 11000) throw error;
      const report = await Report.findOne({ owner, key });
      if (!report || report.floor !== floor) problem('Этот запрос относится к другому этажу');
      return { id: report.id };
    }
  });

  handle('report:reply', async (payload, { floor, admin }) => {
    const { id, key } = payload;
    const text = clean(payload.text);
    if (!mongoose.isObjectIdOrHexString(id) || typeof key !== 'string' || !keyPattern.test(key) ||
        !text || text.length > 500) problem('Введите сообщение до 500 символов');
    const scope = { _id: id, floor, ...(admin ? {} : { owner }) };
    const report = await Report.findOneAndUpdate({
      ...scope, resolvedAt: null, messages: { $not: { $elemMatch: { key, sender: owner } } },
      'messages.99': { $exists: false },
    }, { $push: { messages: { key, sender: owner, role: admin ? 'dispatcher' : 'driver', text, at: new Date() } } },
    { new: true });
    if (report) publish(report);
    else if (!await Report.exists({ ...scope, messages: { $elemMatch: { key, sender: owner } } })) {
      problem('Обращение недоступно, закрыто или достигло лимита сообщений');
    }
    return {};
  });

  handle('report:resolve', async ({ id }, { floor, admin }) => {
    if (!admin) problem('Закрыть обращение может только диспетчер');
    if (!mongoose.isObjectIdOrHexString(id)) problem('Некорректный номер обращения');
    const scope = { _id: id, floor };
    const report = await Report.findOneAndUpdate({ ...scope, resolvedAt: null },
      { $set: { resolvedAt: new Date() } }, { new: true });
    if (report) publish(report);
    else if (!await Report.exists(scope)) problem('Обращение не найдено на этом этаже');
    return {};
  });
}

module.exports = { attachFloorReports, dispatcherRoom };
