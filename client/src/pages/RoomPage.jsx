import {
  Activity,
  ArrowLeft,
  Bot,
  Command,
  Eye,
  FolderTree,
  HelpCircle,
  History,
  LogOut,
  MessageSquare,
  PanelRight,
  Settings,
  Share2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ActivityPanel } from '../components/activity/ActivityPanel.jsx';
import { AIPanel } from '../components/ai/AIPanel.jsx';
import { ChatPanel } from '../components/chat/ChatPanel.jsx';
import { UnreadBadge } from '../components/chat/UnreadBadge.jsx';
import { EditorPane } from '../components/editor/EditorPane.jsx';
import { FileExplorer } from '../components/explorer/FileExplorer.jsx';
import { HistoryPanel } from '../components/history/HistoryPanel.jsx';
import { ConnectionBanner } from '../components/room/ConnectionBanner.jsx';
import { ParticipantsList } from '../components/room/ParticipantsList.jsx';
import { RoomSettingsModal } from '../components/room/RoomSettingsModal.jsx';
import { ShareDialog } from '../components/room/ShareDialog.jsx';
import { BottomPanel } from '../components/run/BottomPanel.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { CommandPalette } from '../components/ui/CommandPalette.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { ErrorBoundary } from '../components/ui/ErrorBoundary.jsx';
import { ShortcutsModal } from '../components/ui/ShortcutsModal.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { ThemeToggle } from '../components/ui/ThemeToggle.jsx';
import { Tooltip } from '../components/ui/Tooltip.jsx';
import { useAI } from '../hooks/useAI.js';
import { useBreakpoints } from '../hooks/useBreakpoints.js';
import { useDebug } from '../hooks/useDebug.js';
import { usePresence } from '../hooks/usePresence.js';
import { useRag } from '../hooks/useRag.js';
import { useRoom } from '../hooks/useRoom.js';
import { useRun } from '../hooks/useRun.js';
import { useAIStore } from '../store/aiStore.js';
import { useChatStore } from '../store/chatStore.js';
import { useDebugStore } from '../store/debugStore.js';
import { useFileStore } from '../store/fileStore.js';
import { useRoomStore } from '../store/roomStore.js';
import { useRunStore } from '../store/runStore.js';
import { useThemeStore } from '../store/themeStore.js';
import { getActiveEditorInstance } from '../utils/editorBridge.js';
import { ROOM_LANGUAGES } from '../utils/validators.js';
import { NotFound } from './NotFound.jsx';

const RECENT_ROOMS_KEY = 'devdynamics_recent_rooms';

function recordRecentRoom(room) {
  if (!room?.roomId) return;
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const filtered = Array.isArray(list)
      ? list.filter((item) => item.roomId !== room.roomId)
      : [];
    filtered.unshift({
      roomId: room.roomId,
      name: room.name,
      language: room.language,
      visitedAt: Date.now(),
    });
    localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(filtered.slice(0, 5)));
  } catch {
    // Ignore storage errors
  }
}

export function RoomPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();

  const { room, isLoading, notFound, socketStatus } = useRoom(roomId);
  const { onlineUsers } = usePresence();
  useRag(roomId);
  useAI(roomId);
  const leaveRoom = useRoomStore((state) => state.leaveRoom);
  const unreadCount = useChatStore((state) => state.unreadCount);
  const setChatTabActive = useChatStore((state) => state.setChatTabActive);

  const [rightTab, setRightTab] = useState('participants');

  useEffect(() => {
    setChatTabActive(rightTab === 'chat');
  }, [rightTab, setChatTabActive]);

  useEffect(() => {
    useAIStore.getState().setRequestOpenAITab(() => setRightTab('ai'));
    return () => useAIStore.getState().setRequestOpenAITab(null);
  }, []);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isBottomCollapsed, setIsBottomCollapsed] = useState(false);
  const [ydoc, setYdoc] = useState(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState('commands');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState(null); // null | 'files' | 'sidebar'
  const [smallScreenDismissed, setSmallScreenDismissed] = useState(false);

  const files = useFileStore((state) => state.files);
  const openFile = useFileStore((state) => state.openFile);
  const cycleTheme = useThemeStore((state) => state.cycleTheme);

  const bottomPanelRef = useRef(null);
  const isDebugRecording = useDebugStore((state) => state.isRecording);

  useEffect(() => {
    if (room) {
      document.title = `${room.name} — DevDynamics`;
      recordRecentRoom(room);
    }
  }, [room]);

  const { isRunning, executeActiveFile, shareErrorInChat } = useRun(roomId, {
    ydoc,
    onOpenOutput: () => {
      bottomPanelRef.current?.expand();
      setIsBottomCollapsed(false);
    },
  });

  const breakpointsApi = useBreakpoints(ydoc, room?.myRole === 'viewer');
  const debug = useDebug(roomId, ydoc, {
    onOpenDebugger: () => {
      useRunStore.getState().setBottomTab('debugger');
      bottomPanelRef.current?.expand();
      setIsBottomCollapsed(false);
    },
    onOpenAI: () => setRightTab('ai'),
  });

  // Debugger keyboard shortcuts when focus is in the editor or debugger panel
  useEffect(() => {
    const handleDebugKeys = (e) => {
      const target = e.target;
      const inWorkspace =
        target?.closest?.('.monaco-editor') || target?.closest?.('[data-debug-workspace]');
      if (!inWorkspace) return;

      if (e.key === 'F5' && !e.shiftKey) {
        e.preventDefault();
        if (room?.myRole !== 'viewer') debug.startOrContinue();
      } else if (e.key === 'F5' && e.shiftKey) {
        e.preventDefault();
        debug.stopDebug();
      } else if (e.key === 'F9') {
        e.preventDefault();
        const fileId = useFileStore.getState().activeFileId;
        const line = getActiveEditorInstance()?.editor?.getPosition()?.lineNumber;
        if (fileId && line && room?.myRole !== 'viewer') {
          breakpointsApi.toggleBreakpoint(fileId, line);
        }
      } else if (e.key === 'F10') {
        e.preventDefault();
        debug.stepOver();
      } else if ((e.key === 'F11' && !e.shiftKey) || (e.altKey && e.shiftKey && e.key.toLowerCase() === 'i')) {
        e.preventDefault();
        debug.stepInto();
      } else if ((e.key === 'F11' && e.shiftKey) || (e.altKey && e.shiftKey && e.key.toLowerCase() === 'o')) {
        e.preventDefault();
        debug.stepOut();
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        debug.stepBack();
      }
    };

    window.addEventListener('keydown', handleDebugKeys);
    return () => window.removeEventListener('keydown', handleDebugKeys);
  }, [room?.myRole, debug, breakpointsApi]);

  // Global Command Palette (Ctrl/Cmd+K, Ctrl/Cmd+P) & Shortcuts Modal (?)
  useEffect(() => {
    const handleGlobalKeys = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteMode('commands');
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (mod && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPaletteMode('files');
        setPaletteOpen(true);
        return;
      }
      if (e.key === '?' && !mod && !e.altKey) {
        const target = e.target;
        const isTyping =
          target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT' ||
          target?.isContentEditable ||
          target?.closest?.('.monaco-editor');
        if (!isTyping) {
          e.preventDefault();
          setShortcutsOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);

  const toggleBottomPanel = () => {
    const panel = bottomPanelRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) {
      panel.expand();
    } else {
      panel.collapse();
    }
  };

  const paletteActions = useMemo(
    () => [
      {
        id: 'run-file',
        label: 'Run active file',
        shortcut: 'Ctrl+Enter',
        onSelect: () => executeActiveFile?.(),
      },
      {
        id: 'debug-start',
        label: 'Start / Continue Debugging',
        shortcut: 'F5',
        onSelect: () => {
          if (room?.myRole !== 'viewer') debug.startOrContinue();
        },
      },
      {
        id: 'toggle-bottom',
        label: 'Toggle bottom panel (Output / Debugger)',
        onSelect: toggleBottomPanel,
      },
      {
        id: 'tab-participants',
        label: 'Show Participants panel',
        onSelect: () => setRightTab('participants'),
      },
      {
        id: 'tab-chat',
        label: 'Show Chat panel',
        onSelect: () => setRightTab('chat'),
      },
      {
        id: 'tab-ai',
        label: 'Show AI Assistant panel',
        onSelect: () => setRightTab('ai'),
      },
      {
        id: 'tab-history',
        label: 'Show Version History panel',
        onSelect: () => setRightTab('history'),
      },
      {
        id: 'tab-activity',
        label: 'Show Activity Log panel',
        onSelect: () => setRightTab('activity'),
      },
      {
        id: 'open-share',
        label: 'Share room invite link',
        onSelect: () => setShareOpen(true),
      },
      ...(room?.myRole === 'owner'
        ? [
            {
              id: 'open-settings',
              label: 'Open room settings',
              onSelect: () => setSettingsOpen(true),
            },
          ]
        : []),
      {
        id: 'toggle-theme',
        label: 'Cycle app theme (System / Dark / Light)',
        onSelect: () => cycleTheme(),
      },
      {
        id: 'open-shortcuts',
        label: 'Show keyboard shortcuts',
        shortcut: '?',
        onSelect: () => setShortcutsOpen(true),
      },
      {
        id: 'go-dashboard',
        label: 'Go to Dashboard',
        onSelect: () => navigate('/dashboard'),
      },
      {
        id: 'go-profile',
        label: 'Open Account Settings',
        onSelect: () => navigate('/settings'),
      },
    ],
    [executeActiveFile, room?.myRole, debug, cycleTheme, navigate]
  );

  if (notFound) {
    return <NotFound />;
  }

  if (isLoading || !room) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-app-bg text-indigo-600  dark:text-indigo-400">
        <Spinner size="lg" label="Loading workspace" />
        <p className="text-sm text-content-muted">Loading workspace...</p>
      </div>
    );
  }

  const isOwner = room.myRole === 'owner';
  const isViewer = room.myRole === 'viewer';
  const languageLabel =
    ROOM_LANGUAGES.find((l) => l.value === room.language)?.label || room.language;

  const handleConfirmLeave = async () => {
    setIsLeaving(true);
    try {
      await leaveRoom(room.roomId);
      setLeaveConfirmOpen(false);
      toast.success(`Left "${room.name}"`);
      navigate('/dashboard', { replace: true });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to leave room');
    } finally {
      setIsLeaving(false);
    }
  };

  const visibleAvatars = onlineUsers.slice(0, 4);
  const extraOnlineCount = Math.max(0, onlineUsers.length - visibleAvatars.length);

  const rightTabs = [
    { id: 'participants', label: 'Participants', icon: Users },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'ai', label: 'AI', icon: Bot },
    { id: 'history', label: 'History', icon: History },
    { id: 'activity', label: 'Activity', icon: Activity },
  ];

  const renderRightSidebarContent = () => (
    <>
      <div
        role="tablist"
        aria-label="Room sidebar tabs"
        className="flex overflow-x-auto border-b border-border-default bg-surface-2/80"
      >
        {rightTabs.map(({ id, label, icon: Icon }) => {
          const selected = rightTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setRightTab(id)}
              className={`flex shrink-0 items-center justify-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                selected
                  ? 'border-indigo-500 bg-surface text-content  '
                  : 'border-transparent text-content-muted hover:text-content'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
              {id === 'chat' && <UnreadBadge count={unreadCount} />}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {rightTab === 'participants' && (
          <ErrorBoundary panelName="Participants">
            <ParticipantsList room={room} />
          </ErrorBoundary>
        )}
        <div className={rightTab === 'chat' ? 'h-full' : 'hidden'}>
          <ErrorBoundary panelName="Chat">
            <ChatPanel room={room} />
          </ErrorBoundary>
        </div>
        {rightTab === 'ai' && (
          <ErrorBoundary panelName="AI Assistant">
            <AIPanel room={room} />
          </ErrorBoundary>
        )}
        {rightTab === 'history' && (
          <ErrorBoundary panelName="Version History">
            <HistoryPanel room={room} ydoc={ydoc} />
          </ErrorBoundary>
        )}
        {rightTab === 'activity' && (
          <ErrorBoundary panelName="Activity Log">
            <ActivityPanel room={room} />
          </ErrorBoundary>
        )}
      </div>
    </>
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-app-bg text-content  ">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border-default bg-surface px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Tooltip content="Back to Dashboard" position="bottom">
            <Link
              to="/dashboard"
              aria-label="Back to Dashboard"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-default bg-surface-2 text-content-muted transition-colors hover:bg-hover hover:text-content     "
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Tooltip>

          {/* Mobile / Tablet drawer toggles (<1024px) */}
          <button
            type="button"
            onClick={() => setMobileDrawer((prev) => (prev === 'files' ? null : 'files'))}
            aria-label="Toggle files drawer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-default bg-surface-2 text-content-muted hover:bg-hover     lg:hidden"
          >
            <FolderTree className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-semibold text-content sm:text-base">
              {room.name}
            </h1>
            <Badge variant="violet" className="hidden sm:inline-flex">
              {languageLabel}
            </Badge>
            {isViewer && (
              <Badge variant="default">
                <Eye className="h-3 w-3" aria-hidden="true" />
                <span>View only</span>
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <div
            className="hidden items-center gap-1.5 rounded-full border border-border-default bg-surface-2 px-2.5 py-1 text-xs   md:inline-flex"
            title={`Realtime status: ${socketStatus}`}
          >
            {socketStatus === 'connected' ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-700 dark:text-emerald-300">Connected</span>
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                <span className="text-amber-700 dark:text-amber-300">Reconnecting...</span>
              </>
            )}
          </div>

          {visibleAvatars.length > 0 && (
            <div className="hidden items-center -space-x-2 pr-1 sm:flex" aria-label="Online users">
              {visibleAvatars.map((onlineUser) => (
                <Tooltip key={onlineUser.userId} content={onlineUser.name} position="bottom">
                  <Avatar
                    name={onlineUser.name}
                    avatar={onlineUser.avatar}
                    color={onlineUser.color}
                    size="xs"
                    isOnline
                  />
                </Tooltip>
              ))}
              {extraOnlineCount > 0 && (
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-[10px] font-semibold text-content ring-2 ring-app-bg   ">
                  +{extraOnlineCount}
                </span>
              )}
            </div>
          )}

          <Tooltip content="Command Palette (Ctrl+K)" position="bottom">
            <button
              type="button"
              onClick={() => {
                setPaletteMode('commands');
                setPaletteOpen(true);
              }}
              aria-label="Open Command Palette"
              className="hidden h-8 items-center gap-1.5 rounded-lg border border-border-default bg-surface-2 px-2 text-xs text-content-muted transition-colors hover:bg-hover     sm:inline-flex"
            >
              <Command className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Ctrl+K</span>
            </button>
          </Tooltip>

          <Tooltip content="Keyboard Shortcuts (?)" position="bottom">
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard Shortcuts"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-2 text-content-muted transition-colors hover:bg-hover    "
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </Tooltip>

          <ThemeToggle />

          <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Share</span>
          </Button>

          {isOwner && (
            <Button variant="secondary" size="sm" onClick={() => setSettingsOpen(true)}>
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Settings</span>
            </Button>
          )}

          {isOwner ? (
            <Tooltip content="Owners delete the room from Settings instead of leaving" position="bottom">
              <span>
                <Button variant="ghost" size="sm" disabled aria-label="Leave room disabled for owner">
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Leave</span>
                </Button>
              </span>
            </Tooltip>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setLeaveConfirmOpen(true)}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Leave</span>
            </Button>
          )}

          <button
            type="button"
            onClick={() => setMobileDrawer((prev) => (prev === 'sidebar' ? null : 'sidebar'))}
            aria-label="Toggle collaboration sidebar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-default bg-surface-2 text-content-muted hover:bg-hover     lg:hidden"
          >
            <PanelRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <ConnectionBanner socketStatus={socketStatus} />

      {!smallScreenDismissed && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300 md:hidden">
          <span>
            DevDynamics works best on desktop/tablet screens. Use the header icons to open Files or
            Chat.
          </span>
          <button
            type="button"
            onClick={() => setSmallScreenDismissed(true)}
            aria-label="Dismiss small screen notice"
            className="rounded p-0.5 hover:bg-amber-500/20"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="relative flex-1 overflow-hidden">
        {/* Responsive mobile/tablet slide-over drawers (<1024px) */}
        {mobileDrawer === 'files' && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="w-72 max-w-[85vw] border-r border-border-default bg-surface shadow-2xl  ">
              <ErrorBoundary panelName="File Explorer">
                <FileExplorer room={room} />
              </ErrorBoundary>
            </div>
            <div
              className="flex-1 bg-black/50"
              onClick={() => setMobileDrawer(null)}
              aria-hidden="true"
            />
          </div>
        )}

        {mobileDrawer === 'sidebar' && (
          <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
            <div
              className="flex-1 bg-black/50"
              onClick={() => setMobileDrawer(null)}
              aria-hidden="true"
            />
            <div className="flex w-80 max-w-[90vw] flex-col border-l border-border-default bg-surface shadow-2xl  ">
              {renderRightSidebarContent()}
            </div>
          </div>
        )}

        <PanelGroup direction="vertical" autoSaveId="devdynamics-room-vertical">
          <Panel defaultSize={75} minSize={40}>
            <PanelGroup direction="horizontal" autoSaveId="devdynamics-room-horizontal">
              <Panel
                defaultSize={18}
                minSize={12}
                maxSize={35}
                collapsible
                className="hidden min-h-0 flex-col bg-surface-2 lg:flex"
              >
                <ErrorBoundary panelName="File Explorer">
                  <FileExplorer room={room} />
                </ErrorBoundary>
              </Panel>

              <PanelResizeHandle className="hidden w-1 bg-surface-2 transition-colors hover:bg-indigo-500/70 data-[resize-handle-active]:bg-indigo-500  lg:block" />

              <Panel
                defaultSize={56}
                minSize={30}
                className="flex min-h-0 flex-col bg-app-bg"
              >
                <ErrorBoundary panelName="Code Editor">
                  <EditorPane
                    room={room}
                    onRun={executeActiveFile}
                    isRunning={isRunning}
                    onDebug={debug.startOrContinue}
                    isDebugRecording={isDebugRecording}
                    isConnected={socketStatus === 'connected'}
                    onYdocReady={setYdoc}
                    onToggleBreakpoint={breakpointsApi.toggleBreakpoint}
                  />
                </ErrorBoundary>
              </Panel>

              <PanelResizeHandle className="hidden w-1 bg-surface-2 transition-colors hover:bg-indigo-500/70 data-[resize-handle-active]:bg-indigo-500  lg:block" />

              <Panel
                defaultSize={26}
                minSize={18}
                maxSize={42}
                collapsible
                className="hidden min-h-0 flex-col bg-surface-2 lg:flex"
              >
                {renderRightSidebarContent()}
              </Panel>
            </PanelGroup>
          </Panel>

          <PanelResizeHandle className="h-1 bg-surface-2 transition-colors hover:bg-indigo-500/70 data-[resize-handle-active]:bg-indigo-500 " />

          <Panel
            ref={bottomPanelRef}
            defaultSize={25}
            minSize={10}
            collapsible
            collapsedSize={4}
            onCollapse={() => setIsBottomCollapsed(true)}
            onExpand={() => setIsBottomCollapsed(false)}
            data-debug-workspace="true"
            className="flex flex-col bg-surface-2"
          >
            <ErrorBoundary panelName="Bottom Panel">
              <BottomPanel
                room={room}
                roomId={room.roomId}
                isViewer={isViewer}
                isRunning={isRunning}
                isConnected={socketStatus === 'connected'}
                isCollapsed={isBottomCollapsed}
                onToggleCollapse={toggleBottomPanel}
                onRunAgain={executeActiveFile}
                onShareError={shareErrorInChat}
                debug={debug}
                breakpointsApi={breakpointsApi}
              />
            </ErrorBoundary>
          </Panel>
        </PanelGroup>
      </div>

      <CommandPalette
        isOpen={paletteOpen}
        mode={paletteMode}
        onClose={() => setPaletteOpen(false)}
        files={files}
        actions={paletteActions}
        onSelectFile={(fileId) => openFile(fileId)}
      />

      <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <ShareDialog
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        roomId={room.roomId}
        roomName={room.name}
      />

      {isOwner && (
        <RoomSettingsModal
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          room={room}
        />
      )}

      <ConfirmDialog
        isOpen={leaveConfirmOpen}
        onClose={() => setLeaveConfirmOpen(false)}
        onConfirm={handleConfirmLeave}
        title="Leave room"
        description={`Are you sure you want to leave "${room.name}"? You can rejoin later via invite link.`}
        confirmLabel="Leave Room"
        isLoading={isLeaving}
      />
    </div>
  );
}

