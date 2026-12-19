import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { authService } from '../services/auth';

/** Pages that need an account: otherwise go to sign-in, remembering where they were headed. */
const ProtectedRoute = ({ children }) => {
  const location = useLocation();
  const isAuthed = authService.isAuthenticated();

  if (!isAuthed) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

export default ProtectedRoute;
