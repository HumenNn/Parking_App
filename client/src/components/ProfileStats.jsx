import { fetchProfileStats } from '../api';
import useAccountSnapshot from '../hooks/useAccountSnapshot';
import formatAccountMoney from '../utils/accountMoney';
import AccountAge from './AccountAge';

export default function ProfileStats() {
  const { data: stats, error, retry } = useAccountSnapshot(fetchProfileStats);

  return (
    <section className="account-summary" aria-labelledby="profile-stats">
      <h3 id="profile-stats">Аккаунт и стоянки</h3>
      {error && (
        <div className="account-load-error">
          <p role="status">{stats ? 'Показаны данные последнего обновления. ' : ''}{error}</p>
          <button type="button" className="btn-secondary" onClick={retry}>Повторить</button>
        </div>
      )}
      {!stats && !error && <p role="status">Загружаем данные…</p>}
      {stats && (
        <>
          <dl className="account-metrics">
            <div><dt>Занято мест</dt><dd>{stats.occupied}</dd></div>
            <div><dt>Оплачено за всё время</dt><dd>{formatAccountMoney(stats.paid)}</dd></div>
            <div><dt>К оплате</dt><dd>{formatAccountMoney(stats.due)}</dd></div>
            <div><dt>Возраст аккаунта</dt><dd><AccountAge createdAt={stats.createdAt} days={stats.ageDays} /></dd></div>
          </dl>
          <p className="muted">Сумма к оплате включает выставленные счета за завершённые стоянки.</p>
        </>
      )}
    </section>
  );
}
