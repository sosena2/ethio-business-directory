import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { LoadingState } from './shared/index.js';

/**
 * Route guard ensuring the user is signed in before viewing protected pages.
 */
export function ProtectedRoute({ children }) {
  const auth = useAuth();
  const location = useLocation();

  if (!auth || auth.isLoading) {
    return <LoadingState label="Checking your session..." count={1} />;
  }

  if (!auth.isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

export default ProtectedRoute;
