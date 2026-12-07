const { Server } = require('socket.io');
const { verifyToken } = require('./middleware/auth');

const { attachFloorReports, dispatcherRoom } = require('./floorReports');
const User = require('./models/user');
const { MAX_FLOOR } = require('./models/parkingRules');

const floorRoom = (floor) => `floor:${floor}`;

function attachRealtime(server, allowedOrigins) {
  const io = new Server(server, {
    cors: { origin: allowedOrigins },
    allowRequest: (req, done) => {
      const origin = req.headers.origin;
      done(null, !origin || allowedOrigins.includes(origin));
    },
    maxHttpBufferSize: 4096,
  });

  io.use((socket, next) => {
    try {
      const { id, exp } = verifyToken(socket.handshake.auth.token);
      if (typeof id !== 'string' || !Number.isFinite(exp)) throw new Error();
      socket.data.userId = id;
      socket.data.expiresAt = exp * 1000;
      next();
    } catch {
      next(new Error('Недействительная сессия'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    const expiry = setTimeout(() => {
      socket.emit('session:expired');
      socket.disconnect(true);
    }, Math.max(0, socket.data.expiresAt - Date.now()));

    let subscription = 0;
    attachFloorReports(io, socket);
    socket.on('floor:subscribe', async (floor, acknowledge) => {
      if (typeof acknowledge !== 'function') return;
      if (!Number.isInteger(floor) || floor < 0 || floor > MAX_FLOOR) {
        return acknowledge({ ok: false, error: `Выберите этаж от 1 до ${MAX_FLOOR}` });
      }

      const request = ++subscription;
      try {
        const user = await User.findById(socket.data.userId).select('role').lean();
        if (!user || !socket.connected || request !== subscription) {
          return acknowledge({ ok: false, error: 'Подписка больше не актуальна' });
        }
        const previous = socket.data.floor;
        if (previous !== undefined) {
          socket.leave(floorRoom(previous));
          socket.leave(dispatcherRoom(previous));
        }
        socket.join(floorRoom(floor));
        if (floor && user.role === 'admin') socket.join(dispatcherRoom(floor));
        socket.data.floor = floor;
        acknowledge({ ok: true });
      } catch {
        acknowledge({ ok: false, error: 'Подписка временно недоступна' });
      }
    });

    socket.on('disconnect', () => clearTimeout(expiry));
  });

  function publishSpaceChange(action, space, previousFloor) {
    const { floor, number } = space;
    const event = { action, floor, previousFloor, number, at: new Date().toISOString() };
    let audience = io.to(floorRoom(floor)).to(floorRoom(0));
    if (previousFloor !== undefined) audience = audience.to(floorRoom(previousFloor));
    audience.emit('floor:activity', event);
    io.emit('spaces:changed');
  }

  function publishAccountChange(userId) {
    io.to(`user:${userId}`).emit('account:changed');
  }
  return { io, publishSpaceChange, publishAccountChange };
}

module.exports = attachRealtime;
