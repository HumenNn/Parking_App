import { useEffect, useRef, useState } from 'react';
import { fetchOccupiedSpaces } from '../api';

const REFRESH_MS = 15_000;

export default function GuestParking({ notice }) {
  const heading = useRef(null);
  const [spaces, setSpaces] = useState(null);
  const [hasError, setHasError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    if (window.location.hash === '#parking') heading.current.focus();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;

    async function refresh() {
      try {
        const data = await fetchOccupiedSpaces(signal);
        if (signal.aborted) return;
        setSpaces(data);
        setHasError(false);
      } catch {
        if (!signal.aborted) setHasError(true);
      } finally {
        if (!signal.aborted) timer = window.setTimeout(refresh, REFRESH_MS);
      }
    }

    refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [refreshVersion]);

  const floors = new Map();
  for (const { floor, number } of spaces ?? []) {
    if (!floors.has(floor)) floors.set(floor, []);
    floors.get(floor).push(number);
  }

  const retry = () => {
    setHasError(false);
    setRefreshVersion(version => version + 1);
    heading.current.focus();
  };

  return (
    <main className="guest-board" aria-labelledby="parking">
      {notice && <p className="notice" role="status">{notice}</p>}
      <div className="guest-board-heading">
        <h2 id="parking" ref={heading} tabIndex={-1}>Занятые места</h2>
        <div className="guest-total" role="status">
          {spaces && (!hasError || spaces.length > 0) && (
            <p>Всего занято <strong>{spaces.length}</strong></p>
          )}
        </div>
      </div>

      {hasError ? (
        <div className="guest-board-state">
          <p role="status">
            Не удалось обновить табло.{' '}
            {spaces?.length > 0 ? 'Показаны данные последнего обновления.' : 'Проверьте подключение.'}
          </p>
          <button type="button" className="btn-primary" onClick={retry}>Повторить</button>
        </div>
      ) : spaces === null ? (
        <p className="guest-board-state" role="status">Загружаем табло…</p>
      ) : spaces.length === 0 ? (
        <p className="guest-board-state" role="status">Сейчас занятых мест нет.</p>
      ) : null}

      {[...floors].map(([floor, numbers]) => (
        <section key={floor} className="guest-floor" aria-labelledby={`guest-floor-${floor}`}>
          <h3 id={`guest-floor-${floor}`}><strong>{floor}</strong> этаж</h3>
          <ul className="guest-bays" role="list">
            {numbers.map(number => (
              <li key={number}>
                <span className="guest-bay-label">Место</span>
                <strong>{number}</strong>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
