import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL, AUTH_EXPIRED_EVENT } from '../api';
import FloorChat from './FloorChat';

const socketOrigin = API_URL.startsWith('/') ? undefined : new URL(API_URL).origin;

export default function LiveParking({ token, reload, isSyncing, floor, canEdit }) {
  const [status, setStatus] = useState('Подключение…');
  const [subscribedFloor, setSubscribedFloor] = useState(null);
  const ready = subscribedFloor === floor;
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
        setSubscribedFloor(!error && reply?.ok ? selectedFloor.current : null);
        setStatus(error || !reply?.ok ? 'Нет связи с этажом' : 'Подключено');
      });
    }

    connection.current = { socket, subscribe };
    socket.on('connect', () => {
      subscribe();
      setRevision(n => n + 1);
    });
    socket.on('disconnect', () => {
      setSubscribedFloor(null);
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

  useEffect(() => {
    selectedFloor.current = floor;
    if (connection.current?.socket.connected) connection.current.subscribe();
  }, [floor]);

  return (
    <details className="live-parking">
      <summary>
        <span>{canEdit ? 'Обращения по этажам' : 'Связь с диспетчером'}</span>
        <span className="live-status" role="status">{ready ? 'Подключено' : status === 'Подключено' ? 'Подключение…' : status}</span>
      </summary>
      <div className="dispatch-content">
        {status === 'Нет связи с этажом' && <button type="button" onClick={() => connection.current?.subscribe()}>
          Повторить подключение
        </button>}
        {floor ? <FloorChat key={floor} {...{ floor, canEdit, ready, reportsRevision, connection }} />
          : <p className="floor-chat-hint">{canEdit ? 'Выберите этаж, чтобы увидеть его обращения.'
            : 'Выберите этаж, чтобы сообщить о проблеме с местом, проездом или оборудованием.'}</p>}
      </div>
    </details>
  );
}
