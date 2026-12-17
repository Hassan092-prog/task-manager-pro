import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authService } from '../services/auth';
import { adoptAccountTheme } from '../utils/theme';
import AuthLayout from './AuthLayout';

const Register = ({ onRegister, switchToLogin }) => {
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: ''
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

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

    if (formData.password.length < 6) {
      setError('Password must contain at least 6 characters.');
      setLoading(false);
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match.');
      setLoading(false);
      return;
    }

    try {
      const { confirmPassword: _confirmPassword, ...registerData } = formData;
      const result = await authService.register(registerData);
      localStorage.setItem('access_token', result.access_token);
      if (result.refresh_token) {
        localStorage.setItem('refresh_token', result.refresh_token);
      }
      localStorage.setItem('user', JSON.stringify(result.user));
      adoptAccountTheme(result.user?.theme);
      if (onRegister) onRegister(result.user);
      navigate('/app/today', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout lede="Create your account to start planning your days.">
      {error && (
        <div className="auth-error-banner" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="register-username">Username</label>
          <input
            id="register-username"
            type="text"
            name="username"
            value={formData.username}
            onChange={handleChange}
            placeholder="hassan"
            autoComplete="username"
            className="auth-input"
            required
            autoFocus
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-email">Email</label>
          <input
            id="register-email"
            type="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            placeholder="name@example.com"
            autoComplete="email"
            className="auth-input"
            required
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-password">Password</label>
          <input
            id="register-password"
            type="password"
            name="password"
            value={formData.password}
            onChange={handleChange}
            placeholder="At least 6 characters"
            autoComplete="new-password"
            className="auth-input"
            required
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-confirmPassword">Confirm password</label>
          <input
            id="register-confirmPassword"
            type="password"
            name="confirmPassword"
            value={formData.confirmPassword}
            onChange={handleChange}
            autoComplete="new-password"
            className="auth-input"
            required
          />
        </div>

        <button type="submit" disabled={loading} className="auth-submit-btn">
          {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="auth-switch-text">
        Already have an account?
        {switchToLogin ? (
          <button type="button" onClick={switchToLogin} className="auth-switch-btn">
            Sign in
          </button>
        ) : (
          <Link to="/login" className="auth-switch-btn">
            Sign in
          </Link>
        )}
      </p>
    </AuthLayout>
  );
};

export default Register;
