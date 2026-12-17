import { ArrowLeft, ShieldX } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '../components/layout/Navbar.jsx';
import { Button } from '../components/ui/Button.jsx';

export function NoAccess({
  title = 'Access Denied',
  description = 'You do not have permission to view this workspace or resource.',
}) {
  useEffect(() => {
    document.title = 'Access Denied — DevDynamics';
  }, []);

  return (
    <div className="min-h-screen bg-app-bg text-content  ">
      <Navbar />
      <main className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-24 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-500">
          <ShieldX className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-content">{title}</h1>
        <p className="mt-2 text-sm text-content-muted">{description}</p>
        <div className="mt-6 flex items-center gap-3">
          <Link to="/dashboard">
            <Button variant="primary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </Button>
          </Link>
        </div>
      </main>
    </div>
  );
}
