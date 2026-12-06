import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL, AUTH_EXPIRED_EVENT } from '../api';
import FloorChat from './FloorChat';

const socketOrigin = API_URL.startsWith('/') ? undefined : new URL(API_URL).origin;

export default function LiveParking({ token, reload, isSyncing, floor, floors = [], onFloor, canEdit }) {
  const [status, setStatus] = useState('Подключение…');
  const [ready, setReady] = useState(false);
  const [reportsRevision, setReportsRevision] = useState(0);
  const [revision, setRevision] = useState(0);
  const syncedRevision = useRef(0);
  const connection = useRef(null);
  const selectedFloor = useRef(0);

  useEffect(() => {
    const socket = io(socketOrigin, { auth: { token }, autoConnect: false });
    let requests = 0;
    function subscribe() {
      const request = ++requests;
      socket.timeout(5000).emit('floor:subscribe', selectedFloor.current, (error, reply) => {
        if (request !== requests || !socket.connected) return;
        setReady(!error && reply?.ok === true);
        setStatus(error || !reply?.ok ? 'Нет связи с этажом' : 'Подключено');
      });
    }

    connection.current = { socket, subscribe };
    socket.on('connect', () => {
      subscribe();
      setRevision(n => n + 1);
    });
    socket.on('disconnect', () => {
      setReady(false);
      setStatus(socket.active ? 'Переподключение…' : 'Отключено');
    });
    socket.on('connect_error', (error) => {
      if (error.message === 'Недействительная сессия') {
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      } else {
        setStatus('Диспетчерская недоступна. Переподключение…');
      }
    });
    socket.on('session:expired', () => window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT)));
    socket.on('account:changed', () => setRevision(n => n + 1));
    socket.on('spaces:changed', () => setRevision(n => n + 1));
    socket.on('report:changed', event => {
      if (event.floor === selectedFloor.current) setReportsRevision(n => n + 1);
    });

    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      connection.current = null;
    };
  }, [token]);

  useEffect(() => {
    if (isSyncing || syncedRevision.current === revision) return;
    const timer = setTimeout(() => {
      syncedRevision.current = revision;
      reload();
    }, 120);
    return () => clearTimeout(timer);
  }, [isSyncing, reload, revision]);

  function selectFloor(event) {
    selectedFloor.current = Number(event.target.value);
    onFloor(selectedFloor.current);
    setReady(false);
    if (connection.current?.socket.connected) {
      setStatus('Подключение…');
      connection.current.subscribe();
    }
  }

  return (
    <section className="card live-parking" aria-label="Связь с диспетчером">
      <div className="live-header">
        <h2>{canEdit ? 'Обращения по этажам' : 'Связь с диспетчером'}</h2>
        <span className="live-status" role="status">
          <span aria-hidden="true" className={ready ? 'live-dot online' : 'live-dot'} />
          {status}
        </span>
      </div>
      <div className="live-controls">
        <label>
          Показать этаж{' '}
          <select value={floor} onChange={selectFloor}>
            <option value={0}>Вся парковка</option>
            {[...new Set([...floors, ...(floor ? [floor] : [])])].map(value => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
        {status === 'Нет связи с этажом' && <button type="button" onClick={() => connection.current?.subscribe()}>
          Повторить подключение
        </button>}
      </div>
      {floor ? <FloorChat key={floor} {...{ floor, canEdit, ready, reportsRevision, connection }} />
        : <p className="floor-chat-hint">{canEdit ? 'Выберите этаж, чтобы увидеть его обращения.'
          : 'Выберите этаж, чтобы сообщить о занятом месте, перекрытом проезде или неисправности.'}</p>}
    </section>
  );
}
