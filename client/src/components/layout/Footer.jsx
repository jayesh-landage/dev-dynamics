import { Code2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { Container } from './Container.jsx';

export function Footer() {
  const { isAuthenticated } = useAuth();

  return (
    <footer className="border-t border-border-default bg-surface/60">
      <Container className="py-12">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              to={isAuthenticated ? '/dashboard' : '/'}
              className="inline-flex items-center gap-2.5 text-content transition-colors hover:text-accent"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-sm shadow-indigo-500/20">
                <Code2 className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <span className="text-base font-semibold tracking-tight">DevDynamics</span>
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-content-muted">
              Real-time collaborative engineering workspaces with CRDT editing, sandboxed execution,
              shared debugging, and RAG AI assistance.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-content">Product</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-content-muted">
              <li>
                <a href="/#features" className="transition-colors hover:text-content">
                  Features
                </a>
              </li>
              <li>
                <a href="/#how-it-works" className="transition-colors hover:text-content">
                  How it works
                </a>
              </li>
              <li>
                <Link to="/dashboard" className="transition-colors hover:text-content">
                  Workspaces
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-content">
              Platform
            </h3>
            <ul className="mt-3 space-y-2.5 text-sm text-content-muted">
              <li>
                <a href="/#features" className="transition-colors hover:text-content">
                  Live CRDT Editing
                </a>
              </li>
              <li>
                <a href="/#features" className="transition-colors hover:text-content">
                  In-Browser Run &amp; Debug
                </a>
              </li>
              <li>
                <a href="/#features" className="transition-colors hover:text-content">
                  Cited AI Assistant
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-content">Account</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-content-muted">
              {isAuthenticated ? (
                <>
                  <li>
                    <Link to="/dashboard" className="transition-colors hover:text-content">
                      Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link to="/settings" className="transition-colors hover:text-content">
                      Profile Settings
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link to="/login" className="transition-colors hover:text-content">
                      Login
                    </Link>
                  </li>
                  <li>
                    <Link to="/register" className="transition-colors hover:text-content">
                      Get Started
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border-default pt-6 text-xs text-content-muted sm:flex-row">
          <p>&copy; {new Date().getFullYear()} DevDynamics. Code together. In real time.</p>
          <p>Built with React, Yjs, Monaco, Socket.IO &amp; MongoDB</p>
        </div>
      </Container>
    </footer>
  );
}
