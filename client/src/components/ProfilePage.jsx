import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../api';
import PersonFields from './PersonFields';
import ProfileStats from './ProfileStats';

const profileValues = user => ({
  email: user.email,
  name: user.profile?.name ?? '',
  surname: user.profile?.surname ?? '',
  phone: user.profile?.phone ?? '',
});

export default function ProfilePage({ user, onSave }) {
  const heading = useRef(null);
  const [form, setForm] = useState(() => profileValues(user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    heading.current.focus();
  }, []);

  const handleChange = ({ target: { name, value } }) => {
    setForm(current => ({ ...current, [name]: value }));
    setError(null);
    setSaved(false);
  };

  const handleSubmit = async event => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      setForm(profileValues(await onSave(form)));
      setSaved(true);
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="container guest-auth account-profile">
      <header className="account-heading">
        <h2 ref={heading} tabIndex={-1}>Профиль</h2>
        {user.role === 'admin' && <p className="muted">Администратор</p>}
      </header>
      <ProfileStats />
      <form className="card auth-form profile-form" onSubmit={handleSubmit}>
        <h3>Личные данные</h3>
        <fieldset disabled={saving}>
          <PersonFields values={form} onChange={handleChange} />
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" maxLength={254}
              value={form.email} onChange={handleChange} required />
          </label>
          <label className="field">
            <span>Телефон <small className="muted">(необязательно)</small></span>
            <input name="phone" type="tel" autoComplete="tel" maxLength={32}
              value={form.phone} onChange={handleChange} />
          </label>
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        {saved && <p className="profile-saved" role="status">Изменения сохранены.</p>}
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Сохраняем…' : 'Сохранить'}
        </button>
      </form>
    </main>
  );
}
