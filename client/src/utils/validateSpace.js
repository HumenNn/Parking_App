export const MAX_FLOOR = 10;

export default function validateSpace({ number, pricePerHour, capacity, floor }) {
  if (String(number ?? '').trim().length > 20) return 'Номер места — не больше 20 символов';
  if (!/^[A-Z][1-9]\d*$/i.test(String(number ?? '').trim())) {
    return 'Номер места — латинская буква и число от 1, например A1';
  }

  const price = Number(pricePerHour);
  if (!Number.isSafeInteger(price) || price < 1) {
    return 'Цена за час — целое число больше 0';
  }

  const cap = Number(capacity);
  if (!Number.isInteger(cap) || cap < 1 || cap > 20) {
    return 'Вместимость — целое число от 1 до 20';
  }

  const fl = Number(floor);
  if (!Number.isInteger(fl) || fl < 1 || fl > MAX_FLOOR) {
    return `Этаж — целое число от 1 до ${MAX_FLOOR}`;
  }

  return null;
}
