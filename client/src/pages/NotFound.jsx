import { ArrowLeft, Code2 } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../components/ui/Card.jsx';

export function NotFound() {
  useEffect(() => {
    document.title = 'Page Not Found — DevDynamics';
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-app-bg px-4 text-content  ">
      <Card className="w-full max-w-md border-border-default bg-surface text-center  ">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
          <Code2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
          404
        </p>
        <h1 className="mt-2 text-2xl font-bold text-content">Page not found</h1>
        <p className="mt-2 text-sm text-content-muted">
          The page you are looking for doesn&apos;t exist or has been moved.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to home</span>
        </Link>
      </Card>
    </main>
  );
}
