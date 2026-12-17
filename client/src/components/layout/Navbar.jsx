import { Code2, LayoutDashboard, LogOut, Menu, Settings, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { Button } from '../ui/Button.jsx';
import { ThemeToggle } from '../ui/ThemeToggle.jsx';
import { Container } from './Container.jsx';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuContainerRef = useRef(null);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.hash]);

  // Close mobile menu on Escape or outside click
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    const handlePointerDown = (event) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target)) {
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    try {
      await logout();
      toast.success('Signed out');
      navigate('/login');
    } catch {
      toast.error('Failed to sign out');
    }
  };

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '?';

  return (
    <header
      ref={menuContainerRef}
      className="sticky top-0 z-30 h-16 border-b border-border-default/80 bg-surface/85 backdrop-blur-md"
    >
      <Container className="flex h-full items-center justify-between gap-4">
        <Link
          to={isAuthenticated ? '/dashboard' : '/'}
          className="inline-flex shrink-0 items-center gap-2.5 text-content transition-colors hover:text-accent"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/20">
            <Code2 className="h-5 w-5 text-white" aria-hidden="true" />
          </span>
          <span className="text-lg font-semibold tracking-tight">DevDynamics</span>
        </Link>

        {/* Center nav links on md+ */}
        <nav aria-label="Section navigation" className="hidden items-center gap-6 md:flex">
          <a
            href="/#features"
            className="text-sm font-medium text-content-muted transition-colors hover:text-content"
          >
            Features
          </a>
          <a
            href="/#how-it-works"
            className="text-sm font-medium text-content-muted transition-colors hover:text-content"
          >
            How it works
          </a>
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-2.5">
          <ThemeToggle />

          <div className="hidden items-center gap-2.5 md:flex">
            {isAuthenticated && user ? (
              <>
                <Link
                  to="/dashboard"
                  className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-medium text-content-muted transition-colors hover:bg-hover hover:text-content"
                >
                  <LayoutDashboard className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>Dashboard</span>
                </Link>

                <Link
                  to="/settings"
                  title="Account settings"
                  aria-label="Account settings"
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-border-default bg-surface-2/90 pl-1.5 pr-2.5 transition-colors hover:border-accent/60 lg:pr-3"
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold text-white shadow-inner"
                    style={{ backgroundColor: user.color || '#6366f1' }}
                    aria-hidden="true"
                  >
                    {initials}
                  </span>
                  <span className="hidden max-w-[120px] truncate text-sm font-medium text-content lg:inline">
                    {user.name}
                  </span>
                  <Settings className="h-4 w-4 text-content-muted" aria-hidden="true" />
                </Link>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  aria-label="Log out"
                  leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                >
                  Logout
                </Button>
              </>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Login
                  </Button>
                </Link>
                <Link to="/register">
                  <Button variant="primary" size="sm">
                    Get Started
                  </Button>
                </Link>
              </>
            )}
          </div>

          {/* Mobile hamburger button (< md) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            title={mobileMenuOpen ? 'Close menu' : 'Menu'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-strong bg-surface text-content-muted transition-colors hover:bg-hover hover:text-content md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </Container>

      {/* Mobile dropdown (< md) */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-menu"
          className="border-b border-border-default bg-surface px-6 py-4 shadow-xl md:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
            <a
              href="/#features"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-content-muted hover:bg-hover hover:text-content"
            >
              Features
            </a>
            <a
              href="/#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-content-muted hover:bg-hover hover:text-content"
            >
              How it works
            </a>

            <div className="my-1 border-t border-border-default" />

            {isAuthenticated && user ? (
              <>
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-content hover:bg-hover"
                >
                  <LayoutDashboard className="h-5 w-5 text-accent" aria-hidden="true" />
                  <span>Dashboard</span>
                </Link>
                <Link
                  to="/settings"
                  className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-content hover:bg-hover"
                >
                  <Settings className="h-5 w-5 text-content-muted" aria-hidden="true" />
                  <span>Account Settings ({user.name})</span>
                </Link>
                <Button
                  variant="ghost"
                  size="md"
                  onClick={handleLogout}
                  className="justify-start"
                  leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                >
                  Logout
                </Button>
              </>
            ) : (
              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <Link to="/login" className="flex-1">
                  <Button variant="secondary" size="md" className="w-full">
                    Login
                  </Button>
                </Link>
                <Link to="/register" className="flex-1">
                  <Button variant="primary" size="md" className="w-full">
                    Get Started
                  </Button>
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
