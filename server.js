require('dotenv').config();
const { createServer } = require('node:http');
const attachRealtime = require('./realtime');
const { bodyObject, emailAddress, integer, invalid, personName, phoneNumber } = require('./middleware/validation');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const connectDB = require('./db');

const authRoutes = require('./routes/auth');
const spacesRoutes = require('./routes/spaces');
const { authMiddleware, isAdmin } = require('./middleware/auth');
const User = require('./models/user');
const { accountStats, accountAgeDays, EMPTY_STATS } = require('./models/accountStats');

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = (
  process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'
)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const server = createServer(app);
const { publishSpaceChange, publishAccountChange } = attachRealtime(server, allowedOrigins);
app.locals.publishAccountChange = publishAccountChange;
app.locals.publishSpaceChange = publishSpaceChange;

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '16kb' }));

app.use('/auth', authRoutes);
app.use('/spaces', spacesRoutes);

app.get('/profile', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'Пользователь не найден' });
    }
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/profile', authMiddleware, async (req, res) => {
  const validators = {
    email: emailAddress,
    name: value => personName(value, 'Имя'),
    surname: value => personName(value, 'Фамилия', true),
    phone: phoneNumber,
  };
  const entries = Object.entries(bodyObject(req.body));
  if (!entries.length || entries.some(([key]) => !Object.hasOwn(validators, key))) {
    invalid('Можно изменить email, имя, фамилию и телефон');
  }
  const updates = Object.fromEntries(entries.map(([key, value]) => [
    key === 'email' ? key : `profile.${key}`, validators[key](value),
  ]));

  try {
    const user = await User.findByIdAndUpdate(
      req.user.id, { $set: updates }, { new: true, runValidators: true },
    );
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
    res.json({ success: true, data: user });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Email уже используется' });
    throw error;
  }
});

app.get('/profile/stats', authMiddleware, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const user = await User.findById(req.user.id).select('createdAt');
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  const stats = await accountStats(user._id);
  res.json({ data: {
    createdAt: user.createdAt,
    ageDays: accountAgeDays(user.createdAt),
    ...(stats.get(user.id) ?? EMPTY_STATS),
  } });
});

app.get('/users', authMiddleware, isAdmin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const [users, stats] = await Promise.all([User.find().sort({ createdAt: 1 }), accountStats()]);
  const now = Date.now();
  res.json({ data: users.map(user => ({
    ...user.toJSON(),
    ageDays: accountAgeDays(user.createdAt, now),
    stats: stats.get(user.id) ?? EMPTY_STATS,
  })) });
});

app.patch('/users/:id/max-spaces', authMiddleware, isAdmin, async (req, res) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ error: 'Некорректный ID пользователя' });
    const maxSpaces = integer(bodyObject(req.body).maxSpaces, 'Лимит мест', 0, 50);
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { maxSpaces },
      { new: true }
    );
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
    publishAccountChange(user.id);
    res.json({
      id: user.id,
      email: user.email,
      role: user.role,
      maxSpaces: user.maxSpaces,
    });
  } catch (err) {
    throw err;
  }
});

app.get('/health', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ status: 'unavailable' });
  }

  try {
    await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 1500 });
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.get('/', (req, res) => {
  res.json({
    message: 'Parking API (MongoDB)',
    database: mongoose.connection.name,
  });
});

app.use((err, req, res, next) => {
  if (err instanceof mongoose.Error.ValidationError) {
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ error: errors.join('; ') });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: `Некорректное значение поля ${err.path}` });
  }
  if (err.code === 11000) {
    if (err.keyPattern?.number && err.keyPattern?.floor) {
      return res.status(409).json({ error: 'Место с таким номером уже есть на этом этаже' });
    }
    return res.status(409).json({ error: 'Значение уже используется' });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос' });
  if (err.status === 400) return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

connectDB()
  .then(() => Promise.all([require('./models/parkingspace').init(), require('./models/FloorReport').init()]))
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Сервер запущен на http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });
