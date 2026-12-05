const getDefaultApiUrl = () => {
  if (typeof window !== 'undefined' && window.location.origin) {
    // If running in development (e.g. Vite on :5173 or :3000), default to port 5001
    if (window.location.port === '5173' || window.location.port === '3000') {
      return `http://${window.location.hostname}:5001/api`;
    }
    // In production behind Nginx reverse-proxy, use same-origin relative /api
    return '/api';
  }
  return 'http://localhost:5001/api';
};

const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || getDefaultApiUrl();
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '').endsWith('/api')
  ? rawBaseUrl.replace(/\/+$/, '')
  : `${rawBaseUrl.replace(/\/+$/, '')}/api`;
