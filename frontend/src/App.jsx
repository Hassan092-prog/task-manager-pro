// Routes. Signed-out pages sit behind GuestRoute, the workspace behind ProtectedRoute.
// Everything under /app is the Dashboard; it reads the section from the URL.
import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/Login';
import Register from './components/Register';
import Dashboard from './components/Dashboard';
import ProtectedRoute from './components/ProtectedRoute';
import GuestRoute from './components/GuestRoute';
import { applyTheme, loadLocalTheme } from './utils/theme';
import './App.css';

function App() {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Show this browser's saved appearance before any page renders
    applyTheme(loadLocalTheme());
    setLoading(false);
  }, []);

  if (loading) {
    return (
      <div className="auth-container">
        <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Loading workspace...</span>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/app/today" replace />} />

        <Route
          path="/login"
          element={
            <GuestRoute>
              <Login />
            </GuestRoute>
          }
        />

        <Route
          path="/register"
          element={
            <GuestRoute>
              <Register />
            </GuestRoute>
          }
        />

        <Route
          path="/app"
          element={<Navigate to="/app/today" replace />}
        />

        <Route
          path="/app/:section"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/app/project/:projectTag"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        {/* Unknown addresses go home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
