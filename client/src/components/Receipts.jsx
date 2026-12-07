import { useEffect, useState } from 'react';
import { fetchReceipts, getErrorMessage, isCanceled, payReceipt } from '../api';

export default function Receipts({ revision, notify }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchReceipts(controller.signal).then(data => {
      setRows(data);
      setError(null);
    }).catch(err => { if (!isCanceled(err)) setError(getErrorMessage(err)); });
    return () => controller.abort();
  }, [revision, retry]);

  async function pay(row) {
    setBusy(row.id);
    try {
      await payReceipt(row);
      notify('success', 'Учебная оплата принята');
    } catch (err) {
      notify('error', getErrorMessage(err));
    } finally {
      setBusy(null);
      setRetry(n => n + 1);
    }
  }

  return <section className="card">
    <h2>Мои расчёты</h2>
    {error ? <p role="alert">{error} <button className="btn-secondary" onClick={() => setRetry(n => n + 1)}>Повторить</button></p>
      : rows.length === 0 ? <p>Здесь появится счёт после завершения стоянки.</p>
      : <ul className="space-list">{rows.map(row => <li key={row.id}>
        <span>{new Date(row.end).toLocaleDateString('ru')} · Этаж {row.floor}, место {row.number} · {row.hours} ч</span>
        <strong>{row.total} BYN</strong>
        {row.paymentDue ? <button className="btn-primary" disabled={busy !== null} onClick={() => pay(row)}>Оплатить учебно</button>
          : <span>{row.paidAt ? 'Оплачено' : 'Архивный расчёт'}</span>}
      </li>)}</ul>}
  </section>;
}
