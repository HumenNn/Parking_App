const money = new Intl.NumberFormat('ru', {
  style: 'currency',
  currency: 'BYN',
  currencyDisplay: 'code',
  minimumFractionDigits: 0,
});

export default function formatAccountMoney(amount) {
  return money.format(amount);
}
