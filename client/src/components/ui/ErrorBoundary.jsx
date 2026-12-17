import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error(`[ErrorBoundary:${this.props.panelName || 'App'}]`, error, info);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fullPage) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-app-bg p-6 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold text-content">
            Something went wrong
          </h1>
          <p className="mt-2 max-w-md text-sm text-content-muted">
            An unexpected error occurred. You can reload the page or return to your dashboard.
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast hover:bg-accent-hover"
            >
              <RefreshCw className="h-4 w-4" />
              Reload
            </button>
            <a
              href="/dashboard"
              className="rounded-lg border border-border-strong px-4 py-2 text-sm font-medium text-content hover:bg-hover"
            >
              Go to dashboard
            </a>
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
        <AlertTriangle className="h-5 w-5 text-danger" />
        <p className="text-xs font-medium text-content">
          {this.props.panelName ? `${this.props.panelName} encountered an error` : 'Panel error'}
        </p>
        <button
          type="button"
          onClick={this.handleReset}
          className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 py-1 text-xs text-content hover:bg-hover"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </button>
      </div>
    );
  }
}
