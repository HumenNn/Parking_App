const daysFormat = new Intl.NumberFormat('ru', { style: 'unit', unit: 'day', unitDisplay: 'long' });
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium' });

export default function AccountAge({ createdAt, days }) {
  const date = createdAt ? new Date(createdAt) : null;
  if (!date || !Number.isFinite(date.getTime()) || !Number.isFinite(days)) return '—';
  return (
    <time dateTime={date.toISOString()} title={`Дата регистрации: ${dateFormat.format(date)}`}>
      {days > 0 ? daysFormat.format(days) : 'Менее дня'}
    </time>
  );
}
