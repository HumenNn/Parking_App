const { MAX_FLOOR, SPACE_NUMBER } = require('../models/parkingRules');

function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function bodyObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Ожидается JSON-объект');
  return value;
}

function text(value, field, max, { optional = false, multiline = false } = {}) {
  if (typeof value !== 'string') invalid(`${field}: нужна строка`);
  if (value.length > max) invalid(`${field}: не больше ${max} символов`);
  const normalized = value.trim();
  const controlCharacters = multiline ? /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u : /[\x00-\x1F\x7F]/u;
  if ((!optional && !normalized) || controlCharacters.test(value)) invalid(`${field}: некорректный текст`);
  return normalized;
}

function integer(value, field, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    invalid(`${field}: целое число от ${min} до ${max}`);
  }
  return value;
}

function tagName(value) {
  return text(value, 'Метка', 32).toLowerCase();
}

function emailAddress(value) {
  const email = text(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid('Некорректный email');
  return email;
}

function personName(value, field, optional = false) {
  const name = text(value === undefined && !optional ? '' : value, field, 80, { optional: true });
  if (!name && !optional) invalid(`${field}: обязательное поле`);
  if (name && !/^\p{L}[\p{L}\p{M}]*(?:[ '’‐-]\p{L}[\p{L}\p{M}]*)*$/u.test(name)) {
    invalid(`${field}: используйте буквы, пробел, дефис или апостроф`);
  }
  return name;
}

function phoneNumber(value) {
  const phone = text(value, 'Телефон', 32, { optional: true });
  if (phone && (!/^\+?[\d ().-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, '')))) {
    invalid('Телефон: укажите от 7 до 15 цифр');
  }
  return phone;
}

function spaceNumber(value) {
  const number = text(value, 'Номер места', 20).toUpperCase();
  if (!SPACE_NUMBER.test(number)) invalid('Номер места: латинская буква и число от 1, например A1');
  return number;
}

function spaceFields(raw, partial = false) {
  const body = bodyObject(raw);
  const fields = {
    number: spaceNumber,
    pricePerHour: value => integer(value, 'Цена за час', 1, Number.MAX_SAFE_INTEGER),
    capacity: value => integer(value, 'Вместимость', 1, 20),
    floor: value => integer(value, 'Этаж', 1, MAX_FLOOR),
    isAvailable: value => {
      if (typeof value !== 'boolean') invalid('Доступность: нужно true или false');
      return value;
    },
    tags: value => {
      if (!Array.isArray(value) || value.length > 12) invalid('Метки: массив до 12 строк');
      return [...new Set(value.map(tagName))];
    },
  };
  if (Object.keys(body).some(key => !Object.hasOwn(fields, key))) invalid('Запрос содержит неизвестное поле места');
  if (partial && !Object.keys(body).length) invalid('Нет полей для изменения');
  if (!partial && (!Object.hasOwn(body, 'number') || !Object.hasOwn(body, 'pricePerHour'))) invalid('Нужны номер места и цена за час');
  return Object.fromEntries(Object.entries(body).map(([field, value]) => [field, fields[field](value)]));
}

module.exports = { bodyObject, emailAddress, integer, invalid, personName, phoneNumber, spaceFields, tagName, text };
