const express = require('express');
const mongoose = require('mongoose');
const ParkingSpace = require('../models/parkingspace');
const User = require('../models/user');
const FloorReport = require('../models/FloorReport');
const { MAX_FLOOR } = require('../models/parkingRules');
const { authMiddleware, isAdmin } = require('../middleware/auth');

const { bodyObject, invalid, spaceFields, tagName, text } = require('../middleware/validation');

const router = express.Router();
router.param('id', (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ error: 'Некорректный ID' });
  next();
});

const MAX_LIMIT = 100;
const inventoryFloor = { $gte: 1, $lte: MAX_FLOOR };

router.get('/occupied', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const rows = await ParkingSpace.find({ floor: inventoryFloor, isAvailable: false })
    .select('floor number -_id')
    .sort({ floor: 1, number: 1 })
    .lean();
  res.json({ data: rows.map(({ floor, number }) => ({ floor: floor ?? 1, number })) });
});

router.use(authMiddleware);

router.get('/', async (req, res) => {
  try {
    const { search, available, sort, limit, offset, tag, floor } = req.query;

    if (Object.values(req.query).some(value => typeof value !== 'string')) invalid('Каждый параметр должен быть задан одной строкой');
    if (search !== undefined) text(search, 'Поиск', 80, { optional: true });
    if (available !== undefined && !['true', 'false'].includes(available)) invalid('Доступность: нужно true или false');

    let pageLimit;
    if (limit !== undefined) {
      pageLimit = Number(limit);
      if (!/^\d+$/.test(limit) || !Number.isSafeInteger(pageLimit) || pageLimit < 1 || pageLimit > MAX_LIMIT) {
        return res.status(400).json({ error: `limit должен быть от 1 до ${MAX_LIMIT}` });
      }
    }

    let pageOffset = 0;
    if (offset !== undefined) {
      pageOffset = Number(offset);
      if (!/^\d+$/.test(offset) || !Number.isSafeInteger(pageOffset) || pageOffset < 0) {
        return res.status(400).json({ error: 'offset должен быть >= 0' });
      }
    }

    const filter = { floor: inventoryFloor };
    if (floor !== undefined) {
      if (!/^[1-9]\d*$/.test(floor) || Number(floor) > MAX_FLOOR) {
        return res.status(400).json({ error: `Этаж от 1 до ${MAX_FLOOR}` });
      }
      filter.floor = Number(floor);
    }
    if (search && typeof search === 'string' && search.trim()) {
      filter.number = { $regex: search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }
    if (available === 'true') filter.isAvailable = true;
    if (available === 'false') filter.isAvailable = false;
    if (tag !== undefined) filter.tags = tagName(tag);

    const sortMap = {
      id: { _id: 1 },
      number: { floor: 1, number: 1 },
      price: { pricePerHour: 1, floor: 1, number: 1 },
    };
    if (sort !== undefined && !Object.hasOwn(sortMap, sort)) return res.status(400).json({ error: 'Некорректная сортировка' });
    const sortOpt = sortMap[sort] || sortMap.id;

    const query = ParkingSpace.find(filter).select('-history -occupiedBy.email').sort(sortOpt).skip(pageOffset);
    if (pageLimit) query.limit(pageLimit);

    const [rows, total] = await Promise.all([
      query.lean(),
      ParkingSpace.countDocuments(filter),
    ]);

    const data = rows.map((doc) => {
      const { _id, ...rest } = doc;
      return { id: _id, ...rest };
    });

    res.json({
      data,
      meta: {
        total,
        limit: pageLimit ?? null,
        offset: pageOffset,
        hasMore: pageOffset + data.length < total,
      },
    });
  } catch (err) {
    throw err;
  }
});

router.get('/stats', async (req, res) => {
  try {
    const [total, available, floors, reportedFloors] = await Promise.all([
      ParkingSpace.countDocuments({ floor: inventoryFloor }),
      ParkingSpace.countDocuments({ floor: inventoryFloor, isAvailable: true }),
      ParkingSpace.distinct('floor', { floor: inventoryFloor }),
      FloorReport.distinct('floor', { floor: inventoryFloor }),
    ]);
    res.json({ total, available, occupied: total - available, floors: [...new Set([...floors, ...reportedFloors])].sort((a, b) => a - b) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/mine', async (req, res) => {
  const [count, user] = await Promise.all([
    ParkingSpace.countDocuments({ 'occupiedBy.userId': req.user.id }),
    User.findById(req.user.id).select('maxSpaces'),
  ]);
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json({ count, limit: user.maxSpaces });
});

router.get('/receipts', async (req, res) => {
  const owner = new mongoose.Types.ObjectId(req.user.id);
  const receipts = await ParkingSpace.aggregate([
    { $match: { 'history.userId': owner } },
    { $unwind: '$history' },
    { $match: { 'history.userId': owner } },
    { $sort: { 'history.endTime': -1 } },
    { $project: { _id: 0, spaceId: '$_id', number: { $ifNull: ['$history.number', '$number'] },
      floor: { $ifNull: ['$history.floor', '$floor'] }, id: '$history._id',
      hours: '$history.hours', total: '$history.totalPrice', end: '$history.endTime',
      paidAt: '$history.paidAt', paymentDue: '$history.paymentDue' } },
  ]);
  res.json(receipts);
});

router.post('/:id/receipts/:receipt/pay', async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.receipt)) return res.status(400).json({ error: 'Некорректный счёт' });
  const receipt = { _id: req.params.receipt, userId: req.user.id, paymentDue: true };
  const filter = { _id: req.params.id, history: { $elemMatch: receipt } };
  const result = await ParkingSpace.updateOne(filter, {
    $set: { 'history.$.paymentDue': false, 'history.$.paidAt': new Date() },
  });
  if (!result.modifiedCount && !await ParkingSpace.exists({ _id: req.params.id,
    history: { $elemMatch: { ...receipt, paymentDue: false } } })) {
    return res.status(404).json({ error: 'Счёт к оплате не найден' });
  }
  if (result.modifiedCount) req.app.locals.publishAccountChange(req.user.id);
  res.sendStatus(204);
});

router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Некорректный ID' });
    }
    const space = await ParkingSpace.findById(req.params.id).select('-history -occupiedBy.email');
    if (!space) return res.status(404).json({ error: 'Место не найдено' });
    res.json(space);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', isAdmin, async (req, res) => {
  const space = await ParkingSpace.create(spaceFields(req.body));
  req.app.locals.publishSpaceChange('created', space);
  res.status(201).json(space);
});

router.put('/:id', isAdmin, async (req, res) => {
  const update = spaceFields(req.body, true);
  const previous = update.floor === undefined ? null : await ParkingSpace.findById(req.params.id).select('floor');
  const space = await ParkingSpace.findOneAndUpdate(
    { _id: req.params.id, occupiedBy: null },
    { $set: update },
    { new: true, runValidators: true },
  );
  if (!space && await ParkingSpace.exists({ _id: req.params.id })) return res.status(409).json({ error: 'Сначала завершите бронь' });
  if (!space) return res.status(404).json({ error: 'Место не найдено' });
  req.app.locals.publishSpaceChange('updated', space, previous?.floor);
  res.json(space);
});

router.delete('/:id', isAdmin, async (req, res) => {
  try {
    const space = await ParkingSpace.findOneAndDelete({ _id: req.params.id, occupiedBy: null, 'history.0': { $exists: false } });
    if (!space && await ParkingSpace.exists({ _id: req.params.id })) return res.status(409).json({ error: 'Место с бронью или историей оплаты нельзя удалить' });
    if (!space) return res.status(404).json({ error: 'Место не найдено' });
    req.app.locals.publishSpaceChange('deleted', space);
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/occupy', async (req, res) => {
  try {
    const space = await ParkingSpace.findById(req.params.id);
    if (!space) return res.status(404).json({ error: 'Место не найдено' });
    if (space.floor < 1 || space.floor > MAX_FLOOR) return res.status(409).json({ error: 'Этаж больше не обслуживается' });
    if (!space.isAvailable || space.occupiedBy) {
      return res.status(409).json({ error: 'Место уже занято' });
    }

    if (req.body?.expectedPrice !== undefined && req.body.expectedPrice !== space.pricePerHour) {
      return res.status(409).json({ error: 'Тариф изменился. Проверьте стоимость и повторите бронирование' });
    }
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    // Индекс MongoDB арбитрирует одновременные запросы даже от разных процессов.
    const active = await ParkingSpace.find({ 'occupiedBy.userId': user._id }).select('occupiedBy.slot').lean();
    if (active.length >= user.maxSpaces) return res.status(409).json({ error: 'Достигнут лимит мест' });
    const used = new Set(active.map(row => row.occupiedBy.slot));
    const legacy = active.filter(row => row.occupiedBy.slot == null).length;
    const outsideLimit = active.filter(row => row.occupiedBy.slot >= user.maxSpaces).length;
    const candidates = Array.from({ length: user.maxSpaces }, (_, slot) => slot)
      .filter(slot => !used.has(slot)).slice(legacy + outsideLimit);
    for (const slot of candidates) {
      try {
        const occupied = await ParkingSpace.findOneAndUpdate(
          { _id: space._id, isAvailable: true, occupiedBy: null, pricePerHour: space.pricePerHour },
          { $set: { isAvailable: false, occupiedBy: {
            userId: user._id, since: new Date(), rate: space.pricePerHour, slot,
          } } }, { new: true, projection: { history: 0 } }
        );
        if (!occupied) return res.status(409).json({ error: 'Место или тариф изменились. Обновите список' });
        req.app.locals.publishSpaceChange('occupied', occupied);
        return res.json(occupied);
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    return res.status(409).json({ error: 'Достигнут лимит мест' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/release', async (req, res) => {
  try {
    const space = await ParkingSpace.findById(req.params.id);
    if (!space) return res.status(404).json({ error: 'Место не найдено' });

    if (space.isAvailable) return res.status(409).json({ error: 'Место уже свободно' });
    if (req.body?.since && space.occupiedBy?.since?.toISOString() !== req.body.since) {
      return res.status(409).json({ error: 'Эта стоянка уже завершена' });
    }
    const isOwner =
      space.occupiedBy &&
      space.occupiedBy.userId.toString() === req.user.id;
    const isAdminUser = req.user.role === 'admin';

    if (!isOwner && !isAdminUser) {
      return res.status(403).json({ error: 'Можно освободить только своё место' });
    }

    const update = { $set: { isAvailable: true, occupiedBy: null } };
    const reservation = space.occupiedBy
      ? { 'occupiedBy.userId': space.occupiedBy.userId, 'occupiedBy.since': space.occupiedBy.since }
      : { occupiedBy: null };
    if (space.occupiedBy) {
      const start = space.occupiedBy.since;
      const end = new Date();
      const hours = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60)));
      const totalPrice = hours * (space.occupiedBy.rate ?? space.pricePerHour);

      update.$push = {
        history: {
          userId: space.occupiedBy.userId,
          email: space.occupiedBy.email,
          number: space.number,
          floor: space.floor,
          startTime: start,
          endTime: end,
          hours,
          totalPrice,
          paymentDue: true,
        },
      };
    }

    const released = await ParkingSpace.findOneAndUpdate({ _id: space._id, ...reservation }, update, { new: true });
    if (!released) return res.status(409).json({ error: 'Состояние места изменилось' });
    req.app.locals.publishSpaceChange('released', released);
    const { history, ...data } = released.toJSON();
    res.json({ ...data, receipt: space.occupiedBy ? history.at(-1) : null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/tags', isAdmin, async (req, res) => {
  const tag = tagName(bodyObject(req.body).tag);
  const space = await ParkingSpace.findOneAndUpdate(
    { _id: req.params.id, $or: [{ tags: tag }, { 'tags.11': { $exists: false } }] },
    { $addToSet: { tags: tag } },
    { new: true },
  );
  if (!space && await ParkingSpace.exists({ _id: req.params.id })) return res.status(409).json({ error: 'Достигнут лимит меток' });
  if (!space) return res.status(404).json({ error: 'Место не найдено' });
  req.app.locals.publishSpaceChange('updated', space);
  res.json(space);
});

router.delete('/:id/tags/:tag', isAdmin, async (req, res) => {
  const tag = tagName(req.params.tag);
  try {
    const space = await ParkingSpace.findByIdAndUpdate(
      req.params.id,
      { $pull: { tags: tag } },
      { new: true }
    );
    if (!space) return res.status(404).json({ error: 'Место не найдено' });
    req.app.locals.publishSpaceChange('updated', space);
    res.json(space);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
