import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../api';
import PersonFields from './PersonFields';

export default function LoginForm({ mode, onLogin, onRegister, notice, returnTo = '#parking' }) {
  const heading = useRef(null);
  const [form, setForm] = useState({ email: '', password: '', name: '', surname: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const shownError = error?.mode === mode ? error.message : null;

  useEffect(() => {
    heading.current.focus();
  }, [mode]);

  const handleChange = e => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
    setError(null);
  };

  const handleSubmit = async e => {
    e.preventDefault();
    if (!form.email.trim() || !form.password) {
      setError({ mode, message: 'Введите email и пароль' });
      return;
    }
    setIsSubmitting(true);
    try {
      const email = form.email.trim();
      if (mode === 'login') await onLogin(email, form.password);
      else await onRegister({ ...form, email });
      window.location.replace(returnTo);
    } catch (err) {
      setError({ mode, message: getErrorMessage(err) });
      setIsSubmitting(false);
    }
  };

  const isLogin = mode === 'login';

  return (
    <main className="container guest-auth">
      <form className="card auth-form" onSubmit={handleSubmit}>
        <h2 ref={heading} tabIndex={-1}>{isLogin ? 'Вход' : 'Регистрация'}</h2>
        {notice && <p className="notice">{notice}</p>}
        {!isLogin && <PersonFields values={form} onChange={handleChange} />}
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" value={form.email} onChange={handleChange} autoComplete="email" required />
        </label>
        <label className="field">
          <span>Пароль</span>
          <input
            name="password"
            type="password"
            value={form.password}
            onChange={handleChange}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            required
            minLength={isLogin ? undefined : 6}
          />
        </label>
        <p className="error" role="alert">{shownError}</p>
        <button type="submit" className="btn-primary" disabled={isSubmitting}>
          {isSubmitting && <span className="spinner spinner-sm spinner-inverse" aria-hidden="true" />}
          {isSubmitting ? 'Отправка…' : isLogin ? 'Войти' : 'Зарегистрироваться'}
        </button>
        <p className="muted auth-switch">
          {isLogin ? 'Нет аккаунта?' : 'Уже зарегистрированы?'}{' '}
          <a href={isLogin ? '#register' : '#login'}>
            {isLogin ? 'Зарегистрироваться' : 'Войти'}
          </a>
        </p>
      </form>
    </main>
  );
}
