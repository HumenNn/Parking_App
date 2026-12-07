import axios from 'axios';

export const TOKEN_KEY = 'parking:token';
export const USER_KEY = 'parking:user';
export const AUTH_EXPIRED_EVENT = 'parking:auth-expired';

const DELAY_MS = Number(import.meta.env.VITE_API_DELAY_MS) || 1;

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const api = axios.create({
  baseURL: API_URL,
  timeout: 10000
});

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));


api.interceptors.request.use(async config => {
  const token = config.skipAuth ? null : localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (DELAY_MS > 0) await sleep(DELAY_MS);
  return config;
});


api.interceptors.response.use(
  response => response,
  error => {
    const hadToken = Boolean(error.config?.headers?.Authorization);
    if (error.response?.status === 401 && hadToken) {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  }
);

export const login = (email, password) =>
  api.post('/auth/login', { email, password }).then(response => response.data.token);

export const register = data =>
  api.post('/auth/register', data).then(response => response.data.data);

export const fetchProfile = () => api.get('/profile').then(response => response.data.data);
export const fetchProfileStats = signal => api.get('/profile/stats', { signal }).then(response => response.data.data);
export const updateProfile = data => api.patch('/profile', data).then(response => response.data.data);

export const fetchOccupiedSpaces = signal =>
  api.get('/spaces/occupied', { signal, skipAuth: true }).then(response => response.data.data);

// В документах MongoDB владелец представлен вложенным объектом.
const normalizeSpace = (space) => ({
  ...space,
  occupiedByUserId: space.occupiedBy?.userId ?? space.occupiedByUserId ?? null,
});

export const fetchSpaces = ({ search, available, sort, limit, offset, floor }, signal) =>
  api.get('/spaces', {
    params: {
      ...(search ? { search } : {}),
      ...(available && available !== 'all' ? { available } : {}),
      ...(sort && sort !== 'id' ? { sort } : {}),
      limit,
      offset, floor: floor || undefined
    },
    signal
  }).then(response => ({
    items: response.data.data.map(normalizeSpace),
    total: response.data.meta.total,
    hasMore: response.data.meta.hasMore
  }));

export async function fetchStats(signal) {
  const [stats, mine] = await Promise.all([
    api.get('/spaces/stats', { signal }),
    api.get('/spaces/mine', { signal }),
  ]);
  return { ...stats.data, mine: mine.data };
}

export const createSpace = space =>
  api.post('/spaces', space).then(response => normalizeSpace(response.data));

export const updateSpace = (id, changes) =>
  api.put(`/spaces/${id}`, changes).then(response => normalizeSpace(response.data));

export const deleteSpace = id => api.delete(`/spaces/${id}`);


export const occupySpace = (id, expectedPrice) =>
  api.post(`/spaces/${id}/occupy`, { expectedPrice }).then(r => normalizeSpace(r.data));

export const releaseSpace = (id, since) =>
  api.post(`/spaces/${id}/release`, { since }).then(r => normalizeSpace(r.data));

export const isCanceled = error => axios.isCancel(error);

export const getStatus = error => error?.response?.status;

export function getErrorMessage(error) {
  if (axios.isCancel(error)) return 'Запрос отменён';
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
    return 'Сервер не ответил вовремя';
  }
  if (!error?.response) {
    return 'Сервер недоступен. Проверьте подключение и что API запущен';
  }
  const { status, data } = error.response;
  if (status >= 500) return `Ошибка сервера (${status}). Попробуйте позже`;
  return data?.error || `Ошибка запроса (${status})`;
}

export const fetchUsers = signal =>
  api.get('/users', { signal }).then((r) => r.data.data);

export const updateUserMaxSpaces = (id, maxSpaces) =>
  api.patch(`/users/${id}/max-spaces`, { maxSpaces }).then((r) => r.data);

export const fetchReceipts = signal => api.get('/spaces/receipts', { signal }).then(r => r.data);
export const payReceipt = receipt => api.post(`/spaces/${receipt.spaceId}/receipts/${receipt.id}/pay`);

export default api;
