import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@monaco-editor/react', () => ({
  DiffEditor: () => <div data-testid="mock-diff-editor" />,
  default: () => <div data-testid="mock-monaco-editor" />,
}));

import { EditSuggestionCard } from '../components/ai/EditSuggestionCard.jsx';
import { MessageContent } from '../components/chat/MessageContent.jsx';
import { ProtectedRoute } from '../components/layout/ProtectedRoute.jsx';
import { ConnectionBanner } from '../components/room/ConnectionBanner.jsx';
import { ErrorBoundary } from '../components/ui/ErrorBoundary.jsx';
import { Login } from '../pages/Login.jsx';
import { useAuthStore } from '../store/authStore.js';

function ThrowingChild() {
  throw new Error('Boom in panel');
}

describe('Client component tests', () => {
  it('shows inline validation errors on Login form submit with invalid input', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
  });

  it('redirects unauthenticated users in ProtectedRoute to /login', () => {
    useAuthStore.setState({ isAuthenticated: false, isLoading: false, user: null });
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>Secret Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('renders MessageContent safely without executing or injecting HTML script tags', () => {
    const { container } = render(
      <MessageContent
        message={{
          type: 'text',
          text: 'Hello <script>window.__xss=1</script> https://example.com',
        }}
      />
    );
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(/<script>/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'https://example.com' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('hides Apply button on EditSuggestionCard for viewers', () => {
    render(
      <EditSuggestionCard
        roomId="r1"
        isViewer={true}
        edit={{
          editId: 'e1',
          filePath: 'main.js',
          startLine: 1,
          endLine: 1,
          originalText: 'a',
          newText: 'b',
          description: 'Change a to b',
          status: 'proposed',
        }}
      />
    );
    expect(screen.queryByRole('button', { name: /apply/i })).toBeNull();
  });

  it('renders ErrorBoundary fallback UI when a child throws', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary panelName="Chat">
        <ThrowingChild />
      </ErrorBoundary>
    );
    expect(screen.getByText(/Chat encountered an error/i)).toBeInTheDocument();
    spy.mockRestore();
  });

  it('renders ConnectionBanner offline and back-online states after debounce', () => {
    vi.useFakeTimers();
    const { rerender } = render(<ConnectionBanner socketStatus="reconnecting" />);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByRole('status')).toHaveTextContent(/reconnecting/i);

    rerender(<ConnectionBanner socketStatus="connected" />);
    expect(screen.getByRole('status')).toHaveTextContent(/back online/i);
    vi.useRealTimers();
  });
});
