import { useCallback, useEffect, useRef, useState } from 'react';
import useDebounce from '../hooks/useDebounce';
import useSpaces from '../hooks/useSpaces';
import LiveParking from './LiveParking';
import Receipts from './Receipts';
import SpaceForm from './SpaceForm';
import SpaceItem from './SpaceItem';
import UsersAdmin from './UsersAdmin';

const SEARCH_DEBOUNCE_MS = 400;

function sortByNumber(list) {
  return [...list].sort((a, b) => {
    const fa = a.floor ?? 1;
    const fb = b.floor ?? 1;
    if (fa !== fb) return fa - fb;
    return String(a.number).localeCompare(String(b.number), 'ru', {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

export default function ParkingPage({ user, token, notify }) {
  const [search, setSearch] = useState('');
  const [available, setAvailable] = useState('all');
  const [sort, setSort] = useState('number');
  const [editingId, setEditingId] = useState(null);
  const [floor, setFloor] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const seatDetails = useRef(null);
  const [view, setView] = useState('list');

  const debouncedSearch = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const isTyping = search.trim() !== debouncedSearch;
  const canEdit = user.role === 'admin';

  const {
    items,
    total,
    hasMore,
    isLoading,
    error,
    stats,
    pending,
    isSyncing,
    isLoadingMore,
    moreError,
    reload,
    loadMore,
    addSpace,
    editSpace,
    removeSpace,
    occupySpace,
    releaseSpace,
  } = useSpaces({ search: debouncedSearch, available, sort, floor }, notify, user.id);

  useEffect(() => {
    const previous = document.title;
    document.title = isLoading ? 'Загрузка мест…' : `Парковка (${total})`;
    return () => {
      document.title = previous;
    };
  }, [isLoading, total]);

  useEffect(() => {
    if (selectedId) seatDetails.current?.focus();
  }, [selectedId]);

  const handleCancelEdit = useCallback(() => setEditingId(null), []);
  const handleSave = useCallback(
    (id, changes) => {
      setEditingId(null);
      editSpace(id, changes);
    },
    [editSpace]
  );
  const handleRemove = useCallback(
    (id) => {
      setEditingId((current) => (current === id ? null : current));
      removeSpace(id);
    },
    [removeSpace]
  );

  const myOccupied = stats?.mine.count ?? '—';
  const maxSpaces = stats?.mine.limit ?? '—';

  // Для списка: при сортировке «по номеру» упорядочиваем на клиенте
  const selected = items.find(space => space.id === selectedId);
  const listItems = sort === 'number' ? sortByNumber(items) : items;

  let content;
  if (isLoading && items.length === 0) {
    content = (
      <div className="placeholder">
        <span className="spinner" aria-hidden="true" />
        Загрузка мест с сервера…
      </div>
    );
  } else if (error) {
    content = (
      <div className="placeholder placeholder-error" role="alert">
        <span>Не удалось загрузить места. {error}</span>
        <button type="button" className="btn-primary" onClick={reload}>
          Повторить
        </button>
      </div>
    );
  } else if (items.length === 0) {
    content = <p className="empty">Нет мест по выбранным условиям</p>;
  } else if (view === 'map') {
  // этаж → зона (буква) → места
  const byFloor = {};
  items.forEach((space) => {
    const fl = space.floor ?? 1;
    const zone = (String(space.number).match(/^[A-Za-zА-Яа-я]+/) || [''])[0].toUpperCase();
    if (!byFloor[fl]) byFloor[fl] = {};
    if (!byFloor[fl][zone]) byFloor[fl][zone] = [];
    byFloor[fl][zone].push(space);
  });

  const floorKeys = Object.keys(byFloor)
    .map(Number)
    .sort((a, b) => a - b);

  content = (
    <div className="map-by-floor">
      {floorKeys.map((fl) => {
        const zones = Object.keys(byFloor[fl]).sort((a, b) =>
          a.localeCompare(b, 'ru')
        );
        return (
          <div key={fl} className="floor-block">
            <h3 className="floor-title">Этаж {fl}</h3>
            {zones.map((zone) => {
              const seats = [...byFloor[fl][zone]].sort((a, b) =>
                String(a.number).localeCompare(String(b.number), 'ru', {
                  numeric: true,
                  sensitivity: 'base',
                })
              );
              return (
                <div key={zone} className="zone-block">
                  {zone && <h4 className="zone-title">Зона {zone}</h4>}
                  <div className="seats-grid">
                    {seats.map((space) => {
                      const locked = Boolean(pending[space.id]);
                      const cls = [
                        'seat',
                        space.isAvailable
                          ? 'free'
                          : space.isMine
                            ? 'mine'
                            : 'busy',
                        locked ? 'pending' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <button
                          key={space.id}
                          type="button"
                          className={cls}
                          disabled={locked}
                          aria-pressed={selectedId === space.id}
                          title={`${space.number} · этаж ${fl}${
                            space.isMine
                              ? ' — ваше'
                              : space.isAvailable
                                ? ' — свободно'
                                : ' — занято'
                          }`}
                          onClick={() => setSelectedId(space.id)}
                        >
                          <strong>{space.number}</strong>
                          <small>{space.isMine ? 'Ваше' : space.isAvailable ? 'Свободно' : 'Занято'}</small>
                          {locked && (
                            <span className="spinner spinner-sm" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
} else {
    content = (
      <ul
        className={`space-list ${isLoading ? 'is-loading' : ''}`}
        aria-busy={isLoading}
      >
        {listItems.map((space) => (
          <SpaceItem
            key={space.id}
            space={space}
            canEdit={canEdit}
            isPending={Boolean(pending[space.id])}
            isEditing={editingId === space.id}
            onStartEdit={setEditingId}
            onCancelEdit={handleCancelEdit}
            onSave={handleSave}
            onOccupy={occupySpace}
            onRelease={releaseSpace}
            onRemove={handleRemove}
          />
        ))}
      </ul>
    );
  }

  let progress = '';
  if (isTyping) progress = 'Ввод…';
  else if (isLoading) progress = 'Поиск на сервере…';
  else if (!error) progress = `Показано ${items.length} из ${total}`;

  return (
    <main className="container parking-workspace">
      <header className="parking-heading">
        <h2>Парковочные места</h2>
        {!canEdit && <p>Ваши брони <b>{myOccupied} / {maxSpaces}</b></p>}
      </header>

      <section className="controls parking-filters" aria-label="Поиск и фильтры">
        <div className="control control-search">
          <label htmlFor="space-search">Поиск места</label>
          <input id="space-search" type="search" value={search} maxLength={80}
            onChange={(e) => setSearch(e.target.value)} placeholder="Номер места" />
        </div>
        <div className="control">
          <label htmlFor="floor-select">Этаж</label>
          <select id="floor-select" value={floor} onChange={(event) => {
            setFloor(Number(event.target.value));
            setSelectedId(null);
          }}>
            <option value={0}>Вся парковка</option>
            {[...new Set([...(stats?.floors ?? []), ...(floor ? [floor] : [])])].map(value => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </div>
        <div className="control parking-view" role="group" aria-label="Вид мест">
          <button
            type="button"
            aria-pressed={view === 'list'}
            className={view === 'list' ? 'chip active' : 'chip'}
            onClick={() => setView('list')}
          >
            Список
          </button>
          <button
            type="button"
            aria-pressed={view === 'map'}
            className={view === 'map' ? 'chip active' : 'chip'}
            onClick={() => setView('map')}
          >
            Карта
          </button>
        </div>

        <div className="control">
          <label htmlFor="filter">Фильтр:</label>
          <select
            id="filter"
            value={available}
            onChange={(e) => setAvailable(e.target.value)}
          >
            <option value="all">Все</option>
            <option value="true">Свободные</option>
            <option value="false">Занятые</option>
          </select>
        </div>

        <div className="control">
          <label htmlFor="sort">Сортировка:</label>
          <select
            id="sort"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="id">По ID</option>
            <option value="number">По номеру</option>
            <option value="price">По цене</option>
          </select>
        </div>

      </section>
      <aside className="parking-side" aria-label="Диспетчерская и общая статистика">
        <LiveParking token={token} canEdit={canEdit} floor={floor} reload={reload} isSyncing={isSyncing} />
        {stats && <p className="parking-summary">Вся парковка: <b>{stats.available} свободно</b> из {stats.total}</p>}
      </aside>

      <section className="parking-results">
        <div className="list-header">
          <h2>{view === 'map' ? 'Карта мест' : 'Список мест'}</h2>
          <span className="save-status" aria-live="polite">
            {isSyncing ? (
              <>
                <span className="spinner spinner-sm" /> Сохранение…
              </>
            ) : (
              progress
            )}
          </span>
          {!isLoading && !error && (
            <button
              type="button"
              className="link"
              onClick={reload}
              disabled={isSyncing}
            >
              Обновить
            </button>
          )}
        </div>

        {view === 'map' && selected && !error && (
          <section className="seat-details" aria-label="Выбранное место" tabIndex={-1} ref={seatDetails}>
            <div>
              <strong>Место {selected.number} · этаж {selected.floor}</strong>
              <p>{selected.isMine ? 'Ваша бронь' : selected.isAvailable ? 'Свободно' : 'Занято'} · {selected.pricePerHour} BYN/час</p>
            </div>
            {(selected.isAvailable || selected.isMine || canEdit) && (
              <button type="button" className="primary" disabled={Boolean(pending[selected.id])}
                onClick={() => selected.isAvailable ? occupySpace(selected.id) : releaseSpace(selected.id)}>
                {selected.isAvailable ? 'Забронировать' : 'Завершить стоянку'}
              </button>
            )}
          </section>
        )}

        {content}

        {(hasMore || moreError) && (
          <div className="load-more">
            {moreError && <span className="error">{moreError}</span>}
            <button type="button" onClick={loadMore} disabled={isLoadingMore}>
              {isLoadingMore && (
                <span className="spinner spinner-sm" aria-hidden="true" />
              )}
              {isLoadingMore
                ? 'Загрузка…'
                : moreError
                  ? 'Повторить'
                  : `Показать ещё (осталось ${total - items.length})`}
            </button>
          </div>
        )}
      </section>
      <div className="parking-secondary">
        {canEdit && <SpaceForm onAdd={addSpace} />}
        {!canEdit && <p className="parking-rules">Бронь действует сразу. Каждый начатый час оплачивается полностью. Счёт появится после выезда.</p>}
        <Receipts revision={stats} notify={notify} />
        {canEdit && <UsersAdmin notify={notify} />}
      </div>
    </main>
  );
}