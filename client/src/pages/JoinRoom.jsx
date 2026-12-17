import { ArrowLeft, KeyRound, Lock, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Navbar } from '../components/layout/Navbar.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { roomService } from '../services/room.service.js';
import { useRoomStore } from '../store/roomStore.js';
import { ROOM_LANGUAGES } from '../utils/validators.js';
import { NotFound } from './NotFound.jsx';

export function JoinRoom() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const joinRoom = useRoomStore((state) => state.joinRoom);

  const [checking, setChecking] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [roomInfo, setRoomInfo] = useState(null);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isJoining, setIsJoining] = useState(false);

  useEffect(() => {
    document.title = roomInfo?.name ? `Join ${roomInfo.name} — DevDynamics` : 'Join Room — DevDynamics';
  }, [roomInfo?.name]);

  useEffect(() => {
    let active = true;
    setChecking(true);
    setNotFound(false);
    setPasswordError('');

    async function checkAccess() {
      try {
        await roomService.getRoom(roomId);
        if (active) {
          navigate(`/room/${roomId}`, { replace: true });
        }
      } catch (error) {
        if (!active) return;
        const status = error.response?.status;
        const data = error.response?.data;

        if (status === 403 && data?.requiresJoin) {
          setRoomInfo({
            roomId,
            name: data.roomName || `Room ${roomId}`,
            language: data.language,
            isPrivate: Boolean(data.isPrivate),
            requiresPassword: Boolean(data.requiresPassword),
          });
          setChecking(false);
          return;
        }

        if (status === 404) {
          setNotFound(true);
          setChecking(false);
          return;
        }

        toast.error(data?.message || 'Unable to load room');
        navigate('/dashboard', { replace: true });
      }
    }

    checkAccess();
    return () => {
      active = false;
    };
  }, [roomId, navigate]);

  const handleJoin = async (event) => {
    event.preventDefault();
    setPasswordError('');

    if (roomInfo?.requiresPassword && !password.trim()) {
      setPasswordError('Please enter the room password');
      return;
    }

    setIsJoining(true);
    try {
      await joinRoom(roomId, password);
      toast.success(`Joined "${roomInfo?.name}"`);
      navigate(`/room/${roomId}`, { replace: true });
    } catch (error) {
      const message = error.response?.data?.message || 'Failed to join room';
      if (error.response?.status === 403) {
        setPasswordError(message);
      }
      toast.error(message);
    } finally {
      setIsJoining(false);
    }
  };

  if (notFound) {
    return <NotFound />;
  }

  const languageLabel =
    ROOM_LANGUAGES.find((l) => l.value === roomInfo?.language)?.label || roomInfo?.language;

  return (
    <div className="min-h-screen bg-app-bg text-content  ">
      <Navbar />

      <main className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-16">
        {checking ? (
          <div className="flex flex-col items-center gap-3 py-20 text-indigo-500 dark:text-indigo-400">
            <Spinner size="lg" label="Checking room access" />
            <p className="text-sm text-content-muted">Checking room details...</p>
          </div>
        ) : (
          <Card className="w-full border-border-default bg-surface p-7  ">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex items-center gap-2">
                {languageLabel && <Badge variant="violet">{languageLabel}</Badge>}
                {roomInfo?.isPrivate && (
                  <Badge variant="default">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>Private</span>
                  </Badge>
                )}
                {roomInfo?.requiresPassword && (
                  <Badge variant="amber">
                    <KeyRound className="h-3 w-3" aria-hidden="true" />
                    <span>Password required</span>
                  </Badge>
                )}
              </div>
            </div>

            <h1 className="text-xl font-bold text-content">
              Join {roomInfo?.name}
            </h1>
            <p className="mt-1.5 text-sm text-content-muted">
              Room code <span className="font-mono text-content">{roomId}</span>. You will join as
              an <span className="text-indigo-600 dark:text-indigo-300">Editor</span>.
            </p>

            <form onSubmit={handleJoin} noValidate className="mt-6 space-y-4">
              {roomInfo?.requiresPassword && (
                <Input
                  label="Room password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter room password"
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError('');
                  }}
                  error={passwordError}
                />
              )}

              <Button type="submit" size="lg" isLoading={isJoining} className="w-full">
                Join Room
              </Button>
            </form>

            <Link
              to="/dashboard"
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-content-muted hover:text-content"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </Link>
          </Card>
        )}
      </main>
    </div>
  );
}

