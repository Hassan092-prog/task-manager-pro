// Where the API lives. Docker builds set VITE_API_BASE_URL=/api (same origin, nginx
// proxies it to the backend); `npm run dev` falls back to port 5001 on this host.
const getDefaultApiUrl = () => {
  if (typeof window !== 'undefined' && window.location.origin) {
    // Vite dev server: the backend runs separately on port 5001
    if (window.location.port === '5173' || window.location.port === '3000') {
      return `http://${window.location.hostname}:5001/api`;
    }
    // Behind nginx the API is on the same origin
    return '/api';
  }
  return 'http://localhost:5001/api';
};

// Accept the address with or without a trailing slash or /api
const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || getDefaultApiUrl();
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '').endsWith('/api')
  ? rawBaseUrl.replace(/\/+$/, '')
  : `${rawBaseUrl.replace(/\/+$/, '')}/api`;
