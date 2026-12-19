import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { authService } from '../services/auth';
import { adoptAccountTheme } from '../utils/theme';
import AuthLayout from './AuthLayout';

/** Sign-in page: step 2 of 2, after the unlock page. */
const Login = () => {
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const result = await authService.login(formData);
      localStorage.setItem('access_token', result.access_token);
      if (result.refresh_token) {
        localStorage.setItem('refresh_token', result.refresh_token);
      }
      localStorage.setItem('user', JSON.stringify(result.user));
      adoptAccountTheme(result.user?.theme);
      // Back to the page that asked for the sign-in (set by ProtectedRoute)
      const from = location.state?.from;
      const destination = from ? `${from.pathname}${from.search || ''}` : '/app/today';
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || "That email and password don't match. Check them and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout lede="Sign in to see your tasks." step={{ current: 2, total: 2 }}>
      {error && (
        <div className="auth-error-banner" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            placeholder="name@example.com"
            autoComplete="email"
            className="auth-input"
            required
            autoFocus
          />
        </div>

        <div className="auth-field">
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            name="password"
            value={formData.password}
            onChange={handleChange}
            autoComplete="current-password"
            className="auth-input"
            required
          />
        </div>

        <button type="submit" disabled={loading} className="auth-submit-btn">
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Login;
