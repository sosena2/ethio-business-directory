import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { Navbar } from './components/shared/index.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { BusinessDetail } from './pages/BusinessDetail.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { ListingsPage } from './pages/ListingsPage.jsx';
import { Login } from './pages/Login.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { Reports } from './pages/Reports.jsx';
import { SubmissionsPage } from './pages/SubmissionsPage.jsx';

export function App() {
  const location = useLocation();
  const isAuthPage = location.pathname === '/login';

  return (
    <AuthProvider>
      <div className="app-shell">
        {!isAuthPage && <Navbar />}
        <main className="main-content">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/listings" element={<ListingsPage />} />
            <Route path="/business/:id" element={<BusinessDetail />} />
            <Route path="/login" element={<Login />} />
            <Route
              path="/register"
              element={
                <ProtectedRoute>
                  <RegisterPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/submissions"
              element={
                <ProtectedRoute>
                  <SubmissionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute>
                  <Reports />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        {!isAuthPage && (
          <footer className="footer">
            Ethiopian Business Directory &middot; Map, Listings &amp; Report Dashboard
          </footer>
        )}
      </div>
    </AuthProvider>
  );
}

export default App;
