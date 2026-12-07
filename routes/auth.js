const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user');

const { bodyObject, emailAddress, invalid, personName, phoneNumber } = require('../middleware/validation');

const router = express.Router();
function credentials(raw, register = false) {
  const body = bodyObject(raw);
  const email = emailAddress(body.email);
  const { password } = body;
  if (typeof password !== 'string' || !password.trim() || Buffer.byteLength(password) > 72 ||
      (register && [...password].length < 6)) invalid('Пароль: до 72 байт, при регистрации от 6 символов');
  return { email, password };
}

router.post('/register', async (req, res) => {
  try {
    const { email, password } = credentials(req.body, true);
    const name = personName(req.body.name, 'Имя');
    const surname = personName(req.body.surname === undefined ? '' : req.body.surname, 'Фамилия', true);
    const phone = phoneNumber(req.body.phone === undefined ? '' : req.body.phone);
    const existing = await User.findOne({ email: email });
    if (existing) {
      return res.status(409).json({ success: false, error: 'Email уже используется' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      email,
      passwordHash,
      role: 'user',
      profile: { name, surname, phone },
    });

    res.status(201).json({
      success: true,
      data: {
        id: user.id,
        email: user.email,
        role: user.role,
        maxSpaces: user.maxSpaces,
        profile: user.profile,
      },
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Email уже используется' });
    throw err;
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = credentials(req.body);
    const user = await User.findOne({ email: email });
    if (!user) {
      return res.status(401).json({ success: false, error: 'Неверный email или пароль' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ success: false, error: 'Неверный email или пароль' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.json({ success: true, token });
  } catch (err) {
    throw err;
  }
});

module.exports = router;
