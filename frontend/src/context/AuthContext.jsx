import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getAuthTokens,
  getCurrentUser,
  loginUser,
  logoutUser,
} from '../services/api.js';

export const AuthContext = createContext(null);

/**
 * Provides authenticated user state, role checks, and sign-in/out actions.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getAuthTokens().access));

  const refreshUser = useCallback(async () => {
    const { access } = getAuthTokens();
    if (!access) {
      setUser(null);
      setIsLoading(false);
      return null;
    }

    setIsLoading(true);
    try {
      const profile = await getCurrentUser();
      setUser(profile);
      return profile;
    } catch {
      logoutUser();
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getAuthTokens().access) {
      refreshUser();
    }
  }, [refreshUser]);

  const login = useCallback(async (credentials) => {
    const profile = await loginUser(credentials);
    setUser(profile);
    return profile;
  }, []);

  const logout = useCallback(() => {
    logoutUser();
    setUser(null);
  }, []);

  const isAuthenticated = Boolean(user);
  const isAdmin = Boolean(user && (user.role === 'admin' || user.is_staff));

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isAdmin,
        isLoading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
