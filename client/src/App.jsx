import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import './App.css';
import './guest.css';
import GuestParking from './components/GuestParking';
import LoginForm from './components/LoginForm';
import ParkingPage from './components/ParkingPage';
import ProfilePage from './components/ProfilePage';
import Toasts from './components/Toasts';
import useAuth from './hooks/useAuth';
import useNotifications from './hooks/useNotifications';

const THEME_KEY = 'parking:theme';

function subscribeToHash(listener) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function getView() {
  if (window.location.hash === '#login') return 'login';
  if (window.location.hash === '#register') return 'register';
  if (window.location.hash === '#profile') return 'profile';
  return 'parking';
}

function App() {
  const { user, token, notice, login, register, logout, saveProfile } = useAuth();
  const { notifications, notify, dismiss } = useNotifications();
  const view = useSyncExternalStore(subscribeToHash, getView);

  const [theme, setTheme] = useState(
    () => localStorage.getItem(THEME_KEY) || 'light'
  );

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = () =>
    setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  const handleLogout = () => {
    window.location.replace('#parking');
    logout();
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>
          <a className="app-brand" href="#parking">
            <span className="parking-sign" aria-hidden="true">P</span> Городская парковка
          </a>
        </h1>
        <div className="header-actions">
          <button
            type="button"
            className="header-button"
            onClick={toggleTheme}
            title={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
          >
            {theme === 'light' ? 'Ночь' : 'День'}
          </button>
          <nav className="header-nav" aria-label="Учётная запись">
            {user ? (
              <>
                <a className="header-button" href="#profile" aria-current={view === 'profile' ? 'page' : undefined}>Профиль</a>
                <button className="header-button" type="button" onClick={handleLogout}>Выйти</button>
              </>
            ) : (
              <>
                <a className="header-button" href="#login" aria-current={view === 'login' ? 'page' : undefined}>Войти</a>
                <a className="header-button" href="#register" aria-current={view === 'register' ? 'page' : undefined}>Регистрация</a>
              </>
            )}
          </nav>
        </div>
      </header>

      {user ? (
        view === 'profile' ? (
          <ProfilePage key={user.id} user={user} onSave={saveProfile} />
        ) : (
          <ParkingPage key={user.id} user={user} token={token} notify={notify} />
        )
      ) : view === 'parking' ? (
        <GuestParking notice={notice} />
      ) : (
        <LoginForm mode={view === 'register' ? 'register' : 'login'} onLogin={login}
          onRegister={register} notice={notice} returnTo={view === 'profile' ? '#profile' : '#parking'} />
      )}

      <Toasts notifications={notifications} onDismiss={dismiss} />
    </div>
  );
}

export default App;
