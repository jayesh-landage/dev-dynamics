import { useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { GuestRoute, ProtectedRoute } from './components/layout/ProtectedRoute.jsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.jsx';
import { useAuth } from './hooks/useAuth.js';
import { useSocket } from './hooks/useSocket.js';
import { Dashboard } from './pages/Dashboard.jsx';
import { JoinRoom } from './pages/JoinRoom.jsx';
import { Landing } from './pages/Landing.jsx';
import { Login } from './pages/Login.jsx';
import { NoAccess } from './pages/NoAccess.jsx';
import { NotFound } from './pages/NotFound.jsx';
import { ProfileSettings } from './pages/ProfileSettings.jsx';
import { Register } from './pages/Register.jsx';
import { RoomPage } from './pages/RoomPage.jsx';

export function App() {
  const { restoreSession } = useAuth();
  useSocket();

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  return (
    <ErrorBoundary fullPage panelName="Application">
      <BrowserRouter>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: 'rgb(var(--bg-elevated))',
              color: 'rgb(var(--text))',
              border: '1px solid rgb(var(--border))',
            },
          }}
        />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/no-access" element={<NoAccess />} />

          <Route element={<GuestRoute />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/settings" element={<ProfileSettings />} />
            <Route path="/join/:roomId" element={<JoinRoom />} />
            <Route path="/room/:roomId" element={<RoomPage />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
