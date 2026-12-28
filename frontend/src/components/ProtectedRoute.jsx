import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { ErrorState, LoadingState } from './shared/index.js';

/**
 * Route guard enforcing authentication and optional administrator role access.
 */
export function ProtectedRoute({ children, requireAdmin = false }) {
  const auth = useAuth();
  const location = useLocation();

  if (!auth || auth.isLoading) {
    return <LoadingState label="Checking your session..." count={1} />;
  }

  if (!auth.isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requireAdmin && !auth.isAdmin) {
    return (
      <ErrorState
        title="Administrator access required"
        description="Your account does not have permission to view directory analytics and exports."
      />
    );
  }

  return children;
}

export default ProtectedRoute;
