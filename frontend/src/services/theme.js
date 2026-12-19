import api from './api';

// The appearance saved on the account (hooks/useTheme.js decides when to call these).
export const themeService = {
  // The theme saved on the account, or null if it was never set
  get: async () => {
    const response = await api.get('/auth/theme');
    return response.data.theme;
  },

  save: async (settings) => {
    const response = await api.put('/auth/theme', { mode: settings.mode, color: settings.color });
    return response.data.theme;
  },
};
