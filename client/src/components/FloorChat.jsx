import { useEffect, useRef, useState } from 'react';

const categories = {
  blocked: 'Перекрыт проезд',
  occupied: 'Место занято другим авто',
  equipment: 'Не работает оборудование',
  other: 'Другая проблема',
};
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' });
const empty = { category: 'blocked', location: '', text: '' };

async function request(connection, floor, event, data = {}) {
  const socket = connection.current?.socket;
  if (!socket?.connected) throw new Error('Восстановите подключение и повторите');
  let reply;
  try {
    reply = await socket.timeout(5500).emitWithAck(event, { floor, ...data });
  } catch {
    throw new Error('Ответ не получен. Повторите запрос');
  }
  if (!reply?.ok) throw new Error(reply?.error || 'Запрос не выполнен');
  return reply;
}

export default function FloorChat({ floor, canEdit, ready, reportsRevision, connection }) {
  const [reports, setReports] = useState(null);
  const [draft, setDraft] = useState(empty);
  const [replies, setReplies] = useState({});
  const [active, setActive] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const pendingRequest = useRef(null);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    const id = setTimeout(async () => {
      try {
        const { reports: next } = await request(connection, floor, 'report:list');
        if (current) { setReports(next); setLoadError(''); }
      } catch (error) {
        if (current) setLoadError(error.message);
      }
    }, 120);
    return () => { current = false; clearTimeout(id); };
  }, [ready, reportsRevision, connection, floor, retry]);

  async function send(event, data, onSuccess) {
    if (busy) return;
    setBusy(true);
    setSendError('');
    const signature = JSON.stringify([event, data]);
    if (pendingRequest.current?.signature !== signature) {
      pendingRequest.current = { signature, key: crypto.randomUUID() };
    }
    try {
      const result = await request(connection, floor, event, { ...data, key: pendingRequest.current.key });
      pendingRequest.current = null;
      onSuccess(result);
      setRetry(n => n + 1);
    } catch (error) {
      setSendError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const selected = reports?.find(report => report.id === active);
  const disabled = busy || !ready;
  return <div className="floor-chat">
    {!canEdit && <form className="report-form" onSubmit={event => {
      event.preventDefault();
      send('report:create', draft, ({ id }) => { setDraft(empty); setActive(id); });
    }}>
      <label>Проблема<select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })}>
        {Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Где именно<input required maxLength={60} placeholder="Место A-12 или выезд"
        value={draft.location} onChange={e => setDraft({ ...draft, location: e.target.value })} /></label>
      <label>Что произошло<textarea required maxLength={500}
        value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} /></label>
      <button className="btn-primary" disabled={disabled}>Отправить диспетчеру</button>
    </form>}
    <h3>{canEdit ? 'Очередь этажа' : 'Мои обращения на этаже'}</h3>
    {!ready && <p>Переписка доступна после подключения.</p>}
    {sendError && <p role="alert" className="error">{sendError}</p>}
    {loadError && <p role="alert" className="error">{loadError}{' '}
      <button type="button" disabled={!ready} onClick={() => setRetry(n => n + 1)}>Обновить</button>
    </p>}
    {ready && !loadError && (reports === null ? <p>Загрузка обращений…</p> : reports.length === 0 && <p>Обращений пока нет.</p>)}
    {reports?.length > 0 && <ul className="report-list">
      {reports.map(report => <li key={report.id}><button type="button" aria-pressed={active === report.id}
        onClick={() => setActive(report.id)}>
        {report.resolvedAt ? 'Закрыто' : 'Открыто'} · {categories[report.category]} · {report.location}
      </button></li>)}
    </ul>}
    {selected && <section className="report-thread" aria-label="Переписка">
      <h4>{selected.location} · {categories[selected.category]}</h4>
      <ol aria-live="polite">
        {selected.messages.map(({ role, text, at }, index) => <li key={index}>
          <div><strong>{role === 'dispatcher' ? 'Диспетчер' : 'Водитель'}</strong>{' '}
            <time dateTime={at}>{dateFormat.format(new Date(at))}</time></div>
          <p>{text}</p>
        </li>)}
      </ol>
      {selected.resolvedAt ? <p>Обращение закрыто</p> : <>
        <form className="report-form" onSubmit={event => {
          event.preventDefault();
          const id = selected.id;
          send('report:reply', { id, text: replies[id] }, () => setReplies(prev => ({ ...prev, [id]: '' })));
        }}>
          <label>Ответ<textarea required maxLength={500} value={replies[selected.id] || ''}
            onChange={e => setReplies({ ...replies, [selected.id]: e.target.value })} /></label>
          <button type="submit" className="btn-primary" disabled={disabled}>Отправить ответ</button>
        </form>
        {canEdit && <button type="button" disabled={disabled} onClick={() => send('report:resolve', { id: selected.id }, () => {})}>
          Закрыть обращение
        </button>}
      </>}
    </section>}
  </div>;
}
