import { useState } from 'react';
import { fetchUsers, updateUserMaxSpaces, getErrorMessage } from '../api';
import useAccountSnapshot from '../hooks/useAccountSnapshot';
import formatAccountMoney from '../utils/accountMoney';
import AccountAge from './AccountAge';

export default function UsersAdmin({ notify }) {
  const { data: users, error, retry } = useAccountSnapshot(fetchUsers);
  const [saving, setSaving] = useState({});

  const changeMax = async (id, value) => {
    const maxSpaces = Number(value);
    if (value === '' || !Number.isInteger(maxSpaces) || maxSpaces < 0 || maxSpaces > 50) {
      notify('error', 'Лимит: целое число от 0 до 50');
      return;
    }
    setSaving((s) => ({ ...s, [id]: true }));
    try {
      const updated = await updateUserMaxSpaces(id, maxSpaces);
      retry();
      notify('success', `Лимит для ${updated.email}: ${updated.maxSpaces}`);
    } catch (e) {
      notify('error', getErrorMessage(e));
    } finally {
      setSaving((s) => {
        const next = { ...s };
        delete next[id];
        return next;
      });
    }
  };

  return (
    <section className="card">
      <h2 id="users-admin-heading">Пользователи</h2>
      {error && (
        <div className="account-load-error">
          <p role="status">{users ? 'Показаны данные последнего обновления. ' : ''}{error}</p>
          <button type="button" className="btn-secondary" onClick={retry}>Повторить</button>
        </div>
      )}
      {!users && !error && <p role="status">Загружаем пользователей…</p>}
      {users?.length === 0 && <p>Пользователей пока нет.</p>}
      {users?.length > 0 && (
        <div className="users-table-scroll" tabIndex={0} role="region" aria-labelledby="users-admin-heading">
          <table className="users-table">
            <thead>
              <tr>
                <th scope="col">Пользователь</th>
                <th scope="col">Занято мест</th>
                <th scope="col">Оплачено за всё время</th>
                <th scope="col">К оплате</th>
                <th scope="col">Возраст аккаунта</th>
                <th scope="col">Лимит мест</th>
              </tr>
            </thead>
            <tbody>
              {users.map(user => (
                <tr key={user.id}>
                  <th scope="row" className="user-identity">
                    <strong>{[user.profile?.name, user.profile?.surname].filter(Boolean).join(' ') || 'Имя не указано'}</strong>
                    <span>{user.email}</span>
                    <span>{user.role === 'admin' ? 'Администратор' : 'Водитель'}</span>
                    <small>ID {user.id}</small>
                  </th>
                  <td>{user.stats.occupied}</td>
                  <td>{formatAccountMoney(user.stats.paid)}</td>
                  <td>{formatAccountMoney(user.stats.due)}</td>
                  <td><AccountAge createdAt={user.createdAt} days={user.ageDays} /></td>
                  <td>
                    <form className="limit-form" onSubmit={(event) => {
                      event.preventDefault();
                      const value = new FormData(event.currentTarget).get('maxSpaces');
                      if (value !== null && Number(value) !== user.maxSpaces) changeMax(user.id, value);
                    }}>
                      <input type="number" name="maxSpaces" min="0" max="50" required
                        aria-label={`Лимит мест для ${user.email}`} defaultValue={user.maxSpaces}
                        disabled={Boolean(saving[user.id])} className="max-spaces-input" />
                      <button type="submit" disabled={Boolean(saving[user.id])}>Сохранить</button>
                    </form>
                    {saving[user.id] && <span className="spinner spinner-sm" aria-hidden="true" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
