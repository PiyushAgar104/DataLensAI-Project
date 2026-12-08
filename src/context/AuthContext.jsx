import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  requestPasswordReset,
  resetPassword,
} from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');

  const refresh = async () => {
    try {
      setUser(await getCurrentUser());
      setConnectionError('');
    } catch (error) {
      setUser(null);
      setConnectionError(
        ['Authentication required.', 'Session is invalid or expired.'].includes(error.message)
          ? ''
          : error.message
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    connectionError,
    configured: true,
    async login(email, password, remember) {
      await loginUser(email, password, remember);
      await refresh();
    },
    async signup(name, email, password) {
      await registerUser(name, email, password);
      await refresh();
    },
    resetPassword: requestPasswordReset,
    completePasswordReset: resetPassword,
    async logout() {
      await logoutUser();
      setUser(null);
    },
  }), [connectionError, loading, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
