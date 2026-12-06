import axios from 'axios';
import { API_BASE_URL } from '../config';
import { clearOfflineStorage } from './offlineSync';

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers['X-Access-Token'] = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let failedQueue = [];

const setAuthHeader = (requestConfig, token) => {
  if (!requestConfig) return;
  requestConfig.headers = requestConfig.headers || {};
  if (typeof requestConfig.headers.set === 'function') {
    requestConfig.headers.set('X-Access-Token', `Bearer ${token}`);
  } else {
    requestConfig.headers['X-Access-Token'] = `Bearer ${token}`;
  }
};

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

const clearSessionAndRedirect = () => {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  clearOfflineStorage();
  if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
    window.location.reload();
  }
};

// Intercept expired or invalid tokens (HTTP 401 / 422)
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const isAuthRoute =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/register');

    if (isAuthRoute) {
      return Promise.reject(error);
    }

    const isRefreshRoute = originalRequest?.url?.includes('/auth/refresh');
    const isUnauthorized = error.response && (error.response.status === 401 || error.response.status === 422);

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
