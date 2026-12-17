import {
  AlertTriangle,
  Clock,
  FolderCode,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { Container } from '../components/layout/Container.jsx';
import { Footer } from '../components/layout/Footer.jsx';
import { Navbar } from '../components/layout/Navbar.jsx';
import { CreateRoomModal } from '../components/room/CreateRoomModal.jsx';
import { JoinRoomModal } from '../components/room/JoinRoomModal.jsx';
import { RoomCard } from '../components/room/RoomCard.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useRoomStore } from '../store/roomStore.js';

const RECENT_ROOMS_KEY = 'devdynamics_recent_rooms';

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'owned', label: 'Owned by me' },
  { id: 'shared', label: 'Shared with me' },
  { id: 'favorites', label: 'Favorites' },
];

const SORT_OPTIONS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'created', label: 'Newest created' },
  { value: 'name', label: 'Name (A-Z)' },
];

function loadRecentRooms() {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function RoomGridSkeleton() {
  return (
    <div
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
      aria-label="Loading rooms"
    >
      {[1, 2, 3, 4].map((item) => (
        <div
          key={item}
          className="flex h-52 animate-pulse flex-col justify-between rounded-2xl border border-border-default bg-surface p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <div className="h-5 w-20 rounded-full bg-surface-2" />
              <div className="flex gap-1.5">
                <div className="h-9 w-9 rounded-lg bg-surface-2" />
                <div className="h-9 w-9 rounded-lg bg-surface-2" />
              </div>
            </div>
            <div className="mt-4 h-5 w-2/3 rounded bg-surface-2" />
            <div className="mt-2 h-4 w-full rounded bg-surface-2" />
          </div>
          <div className="flex items-center justify-between border-t border-border-default pt-4">
            <div className="h-4 w-24 rounded bg-surface-2" />
            <div className="h-5 w-16 rounded-full bg-surface-2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const rooms = useRoomStore((state) => state.rooms);
  const hasMoreRooms = useRoomStore((state) => state.hasMoreRooms);
  const roomsPage = useRoomStore((state) => state.roomsPage);
  const isLoadingRooms = useRoomStore((state) => state.isLoadingRooms);
  const fetchRooms = useRoomStore((state) => state.fetchRooms);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('updated');
  const [loadError, setLoadError] = useState(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  const recentRooms = useMemo(() => loadRecentRooms(), []);

  useEffect(() => {
    document.title = 'Dashboard — DevDynamics';
  }, []);

  const runFetch = useCallback(
    async ({ page = 1, append = false } = {}) => {
      setLoadError(null);
      try {
        await fetchRooms({ search, filter, sort, page, append });
      } catch (error) {
        if (!error.response || error.response.status >= 500) {
          setLoadError('Server unreachable. Check your connection and try again.');
        } else {
          toast.error(error.response?.data?.message || 'Failed to load rooms');
        }
      }
    },
    [search, filter, sort, fetchRooms]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      runFetch({ page: 1, append: false });
    }, 200);
    return () => clearTimeout(timer);
  }, [runFetch]);

  const handleLoadMore = async () => {
    setIsLoadingMore(true);
    try {
      await runFetch({ page: roomsPage + 1, append: true });
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-app-bg text-content">
      <Navbar />

      <main className="flex-1 py-10">
        <Container>
          {/* Header row */}
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-content lg:text-4xl">
                Your rooms
              </h1>
              <p className="mt-1.5 text-base text-content-muted">
                Welcome back, <span className="font-medium text-content">{user?.name}</span>.
                Manage your workspaces or join a teammate&apos;s room.
              </p>
            </div>

            <div className="flex w-full items-center gap-3 sm:w-auto">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setJoinModalOpen(true)}
                className="flex-1 sm:flex-initial"
                leftIcon={<Link2 className="h-4 w-4" aria-hidden="true" />}
              >
                Join Room
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => setCreateModalOpen(true)}
                className="flex-1 sm:flex-initial"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Create Room
              </Button>
            </div>
          </div>

          {/* Recent rooms quick strip */}
          {recentRooms.length > 0 && !search.trim() && filter === 'all' && (
            <section className="mb-8" aria-label="Recent rooms">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-content-muted">
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>Recent rooms</span>
              </div>
              <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
                {recentRooms.map((item) => (
                  <Link
                    key={item.roomId}
                    to={`/room/${item.roomId}`}
                    className="inline-flex shrink-0 snap-start items-center gap-2.5 rounded-xl border border-border-default bg-surface px-4 py-2.5 text-sm font-medium text-content transition-colors hover:border-accent/50 hover:text-accent"
                  >
                    <span className="max-w-[180px] truncate">{item.name}</span>
                    {item.language && <Badge variant="violet">{item.language}</Badge>}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Toolbar row */}
          <div className="mb-8 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="flex h-10 items-center gap-1 overflow-x-auto rounded-xl border border-border-default bg-surface p-1"
              role="tablist"
              aria-label="Filter rooms"
            >
              {FILTER_TABS.map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-accent text-accent-contrast'
                        : 'text-content-muted hover:bg-hover hover:text-content'
                    }`}
                  >
                    {tab.id === 'favorites' && <Star className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <search className="relative flex-1 sm:w-72">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-content-subtle"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search your rooms..."
                  aria-label="Search rooms by name"
                  spellCheck={false}
                  className="h-10 w-full rounded-xl border border-border-default bg-surface pl-10 pr-4 text-sm text-content placeholder:text-content-subtle hover:border-border-strong focus:border-accent"
                />
              </search>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sort rooms"
                className="h-10 rounded-xl border border-border-default bg-surface px-3.5 text-sm font-medium text-content-muted hover:border-border-strong focus:border-accent"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loadError ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/5 px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-danger">
                <AlertTriangle className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-content">Server unreachable</h2>
              <p className="mt-1.5 max-w-md text-sm text-content-muted">{loadError}</p>
              <Button
                variant="secondary"
                size="md"
                className="mt-6"
                onClick={() => runFetch({ page: 1, append: false })}
                leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              >
                Retry
              </Button>
            </div>
          ) : isLoadingRooms && !isLoadingMore ? (
            <RoomGridSkeleton />
          ) : rooms.length === 0 ? (
            <EmptyState
              icon={FolderCode}
              title={
                search.trim()
                  ? 'No matching rooms'
                  : filter === 'favorites'
                    ? 'No favorite rooms yet'
                    : 'No rooms yet'
              }
              description={
                search.trim()
                  ? `No rooms matched "${search.trim()}". Try another search or create a new room.`
                  : filter === 'favorites'
                    ? 'Star any room card to pin it to your favorites.'
                    : 'Create your first collaborative coding room or join an existing workspace using a code or invite link.'
              }
              action={
                !search.trim() &&
                filter === 'all' && (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => setJoinModalOpen(true)}
                      leftIcon={<Link2 className="h-4 w-4" aria-hidden="true" />}
                    >
                      Join Room
                    </Button>
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => setCreateModalOpen(true)}
                      leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    >
                      Create Room
                    </Button>
                  </div>
                )
              }
            />
          ) : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {rooms.map((room) => (
                  <RoomCard key={room.roomId} room={room} />
                ))}
              </div>

              {hasMoreRooms && (
                <div className="mt-10 flex justify-center">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={handleLoadMore}
                    isLoading={isLoadingMore}
                  >
                    Load more rooms
                  </Button>
                </div>
              )}
            </>
          )}
        </Container>
      </main>

      <Footer />

      <CreateRoomModal isOpen={createModalOpen} onClose={() => setCreateModalOpen(false)} />
      <JoinRoomModal isOpen={joinModalOpen} onClose={() => setJoinModalOpen(false)} />
    </div>
  );
}
