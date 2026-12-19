// The shared axios client: adds the access token to every request and, when it has
// expired, gets a new one and retries, so short token lifetimes stay invisible.
import axios from 'axios';
import { API_BASE_URL } from '../config';
import { clearOfflineStorage } from './offlineSync';

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Send the token in X-Access-Token (the header the backend expects; see backend/config.py)
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers['X-Access-Token'] = `Bearer ${token}`;
  }
  return config;
});

// Only one refresh runs at a time; requests that fail meanwhile wait in this queue.
let isRefreshing = false;
let failedQueue = [];

// Axios headers are either a plain object or an AxiosHeaders instance
const setAuthHeader = (requestConfig, token) => {
  if (!requestConfig) return;
  requestConfig.headers = requestConfig.headers || {};
  if (typeof requestConfig.headers.set === 'function') {
    requestConfig.headers.set('X-Access-Token', `Bearer ${token}`);
  } else {
    requestConfig.headers['X-Access-Token'] = `Bearer ${token}`;
  }
};

/** Let the waiting requests go on with the new token, or fail with the refresh error. */
const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

/** The session can't be saved: forget it and reload, which lands on the sign-in page. */
const clearSessionAndRedirect = () => {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  localStorage.removeItem('theme-pending');
  clearOfflineStorage();
  if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
    window.location.reload();
  }
};

// The unlock gate (in front of the whole site) answers locked requests with
// 401 + `X-Gate: login`. That is not an expired app session: keep the app's tokens
// and send the browser to the unlock page instead of refreshing and reloading.
export const isGateLocked = (error) => {
  const res = error?.response;
  if (!res || res.status !== 401 || !res.headers) return false;
  const value = typeof res.headers.get === 'function' ? res.headers.get('x-gate') : res.headers['x-gate'];
  return value === 'login';
};

/** Open the unlock page; it comes back to the current address afterwards. */
export const redirectToGate = () => {
  if (typeof window === 'undefined' || !window.location) return;
  const { pathname = '/', search = '' } = window.location;
  window.location.assign(`/gate/login?next=${pathname}${search}`);
};

// Intercept expired or invalid tokens (HTTP 401 / 422)
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (isGateLocked(error)) {
      redirectToGate();
      return Promise.reject(error);
    }

    const originalRequest = error.config;
    const isAuthRoute =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/register');

    // A 401 here means a wrong password, not an expired session
    if (isAuthRoute) {
      return Promise.reject(error);
    }

    const isRefreshRoute = originalRequest?.url?.includes('/auth/refresh');
    const isUnauthorized = error.response && (error.response.status === 401 || error.response.status === 422);

    // The refresh token itself is no longer valid
    if (isRefreshRoute && isUnauthorized) {
      clearSessionAndRedirect();
      return Promise.reject(error);
    }

    if (isUnauthorized && originalRequest && !originalRequest._retry) {
      const refreshToken = localStorage.getItem('refresh_token');

      if (!refreshToken) {
        clearSessionAndRedirect();
        return Promise.reject(error);
      }

      // Another request is already refreshing: wait for it, then retry with its token
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((newToken) => {
            setAuthHeader(originalRequest, newToken);
            return api.request(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const { data } = await axios.post(
          `${API_BASE_URL}/auth/refresh`,
          {},
          {
            headers: {
              'X-Access-Token': `Bearer ${refreshToken}`,
            },
          }
        );

        const newAccessToken = data.access_token;
        localStorage.setItem('access_token', newAccessToken);
        api.defaults.headers.common['X-Access-Token'] = `Bearer ${newAccessToken}`;
        processQueue(null, newAccessToken);

        setAuthHeader(originalRequest, newAccessToken);
        return api.request(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        if (isGateLocked(refreshErr)) {
          redirectToGate();
          return Promise.reject(refreshErr);
        }
        clearSessionAndRedirect();
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
