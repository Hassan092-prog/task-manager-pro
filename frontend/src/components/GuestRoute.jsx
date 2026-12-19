import React from 'react';
import { Navigate } from 'react-router-dom';
import { authService } from '../services/auth';

/** Sign-in and registration pages: someone already signed in goes straight to Today. */
const GuestRoute = ({ children }) => {
  const isAuthed = authService.isAuthenticated();

  if (isAuthed) {
    return <Navigate to="/app/today" replace />;
  }

  return children;
};

export default GuestRoute;
