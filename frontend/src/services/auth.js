import api from './api';
import { clearOfflineStorage } from './offlineSync';

// Account calls and the session kept in localStorage (access_token, refresh_token, user).
export const authService = {
  register: async (userData) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  },

  login: async (credentials) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },

  logout: () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    // A theme change not yet saved belongs to this account, not the next one
    localStorage.removeItem('theme-pending');
    clearOfflineStorage();
  },

  getCurrentUser: () => {
    try {
      const userStr = localStorage.getItem('user');
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      localStorage.removeItem('user');
      return null;
    }
  },

  isAuthenticated: () => {
    return !!localStorage.getItem('access_token');
  }
};
