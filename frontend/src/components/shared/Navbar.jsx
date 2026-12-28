import { useState } from 'react';
import { LogOut, Menu, User, X } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/listings', label: 'Map & Listings' },
  { to: '/submissions', label: 'Submissions' },
  { to: '/reports', label: 'Dashboard' },
];

/**
 * Sticky top navigation bar matching the Ethiopian Directory prototype header
 * with authentication state actions.
 */
export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const auth = useAuth();

  return (
    <header className="navbar">
      <div className="eth-tricolor-bar" aria-hidden="true" />
      <div className="navbar-inner">
        <Link to="/" className="brand" onClick={() => setMenuOpen(false)}>
          <span>Ethiopian Directory</span>
        </Link>

        <nav className="nav-links" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="nav-actions">
          <div className="nav-actions-desktop" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {auth?.isAuthenticated ? (
              <>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.8125rem',
                    color: '#374151',
                    fontWeight: 600,
                    padding: '0.35rem 0.65rem',
                    borderRadius: '9999px',
                    backgroundColor: '#f3f4f6',
                  }}
                >
                  <User size={13} aria-hidden="true" />
                  {auth.user.username}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => auth.logout()}
                >
                  <LogOut size={14} aria-hidden="true" />
                  Sign Out
                </button>
              </>
            ) : (
              <Link to="/login" className="btn btn-secondary btn-sm">
                Sign In
              </Link>
            )}
            <Link to="/register" className="btn btn-primary btn-sm">
              Register Business
            </Link>
          </div>

          <button
            type="button"
            className="nav-mobile-toggle"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="nav-mobile-drawer open">
          <nav aria-label="Mobile navigation" className="stack-sm">
            {NAV_ITEMS.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  isActive ? 'nav-link active' : 'nav-link'
                }
              >
                {label}
              </NavLink>
            ))}
            {auth?.isAuthenticated ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-full"
                onClick={() => {
                  auth.logout();
                  setMenuOpen(false);
                }}
              >
                Sign Out ({auth.user.username})
              </button>
            ) : (
              <Link
                to="/login"
                className="btn btn-secondary btn-sm btn-full"
                onClick={() => setMenuOpen(false)}
              >
                Sign In
              </Link>
            )}
            <Link
              to="/register"
              className="btn btn-primary btn-sm btn-full"
              onClick={() => setMenuOpen(false)}
            >
              Register Business
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}

export default Navbar;
